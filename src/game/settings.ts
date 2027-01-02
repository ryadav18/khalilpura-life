export type GraphicsMode = 'smooth' | 'balanced' | 'ultra' | 'ultra_extreme';

export type FpsMode = 'battery' | 'medium' | 'high' | 'ultra' | 'extreme' | 'extreme_plus' | 'ultra_120' | 'ultra_144';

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
  // Top-Left HUD widgets (each individually draggable & resizable!)
  | 'profile'
  | 'stats'
  | 'heal'
  | 'area'
  | 'mission'
  // Top-Center HUD widgets
  | 'clock'
  | 'speedo'
  | 'distress'
  | 'boss_bar'
  | 'waypoint'
  // Top-Right HUD widgets
  | 'btn_speech'
  | 'btn_mute'
  | 'btn_settings'
  | 'btn_life'
  | 'btn_pause'
  | 'minimap'
  | 'fps_tag'
  // Bottom-Left Joystick
  | 'joy'
  // Bottom-Right On-Foot controls (every button individual!)
  | 'danda'
  | 'punch'
  | 'kick'
  | 'block'
  | 'crouch'
  | 'prone'
  | 'sprint_lock'
  | 'ride'
  | 'horn'
  | 'jump'
  | 'action'
  // Driving Controls (every button individual!)
  | 'drv_left'
  | 'drv_right'
  | 'drv_light'
  | 'drv_horn'
  | 'drv_garage'
  | 'drv_exit'
  | 'drv_boost'
  | 'drv_brake'
  | 'drv_gas';

export type ShadowQuality = 'off' | 'low' | 'medium' | 'high';
export type EffectsQuality = 'low' | 'medium' | 'high';
export type SeasonSetting = 'auto' | 'vasant' | 'garmi' | 'barsat' | 'sardi';

export interface GameSettings {
  graphicsMode: GraphicsMode;
  fpsMode: FpsMode;
  colorMode: ColorMode;
  driveMode: DriveControlMode;
  steerSensitivity: number;
  cameraSensitivity: number;
  joySensitivity: number; // 0.5..1.6 joystick speed controller
  camDistance: number;    // 2.8..9.0 TPP camera distance
  headlightMode: HeadlightMode;
  shadowQuality: ShadowQuality;
  effectsQuality: EffectsQuality;
  musicVolume: number; // 0..1
  ambienceVolume: number; // 0..1
  sfxVolume: number; // 0..1
  season: SeasonSetting;
  buttonLayout: Partial<Record<CustomizableBtnId, ButtonLayoutItem>>;
}

export const DEFAULT_SETTINGS: GameSettings = {
  graphicsMode: 'ultra',
  fpsMode: 'ultra_144',
  colorMode: 'realistic',
  driveMode: 'buttons',
  steerSensitivity: 1.0,
  cameraSensitivity: 1.0,
  joySensitivity: 1.0,
  camDistance: 4.6,
  headlightMode: 'auto',
  shadowQuality: 'medium',
  effectsQuality: 'high',
  musicVolume: 0.35,
  ambienceVolume: 0.75,
  sfxVolume: 0.85,
  season: 'auto',
  buttonLayout: {},
};

/**
 * Automatically picks high-FPS, crisp-graphics defaults for Android devices
 * without starving flagship 90/120/144Hz phones (never overrides saved prefs!).
 */
export function detectRecommendedSettings(): Partial<GameSettings> {
  if (typeof navigator === 'undefined') return {};
  const ua = navigator.userAgent || '';
  const isAndroid = /Android/i.test(ua);
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const cores = navigator.hardwareConcurrency || 4;
  if (isAndroid) {
    if (mem && mem <= 3 && cores <= 4) {
      return {
        graphicsMode: 'smooth',
        fpsMode: 'ultra',
        shadowQuality: 'off',
        effectsQuality: 'low',
      };
    }
    if ((mem && mem <= 5) || cores <= 6) {
      return {
        graphicsMode: 'balanced',
        fpsMode: 'extreme',
        shadowQuality: 'low',
        effectsQuality: 'medium',
      };
    }
    // Modern 6GB+/8-core Android phones (including 120Hz/144Hz gaming devices!)
    return {
      graphicsMode: 'ultra',
      fpsMode: 'ultra_144',
      shadowQuality: 'medium',
      effectsQuality: 'high',
    };
  }
  return {};
}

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
    label: 'Low (Smooth)',
    desc: 'Fastest battery & locked 60+ FPS',
    pixelRatioCap: 1.0,
    shadows: false,
    shadowSize: 512,
    shadowRange: 38,
    rainCount: 280,
    heroRigs: 2,
    exposureBoost: 1.0,
    bumpBoost: 0.6,
    farClip: 185,
  },
  balanced: {
    label: 'Medium (Balanced)',
    desc: 'Crisp shadows & smooth 60 FPS',
    pixelRatioCap: 1.05,
    shadows: true,
    shadowSize: 512,
    shadowRange: 42,
    rainCount: 440,
    heroRigs: 4,
    exposureBoost: 1.04,
    bumpBoost: 0.85,
    farClip: 235,
  },
  ultra: {
    label: 'High (Ultra)',
    desc: 'Lush PBR village, sharp shadows & 60 FPS',
    pixelRatioCap: 1.2,
    shadows: true,
    shadowSize: 1024,
    shadowRange: 48,
    rainCount: 680,
    heroRigs: 5,
    exposureBoost: 1.08,
    bumpBoost: 1.05,
    farClip: 290,
  },
  ultra_extreme: {
    label: 'Ultra Extreme',
    desc: 'Bloom, planar water mirror & max detail',
    pixelRatioCap: 1.25,
    shadows: true,
    shadowSize: 1024,
    shadowRange: 54,
    rainCount: 800,
    heroRigs: 6,
    exposureBoost: 1.12,
    bumpBoost: 1.25,
    farClip: 350,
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
  ultra_144: { label: 'Max Smooth (144)', cap: 144 },
};

// Zero-cost GPU color grading (replaces laggy CSS canvas filter on Android WebView!)
export const COLOR_PRESETS: Record<
  ColorMode,
  {
    label: string;
    exposure: number;
    sunTint: string;
    hemiBoost: number;
    fogTint: number; // subtle saturation/mood shift
    desc: string;
  }
> = {
  classic: {
    label: 'Classic',
    exposure: 1.02,
    sunTint: '#fff3d6',
    hemiBoost: 1.0,
    fogTint: 0x000000,
    desc: 'Natural warm daylight',
  },
  colorful: {
    label: 'Colorful',
    exposure: 1.08,
    sunTint: '#ffe8b0',
    hemiBoost: 1.12,
    fogTint: 0x10180a,
    desc: 'Rich festival vibrance',
  },
  realistic: {
    label: 'Realistic',
    exposure: 1.05,
    sunTint: '#fff0cc',
    hemiBoost: 1.04,
    fogTint: 0x080a08,
    desc: 'Crisp lifelike Bihar tones',
  },
  soft: {
    label: 'Soft',
    exposure: 1.1,
    sunTint: '#ffefd9',
    hemiBoost: 1.14,
    fogTint: 0x141210,
    desc: 'Gentle morning pastel',
  },
  movie: {
    label: 'Movie',
    exposure: 0.96,
    sunTint: '#ffd399',
    hemiBoost: 0.9,
    fogTint: 0x100802,
    desc: 'Cinematic golden contrast',
  },
};

export const BUTTON_LABELS: Record<CustomizableBtnId, string> = {
  profile: 'Profile / Level / ₹',
  stats: 'Health & Needs Bars',
  heal: 'Heal Pill',
  area: 'Area Tag',
  mission: 'Mission Pill',
  clock: 'Clock & Weather',
  speedo: 'Speed / Fuel Meter',
  distress: 'Rescue Alert',
  boss_bar: 'Enemy HP Bar',
  waypoint: 'Waypoint Pill',
  btn_speech: 'Voice Button',
  btn_mute: 'Mute Button',
  btn_settings: 'Settings Gear',
  btn_life: 'Life Profile Icon',
  btn_pause: 'Pause Button',
  minimap: 'Minimap',
  fps_tag: 'FPS Badge',
  joy: 'Joystick',
  danda: 'Danda',
  punch: 'Mukka',
  kick: 'Laat',
  block: 'Bachao',
  crouch: 'Crouch',
  prone: 'Prone',
  sprint_lock: 'Sprint Lock',
  ride: 'Ride / Exit',
  horn: 'Horn / Bell',
  jump: 'Jump',
  action: 'Action',
  drv_left: 'Drive Left',
  drv_right: 'Drive Right',
  drv_light: 'Drive Headlight',
  drv_horn: 'Drive Horn',
  drv_garage: 'Drive Garage',
  drv_exit: 'Drive Exit',
  drv_boost: 'Drive Boost',
  drv_brake: 'Drive Brake',
  drv_gas: 'Drive Race/Gas',
};
