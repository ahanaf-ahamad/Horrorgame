import { Volume2, VolumeX, RotateCcw, X } from 'lucide-react';
import type { GameSettings, GameSnapshot, QualityMode, SaveSlotSummary, TouchMode } from '../types';

interface MainMenuProps {
  hasAnySave: boolean;
  muted: boolean;
  onNewGame: () => void;
  onContinue: () => void;
  onLoad: () => void;
  onSettings: () => void;
  onCredits: () => void;
  onToggleMute: () => void;
  onHover: () => void;
}

export function MainMenu({
  hasAnySave,
  muted,
  onNewGame,
  onContinue,
  onLoad,
  onSettings,
  onCredits,
  onToggleMute,
  onHover,
}: MainMenuProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      <div className="tsuki-menu-scrim pointer-events-none absolute inset-0" />

      <div className="relative flex h-full w-full flex-col justify-between px-8 py-8 sm:px-14 sm:py-11">
        {/* Top quiet line */}
        <div className="flex items-center justify-between">
          <span className="text-xs tracking-[0.26em] text-[#ece8df]/60 uppercase">
            Suginami Suburb · Part I
          </span>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-[#ece8df]/18 bg-[#0b0d12]/70 text-[#ece8df]/85 transition-colors hover:border-[#ece8df]/45 hover:text-white focus-visible:outline-2 focus-visible:outline-[#d95d4c]"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>

        {/* Left-anchored title & clean editorial action stack */}
        <div className="my-auto max-w-md">
          <p className="font-serif text-lg tracking-[0.42em] text-[#d95d4c]">月影</p>
          <h1
            className="mt-1 font-serif text-5xl font-semibold tracking-[0.04em] text-[#f5f2eb] sm:text-6xl"
            style={{ textWrap: 'balance' }}
          >
            Tsukikage
          </h1>
          <p className="mt-2 text-sm tracking-[0.18em] text-[#ece8df]/70 uppercase">
            After the Bell
          </p>

          <nav className="pointer-events-auto mt-9 flex flex-col items-start gap-2.5">
            <MenuButton label="New Game" primary onClick={onNewGame} onHover={onHover} />
            {hasAnySave && (
              <MenuButton label="Continue" onClick={onContinue} onHover={onHover} />
            )}
            <MenuButton label="Load Save" onClick={onLoad} onHover={onHover} />
            <MenuButton label="Settings" onClick={onSettings} onHover={onHover} />
            <MenuButton label="Credits" onClick={onCredits} onHover={onHover} />
          </nav>
        </div>

        {/* Quiet bottom metadata */}
        <div className="flex items-center justify-between text-xs text-[#ece8df]/50">
          <span>First-Person Psychological Horror</span>
          <span>Desktop &amp; Android Landscape</span>
        </div>
      </div>
    </div>
  );
}

function MenuButton({
  label,
  primary,
  onClick,
  onHover,
}: {
  label: string;
  primary?: boolean;
  onClick: () => void;
  onHover: () => void;
}) {
  return (
    <button
      type="button"
      onMouseEnter={onHover}
      onClick={onClick}
      className={`group flex min-h-[44px] items-center gap-3 whitespace-nowrap pr-6 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-[#d95d4c] ${
        primary
          ? 'text-lg font-medium text-[#f5f2eb] hover:text-[#ff8978]'
          : 'text-[15px] font-normal text-[#ece8df]/72 hover:text-[#f5f2eb]'
      }`}
    >
      <span
        aria-hidden="true"
        className={`h-[1.5px] transition-all duration-150 ${
          primary
            ? 'w-7 bg-[#d95d4c] group-hover:w-11'
            : 'w-3 bg-[#ece8df]/30 group-hover:w-7 group-hover:bg-[#d95d4c]'
        }`}
      />
      <span>{label}</span>
    </button>
  );
}

export function LoadingScreen({
  progress,
  hint,
  sceneLabel,
  chapterLabel,
}: {
  progress: number;
  hint: string;
  sceneLabel?: string;
  chapterLabel?: string;
}) {
  const clamped = Math.max(0, Math.min(1, progress));
  const pct = Math.round(clamped * 100);
  const ringCircumference = 2 * Math.PI * 52;
  const ringOffset = ringCircumference * (1 - clamped);
  const statusLine =
    pct < 28
      ? 'Preparing atmosphere'
      : pct < 56
        ? 'Shaping Suginami streets'
        : pct < 84
          ? 'Tuning room acoustics'
          : sceneLabel
            ? `Entering ${sceneLabel}`
            : 'Opening chapter';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Loading ${pct}%`}
      className="fixed inset-0 z-30 flex flex-col justify-between overflow-hidden bg-[#050608] text-[#ece8df]"
    >
      {/* Layered atmospheric backdrop */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_46%,rgba(217,93,76,0.12)_0%,rgba(16,20,28,0.45)_38%,rgba(5,6,8,0.98)_76%)]" />
      <div className="tsuki-rain-veil pointer-events-none absolute inset-0 opacity-60" />
      <div className="tsuki-grain pointer-events-none absolute inset-0 opacity-30" />
      <div className="tsuki-vignette pointer-events-none absolute inset-0" />

      {/* Top quiet editorial bar */}
      <header className="relative z-10 flex items-center justify-between px-8 pt-7 text-xs sm:px-14 sm:pt-9">
        <div className="flex items-center gap-2.5 tracking-[0.24em] text-[#ece8df]/55 uppercase">
          <span>Suginami Suburb</span>
          <span aria-hidden="true">·</span>
          <span>{chapterLabel || 'Part I'}</span>
        </div>
        <div className="flex items-center gap-2.5 font-serif text-xs tracking-[0.26em] text-[#ece8df]/70">
          <span className="text-[#d95d4c]">月影</span>
          <span aria-hidden="true" className="text-[#ece8df]/30">·</span>
          <span className="uppercase">After the Bell</span>
        </div>
      </header>

      {/* Center eclipse seal & film intertitle lore note */}
      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-8 text-center">
        <div className="relative flex h-36 w-36 items-center justify-center sm:h-40 sm:w-40">
          {/* Breathing vermilion moon halo */}
          <div className="tsuki-eclipse-glow absolute inset-2 rounded-full bg-[radial-gradient(circle,rgba(217,93,76,0.22)_0%,rgba(217,93,76,0.06)_48%,transparent_72%)]" />

          {/* Precision SVG eclipse progress ring */}
          <svg
            viewBox="0 0 120 120"
            className="h-full w-full -rotate-90"
            aria-hidden="true"
          >
            <circle
              cx="60"
              cy="60"
              r="52"
              fill="rgba(8,9,13,0.72)"
              stroke="rgba(236,232,223,0.12)"
              strokeWidth="1"
            />
            <circle
              cx="60"
              cy="60"
              r="45"
              fill="none"
              stroke="rgba(236,232,223,0.07)"
              strokeWidth="0.75"
              strokeDasharray="2 5"
            />
            <circle
              cx="60"
              cy="60"
              r="52"
              fill="none"
              stroke="#d95d4c"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringOffset}
              className="transition-[stroke-dashoffset] duration-150 ease-out"
            />
          </svg>

          {/* Inner crescent silhouette + Japanese seal */}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-serif text-2xl tracking-[0.22em] text-[#f5f2eb] drop-shadow-[0_0_12px_rgba(217,93,76,0.35)] sm:text-[26px]">
              月影
            </span>
          </div>
        </div>

        <h2 className="mt-5 font-serif text-2xl font-medium tracking-[0.12em] text-[#f5f2eb] sm:text-3xl">
          Tsukikage
        </h2>

        <div className="mt-5 flex max-w-xl items-center gap-4 border-l border-[#d95d4c]/65 pl-4 text-left">
          <p className="font-serif text-sm leading-relaxed text-[#ece8df]/82 sm:text-base">
            {hint}
          </p>
        </div>
      </main>

      {/* Bottom architectural loading rail */}
      <footer className="relative z-10 px-8 pb-7 sm:px-14 sm:pb-10">
        <div className="mb-2.5 flex items-baseline justify-between gap-4 text-xs">
          <span className="tracking-[0.18em] text-[#ece8df]/70 uppercase">
            {statusLine}
          </span>
          <span className="font-mono text-sm tabular-nums text-[#f5f2eb]">
            {String(pct).padStart(2, '0')}%
          </span>
        </div>

        <div className="relative h-[2px] w-full overflow-hidden bg-[#ece8df]/14">
          <div
            className="h-full w-full bg-gradient-to-r from-[#8f382e] via-[#d95d4c] to-[#f49f92] transition-transform duration-150 ease-out"
            style={{
              transform: `scaleX(${Math.max(0.01, clamped)})`,
              transformOrigin: 'left',
            }}
          />
        </div>

        <div className="mt-3 flex items-center justify-between text-[11px] tracking-[0.14em] text-[#ece8df]/42">
          <span>Headphones recommended for spatial audio</span>
          <span className="hidden sm:inline">Press Space or E to advance story text</span>
        </div>
      </footer>
    </div>
  );
}

export function BlackStoryScreen({
  title,
  text,
  index,
  total,
  ctaLabel,
  onAdvance,
}: {
  title?: string;
  text: string;
  index: number;
  total: number;
  ctaLabel: string;
  onAdvance: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onAdvance}
      className="fixed inset-0 z-30 flex flex-col items-center justify-center bg-[#040508] px-8 text-center focus-visible:outline-none"
    >
      {title && (
        <span className="mb-5 text-xs tracking-[0.3em] text-[#d95d4c] uppercase">{title}</span>
      )}
      <p className="max-w-2xl font-serif text-xl leading-[1.85] text-[#f0ece3] sm:text-2xl">
        {text}
      </p>
      <div className="mt-12 flex items-center gap-4 text-xs tracking-[0.18em] text-[#ece8df]/45 uppercase">
        <span className="font-mono tabular-nums">
          {index + 1} / {total}
        </span>
        <span aria-hidden="true">·</span>
        <span>{ctaLabel}</span>
      </div>
    </button>
  );
}

export function PauseMenu({
  snap,
  onResume,
  onSave,
  onLoad,
  onSettings,
  onMenu,
}: {
  snap: GameSnapshot;
  onResume: () => void;
  onSave: () => void;
  onLoad: () => void;
  onSettings: () => void;
  onMenu: () => void;
}) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#050609]/82 px-6">
      <div className="w-full max-w-sm border border-[#ece8df]/15 bg-[#0c0e13] px-8 py-7">
        <p className="text-xs tracking-[0.24em] text-[#d95d4c] uppercase">{snap.chapterLabel}</p>
        <h2 className="mt-1 font-serif text-3xl text-[#f5f2eb]">Paused</h2>
        <p className="mt-1 text-xs text-[#ece8df]/55">
          {snap.sceneLabel} · <span className="font-mono tabular-nums">{snap.clockText}</span>
        </p>

        <div className="mt-6 flex flex-col divide-y divide-[#ece8df]/10 border-t border-b border-[#ece8df]/10">
          <PauseRow label="Resume" onClick={onResume} accent />
          <PauseRow label="Save Game" onClick={onSave} />
          <PauseRow label="Load Game" onClick={onLoad} />
          <PauseRow label="Settings" onClick={onSettings} />
          <PauseRow label="Return to Title" onClick={onMenu} />
        </div>
      </div>
    </div>
  );
}

function PauseRow({
  label,
  onClick,
  accent,
}: {
  label: string;
  onClick: () => void;
  accent?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-[46px] w-full items-center justify-between text-left text-sm transition-colors hover:text-white ${
        accent ? 'font-medium text-[#ff9384]' : 'text-[#ece8df]/80'
      }`}
    >
      <span>{label}</span>
    </button>
  );
}

export function SaveLoadModal({
  mode,
  slots,
  onSelect,
  onClose,
}: {
  mode: 'save' | 'load';
  slots: SaveSlotSummary[];
  onSelect: (index: number) => void;
  onClose: () => void;
}) {
  return (
    <ModalFrame title={mode === 'save' ? 'Save Progress' : 'Load Save'} onClose={onClose}>
      <div className="flex flex-col gap-3">
        {slots.map((slot) => {
          const disabled = mode === 'load' && slot.empty;
          return (
            <button
              key={slot.index}
              type="button"
              disabled={disabled}
              onClick={() => onSelect(slot.index)}
              className="flex min-h-[60px] w-full items-center justify-between border border-[#ece8df]/14 bg-[#12151c] px-4 py-3 text-left transition-colors hover:border-[#d95d4c]/70 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <div>
                <p className="text-sm font-medium text-[#f5f2eb]">
                  Slot {slot.index + 1} · {slot.stageLabel}
                </p>
                <p className="mt-0.5 text-xs text-[#ece8df]/55">{slot.locationLabel}</p>
              </div>
              <span className="font-mono text-xs text-[#ece8df]/65 tabular-nums">
                {slot.clockText}
              </span>
            </button>
          );
        })}
      </div>
    </ModalFrame>
  );
}

export function SettingsModal({
  settings,
  onChange,
  onClose,
  onOpenMaterialDebug,
}: {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onClose: () => void;
  onOpenMaterialDebug?: () => void;
}) {
  const qualities: QualityMode[] = ['balanced', 'high', 'ultra'];
  const touchModes: TouchMode[] = ['auto', 'on', 'off'];
  return (
    <ModalFrame title="Settings" onClose={onClose}>
      <div className="flex flex-col gap-5 text-sm">
        <label className="block">
          <div className="mb-2 flex justify-between text-xs text-[#ece8df]/75">
            <span>Look Sensitivity</span>
            <span className="font-mono tabular-nums">{settings.sensitivity.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.35}
            max={2.2}
            step={0.05}
            value={settings.sensitivity}
            onChange={(e) => onChange({ ...settings, sensitivity: parseFloat(e.target.value) })}
            className="tsuki-range"
          />
        </label>

        <label className="block">
          <div className="mb-2 flex justify-between text-xs text-[#ece8df]/75">
            <span>Master Volume</span>
            <span className="font-mono tabular-nums">{Math.round(settings.volume * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={settings.volume}
            onChange={(e) => onChange({ ...settings, volume: parseFloat(e.target.value) })}
            className="tsuki-range"
          />
        </label>

        <label className="block">
          <div className="mb-2 flex justify-between text-xs text-[#ece8df]/75">
            <span>Exposure / Brightness</span>
            <span className="font-mono tabular-nums">{settings.brightness.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.75}
            max={1.35}
            step={0.05}
            value={settings.brightness}
            onChange={(e) => onChange({ ...settings, brightness: parseFloat(e.target.value) })}
            className="tsuki-range"
          />
        </label>

        <label className="block">
          <div className="mb-2 flex justify-between text-xs text-[#ece8df]/75">
            <span>Field of View (Vertical)</span>
            <span className="font-mono tabular-nums">
              {Math.round(settings.fov)}° · ~{Math.round((2 * Math.atan(Math.tan((settings.fov * Math.PI) / 360) * (16 / 9)) * 180) / Math.PI)}° horiz
            </span>
          </div>
          <input
            type="range"
            min={45}
            max={70}
            step={1}
            value={settings.fov}
            onChange={(e) => onChange({ ...settings, fov: parseFloat(e.target.value) })}
            className="tsuki-range"
          />
        </label>

        <div>
          <span className="mb-2 block text-xs text-[#ece8df]/75">Graphics Quality</span>
          <div className="grid grid-cols-3 gap-2">
            {qualities.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onChange({ ...settings, quality: q })}
                className={`min-h-[40px] border text-xs capitalize transition-colors ${
                  settings.quality === q
                    ? 'border-[#d95d4c] bg-[#d95d4c]/18 text-[#f5f2eb]'
                    : 'border-[#ece8df]/15 text-[#ece8df]/65 hover:text-white'
                }`}
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onChange({ ...settings, headBob: !settings.headBob })}
            className={`min-h-[40px] border px-2 text-xs transition-colors ${
              settings.headBob
                ? 'border-[#d95d4c] bg-[#d95d4c]/18 text-[#f5f2eb]'
                : 'border-[#ece8df]/15 text-[#ece8df]/65 hover:text-white'
            }`}
          >
            Bob: {settings.headBob ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            onClick={() => onChange({ ...settings, ps1Mode: !settings.ps1Mode })}
            className={`min-h-[40px] border px-2 text-xs transition-colors ${
              settings.ps1Mode
                ? 'border-[#d95d4c] bg-[#d95d4c]/18 text-[#f5f2eb]'
                : 'border-[#ece8df]/15 text-[#ece8df]/65 hover:text-white'
            }`}
          >
            PS1: {settings.ps1Mode ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            onClick={() => onChange({ ...settings, scaleDebug: !settings.scaleDebug })}
            className={`min-h-[40px] border px-2 text-xs transition-colors ${
              settings.scaleDebug
                ? 'border-[#d95d4c] bg-[#d95d4c]/18 text-[#f5f2eb]'
                : 'border-[#ece8df]/15 text-[#ece8df]/65 hover:text-white'
            }`}
          >
            Grid (G): {settings.scaleDebug ? 'On' : 'Off'}
          </button>
        </div>

        {onOpenMaterialDebug && (
          <button
            type="button"
            onClick={onOpenMaterialDebug}
            className="min-h-[40px] w-full border border-[#ece8df]/22 bg-[#141820] px-3 text-xs font-medium tracking-wide text-[#ece8df]/90 transition-colors hover:border-[#d95d4c] hover:text-white"
          >
            Inspect PBR Materials Studio (M)
          </button>
        )}

        <div>
          <span className="mb-2 block text-xs text-[#ece8df]/75">Touch Controls</span>
          <div className="grid grid-cols-3 gap-2">
            {touchModes.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onChange({ ...settings, touchMode: m })}
                className={`min-h-[40px] border text-xs capitalize transition-colors ${
                  settings.touchMode === m
                    ? 'border-[#d95d4c] bg-[#d95d4c]/18 text-[#f5f2eb]'
                    : 'border-[#ece8df]/15 text-[#ece8df]/65 hover:text-white'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      </div>
    </ModalFrame>
  );
}

export function CreditsModal({ onClose }: { onClose: () => void }) {
  return (
    <ModalFrame title="Credits" onClose={onClose}>
      <div className="space-y-4 text-sm leading-relaxed text-[#ece8df]/75">
        <p className="font-serif text-lg text-[#f5f2eb]">Tsukikage (月影) — After the Bell</p>
        <p>Part I playable vertical slice featuring Ren Takashi, Kenji Sato, and Aoi Morita.</p>
        <p className="text-xs text-[#ece8df]/55">
          All 3D geometry, paired PBR canvas textures, lighting rigs, and procedural audio are synthesized locally for smooth desktop and Android landscape play.
        </p>
      </div>
    </ModalFrame>
  );
}

function ModalFrame({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#050609]/82 px-5">
      <div className="w-full max-w-md border border-[#ece8df]/16 bg-[#0c0e13] px-6 py-6 sm:px-7">
        <div className="mb-5 flex items-center justify-between border-b border-[#ece8df]/10 pb-3">
          <h2 className="font-serif text-2xl text-[#f5f2eb]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-10 w-10 items-center justify-center text-[#ece8df]/65 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function RotateDeviceGuard() {
  return (
    <div className="tsuki-rotate-guard fixed inset-0 z-[80] flex-col items-center justify-center bg-[#06070a] px-8 text-center">
      <RotateCcw className="h-8 w-8 text-[#d95d4c]" />
      <p className="mt-4 font-serif text-2xl text-[#f5f2eb]">Rotate to Landscape</p>
      <p className="mt-2 max-w-xs text-sm text-[#ece8df]/65">
        Tsukikage is built for widescreen landscape play on desktop and Android.
      </p>
    </div>
  );
}
