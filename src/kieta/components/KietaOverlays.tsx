import React from 'react';
import { MENU_BACKGROUND_IMAGE } from '../kietaData';
import type { KietaSettings, KietaSnapshot, SaveSlot } from '../kietaTypes';

function formatPlaytime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const RotateDeviceGuard: React.FC = () => (
  <div className="kieta-rotate-guard fixed inset-0 z-[100] hidden flex-col items-center justify-center bg-[#070809] px-8 text-center text-[#e6e2da]">
    <div className="mb-5 h-10 w-16 border border-[#e6e2da]/45" />
    <p className="font-serif text-lg tracking-[0.22em]">消えた記録</p>
    <p className="mt-3 text-xs tracking-[0.28em] text-[#e6e2da]/70 uppercase">
      Rotate Device to Landscape Mode
    </p>
    <p className="mt-2 max-w-xs text-[11px] leading-relaxed text-[#e6e2da]/45">
      KIETA KIROKU is designed strictly for landscape display on Android and Desktop.
    </p>
  </div>
);

export const MainMenu: React.FC<{
  hasAnySave: boolean;
  onNewGame: () => void;
  onContinue: () => void;
  onOpenLoad: () => void;
  onOpenSettings: () => void;
  onOpenCredits: () => void;
  onExit: () => void;
  onHover: () => void;
}> = ({
  hasAnySave,
  onNewGame,
  onContinue,
  onOpenLoad,
  onOpenSettings,
  onOpenCredits,
  onExit,
  onHover,
}) => {
  const items = [
    { label: 'NEW GAME', action: onNewGame, disabled: false },
    { label: 'CONTINUE', action: onContinue, disabled: !hasAnySave },
    { label: 'LOAD GAME', action: onOpenLoad, disabled: false },
    { label: 'SETTINGS', action: onOpenSettings, disabled: false },
    { label: 'CREDITS', action: onOpenCredits, disabled: false },
    { label: 'EXIT GAME', action: onExit, disabled: false },
  ];

  return (
    <div className="fixed inset-0 z-30 flex items-center bg-[#070809] text-[#e6e2da]">
      {/* Blank artwork slot: set MENU_BACKGROUND_IMAGE in src/kieta/kietaData.ts to enable final art */}
      {MENU_BACKGROUND_IMAGE && (
        <img
          src={MENU_BACKGROUND_IMAGE}
          alt=""
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-70"
        />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#070809] via-[#070809]/85 to-transparent" />

      <div className="relative z-10 flex w-full max-w-md flex-col justify-center px-10 sm:px-14">
        <div className="mb-10">
          <p className="font-serif text-xs tracking-[0.42em] text-[#8b2d26]">消えた記録</p>
          <h1 className="mt-2 font-serif text-3xl font-normal tracking-[0.2em] text-[#e6e2da] sm:text-4xl">
            KIETA KIROKU
          </h1>
          <div className="mt-3 h-px w-14 bg-[#8b2d26]/75" />
          <p className="mt-3 text-[11px] tracking-[0.34em] text-[#e6e2da]/55 uppercase">
            The Vanished Record
          </p>
        </div>

        <nav className="flex flex-col items-start gap-2.5">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={item.disabled}
              onMouseEnter={item.disabled ? undefined : onHover}
              onClick={item.action}
              className={`group flex items-center gap-3 py-1 text-left font-mono text-xs tracking-[0.28em] transition-colors sm:text-[13px] ${
                item.disabled
                  ? 'cursor-not-allowed text-[#e6e2da]/25'
                  : 'cursor-pointer text-[#e6e2da]/82 hover:text-[#e6e2da]'
              }`}
            >
              <span
                className={`h-px transition-all ${
                  item.disabled
                    ? 'w-2 bg-[#e6e2da]/15'
                    : 'w-2 bg-[#8b2d26]/40 group-hover:w-6 group-hover:bg-[#8b2d26]'
                }`}
              />
              {item.label}
            </button>
          ))}
        </nav>

        <p className="mt-12 font-mono text-[10px] tracking-[0.24em] text-[#e6e2da]/28">
          OCT 17, 2008 · 23:43 JST
        </p>
      </div>
    </div>
  );
};

export const LoadingScreen: React.FC<{ progress: number; quote: string }> = ({
  progress,
  quote,
}) => (
  <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#070809] px-8 text-[#e6e2da]">
    <p className="font-serif text-base italic tracking-[0.08em] text-[#e6e2da]/82 sm:text-lg">
      “{quote}”
    </p>
    <div className="mt-8 h-px w-64 bg-[#e6e2da]/15">
      <div
        className="h-full bg-[#8b2d26] transition-[width] duration-150"
        style={{ width: `${Math.round(progress * 100)}%` }}
      />
    </div>
    <p className="mt-3 font-mono text-[10px] tracking-[0.3em] text-[#e6e2da]/40 uppercase">
      Initializing Record · {Math.round(progress * 100)}%
    </p>
  </div>
);

export const PrologueScreen: React.FC<{
  line: string;
  visibleChars: number;
  lineIndex: number;
  totalLines: number;
  onSkip: () => void;
}> = ({ line, visibleChars, lineIndex, totalLines, onSkip }) => (
  <div
    className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#000000] px-10 text-center text-[#e6e2da]"
    onClick={onSkip}
  >
    <p className="max-w-2xl font-mono text-sm leading-relaxed tracking-[0.08em] text-[#e6e2da]/92 sm:text-base">
      {line.slice(0, visibleChars)}
      <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-[#8b2d26] align-middle" />
    </p>

    <div className="absolute bottom-7 left-0 right-0 flex items-center justify-between px-10 font-mono text-[10px] tracking-[0.26em] text-[#e6e2da]/35">
      <span>
        {String(lineIndex + 1).padStart(2, '0')} / {String(totalLines).padStart(2, '0')}
      </span>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onSkip();
        }}
        className="cursor-pointer border border-[#e6e2da]/20 px-3 py-1 text-[#e6e2da]/60 hover:border-[#8b2d26] hover:text-[#e6e2da]"
      >
        SKIP [SPACE]
      </button>
    </div>
  </div>
);

export const SaveLoadModal: React.FC<{
  mode: 'load' | 'save';
  slots: SaveSlot[];
  onClose: () => void;
  onSelect: (slotIndex: number) => void;
}> = ({ mode, slots, onClose, onSelect }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070809]/92 p-6 text-[#e6e2da]">
    <div className="w-full max-w-2xl border border-[#e6e2da]/20 bg-[#0b0d10] p-6">
      <div className="mb-5 flex items-center justify-between border-b border-[#e6e2da]/15 pb-3">
        <h2 className="font-serif text-lg tracking-[0.22em] uppercase">
          {mode === 'load' ? 'Load Game' : 'Save Record'}
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer font-mono text-xs tracking-[0.22em] text-[#e6e2da]/60 hover:text-[#e6e2da]"
        >
          CLOSE
        </button>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {slots.map((slot) => (
          <button
            key={slot.slot}
            type="button"
            disabled={mode === 'load' && slot.empty}
            onClick={() => onSelect(slot.slot)}
            className={`flex flex-col justify-between border p-4 text-left transition-colors ${
              mode === 'load' && slot.empty
                ? 'cursor-not-allowed border-[#e6e2da]/10 bg-[#070809] text-[#e6e2da]/30'
                : 'cursor-pointer border-[#e6e2da]/22 bg-[#0f1216] hover:border-[#8b2d26]'
            }`}
          >
            <div>
              <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.24em] text-[#8b2d26]">
                <span>SLOT 0{slot.slot + 1}</span>
                {!slot.empty && <span>{slot.progressPct}%</span>}
              </div>
              <p className="mt-2 font-serif text-sm text-[#e6e2da]">
                {slot.empty ? 'Empty Record' : slot.chapterTitle}
              </p>
              {!slot.empty && (
                <p className="mt-1 font-mono text-[10px] text-[#e6e2da]/55">
                  {slot.locationLabel}
                </p>
              )}
            </div>
            {!slot.empty && (
              <div className="mt-4 border-t border-[#e6e2da]/10 pt-2 font-mono text-[10px] text-[#e6e2da]/45">
                <div>{formatPlaytime(slot.playtimeSeconds)}</div>
                <div>{new Date(slot.savedAtIso).toLocaleDateString()}</div>
              </div>
            )}
          </button>
        ))}
      </div>
    </div>
  </div>
);

export const SettingsModal: React.FC<{
  settings: KietaSettings;
  onChange: (next: KietaSettings) => void;
  onDisplayMode: (mode: 'fullscreen' | 'windowed') => void;
  onClose: () => void;
}> = ({ settings, onChange, onDisplayMode, onClose }) => {
  const update = <K extends keyof KietaSettings>(k: K, v: KietaSettings[K]) => {
    onChange({ ...settings, [k]: v });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070809]/92 p-4 text-[#e6e2da]">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto border border-[#e6e2da]/20 bg-[#0b0d10] p-6">
        <div className="mb-4 flex items-center justify-between border-b border-[#e6e2da]/15 pb-3">
          <h2 className="font-serif text-lg tracking-[0.22em] uppercase">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer font-mono text-xs tracking-[0.22em] text-[#e6e2da]/60 hover:text-[#e6e2da]"
          >
            DONE
          </button>
        </div>

        <div className="space-y-4 font-mono text-[11px] tracking-[0.14em]">
          <div className="flex items-center justify-between">
            <span className="text-[#e6e2da]/70">GRAPHICS QUALITY</span>
            <div className="flex gap-1.5">
              {(['low', 'medium', 'high'] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => update('graphics', tier)}
                  className={`cursor-pointer border px-2.5 py-1 uppercase ${
                    settings.graphics === tier
                      ? 'border-[#8b2d26] bg-[#8b2d26]/20 text-[#e6e2da]'
                      : 'border-[#e6e2da]/20 text-[#e6e2da]/55'
                  }`}
                >
                  {tier}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[#e6e2da]/70">DISPLAY MODE</span>
            <div className="flex gap-1.5">
              {(['fullscreen', 'windowed'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onDisplayMode(m)}
                  className={`cursor-pointer border px-2.5 py-1 uppercase ${
                    settings.displayMode === m
                      ? 'border-[#8b2d26] bg-[#8b2d26]/20 text-[#e6e2da]'
                      : 'border-[#e6e2da]/20 text-[#e6e2da]/55'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between gap-4">
            <span className="text-[#e6e2da]/70">
              RESOLUTION SCALE ({Math.round(settings.resolutionScale * 100)}%)
            </span>
            <input
              type="range"
              min={0.5}
              max={1}
              step={0.05}
              value={settings.resolutionScale}
              onChange={(e) => update('resolutionScale', parseFloat(e.target.value))}
              className="w-40 accent-[#8b2d26]"
            />
          </label>

          <label className="flex items-center justify-between gap-4">
            <span className="text-[#e6e2da]/70">
              MASTER VOLUME ({Math.round(settings.masterVolume * 100)}%)
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.masterVolume}
              onChange={(e) => update('masterVolume', parseFloat(e.target.value))}
              className="w-40 accent-[#8b2d26]"
            />
          </label>

          <label className="flex items-center justify-between gap-4">
            <span className="text-[#e6e2da]/70">
              AMBIENCE / MUSIC ({Math.round(settings.musicVolume * 100)}%)
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.musicVolume}
              onChange={(e) => update('musicVolume', parseFloat(e.target.value))}
              className="w-40 accent-[#8b2d26]"
            />
          </label>

          <label className="flex items-center justify-between gap-4">
            <span className="text-[#e6e2da]/70">
              SOUND EFFECTS ({Math.round(settings.sfxVolume * 100)}%)
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.sfxVolume}
              onChange={(e) => update('sfxVolume', parseFloat(e.target.value))}
              className="w-40 accent-[#8b2d26]"
            />
          </label>

          <label className="flex items-center justify-between gap-4">
            <span className="text-[#e6e2da]/70">
              MOUSE / LOOK SENSITIVITY ({settings.mouseSensitivity.toFixed(1)}x)
            </span>
            <input
              type="range"
              min={0.4}
              max={2.0}
              step={0.1}
              value={settings.mouseSensitivity}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                onChange({ ...settings, mouseSensitivity: v, cameraSensitivity: v });
              }}
              className="w-40 accent-[#8b2d26]"
            />
          </label>

          <div className="flex items-center justify-between">
            <span className="text-[#e6e2da]/70">SUBTITLES</span>
            <button
              type="button"
              onClick={() => update('subtitlesEnabled', !settings.subtitlesEnabled)}
              className={`cursor-pointer border px-3 py-1 uppercase ${
                settings.subtitlesEnabled
                  ? 'border-[#8b2d26] bg-[#8b2d26]/20 text-[#e6e2da]'
                  : 'border-[#e6e2da]/20 text-[#e6e2da]/55'
              }`}
            >
              {settings.subtitlesEnabled ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[#e6e2da]/70">TOUCH CONTROLS (ANDROID)</span>
            <div className="flex gap-1.5">
              {(['auto', 'on', 'off'] as const).map((tm) => (
                <button
                  key={tm}
                  type="button"
                  onClick={() => update('touchMode', tm)}
                  className={`cursor-pointer border px-2.5 py-1 uppercase ${
                    settings.touchMode === tm
                      ? 'border-[#8b2d26] bg-[#8b2d26]/20 text-[#e6e2da]'
                      : 'border-[#e6e2da]/20 text-[#e6e2da]/55'
                  }`}
                >
                  {tm}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const CreditsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070809]/92 p-6 text-[#e6e2da]">
    <div className="w-full max-w-md border border-[#e6e2da]/20 bg-[#0b0d10] p-7 text-center">
      <p className="font-serif text-xs tracking-[0.4em] text-[#8b2d26]">消えた記録</p>
      <h2 className="mt-2 font-serif text-xl tracking-[0.22em]">KIETA KIROKU</h2>
      <p className="mt-1 font-mono text-[10px] tracking-[0.26em] text-[#e6e2da]/45 uppercase">
        The Vanished Record
      </p>
      <div className="my-6 space-y-2 border-y border-[#e6e2da]/15 py-5 font-mono text-[11px] leading-relaxed text-[#e6e2da]/70">
        <p>Original Psychological Horror Investigation</p>
        <p>Setting: Mizunose Branch Line, Northern Japan</p>
        <p>Real-Time Low-Poly 3D &amp; Procedural Audio</p>
        <p>Designed for Landscape Desktop &amp; Android</p>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="cursor-pointer border border-[#e6e2da]/25 px-5 py-1.5 font-mono text-[11px] tracking-[0.25em] hover:border-[#8b2d26]"
      >
        RETURN
      </button>
    </div>
  </div>
);

export const PauseMenu: React.FC<{
  snap: KietaSnapshot;
  onResume: () => void;
  onOpenSave: () => void;
  onOpenLoad: () => void;
  onOpenSettings: () => void;
  onMenu: () => void;
}> = ({ snap, onResume, onOpenSave, onOpenLoad, onOpenSettings, onMenu }) => (
  <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#070809]/85 p-6 text-[#e6e2da]">
    <div className="w-full max-w-sm border border-[#e6e2da]/20 bg-[#0b0d10] p-6">
      <p className="font-mono text-[10px] tracking-[0.3em] text-[#8b2d26] uppercase">Paused</p>
      <h2 className="mt-1 font-serif text-lg tracking-[0.14em]">{snap.chapterTitle}</h2>
      <p className="mt-1 font-mono text-[10px] text-[#e6e2da]/50">{snap.locationLabel}</p>
      <div className="mt-6 flex flex-col gap-2 font-mono text-xs tracking-[0.24em]">
        <button type="button" onClick={onResume} className="cursor-pointer border border-[#8b2d26] bg-[#8b2d26]/20 py-2 hover:bg-[#8b2d26]/35">
          RESUME
        </button>
        <button type="button" onClick={onOpenSave} className="cursor-pointer border border-[#e6e2da]/20 py-2 hover:border-[#e6e2da]/50">
          SAVE RECORD
        </button>
        <button type="button" onClick={onOpenLoad} className="cursor-pointer border border-[#e6e2da]/20 py-2 hover:border-[#e6e2da]/50">
          LOAD GAME
        </button>
        <button type="button" onClick={onOpenSettings} className="cursor-pointer border border-[#e6e2da]/20 py-2 hover:border-[#e6e2da]/50">
          SETTINGS
        </button>
        <button type="button" onClick={onMenu} className="cursor-pointer border border-[#e6e2da]/15 py-2 text-[#e6e2da]/65 hover:text-[#e6e2da]">
          MAIN MENU
        </button>
      </div>
    </div>
  </div>
);

export const EndingScreen: React.FC<{
  title: string;
  text: string;
  step: number;
  totalSteps: number;
  onAdvance: () => void;
  onReturnMenu: () => void;
}> = ({ title, text, step, totalSteps, onAdvance, onReturnMenu }) => {
  const isFinal = step + 1 >= totalSteps;
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#040506] px-10 text-center text-[#e6e2da]"
      onClick={isFinal ? undefined : onAdvance}
    >
      <p className="font-mono text-[10px] tracking-[0.35em] text-[#8b2d26] uppercase">{title}</p>
      <p className="mt-6 max-w-xl font-serif text-lg leading-relaxed tracking-[0.04em] text-[#e6e2da]/92 sm:text-xl">
        {text}
      </p>
      {isFinal ? (
        <div className="mt-10 flex flex-col items-center gap-4">
          <div className="border border-[#8b2d26]/65 px-5 py-2 font-mono text-xs tracking-[0.32em] text-[#e6e2da]/85">
            CASE STATUS: UNRESOLVED
          </div>
          <button
            type="button"
            onClick={onReturnMenu}
            className="cursor-pointer border border-[#e6e2da]/25 px-6 py-2 font-mono text-[11px] tracking-[0.26em] hover:border-[#8b2d26]"
          >
            RETURN TO MENU
          </button>
        </div>
      ) : (
        <p className="mt-10 font-mono text-[10px] tracking-[0.26em] text-[#e6e2da]/35">
          CLICK / TAP TO CONTINUE ({step + 1}/{totalSteps})
        </p>
      )}
    </div>
  );
};

export const ExitScreen: React.FC<{ onReturn: () => void }> = ({ onReturn }) => (
  <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#070809] px-8 text-center text-[#e6e2da]">
    <p className="font-serif text-sm tracking-[0.35em] text-[#8b2d26]">消えた記録</p>
    <p className="mt-3 font-mono text-xs tracking-[0.24em] text-[#e6e2da]/70">
      RECORD CLOSED — SAFE TO EXIT
    </p>
    <button
      type="button"
      onClick={onReturn}
      className="mt-8 cursor-pointer border border-[#e6e2da]/25 px-5 py-2 font-mono text-[11px] tracking-[0.26em] hover:border-[#8b2d26]"
    >
      REOPEN FILE
    </button>
  </div>
);
