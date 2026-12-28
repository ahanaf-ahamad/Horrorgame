export type GamePhase = 'title' | 'intro' | 'playing' | 'paused' | 'caught' | 'escaped';
export type GraphicsPreset = 'ps1' | 'balanced' | 'crisp';
export type CameraMode = 'third' | 'first';

export interface GameSettings {
  graphicsPreset: GraphicsPreset;
  cameraMode: CameraMode;
  crtOverlay: boolean;
  volume: number; // 0..1
  muted: boolean;
}

export interface SaveData {
  settings: GameSettings;
  checkpointRituals: {
    waterDone: boolean;
    lanternsDone: boolean;
    prayerDone: boolean;
  };
  bestEscapeSeconds: number | null;
}

export interface ClueEntry {
  id: string;
  title: string;
  body: string;
  found: boolean;
}

export interface RitualProgress {
  waterDone: boolean;
  waterStep: number; // 0..4
  lanternsDone: boolean;
  hasMatches: boolean;
  lanternLitMask: {
    north: boolean;
    east: boolean;
    south: boolean;
    west: boolean;
  };
  lanternStep: number; // 0..4
  prayerDone: boolean;
  hasCoin: boolean;
  coinOffered: boolean;
  prayerStep: number; // 0..6 (bow, bow, clap, clap, ring, bow)
  sealsRemaining: number; // 3..0
}

export interface ActivePrompt {
  id: string;
  label: string;
  detail?: string;
}

export interface GameSnapshot {
  phase: GamePhase;
  elapsedSeconds: number;
  rituals: RitualProgress;
  objectiveText: string;
  prompt: ActivePrompt | null;
  subtitle: string | null;
  subtitleTone: 'normal' | 'clue' | 'warn' | 'sacred';
  introLine: string;
  introHeading: string;
  introIndex: number;
  introTotal: number;
  isCrouching: boolean;
  isRunning: boolean;
  isHidden: boolean;
  lanternOn: boolean;
  stamina: number; // 0..1
  stalkerThreat: number; // 0..1
  stalkerAlerted: boolean;
  scareActive: boolean;
  clues: ClueEntry[];
  hasCheckpoint: boolean;
  bestEscapeSeconds: number | null;
  caughtReason: string;
  waterActionsVisible: boolean;
  prayerActionsVisible: boolean;
}

export interface AABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
  ignoreWhenHidden?: boolean;
}

export interface HidingSpot {
  id: string;
  name: string;
  insideX: number;
  insideZ: number;
  exitX: number;
  exitZ: number;
  facingYaw: number;
  doorX: number;
  doorZ: number;
}
