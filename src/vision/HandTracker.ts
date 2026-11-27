import {
  GestureRecognizer,
  type GestureRecognizerResult,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';
import type { HandTrackingFrame, RecognizedGesture } from '../types';
import { loadVisionAssetsWithCache, type ModelLoadProgress } from './ModelCache';

const ALLOWED_GESTURES = new Set<RecognizedGesture>([
  'Closed_Fist',
  'Open_Palm',
  'Pointing_Up',
  'Victory',
  'Thumb_Up',
]);

const HAND_CONNECTIONS: ReadonlyArray<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],       // Index
  [0, 9], [9, 10], [10, 11], [11, 12],  // Middle
  [0, 13], [13, 14], [14, 15], [15, 16],// Ring
  [0, 17], [17, 18], [18, 19], [19, 20],// Pinky
  [5, 9], [9, 13], [13, 17],            // Palm arch
];

class OneEuroFilter {
  private minCutoff: number;
  private beta: number;
  private dCutoff: number;
  private xPrev: number | null = null;
  private dxPrev = 0;
  private tPrev: number | null = null;

  constructor(minCutoff = 1.4, beta = 0.35, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  private alpha(cutoff: number, dt: number): number {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / Math.max(dt, 1e-4));
  }

  public filter(x: number, tSec: number): number {
    if (this.xPrev === null || this.tPrev === null) {
      this.xPrev = x;
      this.tPrev = tSec;
      this.dxPrev = 0;
      return x;
    }

    const dt = Math.max(tSec - this.tPrev, 1e-3);
    const dx = (x - this.xPrev) / dt;
    const aD = this.alpha(this.dCutoff, dt);
    const dxHat = aD * dx + (1 - aD) * this.dxPrev;

    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const aX = this.alpha(cutoff, dt);
    const xHat = aX * x + (1 - aX) * this.xPrev;

    this.xPrev = xHat;
    this.dxPrev = dxHat;
    this.tPrev = tSec;
    return xHat;
  }

  public reset(): void {
    this.xPrev = null;
    this.tPrev = null;
    this.dxPrev = 0;
  }
}

export class HandTracker {
  private video: HTMLVideoElement;
  private overlay: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private recognizer: GestureRecognizer | null = null;
  private stream: MediaStream | null = null;
  private rafId = 0;
  private running = false;
  private lastVideoTime = -1;

  // Stability & hysteresis state
  private pendingGesture: RecognizedGesture = 'None';
  private pendingFrames = 0;
  private stableGesture: RecognizedGesture = 'None';
  private dropoutFrames = 0;

  // Smooth filters
  private wandXFilter = new OneEuroFilter(1.8, 0.5, 1.0);
  private wandYFilter = new OneEuroFilter(1.8, 0.5, 1.0);
  private palmXFilter = new OneEuroFilter(1.3, 0.35, 1.0);
  private palmYFilter = new OneEuroFilter(1.3, 0.35, 1.0);
  private handSizeFilter = new OneEuroFilter(1.0, 0.35, 1.0);
  private distFilter = new OneEuroFilter(1.1, 0.45, 1.0);
  private tiltFilter = new OneEuroFilter(1.1, 0.2, 1.0);

  // Two-hand anchor state
  private twoHandAnchorDist: number | null = null;
  private twoHandGraceFrames = 0;
  private twoHandEngageFrames = 0;
  private lastTwoHandRatio = 1.0;

  // Hand dropout grace so camera doesn't twitch on single dropped frames
  private handPresenceGraceFrames = 0;
  private lastHandSize: number | null = null;
  private lastPalmPoint: { x: number; y: number } | null = null;

  private onFrameCallback: (frame: HandTrackingFrame) => void;
  private loadedFromCache = false;

  constructor(
    video: HTMLVideoElement,
    overlay: HTMLCanvasElement,
    onFrame: (frame: HandTrackingFrame) => void
  ) {
    this.video = video;
    this.overlay = overlay;
    const context = overlay.getContext('2d');
    if (!context) {
      throw new Error('Could not acquire 2D canvas context for hand overlay.');
    }
    this.ctx = context;
    this.onFrameCallback = onFrame;
  }

  public async start(
    onProgress?: (progress: ModelLoadProgress) => void
  ): Promise<{ fromCache: boolean }> {
    if (this.running) return { fromCache: this.loadedFromCache };

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('当前浏览器不支持摄像头访问，请使用最新版 Chrome / Safari / Edge。');
    }

    const isMobile =
      window.matchMedia('(max-width: 820px), (pointer: coarse)').matches;

    this.stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: 'user',
        width: { ideal: isMobile ? 480 : 640 },
        height: { ideal: isMobile ? 360 : 480 },
        frameRate: { ideal: isMobile ? 24 : 30 },
      },
      audio: false,
    });

    this.video.srcObject = this.stream;
    await new Promise<void>((resolve) => {
      this.video.onloadedmetadata = () => {
        void this.video.play();
        resolve();
      };
    });

    this.overlay.width = this.video.videoWidth || 640;
    this.overlay.height = this.video.videoHeight || 480;

    if (!this.recognizer) {
      const bundle = await loadVisionAssetsWithCache(onProgress);
      this.loadedFromCache = bundle.fromCache;

      this.recognizer = await GestureRecognizer.createFromOptions(bundle.wasmFileset, {
        baseOptions: {
          modelAssetBuffer: bundle.modelBuffer,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.45,
      });

      onProgress?.({
        percent: 100,
        loadedBytes: bundle.modelBuffer.byteLength,
        totalBytes: bundle.modelBuffer.byteLength,
        stage: 'ready',
        fromCache: bundle.fromCache,
      });
    }

    this.running = true;
    this.loop();
    return { fromCache: this.loadedFromCache };
  }

  private loop = (): void => {
    if (!this.running || !this.recognizer) return;
    this.rafId = requestAnimationFrame(this.loop);

    if (this.video.readyState < 2) return;
    if (this.video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = this.video.currentTime;

    const nowMs = performance.now();
    const result = this.recognizer.recognizeForVideo(this.video, nowMs);
    this.processResult(result, nowMs / 1000);
  };

  private classifyLandmarksGeometric(lm: NormalizedLandmark[]): RecognizedGesture {
    const wrist = lm[0];
    const middleMcp = lm[9];
    if (!wrist || !middleMcp) return 'None';

    const palmSize = Math.hypot(middleMcp.x - wrist.x, middleMcp.y - wrist.y);
    if (palmSize < 0.035) return 'None';

    const isExtended = (tipIdx: number, pipIdx: number): boolean => {
      const tip = lm[tipIdx];
      const pip = lm[pipIdx];
      if (!tip || !pip) return false;
      const dTip = Math.hypot(tip.x - wrist.x, tip.y - wrist.y);
      const dPip = Math.hypot(pip.x - wrist.x, pip.y - wrist.y);
      return dTip > dPip + palmSize * 0.14;
    };

    const isCurled = (tipIdx: number, pipIdx: number): boolean => {
      const tip = lm[tipIdx];
      const pip = lm[pipIdx];
      if (!tip || !pip) return false;
      const dTip = Math.hypot(tip.x - wrist.x, tip.y - wrist.y);
      const dPip = Math.hypot(pip.x - wrist.x, pip.y - wrist.y);
      return dTip < dPip + palmSize * 0.06;
    };

    const idxExt = isExtended(8, 6);
    const midExt = isExtended(12, 10);
    const ringExt = isExtended(16, 14);
    const pinkyExt = isExtended(20, 18);

    const idxCurl = isCurled(8, 6);
    const midCurl = isCurled(12, 10);
    const ringCurl = isCurled(16, 14);
    const pinkyCurl = isCurled(20, 18);

    if (idxExt && midExt && ringExt && pinkyExt) {
      return 'Open_Palm';
    }

    if (idxExt && midCurl && ringCurl && pinkyCurl) {
      return 'Pointing_Up';
    }

    if (idxExt && midExt && ringCurl && pinkyCurl) {
      return 'Victory';
    }

    if (idxCurl && midCurl && ringCurl && pinkyCurl) {
      const thumbTip = lm[4];
      const thumbMcp = lm[2];
      const indexMcp = lm[5];
      if (thumbTip && thumbMcp && indexMcp) {
        const thumbSpread = Math.hypot(thumbTip.x - indexMcp.x, thumbTip.y - indexMcp.y);
        const pointingUp = thumbTip.y < thumbMcp.y - palmSize * 0.35;
        if (pointingUp && thumbSpread > palmSize * 0.55) {
          return 'Thumb_Up';
        }
      }
      return 'Closed_Fist';
    }

    return 'None';
  }

  private getPalmCenter(lm: NormalizedLandmark[]): { x: number; y: number } {
    const indices = [0, 5, 9, 17];
    let sx = 0;
    let sy = 0;
    let count = 0;
    for (const idx of indices) {
      const p = lm[idx];
      if (p) {
        sx += p.x;
        sy += p.y;
        count++;
      }
    }
    return count > 0 ? { x: sx / count, y: sy / count } : { x: 0.5, y: 0.5 };
  }

  /**
   * Computes a rigid hand-size metric from palm bones (wrist->middleMCP and indexMCP->pinkyMCP),
   * invariant to whether fingers are curled (fist) or open (palm)!
   */
  private getRigidHandSize(lm: NormalizedLandmark[]): number {
    const wrist = lm[0];
    const indexMcp = lm[5];
    const middleMcp = lm[9];
    const pinkyMcp = lm[17];
    if (!wrist || !indexMcp || !middleMcp || !pinkyMcp) return 0;

    const lengthSpan = Math.hypot(middleMcp.x - wrist.x, middleMcp.y - wrist.y);
    const widthSpan = Math.hypot(pinkyMcp.x - indexMcp.x, pinkyMcp.y - indexMcp.y);
    return lengthSpan * 0.6 + widthSpan * 0.4;
  }

  private processResult(result: GestureRecognizerResult, timeSec: number): void {
    const landmarksList = result.landmarks ?? [];
    const gesturesList = result.gestures ?? [];
    const handCount = landmarksList.length;

    let bestGesture: RecognizedGesture = 'None';
    let bestScore = 0;
    let bestHandIdx = 0;

    gesturesList.forEach((handGestures, idx) => {
      const top = handGestures[0];
      if (!top) return;
      const name = top.categoryName as RecognizedGesture;
      if (ALLOWED_GESTURES.has(name) && top.score >= 0.52 && top.score > bestScore) {
        bestScore = top.score;
        bestGesture = name;
        bestHandIdx = idx;
      }
    });

    if (bestGesture === 'None' && handCount > 0) {
      for (let i = 0; i < landmarksList.length; i++) {
        const geo = this.classifyLandmarksGeometric(landmarksList[i]);
        if (geo !== 'None') {
          bestGesture = geo;
          bestScore = 0.72;
          bestHandIdx = i;
          break;
        }
      }
    }

    if (bestGesture === 'None') {
      this.dropoutFrames += 1;
      if (this.dropoutFrames >= 4) {
        this.pendingGesture = 'None';
        this.pendingFrames = 0;
        this.stableGesture = 'None';
      }
    } else {
      this.dropoutFrames = 0;
      if (bestGesture === this.pendingGesture) {
        this.pendingFrames += 1;
      } else {
        this.pendingGesture = bestGesture;
        this.pendingFrames = 1;
      }

      const requiredFrames =
        bestGesture === 'Victory' || bestGesture === 'Thumb_Up' ? 5 : 2;
      if (this.pendingFrames >= requiredFrames) {
        this.stableGesture = this.pendingGesture;
      }
    }

    // Measure rigid hand size across 1 or 2 hands (used in BOTH tree & nebula states!)
    let handDistanceSize: number | null = null;
    if (handCount > 0) {
      this.handPresenceGraceFrames = 0;
      let totalSize = 0;
      for (let i = 0; i < handCount; i++) {
        totalSize += this.getRigidHandSize(landmarksList[i]);
      }
      const avgSize = totalSize / handCount;
      handDistanceSize = this.handSizeFilter.filter(avgSize, timeSec);
      this.lastHandSize = handDistanceSize;
    } else {
      this.handPresenceGraceFrames += 1;
      if (this.handPresenceGraceFrames <= 7 && this.lastHandSize !== null) {
        handDistanceSize = this.lastHandSize;
      } else {
        this.lastHandSize = null;
        this.handSizeFilter.reset();
      }
    }

    // Two-hand anchor-based zoom & tilt
    let twoHandZoomRatio: number | null = null;
    let twoHandTilt: number | null = null;
    let twoHandsActive = false;

    if (handCount >= 2) {
      this.twoHandGraceFrames = 0;
      this.twoHandEngageFrames += 1;

      const c1 = this.getPalmCenter(landmarksList[0]);
      const c2 = this.getPalmCenter(landmarksList[1]);
      const left = c1.x > c2.x ? c1 : c2;
      const right = c1.x > c2.x ? c2 : c1;

      const rawDist = Math.hypot(left.x - right.x, left.y - right.y);
      const smoothDist = this.distFilter.filter(rawDist, timeSec);

      const rawTilt = Math.atan2(right.y - left.y, (1 - right.x) - (1 - left.x));
      twoHandTilt = this.tiltFilter.filter(rawTilt, timeSec);

      if (this.twoHandAnchorDist === null && this.twoHandEngageFrames >= 2) {
        this.twoHandAnchorDist = Math.max(smoothDist, 0.08);
      }

      if (this.twoHandAnchorDist !== null) {
        twoHandsActive = true;
        twoHandZoomRatio = smoothDist / this.twoHandAnchorDist;
        this.lastTwoHandRatio = twoHandZoomRatio;
      }
    } else {
      this.twoHandEngageFrames = 0;
      this.twoHandGraceFrames += 1;
      if (this.twoHandGraceFrames <= 6 && this.twoHandAnchorDist !== null) {
        twoHandsActive = true;
        twoHandZoomRatio = this.lastTwoHandRatio;
      } else {
        this.twoHandAnchorDist = null;
        this.distFilter.reset();
        this.tiltFilter.reset();
      }
    }

    // Magic Wand fingertip (mirrored X)
    let wandPoint: { x: number; y: number } | null = null;
    if (this.stableGesture === 'Pointing_Up' && landmarksList[bestHandIdx]) {
      const tip = landmarksList[bestHandIdx][8];
      if (tip) {
        wandPoint = {
          x: this.wandXFilter.filter(1 - tip.x, timeSec),
          y: this.wandYFilter.filter(tip.y, timeSec),
        };
      }
    } else {
      this.wandXFilter.reset();
      this.wandYFilter.reset();
    }

    // Single-hand palm position for 3D orbital camera rotation (returns to null when hand leaves!)
    let palmPoint: { x: number; y: number } | null = null;
    if (handCount === 1 && landmarksList[0] && this.stableGesture !== 'Pointing_Up') {
      const center = this.getPalmCenter(landmarksList[0]);
      palmPoint = {
        x: this.palmXFilter.filter(1 - center.x, timeSec),
        y: this.palmYFilter.filter(center.y, timeSec),
      };
      this.lastPalmPoint = palmPoint;
    } else if (handCount === 0 && this.handPresenceGraceFrames <= 7 && this.lastPalmPoint) {
      palmPoint = this.lastPalmPoint;
    } else {
      this.lastPalmPoint = null;
      this.palmXFilter.reset();
      this.palmYFilter.reset();
    }

    this.drawOverlay(landmarksList, twoHandsActive);

    this.onFrameCallback({
      gesture: this.stableGesture,
      confidence: bestScore,
      handCount,
      wandPoint,
      palmPoint,
      handDistanceSize,
      twoHandZoomRatio,
      twoHandTilt,
      twoHandsActive,
    });
  }

  private drawOverlay(landmarksList: NormalizedLandmark[][], twoHandsActive: boolean): void {
    const w = this.overlay.width;
    const h = this.overlay.height;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);

    if (landmarksList.length === 0) return;

    ctx.save();
    ctx.translate(w, 0);
    ctx.scale(-1, 1);

    if (twoHandsActive && landmarksList.length >= 2) {
      const p1 = this.getPalmCenter(landmarksList[0]);
      const p2 = this.getPalmCenter(landmarksList[1]);
      const grad = ctx.createLinearGradient(p1.x * w, p1.y * h, p2.x * w, p2.y * h);
      grad.addColorStop(0, '#fde047');
      grad.addColorStop(0.5, '#ffffff');
      grad.addColorStop(1, '#38bdf8');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(p1.x * w, p1.y * h);
      ctx.lineTo(p2.x * w, p2.y * h);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    landmarksList.forEach((landmarks, handIdx) => {
      const lineColor = handIdx === 0 ? 'rgba(253, 224, 71, 0.88)' : 'rgba(56, 189, 248, 0.88)';
      const dotColor = handIdx === 0 ? '#fef08a' : '#bae6fd';

      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';

      HAND_CONNECTIONS.forEach(([start, end]) => {
        const a = landmarks[start];
        const b = landmarks[end];
        if (!a || !b) return;
        ctx.beginPath();
        ctx.moveTo(a.x * w, a.y * h);
        ctx.lineTo(b.x * w, b.y * h);
        ctx.stroke();
      });

      landmarks.forEach((lm, idx) => {
        const radius = idx === 8 || idx === 4 || idx === 9 ? 4.4 : 2.5;
        ctx.fillStyle = idx === 8 ? '#fb7185' : dotColor;
        ctx.beginPath();
        ctx.arc(lm.x * w, lm.y * h, radius, 0, Math.PI * 2);
        ctx.fill();
      });
    });

    ctx.restore();
  }

  public stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
  }
}
