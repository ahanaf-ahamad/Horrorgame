export type GamePhase =
  | 'menu'
  | 'loading'
  | 'prologue'
  | 'playing'
  | 'transition'
  | 'paused'
  | 'chapter_end';

export type SceneId =
  | 'apartment'
  | 'street'
  | 'classroom'
  | 'konbini'
  | 'oldwing'
  | 'basement';

export type StoryStage =
  | 'd1_morning'
  | 'd1_walk_school'
  | 'n1_club'
  | 'n1_walk_store'
  | 'n1_konbini'
  | 'n1_walk_home'
  | 'n1_apartment'
  | 'd2_morning'
  | 'd2_oldwing'
  | 'd2_basement'
  | 'd2_complete';

export type TimeMood = 'day' | 'dusk' | 'night' | 'basement';

export type QualityMode = 'low' | 'medium' | 'high';

export type TouchMode = 'auto' | 'on' | 'off';

export interface PerfStats {
  fps: number;
  calls: number;
  triangles: number;
  lights: number;
  shadowLights: number;
}

export interface GameSettings {
  sensitivity: number;
  volume: number;
  muted: boolean;
  brightness: number;
  quality: QualityMode;
  touchMode: TouchMode;
  fov: number;
  headBob: boolean;
  scaleDebug: boolean;
  ps1Mode: boolean;
}

export interface DialogueLine {
  speaker: string;
  text: string;
}

export interface TaskItem {
  id: string;
  label: string;
  done: boolean;
}

export interface NoteDocument {
  id: string;
  title: string;
  subtitle: string;
  body: string[];
  stamp?: string;
}

export interface StoryFlags {
  // Day 1 Morning
  packedBag?: boolean;
  ateBreakfast?: boolean;
  // Night 1 Club
  talkedClub?: boolean;
  // Konbini
  gotMilk?: boolean;
  gotBread?: boolean;
  gotRice?: boolean;
  gotFrozen?: boolean;
  checkedOut?: boolean;
  // Walk home beats
  heardRumor?: boolean;
  sawSilhouette?: boolean;
  // Night 1 Apartment
  storedGroceries?: boolean;
  microwaveStarted?: boolean;
  microwaveReady?: boolean;
  ateDinner?: boolean;
  clothesCount?: number;
  readDoorNote?: boolean;
  lightsOff?: boolean;
  doorLocked?: boolean;
  // Day 2 Morning
  d2Packed?: boolean;
  d2CheckedPhone?: boolean;
  // Day 2 Old Wing & Basement
  talkedGate?: boolean;
  gotBackpack?: boolean;
  gotTorches?: boolean;
  sawBasementShadow?: boolean;
  // Slow-burn horror audio/event cues
  heardStreetCue?: boolean;
  heardAptCreak?: boolean;
  heardBasementCue?: boolean;
  // Optional toggles
  fridgeOpen?: boolean;
}

export interface SaveSlotSummary {
  index: number;
  empty: boolean;
  stageLabel: string;
  locationLabel: string;
  clockText: string;
  updatedAt: string;
}

export interface SaveData {
  stage: StoryStage;
  scene: SceneId;
  mood: TimeMood;
  flags: StoryFlags;
  playerPos: [number, number, number];
  playerYaw: number;
  playerPitch: number;
  clockText: string;
  flashlightOn: boolean;
  playtimeSeconds: number;
  savedAt: string;
}

export interface GameSnapshot {
  phase: GamePhase;
  stage: StoryStage;
  scene: SceneId;
  sceneLabel: string;
  chapterLabel: string;
  clockText: string;
  mood: TimeMood;
  loadingProgress: number;
  loadingHint: string;
  prologueLine: string;
  prologueChars: number;
  prologueIndex: number;
  prologueTotal: number;
  transitionTitle: string;
  transitionLines: string[];
  transitionIndex: number;
  transitionChars: number;
  transitionReady: boolean;
  tasks: TaskItem[];
  objective: string;
  prompt: { key: string; label: string; id: string } | null;
  subtitle: { speaker: string; text: string } | null;
  dialogueQueue: DialogueLine[];
  dialogueIndex: number;
  activeNote: NoteDocument | null;
  flashlightOn: boolean;
  hasFlashlight: boolean;
  isSprinting: boolean;
  noticeText: string | null;
  hasAnySave: boolean;
  slots: SaveSlotSummary[];
  playtimeSeconds: number;
  microwaveTimer: number;
  pointerLocked: boolean;
  isEndingScreen: boolean;
  endingLines: string[];
  endingIndex: number;
  materialDebugOpen: boolean;
  materialChannel: 'pbr' | 'albedo' | 'normal' | 'roughness' | 'ao';
  usesWebglPostFx: boolean;
  cutsceneActive: boolean;
  cutsceneSubtitle: { speaker: string; text: string } | null;
  fadeSeq: number;
  perfStats: PerfStats;
}

export interface InteractableDef {
  id: string;
  label: string;
  position: [number, number, number];
  radius: number;
  enabled: () => boolean;
  onInteract: () => void;
}
