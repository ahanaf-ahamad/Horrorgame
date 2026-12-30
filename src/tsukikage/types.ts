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
  | 'basement'
  | 'forest'
  | 'kurokawa_f1'
  | 'kurokawa_f2';

export type StoryStage =
  | 'ch01_morning'
  | 'ch02_college'
  | 'ch03_club'
  | 'ch04_konbini'
  | 'ch05_home'
  | 'ch06_second_day'
  | 'ch07_basement'
  | 'ch08_forest'
  | 'ch09_house'
  | 'ch10_upstairs'
  | 'ch11_escape'
  | 'ending';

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

export interface DialogueChoice {
  id: string;
  label: string;
}

export interface DialogueLine {
  speaker: string;
  text: string;
  choices?: DialogueChoice[];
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
  // Ch 1 Morning
  checkedMirror?: boolean;
  packedBag?: boolean;
  ateBreakfast?: boolean;
  talkedNeighbour?: boolean;
  readPoster?: boolean;
  // Ch 2 College
  talkedCollege?: boolean;
  readClippings?: boolean;
  // Ch 3 Club night
  talkedClub?: boolean;
  // Ch 4 Aoba Mart
  gotDrink?: boolean;
  gotMeal?: boolean;
  checkedOut?: boolean;
  // Ch 5 Home
  heardRumor?: boolean;
  sawSilhouette?: boolean;
  storedGroceries?: boolean;
  microwaveStarted?: boolean;
  microwaveReady?: boolean;
  ateDinner?: boolean;
  clothesCount?: number;
  readDoorNote?: boolean;
  answeredDoor?: boolean;
  resolvedDoorKnock?: boolean;
  lightsOff?: boolean;
  doorLocked?: boolean;
  // Ch 6 Second day
  d2Packed?: boolean;
  d2CheckedPhone?: boolean;
  talkedSecondDay?: boolean;
  checkedPhoto?: boolean;
  // Ch 7 Old Wing & basement
  talkedGate?: boolean;
  gotBackpack?: boolean;
  gotTorches?: boolean;
  sawBasementShadow?: boolean;
  talkedKenjiOutside?: boolean;
  // Ch 8 Forest road
  forestHalfBeatDone?: boolean;
  // Ch 9 Kurokawa house
  photoPuzzleStep?: number;
  photoSolved?: boolean;
  foundMusicKey?: boolean;
  musicBoxSolved?: boolean;
  breakerStep?: number;
  breakerSolved?: boolean;
  foundTruth?: boolean;
  // Ch 10 Second floor
  inspectedAoiLeft?: boolean;
  inspectedAoiRight?: boolean;
  savedRealAoi?: boolean;
  burnedTablet?: boolean;
  // Ch 11 Escape
  escapedF2?: boolean;
  escapedF1?: boolean;
  // Ambient audio cues & door toggles
  heardStreetCue?: boolean;
  heardAptCreak?: boolean;
  heardBasementCue?: boolean;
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
  endingTitle: string;
  materialDebugOpen: boolean;
  materialChannel: 'pbr' | 'albedo' | 'normal' | 'roughness' | 'ao';
  usesWebglPostFx: boolean;
  cutsceneActive: boolean;
  cutsceneSubtitle: { speaker: string; text: string } | null;
  fadeSeq: number;
  perfStats: PerfStats;
  devColliderDebug?: boolean;
}

export interface InteractableDef {
  id: string;
  label: string;
  position: [number, number, number];
  radius: number;
  enabled: () => boolean;
  onInteract: () => void;
}
