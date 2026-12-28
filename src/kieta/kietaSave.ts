import { CHAPTER_TITLES, LOCATION_LABELS } from './kietaData';
import type { KietaSettings, LocationId, SaveSlot } from './kietaTypes';

const SETTINGS_KEY = 'kieta_kiroku_settings_v1';
const SLOTS_KEY = 'kieta_kiroku_slots_v1';

export const DEFAULT_KIETA_SETTINGS: KietaSettings = {
  graphics: 'high',
  resolutionScale: 0.85,
  displayMode: 'fullscreen',
  masterVolume: 0.82,
  musicVolume: 0.55,
  sfxVolume: 0.85,
  muted: false,
  mouseSensitivity: 1.0,
  cameraSensitivity: 1.0,
  subtitlesEnabled: true,
  language: 'en',
  touchMode: 'auto',
};

function makeEmptySlot(slot: number): SaveSlot {
  return {
    slot,
    empty: true,
    chapter: 1,
    chapterTitle: CHAPTER_TITLES[1],
    location: 'police',
    locationLabel: LOCATION_LABELS.police,
    playtimeSeconds: 0,
    savedAtIso: '',
    playerX: 0,
    playerZ: 0,
    playerYaw: 0,
    evidenceIds: [],
    flags: {},
    progressPct: 0,
  };
}

export function loadKietaSettings(): KietaSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_KIETA_SETTINGS };
    const p = JSON.parse(raw) as Partial<KietaSettings>;
    return {
      graphics: p.graphics === 'low' || p.graphics === 'medium' || p.graphics === 'high' ? p.graphics : DEFAULT_KIETA_SETTINGS.graphics,
      resolutionScale: typeof p.resolutionScale === 'number' ? Math.max(0.5, Math.min(1, p.resolutionScale)) : DEFAULT_KIETA_SETTINGS.resolutionScale,
      displayMode: p.displayMode === 'windowed' || p.displayMode === 'fullscreen' ? p.displayMode : DEFAULT_KIETA_SETTINGS.displayMode,
      masterVolume: typeof p.masterVolume === 'number' ? Math.max(0, Math.min(1, p.masterVolume)) : DEFAULT_KIETA_SETTINGS.masterVolume,
      musicVolume: typeof p.musicVolume === 'number' ? Math.max(0, Math.min(1, p.musicVolume)) : DEFAULT_KIETA_SETTINGS.musicVolume,
      sfxVolume: typeof p.sfxVolume === 'number' ? Math.max(0, Math.min(1, p.sfxVolume)) : DEFAULT_KIETA_SETTINGS.sfxVolume,
      muted: typeof p.muted === 'boolean' ? p.muted : false,
      mouseSensitivity: typeof p.mouseSensitivity === 'number' ? Math.max(0.4, Math.min(2, p.mouseSensitivity)) : 1.0,
      cameraSensitivity: typeof p.cameraSensitivity === 'number' ? Math.max(0.4, Math.min(2, p.cameraSensitivity)) : 1.0,
      subtitlesEnabled: typeof p.subtitlesEnabled === 'boolean' ? p.subtitlesEnabled : true,
      language: 'en',
      touchMode: p.touchMode === 'on' || p.touchMode === 'off' || p.touchMode === 'auto' ? p.touchMode : 'auto',
    };
  } catch {
    return { ...DEFAULT_KIETA_SETTINGS };
  }
}

export function saveKietaSettings(settings: KietaSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore restricted WebView storage errors
  }
}

export function loadSaveSlots(): SaveSlot[] {
  try {
    const raw = window.localStorage.getItem(SLOTS_KEY);
    if (!raw) return [makeEmptySlot(0), makeEmptySlot(1), makeEmptySlot(2)];
    const parsed = JSON.parse(raw) as SaveSlot[];
    return [0, 1, 2].map((i) => {
      const found = parsed.find((s) => s.slot === i);
      return found ? found : makeEmptySlot(i);
    });
  } catch {
    return [makeEmptySlot(0), makeEmptySlot(1), makeEmptySlot(2)];
  }
}

export function writeSaveSlot(
  slot: number,
  data: {
    chapter: number;
    location: LocationId;
    playtimeSeconds: number;
    playerX: number;
    playerZ: number;
    playerYaw: number;
    evidenceIds: string[];
    flags: Record<string, boolean>;
  }
): SaveSlot[] {
  const slots = loadSaveSlots();
  const clamped = Math.max(0, Math.min(2, slot));
  const progressPct = Math.min(100, Math.round((data.chapter / 8) * 100));
  slots[clamped] = {
    slot: clamped,
    empty: false,
    chapter: data.chapter,
    chapterTitle: CHAPTER_TITLES[data.chapter] ?? CHAPTER_TITLES[1],
    location: data.location,
    locationLabel: LOCATION_LABELS[data.location] ?? LOCATION_LABELS.police,
    playtimeSeconds: Math.round(data.playtimeSeconds),
    savedAtIso: new Date().toISOString(),
    playerX: data.playerX,
    playerZ: data.playerZ,
    playerYaw: data.playerYaw,
    evidenceIds: [...data.evidenceIds],
    flags: { ...data.flags },
    progressPct,
  };
  try {
    window.localStorage.setItem(SLOTS_KEY, JSON.stringify(slots));
  } catch {
    // Ignore storage error
  }
  return slots;
}

export function getLatestSaveSlot(): SaveSlot | null {
  const filled = loadSaveSlots().filter((s) => !s.empty && s.savedAtIso);
  if (filled.length === 0) return null;
  filled.sort((a, b) => b.savedAtIso.localeCompare(a.savedAtIso));
  return filled[0];
}
