export type KietaPhase =
  | 'menu'
  | 'loading'
  | 'prologue'
  | 'driving'
  | 'playing'
  | 'paused'
  | 'ending'
  | 'exited';

export type LocationId =
  | 'police'
  | 'masaru'
  | 'station'
  | 'apartment'
  | 'platform_final';

export type GraphicsTier = 'low' | 'medium' | 'high';
export type DisplayMode = 'fullscreen' | 'windowed';
export type TouchMode = 'auto' | 'on' | 'off';

export interface KietaSettings {
  graphics: GraphicsTier;
  resolutionScale: number; // 0.5 .. 1.0
  displayMode: DisplayMode;
  masterVolume: number; // 0..1
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  muted: boolean;
  mouseSensitivity: number; // 0.4..2.0
  cameraSensitivity: number; // 0.4..2.0
  subtitlesEnabled: boolean;
  language: 'en';
  touchMode: TouchMode;
}

export interface SaveSlot {
  slot: number; // 0..2
  empty: boolean;
  chapter: number; // 1..8
  chapterTitle: string;
  location: LocationId;
  locationLabel: string;
  playtimeSeconds: number;
  savedAtIso: string;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  evidenceIds: string[];
  flags: Record<string, boolean>;
  progressPct: number;
}

export interface EvidenceItem {
  id: string;
  code: string;
  title: string;
  category: 'document' | 'photo' | 'recording' | 'object' | 'record';
  chapter: number;
  locationLabel: string;
  summary: string;
  fullText: string[];
  dateLabel?: string;
}

export interface DialogueLine {
  speaker: string;
  text: string;
}

export interface ActiveDocument {
  id: string;
  code: string;
  title: string;
  dateLabel?: string;
  lines: string[];
  style: 'file' | 'diary' | 'newspaper' | 'photo' | 'register' | 'cctv' | 'cassette';
}

export interface ActiveChoice {
  title: string;
  subtitle: string;
  options: Array<{ id: string; label: string; description: string }>;
}

export interface InteractionPrompt {
  id: string;
  verb: 'EXAMINE' | 'OPEN' | 'COLLECT EVIDENCE' | 'PLAY RECORDING' | 'SPEAK' | 'ENTER' | 'DRIVE';
  label: string;
}

export interface KietaSnapshot {
  phase: KietaPhase;
  loadingProgress: number; // 0..1
  loadingQuote: string;
  prologueLine: string;
  prologueVisibleChars: number;
  prologueLineIndex: number;
  prologueTotalLines: number;
  prologueDone: boolean;
  chapter: number;
  chapterTitle: string;
  location: LocationId;
  locationLabel: string;
  objective: string;
  playtimeSeconds: number;
  driveProgress: number; // 0..1
  driveSpeedKmh: number;
  clockText: string;
  flashlightOn: boolean;
  isRunning: boolean;
  prompt: InteractionPrompt | null;
  subtitle: string | null;
  dialogueQueue: DialogueLine[];
  dialogueIndex: number;
  activeDocument: ActiveDocument | null;
  activeChoice: ActiveChoice | null;
  evidenceIds: string[];
  flags: Record<string, boolean>;
  endingId: 'A' | 'B' | null;
  endingStep: number;
  endingText: string;
  endingTitle: string;
  statusToast: string | null;
  hasAnySave: boolean;
  slots: SaveSlot[];
  anomaliesCount: number;
}

export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface InteractableDef {
  id: string;
  location: LocationId;
  x: number;
  y: number;
  z: number;
  radius: number;
  verb: InteractionPrompt['verb'];
  label: string;
  visible?: (flags: Record<string, boolean>, chapter: number) => boolean;
  onInteract: () => void;
}
