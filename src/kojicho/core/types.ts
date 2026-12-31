export type AppScreen = 'boot' | 'menu' | 'loading' | 'game';

export type BootStage = 'video' | 'hold_logo' | 'credit' | 'fade_out' | 'done';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type LanguageCode = 'en' | 'ja';

export type TouchLayoutMode = 'auto' | 'always' | 'off';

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
  version: 1;
  chapterId: number;
  updatedAt: string;
}

export interface ChapterInfo {
  id: number;
  titleEn: string;
  titleJa: string;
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
