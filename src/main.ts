import './style.css';
import { ChristmasScene } from './scene/ChristmasScene';
import { HandTracker } from './vision/HandTracker';
import { SoundFX } from './audio/SoundFX';
import { ICONS } from './icons';
import { isVisionCacheReady, type ModelLoadProgress } from './vision/ModelCache';
import { THEMES, type ActiveUIAction, type HandTrackingFrame, type ThemeId } from './types';

const ANALYTICS_URL = 'https://go.liuxiaogang.com/ai-shengdan';

function trackHit(event: 'view' | 'start'): void {
  try {
    void fetch(`${ANALYTICS_URL}?event=${event}`, {
      method: 'GET',
      mode: 'no-cors',
      cache: 'no-store',
      keepalive: true,
    });
  } catch {
    // Ignore analytics network errors
  }
}

const GESTURE_META: Record<ActiveUIAction, { icon: string; text: string }> = {
  Closed_Fist: { icon: ICONS.fist(15), text: '聚拢成树' },
  Open_Palm: { icon: ICONS.palm(15), text: '散开成星云' },
  Pointing_Up: { icon: ICONS.wand(15), text: '指尖星光画笔' },
  Victory: { icon: ICONS.victory(15), text: '切换风格' },
  Thumb_Up: { icon: ICONS.thumbUp(15), text: '点亮树顶' },
  TwoHandsZoom: { icon: ICONS.orbitZoom(15), text: '视角旋转' },
  None: { icon: ICONS.sparkles(15), text: '伸出手试试：握拳聚拢，张手散开' },
};

function hydrateSvgIcons(): void {
  const iconMap: Record<string, string> = {
    treeLg: ICONS.tree(42),
    sparkles: ICONS.sparkles(16),
    volumeOn: ICONS.volumeOn(18),
    help: ICONS.help(18),
    cleanMode: ICONS.cleanMode(18),
    close: ICONS.close(15),
    minus: ICONS.minus(14),
    camera: ICONS.camera(17),
    cameraSm: ICONS.camera(14),
    mouse: ICONS.mouse(17),
    fist: ICONS.fist(18),
    palm: ICONS.palm(18),
    wand: ICONS.wand(18),
    victory: ICONS.victory(18),
    thumbUp: ICONS.thumbUp(18),
    orbitZoom: ICONS.orbitZoom(18),
    fistSm: ICONS.fist(14),
    palmSm: ICONS.palm(14),
    wandSm: ICONS.wand(14),
    victorySm: ICONS.victory(14),
    thumbUpSm: ICONS.thumbUp(14),
    orbitZoomSm: ICONS.orbitZoom(14),
  };

  document.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => {
    const key = el.dataset.icon;
    if (key && iconMap[key]) {
      el.innerHTML = iconMap[key];
    }
  });
}

function bootstrap(): void {
  hydrateSvgIcons();
  trackHit('view');

  const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;
  const video = document.getElementById('webcam-video') as HTMLVideoElement;
  const handOverlay = document.getElementById('hand-overlay') as HTMLCanvasElement;

  const welcomeOverlay = document.getElementById('welcome-overlay') as HTMLElement;
  const btnStartCam = document.getElementById('btn-start-camera') as HTMLButtonElement;
  const startCamLabel = document.getElementById('start-camera-label') as HTMLElement;
  const btnDemoMode = document.getElementById('btn-demo-mode') as HTMLButtonElement;
  const btnEnableCamFromDemo = document.getElementById('btn-enable-cam-from-demo') as HTMLButtonElement;
  const cameraError = document.getElementById('camera-error') as HTMLElement;
  const cacheStatusPill = document.getElementById('cache-status-pill') as HTMLElement;
  const modelProgressWrap = document.getElementById('model-progress-wrap') as HTMLElement;
  const modelProgressLabel = document.getElementById('model-progress-label') as HTMLElement;
  const modelProgressPct = document.getElementById('model-progress-pct') as HTMLElement;
  const modelProgressFill = document.getElementById('model-progress-fill') as HTMLElement;

  const cameraHud = document.getElementById('camera-hud') as HTMLElement;
  const cameraViewport = document.getElementById('camera-viewport') as HTMLElement;
  const btnToggleCamView = document.getElementById('btn-toggle-cam-view') as HTMLButtonElement;
  const camToggleIcon = document.getElementById('cam-toggle-icon') as HTMLElement;
  const camChipIcon = document.getElementById('cam-chip-icon') as HTMLElement;
  const camChipText = document.getElementById('cam-chip-text') as HTMLElement;
  const trackingModeTag = document.getElementById('tracking-mode-tag') as HTMLElement;

  const bannerEl = document.getElementById('gesture-banner') as HTMLElement;
  const bannerIcon = document.getElementById('banner-icon') as HTMLElement;
  const bannerText = document.getElementById('banner-text') as HTMLElement;

  const themePills = document.querySelectorAll<HTMLButtonElement>('.theme-pill');
  const guideItems = document.querySelectorAll<HTMLElement>('.guide-item');
  const gestureGuide = document.getElementById('gesture-guide') as HTMLElement;
  const btnGuideClose = document.getElementById('btn-guide-close') as HTMLButtonElement;

  const btnSound = document.getElementById('btn-sound') as HTMLButtonElement;
  const soundIcon = document.getElementById('sound-icon') as HTMLElement;
  const btnGuideToggle = document.getElementById('btn-guide-toggle') as HTMLButtonElement;
  const btnCleanMode = document.getElementById('btn-clean-mode') as HTMLButtonElement;
  const btnExitClean = document.getElementById('btn-exit-clean') as HTMLButtonElement;
  const demoBar = document.getElementById('demo-bar') as HTMLElement;

  // Collapse gesture guide by default on mobile so the 3D scene stays spacious
  if (window.innerWidth <= 820) {
    gestureGuide.classList.add('hidden');
  }

  const scene = new ChristmasScene(canvas);
  const sound = new SoundFX();

  let lastTreeState: 'gathered' | 'exploded' = 'gathered';
  let lastThemeSwitchAt = 0;
  let lastCelebrateAt = 0;
  let lastCommittedGesture: ActiveUIAction = 'None';
  let lastBannerIconHtml = '';

  const setBanner = (action: ActiveUIAction, customText?: string) => {
    const meta = GESTURE_META[action];
    if (lastBannerIconHtml !== meta.icon) {
      bannerIcon.innerHTML = meta.icon;
      lastBannerIconHtml = meta.icon;
    }
    bannerText.textContent = customText ?? meta.text;
    bannerEl.classList.toggle('is-active', action !== 'None');

    guideItems.forEach((el) => {
      el.classList.toggle('active', el.dataset.gesture === action);
    });
  };

  const setCamChip = (iconHtml: string, text: string) => {
    if (camChipIcon.innerHTML !== iconHtml) {
      camChipIcon.innerHTML = iconHtml;
    }
    camChipText.textContent = text;
  };

  const syncThemePills = (themeId: ThemeId) => {
    themePills.forEach((pill) => {
      pill.classList.toggle('active', pill.dataset.theme === themeId);
    });
  };

  const applyTheme = (themeId: ThemeId) => {
    scene.setTheme(themeId);
    syncThemePills(themeId);
    sound.playThemeSwitch();
  };

  const handleTrackingFrame = (frame: HandTrackingFrame) => {
    scene.updateHandControl({
      wandPoint: frame.wandPoint,
      palmPoint: frame.palmPoint,
      handDistanceSize: frame.handDistanceSize,
      twoHandZoomRatio: frame.twoHandZoomRatio,
      twoHandTilt: frame.twoHandTilt,
      twoHandsActive: frame.twoHandsActive,
    });

    const now = performance.now();
    const zoomNum = scene.getDisplayZoomFactor();
    const showZoom = Math.abs(zoomNum - 1.0) >= 0.08;
    const zoomSuffix = showZoom ? ` · ${zoomNum.toFixed(1)}x` : '';

    if (frame.handCount === 0) {
      setCamChip(ICONS.sparkles(13), '等待手势');
    } else if (frame.twoHandsActive) {
      setCamChip(ICONS.orbitZoom(13), `缩放 ${zoomNum.toFixed(1)}x`);
    } else if (frame.gesture !== 'None') {
      setCamChip(GESTURE_META[frame.gesture].icon, `${GESTURE_META[frame.gesture].text}${zoomSuffix}`);
    } else {
      setCamChip(ICONS.orbitZoom(13), `移动视角${zoomSuffix}`);
    }

    if (frame.twoHandsActive) {
      setBanner('TwoHandsZoom', `双手缩放 · ${zoomNum.toFixed(1)}x`);
      lastCommittedGesture = 'TwoHandsZoom';
      return;
    }

    const g = frame.gesture;

    if (g === 'Closed_Fist') {
      if (lastTreeState !== 'gathered') {
        lastTreeState = 'gathered';
        scene.setTreeGathered(true);
        sound.playGatherChime();
      }
      setBanner('Closed_Fist', `聚拢成树${zoomSuffix}`);
    } else if (g === 'Open_Palm') {
      if (lastTreeState !== 'exploded') {
        lastTreeState = 'exploded';
        scene.setTreeGathered(false);
        sound.playExplodeWhoosh();
      }
      setBanner('Open_Palm', `散开成星云${zoomSuffix}`);
    } else if (g === 'Pointing_Up') {
      setBanner('Pointing_Up');
    } else if (g === 'Victory') {
      if (now - lastThemeSwitchAt > 1800 && lastCommittedGesture !== 'Victory') {
        lastThemeSwitchAt = now;
        const nextTheme = scene.cycleTheme();
        syncThemePills(nextTheme);
        sound.playThemeSwitch();
        setBanner('Victory', `风格：${THEMES[nextTheme].name}`);
      }
    } else if (g === 'Thumb_Up') {
      if (now - lastCelebrateAt > 1600 && lastCommittedGesture !== 'Thumb_Up') {
        lastCelebrateAt = now;
        scene.triggerCelebration();
        sound.playStarCelebrate();
        setBanner('Thumb_Up');
      }
    } else if (frame.handCount > 0) {
      setBanner('TwoHandsZoom', `旋转视角${zoomSuffix}`);
    } else {
      setBanner('None');
    }

    lastCommittedGesture = g;
  };

  const tracker = new HandTracker(video, handOverlay, handleTrackingFrame);

  // Check if AI model + WASM engine are already cached in browser CacheStorage
  void isVisionCacheReady().then((ready) => {
    if (ready) {
      cacheStatusPill.textContent = '已本地缓存，可直接开启';
      cacheStatusPill.classList.add('cached');
    }
  });

  const updateProgressUI = (progress: ModelLoadProgress) => {
    modelProgressWrap.classList.remove('hidden');
    modelProgressFill.style.width = `${progress.percent}%`;

    const loadedMB = (progress.loadedBytes / (1024 * 1024)).toFixed(1);
    const totalMB = (progress.totalBytes / (1024 * 1024)).toFixed(1);

    if (progress.stage === 'checking') {
      modelProgressLabel.textContent = '准备中...';
      modelProgressPct.textContent = '0%';
    } else if (progress.stage === 'downloading') {
      modelProgressLabel.textContent = '正在下载识别组件';
      modelProgressPct.textContent = `${progress.percent}% (${loadedMB}/${totalMB} MB)`;
    } else if (progress.stage === 'initializing') {
      modelProgressLabel.textContent = progress.fromCache ? '正在从缓存载入...' : '正在启动摄像头识别...';
      modelProgressPct.textContent = '100%';
    } else {
      modelProgressLabel.textContent = '就绪';
      modelProgressPct.textContent = '100%';
    }
  };

  const startCameraFlow = async (triggerBtn?: HTMLButtonElement) => {
    sound.unlock();
    cameraError.classList.add('hidden');
    if (triggerBtn) {
      triggerBtn.disabled = true;
      startCamLabel.textContent = '正在开启...';
    }

    try {
      const { fromCache } = await tracker.start(updateProgressUI);
      cacheStatusPill.textContent = '已本地缓存，可直接开启';
      cacheStatusPill.classList.add('cached');
      welcomeOverlay.classList.add('hidden');
      modelProgressWrap.classList.add('hidden');
      demoBar.classList.add('hidden');
      cameraHud.classList.remove('hidden');
      trackingModeTag.textContent = '运行中';
      trackingModeTag.classList.add('active');
      setBanner(
        'None',
        fromCache ? '伸出手试试：握拳聚拢，张手散开' : '已缓存，伸出手试试：握拳聚拢，张手散开'
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : '无法开启摄像头，请检查浏览器权限后重试。';
      cameraError.textContent = `${msg}（手机端需 HTTPS 访问，或先点下方预览）`;
      cameraError.classList.remove('hidden');
      modelProgressWrap.classList.add('hidden');
      if (triggerBtn) {
        triggerBtn.disabled = false;
        startCamLabel.textContent = '开启摄像头';
      }
    }
  };

  btnStartCam.addEventListener('click', () => {
    trackHit('start');
    void startCameraFlow(btnStartCam);
  });

  btnEnableCamFromDemo.addEventListener('click', () => {
    welcomeOverlay.classList.remove('hidden');
    void startCameraFlow(btnStartCam);
  });

  btnDemoMode.addEventListener('click', () => {
    trackHit('start');
    sound.unlock();
    welcomeOverlay.classList.add('hidden');
    demoBar.classList.remove('hidden');
    trackingModeTag.textContent = '预览中';
    const isMobile = window.innerWidth <= 820;
    setBanner('None', isMobile ? '单指旋转 · 双指缩放' : '拖拽旋转视角 · 滚轮缩放');
  });

  demoBar.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.unlock();
      const action = btn.dataset.action;
      if (action === 'gather') {
        lastTreeState = 'gathered';
        scene.setTreeGathered(true);
        sound.playGatherChime();
        setBanner('Closed_Fist');
      } else if (action === 'explode') {
        lastTreeState = 'exploded';
        scene.setTreeGathered(false);
        sound.playExplodeWhoosh();
        setBanner('Open_Palm');
      } else if (action === 'theme') {
        const nextTheme = scene.cycleTheme();
        syncThemePills(nextTheme);
        sound.playThemeSwitch();
        setBanner('Victory', `风格：${THEMES[nextTheme].name}`);
      } else if (action === 'celebrate') {
        scene.triggerCelebration();
        sound.playStarCelebrate();
        setBanner('Thumb_Up');
      }
    });
  });

  themePills.forEach((pill) => {
    pill.addEventListener('click', () => {
      sound.unlock();
      const themeId = pill.dataset.theme as ThemeId;
      applyTheme(themeId);
      setBanner('Victory', `风格：${THEMES[themeId].name}`);
    });
  });

  btnSound.addEventListener('click', () => {
    sound.enabled = !sound.enabled;
    soundIcon.innerHTML = sound.enabled ? ICONS.volumeOn(18) : ICONS.volumeOff(18);
    if (sound.enabled) sound.unlock();
  });

  btnGuideToggle.addEventListener('click', () => {
    gestureGuide.classList.toggle('hidden');
  });

  btnGuideClose.addEventListener('click', () => {
    gestureGuide.classList.add('hidden');
  });

  btnToggleCamView.addEventListener('click', () => {
    const collapsed = cameraViewport.classList.toggle('collapsed');
    camToggleIcon.innerHTML = collapsed ? ICONS.plus(14) : ICONS.minus(14);
  });

  btnCleanMode.addEventListener('click', () => {
    document.body.classList.add('clean-mode');
    btnExitClean.classList.remove('hidden');
  });

  btnExitClean.addEventListener('click', () => {
    document.body.classList.remove('clean-mode');
    btnExitClean.classList.add('hidden');
  });

  canvas.addEventListener('dblclick', () => {
    scene.resetView();
  });
}

bootstrap();
