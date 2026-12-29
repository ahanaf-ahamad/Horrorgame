import type { GameSettings, SaveData, SaveSlotSummary } from './types';
import { SCENE_LABELS, STAGE_LABELS } from './data';

const SETTINGS_KEY = 'tsukikage_settings_v1';
const SETTINGS_VERSION = 3;
const SLOT_PREFIX = 'tsukikage_save_v1_';
const SLOT_COUNT = 3;

export function detectPhone(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  return coarse || mobileUa;
}

export const DEFAULT_SETTINGS: GameSettings = {
  sensitivity: 1.0,
  volume: 0.72,
  muted: false,
  brightness: 1.0,
  quality: detectPhone() ? 'medium' : 'high',
  touchMode: 'auto',
  fov: 52,
  headBob: true,
  scaleDebug: false,
  ps1Mode: false,
};

interface StoredSettings extends Partial<Omit<GameSettings, 'quality'>> {
  quality?: GameSettings['quality'] | 'balanced' | 'ultra';
  settingsVersion?: number;
}

export function loadSettings(): GameSettings {
  const isPhone = detectPhone();
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, quality: isPhone ? 'medium' : 'high' };
    const parsed = JSON.parse(raw) as StoredSettings;
    const isOldSave = (parsed.settingsVersion ?? 0) < SETTINGS_VERSION;

    // Migrate old saves: reset overly bright values and default phones to medium
    let brightness = clamp(parsed.brightness ?? 1.0, 0.7, 1.15);
    if (isOldSave && (parsed.brightness === undefined || parsed.brightness > 1.02)) {
      brightness = 1.0;
    }

    const rawQ = parsed.quality;
    let quality: GameSettings['quality'] =
      rawQ === 'low' || rawQ === 'medium' || rawQ === 'high'
        ? rawQ
        : rawQ === 'balanced'
          ? 'medium'
          : rawQ === 'ultra'
            ? 'high'
            : isPhone
              ? 'medium'
              : 'high';
    if (isOldSave) {
      if (isPhone) {
        quality = 'medium';
      } else if (rawQ === 'ultra') {
        quality = 'high';
      }
    }

    const migrated: GameSettings = {
      sensitivity: clamp(parsed.sensitivity ?? DEFAULT_SETTINGS.sensitivity, 0.35, 2.2),
      volume: clamp(parsed.volume ?? DEFAULT_SETTINGS.volume, 0, 1),
      muted: Boolean(parsed.muted ?? DEFAULT_SETTINGS.muted),
      brightness,
      quality,
      touchMode:
        parsed.touchMode === 'on' || parsed.touchMode === 'off' || parsed.touchMode === 'auto'
          ? parsed.touchMode
          : 'auto',
      fov: clamp(parsed.fov ?? DEFAULT_SETTINGS.fov, 45, 70),
      headBob: typeof parsed.headBob === 'boolean' ? parsed.headBob : DEFAULT_SETTINGS.headBob,
      scaleDebug: Boolean(parsed.scaleDebug ?? DEFAULT_SETTINGS.scaleDebug),
      ps1Mode: Boolean(parsed.ps1Mode ?? DEFAULT_SETTINGS.ps1Mode),
    };
    if (isOldSave) {
      saveSettings(migrated);
    }
    return migrated;
  } catch {
    return { ...DEFAULT_SETTINGS, quality: isPhone ? 'medium' : 'high' };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    const payload: StoredSettings = { ...settings, settingsVersion: SETTINGS_VERSION };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(payload));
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
