export type MallPhase =
  | 'title'
  | 'prologue'
  | 'playing'
  | 'cctv_reveal'
  | 'paused'
  | 'caught'
  | 'escaped';

export type GraphicsPreset = 'ps1' | 'balanced' | 'crisp';
export type CameraMode = 'first' | 'third';

export interface MallSettings {
  graphicsPreset: GraphicsPreset;
  cameraMode: CameraMode;
  vhsOverlay: boolean;
  volume: number;
  muted: boolean;
}

export interface MallSaveData {
  settings: MallSettings;
  checkpointStage: number; // 0 = start, 1 = breaker restored, 2 = CCTV unlocked
  bestEscapeSeconds: number | null;
}

export interface StoryClue {
  id: string;
  tag: string;
  title: string;
  body: string;
  found: boolean;
}

export interface ClosingTasks {
  breakerRestored: boolean;
  receiptChecked: boolean;
  keyKonbini: boolean;
  keyArcade: boolean;
  keyPolice: boolean;
  keysCollected: number; // 0..3
  cctvWatched: boolean;
  shutterUnlocked: boolean;
  tasksCompleted: number; // 0..4 (Receipt, Breaker, 3 Keys/CCTV, Unlock Shutter)
}

export interface InteractionPrompt {
  id: string;
  label: string;
  sublabel?: string;
}

export interface MallSnapshot {
  phase: MallPhase;
  elapsedSeconds: number;
  tasks: ClosingTasks;
  objectiveText: string;
  prompt: InteractionPrompt | null;
  subtitle: string | null;
  subtitleTone: 'normal' | 'clue' | 'warn' | 'twist';
  prologueIndex: number;
  prologueTotal: number;
  prologueHeading: string;
  prologueText: string;
  isCrouching: boolean;
  isRunning: boolean;
  isHidden: boolean;
  flashlightOn: boolean;
  stamina: number;
  threat: number;
  stalkerChasing: boolean;
  scareActive: boolean;
  clues: StoryClue[];
  hasCheckpoint: boolean;
  bestEscapeSeconds: number | null;
  trueEndingUnlocked: boolean;
  endingText: string;
}

export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  ignoreWhenHidden?: boolean;
}

export interface LockerSpot {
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
