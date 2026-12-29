export type GamePhase =
  | 'menu'
  | 'loading'
  | 'prologue'
  | 'playing'
  | 'paused'
  | 'ending';

export type GraphicsQuality = 'low' | 'medium' | 'high';
export type TouchMode = 'auto' | 'on' | 'off';

export interface KurotakiSettings {
  volume: number;
  muted: boolean;
  sensitivity: number;
  graphics: GraphicsQuality;
  touchMode: TouchMode;
  brightness: number; // 0.85..1.35
}

export interface SaveData {
  act: 1 | 2 | 3;
  flags: Record<string, boolean>;
  playerX: number;
  playerZ: number;
  yaw: number;
  mannequinStage: number;
  powerOn: boolean;
  playtime: number;
  savedAt: string;
}

export type CctvCamId = 'CAM01' | 'CAM02' | 'CAM03' | 'CAM04' | 'CAM05';

export interface InteractableItem {
  id: string;
  label: string;
  sublabel?: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  enabled: () => boolean;
}

export interface DocumentData {
  id: string;
  kicker: string;
  title: string;
  stamp?: string;
  body: string[];
  audioHint?: string;
}

export interface ChoiceOption {
  id: 'A' | 'B';
  label: string;
  sublabel: string;
}

export interface ChoiceData {
  title: string;
  prompt: string;
  options: ChoiceOption[];
}

export interface KurotakiSnapshot {
  phase: GamePhase;
  loadingProgress: number;
  prologueIndex: number;
  prologueChars: number;
  prologueLine: string;
  prologueTotal: number;
  act: 1 | 2 | 3;
  clockText: string;
  locationName: string;
  objective: string;
  flashlightOn: boolean;
  powerOn: boolean;
  isSprinting: boolean;
  tension: number; // 0..1 proximity/dread intensity
  prompt: { id: string; label: string; sublabel?: string } | null;
  subtitle: string | null;
  subtitleSpeaker: string | null;
  cctvOpen: boolean;
  activeCam: CctvCamId;
  cam05Unlocked: boolean;
  anomalySeen: boolean;
  document: DocumentData | null;
  choice: ChoiceData | null;
  endingId: 'A' | 'B' | null;
  endingLine: string;
  endingTitle: string;
  endingStep: number;
  endingTotal: number;
  toast: string | null;
  hasSave: boolean;
  playtime: number;
  flags: Record<string, boolean>;
}
