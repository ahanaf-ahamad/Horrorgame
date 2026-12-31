import type { GameSettings, NightId, NightMeta, SaveData } from './types';

const SAVE_KEY = 'kojicho_save_v2';
const LEGACY_SAVE_KEY = 'kojicho_save_v1';
const LEGACY_UNLOCKED_KEY = 'kojicho_unlocked_chapters_v1';
const SETTINGS_KEY = 'kojicho_settings_v1';

export const DEFAULT_SETTINGS: GameSettings = {
  graphics: 'medium',
  brightness: 1.0,
  masterVolume: 0.85,
  musicVolume: 0.72,
  sfxVolume: 0.85,
  muted: false,
  lookSensitivity: 1.0,
  invertY: false,
  touchMode: 'auto',
  language: 'en',
};

export const NIGHT_ORDER: NightId[] = [
  'night_01',
  'night_02',
  'night_03',
  'night_04',
  'night_05',
  'repeat_01',
  'last_night',
];

export const NIGHT_LIST: NightMeta[] = [
  {
    id: 'night_01',
    cardEn: 'NIGHT 01',
    cardJa: '第一夜',
    locationEn: 'Kōji-chō Apartments — Room 202',
    locationJa: '工事町アパート — 二〇二号室',
    hintEn: 'Rain taps the aluminum sash while the hallway bulb settles into a slow hum.',
    hintJa: 'アルミサッシを叩く雨音の中、廊下の電球が低く鳴り続けている。',
  },
  {
    id: 'night_02',
    cardEn: 'NIGHT 02',
    cardJa: '第二夜',
    locationEn: 'Kōji-chō Apartments — Room 202',
    locationJa: '工事町アパート — 二〇二号室',
    hintEn: 'Some parcels arrive with a return address no tenant remembers writing.',
    hintJa: '誰も書いた覚えのない差出人の小包が、玄関先に置かれることがある。',
  },
  {
    id: 'night_03',
    cardEn: 'NIGHT 03',
    cardJa: '第三夜',
    locationEn: 'Upper Landing — 3F',
    locationJa: '三階 — 階段踊り場',
    hintEn: 'Old tatami keeps the shape of weight long after a room goes quiet.',
    hintJa: '古い畳は、部屋が静まり返った後も重みの跡を長く残している。',
  },
  {
    id: 'night_04',
    cardEn: 'NIGHT 04',
    cardJa: '第四夜',
    locationEn: 'Kōji-chō Street — Konbini',
    locationJa: '工事町通り — コンビニ',
    hintEn: 'Paper receipts fade slowly in damp jacket pockets.',
    hintJa: '湿った上着のポケットの中で、レシートの印字は少しずつ薄れていく。',
  },
  {
    id: 'night_05',
    cardEn: 'NIGHT 05',
    cardJa: '第五夜',
    locationEn: 'Sub-Level Corridor',
    locationJa: '地下通路',
    hintEn: 'Concrete holds the chill of six winters below the stairwell.',
    hintJa: '階段の下のコンクリートには、六年分の冬の冷気が染みついている。',
  },
  {
    id: 'repeat_01',
    cardEn: 'NIGHT 01',
    cardJa: '第一夜',
    locationEn: 'Kōji-chō Apartments — Room 202',
    locationJa: '工事町アパート — 二〇二号室',
    hintEn: 'Every floorboard answers in the exact order your shoes expect.',
    hintJa: 'すべての床板が、靴の記憶している順番通りに軋む。',
  },
  {
    id: 'last_night',
    cardEn: 'LAST NIGHT',
    cardJa: '最後の夜',
    locationEn: 'Kōji-chō Apartments',
    locationJa: '工事町アパート',
    hintEn: 'There is no fourth floor on the stairwell placard.',
    hintJa: '階段の案内板に四階の表記はない。',
  },
];

export function getNightMeta(nightId: NightId): NightMeta {
  return NIGHT_LIST.find((n) => n.id === nightId) ?? NIGHT_LIST[0];
}

function safeGetItem(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetItem(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function safeRemoveItem(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage restrictions
  }
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function isNightId(value: unknown): value is NightId {
  return typeof value === 'string' && NIGHT_ORDER.includes(value as NightId);
}

function mapLegacyChapterToNight(chapterId: number): NightId {
  const index = clamp(Math.floor(chapterId) - 1, 0, NIGHT_ORDER.length - 1);
  return NIGHT_ORDER[index] ?? 'night_01';
}

export function loadSettings(): GameSettings {
  const raw = safeGetItem(SETTINGS_KEY);
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const graphics =
      parsed.graphics === 'low' || parsed.graphics === 'medium' || parsed.graphics === 'high'
        ? parsed.graphics
        : DEFAULT_SETTINGS.graphics;
    const language = parsed.language === 'ja' ? 'ja' : 'en';
    const touchMode =
      parsed.touchMode === 'auto' || parsed.touchMode === 'always' || parsed.touchMode === 'off'
        ? parsed.touchMode
        : DEFAULT_SETTINGS.touchMode;
    return {
      graphics,
      brightness: clamp(Number(parsed.brightness ?? DEFAULT_SETTINGS.brightness), 0.65, 1.35),
      masterVolume: clamp(Number(parsed.masterVolume ?? DEFAULT_SETTINGS.masterVolume), 0, 1),
      musicVolume: clamp(Number(parsed.musicVolume ?? DEFAULT_SETTINGS.musicVolume), 0, 1),
      sfxVolume: clamp(Number(parsed.sfxVolume ?? DEFAULT_SETTINGS.sfxVolume), 0, 1),
      muted: Boolean(parsed.muted),
      lookSensitivity: clamp(
        Number(parsed.lookSensitivity ?? DEFAULT_SETTINGS.lookSensitivity),
        0.4,
        2.0,
      ),
      invertY: Boolean(parsed.invertY),
      touchMode,
      language,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  safeSetItem(SETTINGS_KEY, JSON.stringify(settings));
}

interface LegacySaveV1 {
  version?: number;
  chapterId?: number;
  updatedAt?: string;
}

/**
 * Migrates any legacy `kojicho_save_v1` / chapter-unlock keys into the Night + Task v2 schema,
 * removing obsolete chapter keys from storage once converted.
 */
function migrateLegacySave(): SaveData | null {
  const rawV1 = safeGetItem(LEGACY_SAVE_KEY);
  let migrated: SaveData | null = null;

  if (rawV1) {
    try {
      const parsed = JSON.parse(rawV1) as LegacySaveV1;
      if (typeof parsed.chapterId === 'number' && Number.isFinite(parsed.chapterId)) {
        const nightId = mapLegacyChapterToNight(parsed.chapterId);
        migrated = {
          version: 2,
          nightId,
          taskIndex: 0,
          completedTasks: [],
          discoveredClues: [],
          introSeen: parsed.chapterId > 1,
          updatedAt:
            typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
        };
      }
    } catch {
      // Corrupt legacy save ignored cleanly
    }
  } else {
    const rawUnlocked = safeGetItem(LEGACY_UNLOCKED_KEY);
    if (rawUnlocked) {
      try {
        const list = JSON.parse(rawUnlocked);
        if (Array.isArray(list)) {
          const highest = list.reduce<number>(
            (acc, val) => (typeof val === 'number' && val > acc ? val : acc),
            1,
          );
          if (highest > 1) {
            migrated = {
              version: 2,
              nightId: mapLegacyChapterToNight(highest),
              taskIndex: 0,
              completedTasks: [],
              discoveredClues: [],
              introSeen: true,
              updatedAt: new Date().toISOString(),
            };
          }
        }
      } catch {
        // Ignore corrupt legacy unlock key
      }
    }
  }

  if (migrated) {
    safeSetItem(SAVE_KEY, JSON.stringify(migrated));
  }
  safeRemoveItem(LEGACY_SAVE_KEY);
  safeRemoveItem(LEGACY_UNLOCKED_KEY);
  return migrated;
}

export function loadSave(): SaveData | null {
  const raw = safeGetItem(SAVE_KEY);
  if (!raw) {
    return migrateLegacySave();
  }
  try {
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    if (!isNightId(parsed.nightId)) {
      return null;
    }
    const completedTasks = Array.isArray(parsed.completedTasks)
      ? parsed.completedTasks.filter((t): t is string => typeof t === 'string')
      : [];
    const discoveredClues = Array.isArray(parsed.discoveredClues)
      ? parsed.discoveredClues.filter((c): c is string => typeof c === 'string')
      : [];
    return {
      version: 2,
      nightId: parsed.nightId,
      taskIndex: Math.max(0, Math.floor(Number(parsed.taskIndex ?? 0))),
      completedTasks: Array.from(new Set(completedTasks)),
      discoveredClues: Array.from(new Set(discoveredClues)),
      introSeen: Boolean(parsed.introSeen),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function hasSave(): boolean {
  return loadSave() !== null;
}

export function createInitialSave(): SaveData {
  return {
    version: 2,
    nightId: 'night_01',
    taskIndex: 0,
    completedTasks: [],
    discoveredClues: [],
    introSeen: false,
    updatedAt: new Date().toISOString(),
  };
}

export function writeSave(save: Partial<SaveData> & { nightId: NightId }): SaveData {
  const prev = loadSave();
  const data: SaveData = {
    version: 2,
    nightId: save.nightId,
    taskIndex: Math.max(0, Math.floor(save.taskIndex ?? 0)),
    completedTasks: Array.from(new Set(save.completedTasks ?? [])),
    discoveredClues: Array.from(new Set(save.discoveredClues ?? prev?.discoveredClues ?? [])),
    introSeen: save.introSeen ?? prev?.introSeen ?? true,
    updatedAt: new Date().toISOString(),
  };
  safeSetItem(SAVE_KEY, JSON.stringify(data));
  safeRemoveItem(LEGACY_SAVE_KEY);
  safeRemoveItem(LEGACY_UNLOCKED_KEY);
  return data;
}

export function saveTaskProgress(
  nightId: NightId,
  taskId: string,
  nextTaskIndex: number,
  newClue?: string,
): SaveData {
  const current = loadSave() ?? createInitialSave();
  const isSameNight = current.nightId === nightId;
  const completedTasks = isSameNight ? [...current.completedTasks] : [];
  if (!completedTasks.includes(taskId)) completedTasks.push(taskId);

  const discoveredClues = [...current.discoveredClues];
  if (newClue && !discoveredClues.includes(newClue)) discoveredClues.push(newClue);

  return writeSave({
    nightId,
    taskIndex: nextTaskIndex,
    completedTasks,
    discoveredClues,
    introSeen: true,
  });
}

export function resetSaveForNewGame(): SaveData {
  const fresh = createInitialSave();
  safeSetItem(SAVE_KEY, JSON.stringify(fresh));
  safeRemoveItem(LEGACY_SAVE_KEY);
  safeRemoveItem(LEGACY_UNLOCKED_KEY);
  return fresh;
}

interface NativeWrapperWindow extends Window {
  median?: { window?: { close?: () => void } };
  gonative?: { window?: { close?: () => void } };
  Android?: { exitApp?: () => void };
}

export function canQuitApp(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as NativeWrapperWindow;
  return Boolean(
    typeof w.median?.window?.close === 'function' ||
      typeof w.gonative?.window?.close === 'function' ||
      typeof w.Android?.exitApp === 'function',
  );
}

export function quitApp(): void {
  if (typeof window === 'undefined') return;
  const w = window as NativeWrapperWindow;
  if (typeof w.median?.window?.close === 'function') {
    w.median.window.close();
  } else if (typeof w.gonative?.window?.close === 'function') {
    w.gonative.window.close();
  } else if (typeof w.Android?.exitApp === 'function') {
    w.Android.exitApp();
  }
}
