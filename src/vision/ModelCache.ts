import { FilesetResolver } from '@mediapipe/tasks-vision';

export type WasmFileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;

const CACHE_NAME = 'christmas-gesture-ai-v1';

const LOCAL_WASM_DIR = '/wasm';
const CDN_WASM_DIR = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const LOCAL_MODEL_URL = '/models/gesture_recognizer.task';
const CDN_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task';

// Fallback byte sizes in case a server/CDN omits Content-Length
const FALLBACK_BYTES = {
  loader: 320 * 1024,
  wasmSimd: 11 * 1024 * 1024,
  wasmNoSimd: 10 * 1024 * 1024,
  model: 8_177_000,
};

export interface ModelLoadProgress {
  percent: number;      // 0..100
  loadedBytes: number;
  totalBytes: number;
  stage: 'checking' | 'downloading' | 'initializing' | 'ready';
  fromCache: boolean;
}

export interface CachedVisionBundle {
  wasmFileset: WasmFileset;
  modelBuffer: Uint8Array;
  fromCache: boolean;
}

async function getTargetUrls(): Promise<{
  loaderUrl: string;
  wasmUrl: string;
  modelUrl: string;
  wasmFallbackBytes: number;
}> {
  const simd = await FilesetResolver.isSimdSupported();
  const baseName = simd ? 'vision_wasm_internal' : 'vision_wasm_nosimd_internal';
  const wasmFallbackBytes = simd ? FALLBACK_BYTES.wasmSimd : FALLBACK_BYTES.wasmNoSimd;

  let wasmDir = CDN_WASM_DIR;
  let modelUrl = CDN_MODEL_URL;

  try {
    const res = await fetch(`${LOCAL_WASM_DIR}/${baseName}.js`, { method: 'HEAD' });
    if (res.ok) wasmDir = LOCAL_WASM_DIR;
  } catch {
    // Fallback to CDN
  }

  try {
    const res = await fetch(LOCAL_MODEL_URL, { method: 'HEAD' });
    if (res.ok) modelUrl = LOCAL_MODEL_URL;
  } catch {
    // Fallback to CDN
  }

  return {
    loaderUrl: `${wasmDir}/${baseName}.js`,
    wasmUrl: `${wasmDir}/${baseName}.wasm`,
    modelUrl,
    wasmFallbackBytes,
  };
}

export async function isVisionCacheReady(): Promise<boolean> {
  if (!('caches' in window)) return false;
  try {
    const { loaderUrl, wasmUrl, modelUrl } = await getTargetUrls();
    const cache = await caches.open(CACHE_NAME);
    const [a, b, c] = await Promise.all([
      cache.match(loaderUrl),
      cache.match(wasmUrl),
      cache.match(modelUrl),
    ]);
    return Boolean(a && b && c);
  } catch {
    return false;
  }
}

async function fetchWithProgressAndCache(
  url: string,
  contentType: string,
  cache: Cache | null,
  fallbackSize: number,
  onChunk: (deltaLoaded: number, knownTotal: number) => void
): Promise<{ buffer: ArrayBuffer; fromCache: boolean }> {
  if (cache) {
    const cached = await cache.match(url);
    if (cached) {
      const buf = await cached.arrayBuffer();
      onChunk(buf.byteLength, buf.byteLength);
      return { buffer: buf, fromCache: true };
    }
  }

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`资源下载失败 (${response.status}): ${url}`);
  }

  const headerLen = Number(response.headers.get('Content-Length') || 0);
  const expectedTotal = headerLen > 0 ? headerLen : fallbackSize;

  if (!response.body) {
    const buf = await response.arrayBuffer();
    if (cache) {
      await cache.put(
        url,
        new Response(buf, { headers: { 'Content-Type': contentType } })
      );
    }
    onChunk(buf.byteLength, buf.byteLength);
    return { buffer: buf, fromCache: false };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.byteLength;
      onChunk(value.byteLength, Math.max(expectedTotal, received));
    }
  }

  const merged = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  if (cache) {
    try {
      await cache.put(
        url,
        new Response(merged.buffer, {
          headers: {
            'Content-Type': contentType,
            'Content-Length': String(merged.byteLength),
          },
        })
      );
    } catch {
      // Ignore quota errors cleanly; still return loaded buffer
    }
  }

  return { buffer: merged.buffer, fromCache: false };
}

export async function loadVisionAssetsWithCache(
  onProgress?: (progress: ModelLoadProgress) => void
): Promise<CachedVisionBundle> {
  onProgress?.({
    percent: 0,
    loadedBytes: 0,
    totalBytes: FALLBACK_BYTES.loader + FALLBACK_BYTES.wasmSimd + FALLBACK_BYTES.model,
    stage: 'checking',
    fromCache: false,
  });

  const { loaderUrl, wasmUrl, modelUrl, wasmFallbackBytes } = await getTargetUrls();
  const cache = 'caches' in window ? await caches.open(CACHE_NAME) : null;

  const loadedPerFile = [0, 0, 0];
  const totalPerFile = [FALLBACK_BYTES.loader, wasmFallbackBytes, FALLBACK_BYTES.model];

  const report = (fromCacheHint: boolean) => {
    const loadedBytes = loadedPerFile[0] + loadedPerFile[1] + loadedPerFile[2];
    const totalBytes = Math.max(1, totalPerFile[0] + totalPerFile[1] + totalPerFile[2]);
    const percent = Math.min(100, Math.round((loadedBytes / totalBytes) * 100));
    onProgress?.({
      percent,
      loadedBytes,
      totalBytes,
      stage: percent >= 100 ? 'initializing' : 'downloading',
      fromCache: fromCacheHint,
    });
  };

  const [loaderRes, wasmRes, modelRes] = await Promise.all([
    fetchWithProgressAndCache(
      loaderUrl,
      'application/javascript',
      cache,
      FALLBACK_BYTES.loader,
      (delta, knownTotal) => {
        loadedPerFile[0] += delta;
        totalPerFile[0] = knownTotal;
        report(false);
      }
    ),
    fetchWithProgressAndCache(
      wasmUrl,
      'application/wasm',
      cache,
      wasmFallbackBytes,
      (delta, knownTotal) => {
        loadedPerFile[1] += delta;
        totalPerFile[1] = knownTotal;
        report(false);
      }
    ),
    fetchWithProgressAndCache(
      modelUrl,
      'application/octet-stream',
      cache,
      FALLBACK_BYTES.model,
      (delta, knownTotal) => {
        loadedPerFile[2] += delta;
        totalPerFile[2] = knownTotal;
        report(false);
      }
    ),
  ]);

  const allFromCache = loaderRes.fromCache && wasmRes.fromCache && modelRes.fromCache;

  const finalLoaded =
    loaderRes.buffer.byteLength + wasmRes.buffer.byteLength + modelRes.buffer.byteLength;
  onProgress?.({
    percent: 100,
    loadedBytes: finalLoaded,
    totalBytes: finalLoaded,
    stage: 'initializing',
    fromCache: allFromCache,
  });

  const loaderBlobUrl = URL.createObjectURL(
    new Blob([loaderRes.buffer], { type: 'application/javascript' })
  );
  const wasmBlobUrl = URL.createObjectURL(
    new Blob([wasmRes.buffer], { type: 'application/wasm' })
  );

  return {
    wasmFileset: {
      wasmLoaderPath: loaderBlobUrl,
      wasmBinaryPath: wasmBlobUrl,
    },
    modelBuffer: new Uint8Array(modelRes.buffer),
    fromCache: allFromCache,
  };
}
