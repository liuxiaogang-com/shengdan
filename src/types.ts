export type ThemeId = 'classic' | 'frost' | 'champagne';

export type RecognizedGesture =
  | 'Closed_Fist'
  | 'Open_Palm'
  | 'Pointing_Up'
  | 'Victory'
  | 'Thumb_Up'
  | 'None';

export type ActiveUIAction = RecognizedGesture | 'TwoHandsZoom';

export interface ThemePalette {
  id: ThemeId;
  styleIndex: number;  // 0 = classic, 1 = frost crystal, 2 = champagne rising bokeh
  name: string;
  primary: string;     // Pine / main particles
  secondary: string;   // Secondary shimmer / highlights
  accent: string;      // Ornaments
  ribbon: string;      // Spiral garland
  star: string;        // Star topper glow
  auroraA: string;     // Aurora primary curtain
  auroraB: string;     // Aurora secondary curtain
  fog: string;         // Background fog tint
  confettiColors: string[];
}

export const THEMES: Record<ThemeId, ThemePalette> = {
  classic: {
    id: 'classic',
    styleIndex: 0,
    name: '经典红金',
    primary: '#16a34a',
    secondary: '#fde047',
    accent: '#ef4444',
    ribbon: '#fbbf24',
    star: '#fef08a',
    auroraA: '#10b981',
    auroraB: '#ef4444',
    fog: '#040914',
    confettiColors: ['#ef4444', '#fbbf24', '#22c55e', '#ffffff'],
  },
  frost: {
    id: 'frost',
    styleIndex: 1,
    name: '冰雪极光',
    primary: '#38bdf8',
    secondary: '#e0f2fe',
    accent: '#818cf8',
    ribbon: '#a5f3fc',
    star: '#f0f9ff',
    auroraA: '#06b6d4',
    auroraB: '#6366f1',
    fog: '#030816',
    confettiColors: ['#38bdf8', '#a5f3fc', '#818cf8', '#ffffff'],
  },
  champagne: {
    id: 'champagne',
    styleIndex: 2,
    name: '香槟星辰',
    primary: '#f59e0b',
    secondary: '#fef3c7',
    accent: '#fb7185',
    ribbon: '#fda4af',
    star: '#fffbeb',
    auroraA: '#f59e0b',
    auroraB: '#ec4899',
    fog: '#0d0614',
    confettiColors: ['#fbbf24', '#fb7185', '#fef3c7', '#f472b6'],
  },
};

export interface HandTrackingFrame {
  gesture: RecognizedGesture;
  confidence: number;
  handCount: number;
  /** Normalized mirrored index tip in [0, 1] for x, y when Pointing_Up */
  wandPoint: { x: number; y: number } | null;
  /** Normalized palm center X, Y in [0, 1] (mirrored X) for 3D orbital camera rotation */
  palmPoint: { x: number; y: number } | null;
  /** Smoothed rigid palm size in [0, 1] (large = very close to camera, small = far away) */
  handDistanceSize: number | null;
  /** Relative scale factor when two hands are pinching/spreading (1.0 = neutral) */
  twoHandZoomRatio: number | null;
  /** Two-hand tilt angle in radians for holographic tilt */
  twoHandTilt: number | null;
  /** Whether two-hand control is actively engaged */
  twoHandsActive: boolean;
}
