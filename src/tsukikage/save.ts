import type { GameSettings, SaveData, SaveSlotSummary } from './types';
import { SCENE_LABELS, STAGE_LABELS } from './data';

const SETTINGS_KEY = 'tsukikage_settings_v1';
const SLOT_PREFIX = 'tsukikage_save_v1_';
const SLOT_COUNT = 3;

export const DEFAULT_SETTINGS: GameSettings = {
  sensitivity: 1.0,
  volume: 0.72,
  muted: false,
  brightness: 1.0,
  quality: 'ultra',
  touchMode: 'auto',
};

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      sensitivity: clamp(parsed.sensitivity ?? DEFAULT_SETTINGS.sensitivity, 0.35, 2.2),
      volume: clamp(parsed.volume ?? DEFAULT_SETTINGS.volume, 0, 1),
      muted: Boolean(parsed.muted ?? DEFAULT_SETTINGS.muted),
      brightness: clamp(parsed.brightness ?? DEFAULT_SETTINGS.brightness, 0.75, 1.35),
      quality:
        parsed.quality === 'balanced' || parsed.quality === 'high' || parsed.quality === 'ultra'
          ? parsed.quality
          : 'ultra',
      touchMode:
        parsed.touchMode === 'on' || parsed.touchMode === 'off' || parsed.touchMode === 'auto'
          ? parsed.touchMode
          : 'auto',
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function writeSaveSlot(slotIndex: number, data: SaveData): void {
  try {
    localStorage.setItem(`${SLOT_PREFIX}${slotIndex}`, JSON.stringify(data));
  } catch {
    // Ignore storage errors
  }
}

export function readSaveSlot(slotIndex: number): SaveData | null {
  try {
    const raw = localStorage.getItem(`${SLOT_PREFIX}${slotIndex}`);
    if (!raw) return null;
    return JSON.parse(raw) as SaveData;
  } catch {
    return null;
  }
}

export function listSaveSlots(): SaveSlotSummary[] {
  const result: SaveSlotSummary[] = [];
  for (let i = 0; i < SLOT_COUNT; i++) {
    const data = readSaveSlot(i);
    if (!data) {
      result.push({
        index: i,
        empty: true,
        stageLabel: 'Empty Slot',
        locationLabel: '—',
        clockText: '--:--',
        updatedAt: '',
      });
    } else {
      result.push({
        index: i,
        empty: false,
        stageLabel: STAGE_LABELS[data.stage] ?? data.stage,
        locationLabel: SCENE_LABELS[data.scene] ?? data.scene,
        clockText: data.clockText,
        updatedAt: data.savedAt,
      });
    }
  }
  return result;
}

export function findLatestSaveSlot(): number | null {
  let latestIdx: number | null = null;
  let latestTime = 0;
  for (let i = 0; i < SLOT_COUNT; i++) {
    const data = readSaveSlot(i);
    if (!data) continue;
    const t = Date.parse(data.savedAt) || 0;
    if (latestIdx === null || t >= latestTime) {
      latestTime = t;
      latestIdx = i;
    }
  }
  return latestIdx;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
