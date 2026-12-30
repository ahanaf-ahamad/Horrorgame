import type { GameSettings, SaveData, SaveSlotSummary, SceneId, StoryFlags, StoryStage, TimeMood } from './types';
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

const VALID_MOODS = new Set<TimeMood>(['day', 'dusk', 'night', 'basement']);

const LEGACY_STAGE_MAP: Record<string, StoryStage> = {
  d1_morning: 'ch01_morning',
  d1_walk_school: 'ch01_morning',
  n1_club: 'ch03_club',
  n1_walk_store: 'ch04_konbini',
  n1_konbini: 'ch04_konbini',
  n1_walk_home: 'ch05_home',
  n1_apartment: 'ch05_home',
  d2_morning: 'ch06_second_day',
  d2_oldwing: 'ch07_basement',
  d2_basement: 'ch07_basement',
  d2_complete: 'ch08_forest',
};

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function readSaveSlot(slotIndex: number): SaveData | null {
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= SLOT_COUNT) {
    return null;
  }
  try {
    const raw = localStorage.getItem(`${SLOT_PREFIX}${slotIndex}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

    const rawStage = typeof parsed.stage === 'string' ? parsed.stage : '';
    let migratedFromLegacy = false;
    let stage: StoryStage | null = null;
    if (rawStage in STAGE_LABELS) {
      stage = rawStage as StoryStage;
    } else if (rawStage in LEGACY_STAGE_MAP) {
      stage = LEGACY_STAGE_MAP[rawStage];
      migratedFromLegacy = true;
    }
    if (!stage) return null;

    let scene: SceneId | null =
      typeof parsed.scene === 'string' && parsed.scene in SCENE_LABELS
        ? (parsed.scene as SceneId)
        : null;
    if (!scene) return null;

    let mood: TimeMood =
      typeof parsed.mood === 'string' && VALID_MOODS.has(parsed.mood as TimeMood)
        ? (parsed.mood as TimeMood)
        : 'night';

    if (
      !Array.isArray(parsed.playerPos) ||
      parsed.playerPos.length !== 3 ||
      !isFiniteNum(parsed.playerPos[0]) ||
      !isFiniteNum(parsed.playerPos[1]) ||
      !isFiniteNum(parsed.playerPos[2])
    ) {
      return null;
    }
    let playerPos: [number, number, number] = [
      parsed.playerPos[0],
      parsed.playerPos[1],
      parsed.playerPos[2],
    ];
    let playerYaw = isFiniteNum(parsed.playerYaw) ? parsed.playerYaw : 0;
    let playerPitch = isFiniteNum(parsed.playerPitch) ? parsed.playerPitch : 0;
    const clockText = typeof parsed.clockText === 'string' && parsed.clockText ? parsed.clockText : '07:12';

    const rawFlags =
      parsed.flags && typeof parsed.flags === 'object' && !Array.isArray(parsed.flags)
        ? (parsed.flags as Record<string, unknown>)
        : {};

    const flags: StoryFlags = { ...(rawFlags as StoryFlags) };

    if (migratedFromLegacy) {
      // Carry legacy item flags into continuous chapter flags seamlessly
      if (rawFlags.gotMilk || rawFlags.gotRice || rawFlags.gotBread) flags.gotDrink = true;
      if (rawFlags.gotFrozen) flags.gotMeal = true;
      if (rawStage === 'n1_apartment' && rawFlags.readDoorNote) {
        flags.resolvedDoorKnock = true;
      }
      if (rawStage === 'd2_complete') {
        // Old dead-end saves continue cleanly into Chapter 8: Forest Road
        stage = 'ch08_forest';
        scene = 'forest';
        mood = 'night';
        playerPos = [0, 1.6, 22.0];
        playerYaw = 0;
        playerPitch = 0;
        flags.talkedGate = true;
        flags.gotBackpack = true;
        flags.gotTorches = true;
        flags.sawBasementShadow = true;
        flags.talkedKenjiOutside = true;
      }
    }

    return {
      stage,
      scene,
      mood,
      flags,
      playerPos,
      playerYaw,
      playerPitch,
      clockText,
      flashlightOn: Boolean(parsed.flashlightOn),
      playtimeSeconds:
        isFiniteNum(parsed.playtimeSeconds) && parsed.playtimeSeconds >= 0
          ? parsed.playtimeSeconds
          : 0,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : '',
    };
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
