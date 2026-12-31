export type AppScreen = 'boot' | 'menu' | 'loading' | 'intro' | 'game' | 'viewer';

export type BootStage = 'video' | 'hold_logo' | 'credit' | 'fade_out' | 'done';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type LanguageCode = 'en' | 'ja';

export type TouchLayoutMode = 'auto' | 'always' | 'off';

export type NightId =
  | 'night_01'
  | 'night_02'
  | 'night_03'
  | 'night_04'
  | 'night_05'
  | 'repeat_01'
  | 'last_night';

export type EndingId = 'name' | 'escape' | 'tenant';

export interface GameSettings {
  graphics: GraphicsQuality;
  brightness: number; // 0.65 - 1.35
  masterVolume: number; // 0 - 1
  musicVolume: number; // 0 - 1
  sfxVolume: number; // 0 - 1
  muted: boolean;
  lookSensitivity: number; // 0.4 - 2.0
  invertY: boolean;
  touchMode: TouchLayoutMode;
  language: LanguageCode;
}

export interface SaveData {
  version: 2;
  nightId: NightId;
  taskIndex: number;
  completedTasks: string[];
  discoveredClues: string[];
  introSeen: boolean;
  updatedAt: string;
}

export interface NightMeta {
  id: NightId;
  cardEn: string;
  cardJa: string;
  locationEn: string;
  locationJa: string;
  hintEn: string;
  hintJa: string;
}

export interface PlayerHudState {
  prompt: string | null;
  crouched: boolean;
  sprinting: boolean;
  grounded: boolean;
  pointerLocked: boolean;
  debugVisible: boolean;
  fps: number;
  pos: [number, number, number];
  doorOpen: boolean;
  moveState: 'idle' | 'crouch' | 'walk' | 'sprint';
}
