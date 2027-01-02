export type GraphicsMode = 'smooth' | 'balanced' | 'ultra' | 'ultra_extreme';

export type FpsMode = 'battery' | 'medium' | 'high' | 'ultra' | 'extreme' | 'extreme_plus' | 'ultra_120';

export type ColorMode = 'classic' | 'colorful' | 'realistic' | 'soft' | 'movie';

export type DriveControlMode = 'buttons' | 'joystick';

export type HeadlightMode = 'auto' | 'low' | 'high' | 'off';

export interface ButtonLayoutItem {
  dx: number;
  dy: number;
  scale: number;
  opacity: number;
}

export type CustomizableBtnId =
  | 'joy'
  | 'danda'
  | 'punch'
  | 'kick'
  | 'block'
  | 'ride'
  | 'horn'
  | 'jump'
  | 'action'
  | 'drive_steer'
  | 'drive_pedals';

export interface GameSettings {
  graphicsMode: GraphicsMode;
  fpsMode: FpsMode;
  colorMode: ColorMode;
  driveMode: DriveControlMode;
  steerSensitivity: number;
  cameraSensitivity: number;
  headlightMode: HeadlightMode;
  buttonLayout: Partial<Record<CustomizableBtnId, ButtonLayoutItem>>;
}

export const DEFAULT_SETTINGS: GameSettings = {
  graphicsMode: 'ultra',
  fpsMode: 'ultra',
  colorMode: 'realistic',
  driveMode: 'buttons',
  steerSensitivity: 1.0,
  cameraSensitivity: 1.0,
  headlightMode: 'auto',
  buttonLayout: {},
};

export const GRAPHICS_PRESETS: Record<
  GraphicsMode,
  {
    label: string;
    desc: string;
    pixelRatioCap: number;
    shadows: boolean;
    shadowSize: number;
    shadowRange: number;
    rainCount: number;
    heroRigs: number;
    exposureBoost: number;
    bumpBoost: number;
    farClip: number;
  }
> = {
  smooth: {
    label: 'Smooth',
    desc: 'Fastest battery & smooth FPS',
    pixelRatioCap: 0.9,
    shadows: false,
    shadowSize: 512,
    shadowRange: 44,
    rainCount: 280,
    heroRigs: 2,
    exposureBoost: 0.96,
    bumpBoost: 0.5,
    farClip: 320,
  },
  balanced: {
    label: 'Balanced',
    desc: 'Good shadows & village clarity',
    pixelRatioCap: 1.25,
    shadows: true,
    shadowSize: 1024,
    shadowRange: 56,
    rainCount: 540,
    heroRigs: 4,
    exposureBoost: 1.02,
    bumpBoost: 0.85,
    farClip: 420,
  },
  ultra: {
    label: 'Ultra',
    desc: 'Sharp textures, full lighting & FX',
    pixelRatioCap: 1.75,
    shadows: true,
    shadowSize: 2048,
    shadowRange: 64,
    rainCount: 900,
    heroRigs: 6,
    exposureBoost: 1.08,
    bumpBoost: 1.0,
    farClip: 540,
  },
  ultra_extreme: {
    label: 'Ultra Extreme',
    desc: 'Max sharpness, crisp shadows & glow',
    pixelRatioCap: 2.25,
    shadows: true,
    shadowSize: 2048,
    shadowRange: 52,
    rainCount: 900,
    heroRigs: 6,
    exposureBoost: 1.15,
    bumpBoost: 1.25,
    farClip: 680,
  },
};

export const FPS_PRESETS: Record<FpsMode, { label: string; cap: number }> = {
  battery: { label: 'Battery Saving (24)', cap: 24 },
  medium: { label: 'Medium (30)', cap: 30 },
  high: { label: 'High (45)', cap: 45 },
  ultra: { label: 'Ultra (60)', cap: 60 },
  extreme: { label: 'Extreme (90)', cap: 90 },
  extreme_plus: { label: 'Extreme Plus (105)', cap: 105 },
  ultra_120: { label: 'Ultra Extreme (120)', cap: 120 },
};

export const COLOR_PRESETS: Record<ColorMode, { label: string; cssFilter: string; exposure: number; desc: string }> = {
  classic: {
    label: 'Classic',
    cssFilter: 'saturate(1.06) contrast(1.04) brightness(1.0)',
    exposure: 1.0,
    desc: 'Natural warm daylight',
  },
  colorful: {
    label: 'Colorful',
    cssFilter: 'saturate(1.38) contrast(1.1) brightness(1.04)',
    exposure: 1.06,
    desc: 'Rich festival vibrance',
  },
  realistic: {
    label: 'Realistic',
    cssFilter: 'saturate(1.14) contrast(1.14) brightness(0.98) sepia(0.06)',
    exposure: 1.04,
    desc: 'Crisp lifelike Bihar tones',
  },
  soft: {
    label: 'Soft',
    cssFilter: 'saturate(0.86) contrast(0.94) brightness(1.06) sepia(0.08)',
    exposure: 1.08,
    desc: 'Gentle morning pastel',
  },
  movie: {
    label: 'Movie',
    cssFilter: 'saturate(0.94) contrast(1.22) brightness(0.94) sepia(0.14) hue-rotate(-3deg)',
    exposure: 0.96,
    desc: 'Cinematic golden contrast',
  },
};

export const BUTTON_LABELS: Record<CustomizableBtnId, string> = {
  joy: 'Joystick',
  danda: 'Danda',
  punch: 'Mukka',
  kick: 'Laat',
  block: 'Bachao',
  ride: 'Ride',
  horn: 'Horn',
  jump: 'Jump',
  action: 'Action',
  drive_steer: 'Steer L/R',
  drive_pedals: 'Gas/Brake/Boost',
};
