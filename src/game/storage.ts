import type { GameSettings, SaveData } from './types';

const STORAGE_KEY = 'kagome_three_offerings_save_v1';

export const DEFAULT_SETTINGS: GameSettings = {
  graphicsPreset: 'ps1',
  cameraMode: 'first',
  crtOverlay: true,
  volume: 0.78,
  muted: false,
};

export const DEFAULT_SAVE: SaveData = {
  settings: { ...DEFAULT_SETTINGS },
  checkpointRituals: {
    waterDone: false,
    lanternsDone: false,
    prayerDone: false,
  },
  bestEscapeSeconds: null,
};

export function loadSaveData(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, settings: { ...DEFAULT_SETTINGS } };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      settings: {
        graphicsPreset:
          parsed.settings?.graphicsPreset === 'ps1' ||
          parsed.settings?.graphicsPreset === 'balanced' ||
          parsed.settings?.graphicsPreset === 'crisp'
            ? parsed.settings.graphicsPreset
            : DEFAULT_SETTINGS.graphicsPreset,
        cameraMode:
          parsed.settings?.cameraMode === 'first' || parsed.settings?.cameraMode === 'third'
            ? parsed.settings.cameraMode
            : DEFAULT_SETTINGS.cameraMode,
        crtOverlay:
          typeof parsed.settings?.crtOverlay === 'boolean'
            ? parsed.settings.crtOverlay
            : DEFAULT_SETTINGS.crtOverlay,
        volume:
          typeof parsed.settings?.volume === 'number'
            ? Math.max(0, Math.min(1, parsed.settings.volume))
            : DEFAULT_SETTINGS.volume,
        muted:
          typeof parsed.settings?.muted === 'boolean'
            ? parsed.settings.muted
            : DEFAULT_SETTINGS.muted,
      },
      checkpointRituals: {
        waterDone: Boolean(parsed.checkpointRituals?.waterDone),
        lanternsDone: Boolean(parsed.checkpointRituals?.lanternsDone),
        prayerDone: Boolean(parsed.checkpointRituals?.prayerDone),
      },
      bestEscapeSeconds:
        typeof parsed.bestEscapeSeconds === 'number' ? parsed.bestEscapeSeconds : null,
    };
  } catch {
    return { ...DEFAULT_SAVE, settings: { ...DEFAULT_SETTINGS } };
  }
}

export function writeSaveData(save: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}
