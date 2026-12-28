import type { MallSaveData, MallSettings } from './mallTypes';

const STORAGE_KEY = 'closed_2347_aoba_plaza_v1';

export const DEFAULT_MALL_SETTINGS: MallSettings = {
  graphicsPreset: 'ps1',
  cameraMode: 'first',
  vhsOverlay: true,
  volume: 0.8,
  muted: false,
};

export function loadMallSave(): MallSaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        settings: { ...DEFAULT_MALL_SETTINGS },
        checkpointStage: 0,
        bestEscapeSeconds: null,
      };
    }
    const parsed = JSON.parse(raw) as Partial<MallSaveData>;
    return {
      settings: {
        graphicsPreset:
          parsed.settings?.graphicsPreset === 'ps1' ||
          parsed.settings?.graphicsPreset === 'balanced' ||
          parsed.settings?.graphicsPreset === 'crisp'
            ? parsed.settings.graphicsPreset
            : DEFAULT_MALL_SETTINGS.graphicsPreset,
        cameraMode:
          parsed.settings?.cameraMode === 'first' || parsed.settings?.cameraMode === 'third'
            ? parsed.settings.cameraMode
            : DEFAULT_MALL_SETTINGS.cameraMode,
        vhsOverlay:
          typeof parsed.settings?.vhsOverlay === 'boolean'
            ? parsed.settings.vhsOverlay
            : DEFAULT_MALL_SETTINGS.vhsOverlay,
        volume:
          typeof parsed.settings?.volume === 'number'
            ? Math.max(0, Math.min(1, parsed.settings.volume))
            : DEFAULT_MALL_SETTINGS.volume,
        muted:
          typeof parsed.settings?.muted === 'boolean'
            ? parsed.settings.muted
            : DEFAULT_MALL_SETTINGS.muted,
      },
      checkpointStage:
        typeof parsed.checkpointStage === 'number'
          ? Math.max(0, Math.min(2, Math.floor(parsed.checkpointStage)))
          : 0,
      bestEscapeSeconds:
        typeof parsed.bestEscapeSeconds === 'number' ? parsed.bestEscapeSeconds : null,
    };
  } catch {
    return {
      settings: { ...DEFAULT_MALL_SETTINGS },
      checkpointStage: 0,
      bestEscapeSeconds: null,
    };
  }
}

export function writeMallSave(data: MallSaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage errors inside restricted WebViews
  }
}
