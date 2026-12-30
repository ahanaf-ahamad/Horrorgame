import type { ChapterInfo, GameSettings, SaveData } from './types';

const SAVE_KEY = 'kojicho_save_v1';
const SETTINGS_KEY = 'kojicho_settings_v1';
const UNLOCKED_KEY = 'kojicho_unlocked_chapters_v1';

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

export const CHAPTER_LIST: ChapterInfo[] = [
  {
    id: 1,
    titleEn: 'Room 202',
    titleJa: '二〇二号室',
    hintEn: 'Every door in this building remembers who locked it.',
    hintJa: 'この建物の扉は、誰が鍵をかけたかを覚えている。',
  },
  {
    id: 2,
    titleEn: 'The Second Floor',
    titleJa: '二階の廊下',
    hintEn: 'Keep the flashlight low near the stairwell landing.',
    hintJa: '階段の踊り場では懐中電灯を低く保て。',
  },
  {
    id: 3,
    titleEn: 'Night Shift Floors',
    titleJa: '夜勤の階',
    hintEn: 'Someone still punches the clock after midnight.',
    hintJa: '真夜中を過ぎても、誰かがタイムカードを押している。',
  },
  {
    id: 4,
    titleEn: 'Basement Entry',
    titleJa: '地下への入口',
    hintEn: 'The concrete smells of rain even two storeys underground.',
    hintJa: '地下二階でも、コンクリートは雨の匂いがする。',
  },
  {
    id: 5,
    titleEn: 'The Lower Lab',
    titleJa: '地下研究室',
    hintEn: 'Not every room was drawn on the landlord’s floor plan.',
    hintJa: '大家の間取り図に描かれていない部屋がある。',
  },
  {
    id: 6,
    titleEn: 'The Last Log',
    titleJa: '最後の記録',
    hintEn: 'Listen closely before opening the steel door.',
    hintJa: '鉄扉を開ける前に、よく耳を澄ませ。',
  },
  {
    id: 7,
    titleEn: 'Before Morning',
    titleJa: '夜明け前',
    hintEn: 'The signal only holds on the upper landing.',
    hintJa: '電波が届くのは上の踊り場だけだ。',
  },
];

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

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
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

export function loadSave(): SaveData | null {
  const raw = safeGetItem(SAVE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    if (typeof parsed.chapterId !== 'number' || parsed.chapterId < 1 || parsed.chapterId > 7) {
      return null;
    }
    return {
      version: 1,
      chapterId: Math.floor(parsed.chapterId),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function hasSave(): boolean {
  return loadSave() !== null;
}

export function writeSave(chapterId: number): SaveData {
  const data: SaveData = {
    version: 1,
    chapterId: clamp(Math.floor(chapterId), 1, CHAPTER_LIST.length),
    updatedAt: new Date().toISOString(),
  };
  safeSetItem(SAVE_KEY, JSON.stringify(data));
  unlockChapter(data.chapterId);
  return data;
}

export function resetSaveForNewGame(): SaveData {
  const data: SaveData = {
    version: 1,
    chapterId: 1,
    updatedAt: new Date().toISOString(),
  };
  safeSetItem(SAVE_KEY, JSON.stringify(data));
  const unlocked = getUnlockedChapters();
  if (!unlocked.includes(1)) {
    safeSetItem(UNLOCKED_KEY, JSON.stringify([1, ...unlocked]));
  }
  return data;
}

export function getUnlockedChapters(): number[] {
  const raw = safeGetItem(UNLOCKED_KEY);
  if (!raw) return [1];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [1];
    const valid = parsed
      .filter((id): id is number => typeof id === 'number' && id >= 1 && id <= CHAPTER_LIST.length)
      .map((id) => Math.floor(id));
    if (!valid.includes(1)) valid.unshift(1);
    return Array.from(new Set(valid)).sort((a, b) => a - b);
  } catch {
    return [1];
  }
}

export function unlockChapter(chapterId: number): void {
  const id = clamp(Math.floor(chapterId), 1, CHAPTER_LIST.length);
  const current = getUnlockedChapters();
  if (!current.includes(id)) {
    current.push(id);
    current.sort((a, b) => a - b);
    safeSetItem(UNLOCKED_KEY, JSON.stringify(current));
  }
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
