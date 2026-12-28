import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  EyeOff,
  Flashlight,
  Footprints,
  Hand,
  Pause,
  RotateCw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { createMallEngine, type MallEngineController } from './mall/mallEngine';
import { loadMallSave } from './mall/mallStorage';
import type {
  CameraMode,
  GraphicsPreset,
  MallSettings,
  MallSnapshot,
} from './mall/mallTypes';

type ActiveModal = 'none' | 'notes' | 'settings' | 'controls';
type TouchPref = 'auto' | 'on' | 'off';

function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function detectTouch(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0
  );
}

function requestLandscapeLock(): void {
  try {
    const orient = screen.orientation as unknown as { lock?: (mode: string) => Promise<void> };
    orient?.lock?.('landscape')?.catch(() => {});
  } catch {
    // Ignore unsupported orientation lock on desktop/Safari
  }
}

const INITIAL_SETTINGS: MallSettings = loadMallSave().settings;

const INITIAL_SNAPSHOT: MallSnapshot = {
  phase: 'title',
  elapsedSeconds: 0,
  tasks: {
    breakerRestored: false,
    receiptChecked: false,
    keyKonbini: false,
    keyArcade: false,
    keyPolice: false,
    keysCollected: 0,
    cctvWatched: false,
    shutterUnlocked: false,
    tasksCompleted: 0,
  },
  objectiveText: 'Check the Konbini checkout register (West Wing)',
  prompt: null,
  subtitle: null,
  subtitleTone: 'normal',
  prologueIndex: 0,
  prologueTotal: 4,
  prologueHeading: 'OCTOBER 17 · 23:47',
  prologueText: '',
  isCrouching: false,
  isRunning: false,
  isHidden: false,
  flashlightOn: true,
  stamina: 1,
  threat: 0,
  stalkerChasing: false,
  scareActive: false,
  clues: [],
  hasCheckpoint: false,
  bestEscapeSeconds: null,
  trueEndingUnlocked: false,
  endingText: '',
};

export function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MallEngineController | null>(null);

  const [snap, setSnap] = useState<MallSnapshot>(INITIAL_SNAPSHOT);
  const [settings, setSettings] = useState<MallSettings>(INITIAL_SETTINGS);
  const [modal, setModal] = useState<ActiveModal>('none');
  const [contextLost, setContextLost] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [touchPref, setTouchPref] = useState<TouchPref>('auto');

  // Virtual thumbstick refs & visual knob offset
  const stickId = useRef<number | null>(null);
  const stickCenter = useRef({ x: 0, y: 0 });
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  // Multi-touch right-side camera drag pad refs
  const lookId = useRef<number | null>(null);
  const lookPrev = useRef({ x: 0, y: 0 });

  const showTouch = touchPref === 'on' || (touchPref === 'auto' && isTouchDevice);

  useEffect(() => {
    setIsTouchDevice(detectTouch());
    const mq = window.matchMedia?.('(pointer: coarse)');
    const cb = () => setIsTouchDevice(detectTouch());
    mq?.addEventListener?.('change', cb);
    return () => mq?.removeEventListener?.('change', cb);
  }, []);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = createMallEngine(
      el,
      (next) => setSnap(next),
      (lost) => setContextLost(lost)
    );
    engineRef.current = engine;
    setSettings({ ...engine.getSettings() });
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Tab' && snap.phase === 'playing') {
        e.preventDefault();
        setModal((m) => (m === 'notes' ? 'none' : 'notes'));
      } else if (e.code === 'Escape' && modal !== 'none') {
        setModal('none');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [snap.phase, modal]);

  useEffect(() => {
    if (snap.phase !== 'playing') {
      engineRef.current?.setMoveVector(0, 0);
      engineRef.current?.setRunning(false);
      stickId.current = null;
      lookId.current = null;
      setKnob({ x: 0, y: 0 });
    }
    if (snap.phase === 'title' || snap.phase === 'caught' || snap.phase === 'escaped') {
      setModal('none');
    }
  }, [snap.phase]);

  const applySetting = (partial: Partial<MallSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
    engineRef.current?.updateSettings(partial);
  };

  // --- Virtual Joystick ---
  const moveStick = (cx: number, cy: number) => {
    const maxR = 40;
    const dx = cx - stickCenter.current.x;
    const dy = cy - stickCenter.current.y;
    const dist = Math.hypot(dx, dy);
    const mag = Math.min(dist, maxR);
    const nx = dist > 0.001 ? dx / dist : 0;
    const ny = dist > 0.001 ? dy / dist : 0;
    setKnob({ x: nx * mag, y: ny * mag });
    engineRef.current?.setMoveVector((nx * mag) / maxR, (ny * mag) / maxR);
  };

  const onStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (stickId.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    stickId.current = e.pointerId;
    const r = e.currentTarget.getBoundingClientRect();
    stickCenter.current = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    moveStick(e.clientX, e.clientY);
  };

  const onStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== stickId.current) return;
    e.stopPropagation();
    moveStick(e.clientX, e.clientY);
  };

  const onStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== stickId.current) return;
    e.stopPropagation();
    stickId.current = null;
    setKnob({ x: 0, y: 0 });
    engineRef.current?.setMoveVector(0, 0);
  };

  // --- Right-side Multi-Touch Look Pad ---
  const onLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookId.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    lookId.current = e.pointerId;
    lookPrev.current = { x: e.clientX, y: e.clientY };
  };
  const onLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookId.current) return;
    const dx = e.clientX - lookPrev.current.x;
    const dy = e.clientY - lookPrev.current.y;
    lookPrev.current = { x: e.clientX, y: e.clientY };
    engineRef.current?.addLookDelta(dx * 1.15, dy * 1.15);
  };
  const onLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookId.current) return;
    lookId.current = null;
  };

  const foundCount = snap.clues.filter((c) => c.found).length;
  const dangerAlpha =
    snap.phase === 'playing' ? Math.min(0.68, Math.max(0, (snap.threat - 0.14) * 0.85)) : 0;

  const taskSteps = [
    snap.tasks.receiptChecked,
    snap.tasks.breakerRestored,
    snap.tasks.cctvWatched,
    snap.tasks.shutterUnlocked,
  ];

  const subtitleToneClass =
    snap.subtitleTone === 'warn'
      ? 'border-[#b83227] text-[#f5cac4]'
      : snap.subtitleTone === 'twist'
      ? 'border-[#d4a44c] text-[#fae9c5]'
      : snap.subtitleTone === 'clue'
      ? 'border-[#6ee7b7] text-[#d8f7ea]'
      : 'border-white/35 text-[#ebe5d8]';

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#090b0f] text-[#ede8dc] select-none">
      {/* Live 3D Mall Canvas */}
      <div
        ref={mountRef}
        className={`absolute inset-0 ${
          settings.graphicsPreset === 'ps1' ? 'game-canvas-pixelated' : ''
        }`}
      />

      {/* Compositor-safe horror atmosphere layers */}
      <div className="pointer-events-none absolute inset-0 game-vignette" />
      <div className="pointer-events-none absolute inset-0 game-film-grain" />
      {settings.vhsOverlay && (
        <div className="pointer-events-none absolute inset-0 game-crt-overlay" />
      )}

      {/* Crimson chase vignette */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-150"
        style={{
          opacity: dangerAlpha,
          background:
            'radial-gradient(ellipse at center, rgba(160,16,12,0) 34%, rgba(140,14,12,0.88) 100%)',
        }}
      />

      {/* Jumpscare flash */}
      {snap.scareActive && (
        <div className="pointer-events-none absolute inset-0 z-30 bg-[#a81410]/65 animate-scare-flash" />
      )}

      {/* Full right-half touch-drag look pad */}
      {snap.phase === 'playing' && showTouch && modal === 'none' && (
        <div
          className="absolute inset-y-0 right-0 z-10 w-[56%]"
          onPointerDown={onLookDown}
          onPointerMove={onLookMove}
          onPointerUp={onLookUp}
          onPointerCancel={onLookUp}
        />
      )}

      {/* Fixed Landscape Orientation Guard (Phones held vertically) */}
      <div className="landscape-guard fixed inset-0 z-[100] flex-col items-center justify-center bg-[#090b0f] p-8 text-center">
        <RotateCw className="h-10 w-10 text-[#b83227] animate-phone-hint" />
        <h2 className="mt-5 font-display text-2xl tracking-[0.2em] uppercase text-[#f0e9dc]">
          Rotate Device
        </h2>
        <p className="mt-2 max-w-xs text-xs leading-relaxed tracking-wide text-[#9aa5b5]">
          CLOSED: 23:47 is locked to landscape mode for desktop and Android
          horror immersion.
        </p>
      </div>

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#090b0f]/95 p-6">
          <div className="max-w-sm border border-[#b83227]/60 bg-[#12151d] p-6 text-center">
            <h2 className="font-display text-xl tracking-[0.16em] uppercase text-[#f0e9dc]">
              Signal Interrupted
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#a8b3c2]">
              Graphics memory was paused by your device. Return momentarily or
              reload to resume your shift.
            </p>
          </div>
        </div>
      )}

      {/* ==================== AAA HORROR TITLE SCREEN ==================== */}
      {snap.phase === 'title' && modal === 'none' && (
        <div className="absolute inset-0 z-20 flex flex-col justify-between bg-gradient-to-r from-[#07090d]/85 via-[#07090d]/35 to-transparent px-8 sm:px-14 md:px-20 py-7">
          {/* Subtle top stamp */}
          <div className="flex items-center justify-between text-[11px] tracking-[0.3em] uppercase text-[#a3adb8] horror-text-shadow">
            <span>Aoba Arcade Plaza · 2001</span>
            <button
              type="button"
              onClick={() => applySetting({ muted: !settings.muted })}
              className="flex min-h-[38px] items-center gap-2 text-[#d0c8b8] hover:text-white"
            >
              {settings.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              <span className="font-mono text-[10px]">
                {settings.muted ? 'SOUND OFF' : 'SOUND ON'}
              </span>
            </button>
          </div>

          {/* Center-Left Editorial Horror Title Block — ZERO web boxes */}
          <div className="relative my-auto max-w-lg">
            {/* Subtle Japanese kanji watermark behind English title */}
            <div
              className="pointer-events-none absolute -top-10 -left-3 font-jp text-7xl sm:text-8xl font-bold tracking-[0.22em] text-[#b83227]/22 select-none"
              aria-hidden="true"
            >
              閉館後
            </div>
            <p className="relative font-mono text-[11px] tracking-[0.36em] uppercase text-[#cf493c] horror-text-shadow">
              Tape 04 · Security Log
            </p>
            <h1 className="relative mt-1.5 font-display text-4xl sm:text-6xl md:text-7xl font-bold tracking-[0.14em] text-[#f5eee1] horror-title-glow leading-none">
              CLOSED
            </h1>
            <div className="relative mt-2 flex items-center gap-4">
              <span className="h-[1px] w-14 bg-[#b83227]" />
              <span className="font-mono text-lg sm:text-2xl tracking-[0.28em] text-[#e0cfb2] horror-text-shadow tabular-nums">
                23:47
              </span>
            </div>

            {/* Pure Floating Horror Menu Stack */}
            <nav className="relative mt-8 flex flex-col items-start gap-1">
              <button
                type="button"
                onClick={() => {
                  requestLandscapeLock();
                  engineRef.current?.startNewGame();
                }}
                className="group flex min-h-[44px] items-center gap-3 pr-6 text-left text-base sm:text-lg font-display tracking-[0.24em] uppercase text-[#f7efe0] hover:text-[#ff6a5c] transition-colors horror-text-shadow"
              >
                <span className="h-[2px] w-5 bg-[#b83227] transition-all group-hover:w-9" />
                <span>New Shift</span>
              </button>

              {snap.hasCheckpoint && (
                <button
                  type="button"
                  onClick={() => {
                    requestLandscapeLock();
                    engineRef.current?.continueGame();
                  }}
                  className="group flex min-h-[42px] items-center gap-3 pr-6 text-left text-sm sm:text-base font-display tracking-[0.24em] uppercase text-[#e6c88a] hover:text-white transition-colors horror-text-shadow"
                >
                  <span className="h-[1px] w-4 bg-[#c99c4a]/70 transition-all group-hover:w-8" />
                  <span>Continue</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  engineRef.current?.playUiTick();
                  setModal('settings');
                }}
                className="group flex min-h-[40px] items-center gap-3 pr-6 text-left text-sm font-display tracking-[0.24em] uppercase text-[#c4ccd6] hover:text-white transition-colors horror-text-shadow"
              >
                <span className="h-[1px] w-3 bg-white/35 transition-all group-hover:w-7 group-hover:bg-[#b83227]" />
                <span>Settings</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  engineRef.current?.playUiTick();
                  setModal('controls');
                }}
                className="group flex min-h-[40px] items-center gap-3 pr-6 text-left text-sm font-display tracking-[0.24em] uppercase text-[#c4ccd6] hover:text-white transition-colors horror-text-shadow"
              >
                <span className="h-[1px] w-3 bg-white/35 transition-all group-hover:w-7 group-hover:bg-[#b83227]" />
                <span>Controls</span>
              </button>
            </nav>
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono tracking-[0.16em] text-[#8d97a6] tabular-nums horror-text-shadow">
            <span>
              {snap.bestEscapeSeconds !== null
                ? `BEST ESCAPE  ${formatTime(snap.bestEscapeSeconds)}`
                : 'HEADPHONES RECOMMENDED'}
            </span>
            <span className="uppercase">Landscape · First-Person</span>
          </div>
        </div>
      )}

      {/* ==================== CINEMATIC LETTERBOX PROLOGUE ==================== */}
      {snap.phase === 'prologue' && (
        <div className="absolute inset-0 z-20 flex flex-col justify-between">
          {/* Top Cinema Bar */}
          <div className="h-[11vh] min-h-[48px] bg-[#050608] flex items-center justify-between px-7">
            <span className="font-mono text-[11px] tracking-[0.28em] uppercase text-[#b83227]">
              {snap.prologueHeading}
            </span>
            <span className="font-mono text-[11px] tracking-[0.2em] text-[#808b99] tabular-nums">
              {snap.prologueIndex + 1} / {snap.prologueTotal}
            </span>
          </div>

          {/* Bottom Cinema Bar with narration */}
          <div className="min-h-[112px] bg-[#050608]/95 px-7 py-5 flex items-center justify-between gap-6 border-t border-white/10">
            <p className="max-w-3xl text-sm sm:text-base leading-relaxed text-[#ece5d7]">
              {snap.prologueText}
            </p>
            <div className="flex shrink-0 items-center gap-3">
              <button
                type="button"
                onClick={() => engineRef.current?.nextPrologue()}
                className="min-h-[44px] border border-[#b83227] bg-[#b83227]/90 px-5 text-xs font-mono tracking-[0.18em] uppercase text-white hover:bg-[#d1392d]"
              >
                {snap.prologueIndex + 1 < snap.prologueTotal ? 'Next' : 'Begin'}
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.skipPrologue()}
                className="min-h-[44px] px-3 text-xs font-mono tracking-[0.18em] uppercase text-[#98a3b3] hover:text-white"
              >
                Skip
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TWISTED CCTV REVEAL ==================== */}
      {snap.phase === 'cctv_reveal' && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#06100d]/95 p-6">
          <div className="w-full max-w-2xl border border-[#48d1a8]/55 bg-[#091612] p-6 sm:p-8 font-mono">
            <div className="flex items-center justify-between text-xs tracking-[0.22em] text-[#5ce8b8]">
              <span>CAM-04 · 23:12:44</span>
              <span className="text-[#ef4b3e]">● PLAYBACK</span>
            </div>
            <div className="mt-5 border-l-2 border-[#ef4b3e] pl-4 space-y-3 text-xs sm:text-sm leading-relaxed text-[#d7f0e5]">
              <p>
                Static washes across the feed. The steel entrance shutter slams
                down — locked from the <em>inside</em>.
              </p>
              <p>
                The figure turns slowly toward the camera lens. It wears your
                blue security jacket. On the chest pocket, the metal badge reads:
              </p>
              <p className="text-lg sm:text-2xl tracking-[0.2em] text-[#f5d58c] py-1">
                #04 — KENJI SATO
              </p>
              <p className="text-[#f5aaa2]">
                Date stamp: SIX DAYS AGO. The mall didn&apos;t call you in to
                close tonight. You never left.
              </p>
            </div>
            <div className="mt-7 flex justify-end">
              <button
                type="button"
                onClick={() => engineRef.current?.dismissCctvReveal()}
                className="min-h-[46px] border border-[#b83227] bg-[#b83227] px-6 text-xs tracking-[0.2em] uppercase text-white hover:bg-[#cf3b2e]"
              >
                Unlock the Exit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== PLAYING FIRST-PERSON HUD ==================== */}
      {snap.phase === 'playing' && (
        <>
          {/* Top-Left: Minimalist Closing Checklist */}
          <div className="pointer-events-none absolute safe-top safe-left z-20 max-w-[270px] sm:max-w-md">
            <div className="flex items-center gap-2.5">
              <div className="flex gap-1" aria-label="Closing progress">
                {taskSteps.map((done, i) => (
                  <span
                    key={i}
                    className={`h-[4px] w-5 transition-colors ${
                      done ? 'bg-[#48d1a8]' : 'bg-white/25'
                    }`}
                  />
                ))}
              </div>
              <span className="font-mono text-[11px] tracking-[0.16em] uppercase text-[#e6decb] tabular-nums horror-text-shadow">
                Closing {snap.tasks.tasksCompleted}/4
              </span>
            </div>
            <p className="mt-1.5 text-xs sm:text-sm text-[#e0d8c7] horror-text-shadow">
              {snap.objectiveText}
            </p>
            <div className="mt-1 flex items-center gap-3">
              {snap.isHidden && (
                <span className="flex items-center gap-1 font-mono text-[10px] tracking-[0.18em] uppercase text-[#b5d6f0]">
                  <EyeOff className="h-3.5 w-3.5" />
                  Hidden
                </span>
              )}
              {snap.stamina < 0.99 && (
                <div className="h-[2px] w-24 bg-white/20">
                  <div
                    className="h-full bg-[#e6c47c] transition-[width] duration-100"
                    style={{ width: `${Math.round(snap.stamina * 100)}%` }}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Top-Right: Discreet Icon Controls */}
          <div className="absolute safe-top safe-right z-20 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setModal((m) => (m === 'notes' ? 'none' : 'notes'))}
              className="flex h-11 min-w-[44px] items-center justify-center gap-1.5 border border-white/15 bg-[#0a0d12]/72 px-2.5 text-xs text-[#ece4d4] hover:border-white/40"
              aria-label="Case notes"
            >
              <BookOpen className="h-4 w-4" />
              <span className="hidden sm:inline font-mono text-[11px] tabular-nums">
                {foundCount}/4
              </span>
            </button>
            <button
              type="button"
              onClick={() => applySetting({ muted: !settings.muted })}
              className="flex h-11 w-11 items-center justify-center border border-white/15 bg-[#0a0d12]/72 text-[#ece4d4] hover:border-white/40"
              aria-label="Toggle sound"
            >
              {settings.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setModal('none');
                engineRef.current?.setPaused(true);
              }}
              className="flex h-11 w-11 items-center justify-center border border-white/15 bg-[#0a0d12]/72 text-[#ece4d4] hover:border-white/40"
              aria-label="Pause"
            >
              <Pause className="h-4 w-4" />
            </button>
          </div>

          {/* Minimal Center Reticle */}
          {modal === 'none' && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
              <span
                className={`rounded-full transition-all ${
                  snap.prompt
                    ? 'h-2.5 w-2.5 border border-[#f5d58c] bg-[#f5d58c]/35'
                    : 'h-1 w-1 bg-white/55'
                }`}
              />
            </div>
          )}

          {/* Contextual Interact Prompt */}
          {modal === 'none' && snap.prompt && (
            <div className="absolute left-1/2 top-[58%] -translate-x-1/2 z-20">
              <button
                type="button"
                onClick={() => engineRef.current?.triggerInteract()}
                className="flex min-h-[44px] items-center gap-3 border border-[#c99c4a]/65 bg-[#0b0e14]/88 px-4 hover:bg-[#151a24]"
              >
                <span className="font-mono text-[11px] font-semibold tracking-wider text-[#e8c68a]">
                  {showTouch ? 'TAP' : 'E'}
                </span>
                <span className="flex flex-col text-left leading-tight">
                  <span className="text-sm font-medium text-[#f4ede0]">
                    {snap.prompt.label}
                  </span>
                  {snap.prompt.sublabel && (
                    <span className="text-[11px] text-[#9aa8b8]">
                      {snap.prompt.sublabel}
                    </span>
                  )}
                </span>
              </button>
            </div>
          )}

          {/* Subtle Subtitle Bar */}
          {snap.subtitle && (
            <div className="pointer-events-none absolute left-1/2 safe-bottom -translate-x-1/2 z-20 w-[min(86vw,580px)] flex justify-center">
              <div
                className={`border-l-2 bg-[#07090d]/90 px-4 py-2 text-center text-xs sm:text-sm leading-snug ${subtitleToneClass}`}
              >
                {snap.subtitle}
              </div>
            </div>
          )}

          {/* Quiet Desktop Controls Bar */}
          {!showTouch && !snap.subtitle && modal === 'none' && (
            <div className="pointer-events-none absolute safe-bottom left-1/2 -translate-x-1/2 z-10 hidden md:flex items-center gap-5 font-mono text-[10px] tracking-[0.14em] uppercase text-[#8f9baa]">
              <span>WASD Move</span>
              <span>Drag Look</span>
              <span>E Interact</span>
              <span>F Flashlight</span>
              <span>Shift Run</span>
              <span>C Crouch</span>
              <span>Tab Notes</span>
            </div>
          )}

          {/* ==================== PRO ANDROID / TOUCH CONTROLS ==================== */}
          {showTouch && modal === 'none' && (
            <>
              {/* Precision Radial Left Thumbstick */}
              <div
                className="absolute safe-left safe-bottom z-20 flex h-[118px] w-[118px] items-center justify-center rounded-full border border-white/25 bg-[#080a0e]/50"
                onPointerDown={onStickDown}
                onPointerMove={onStickMove}
                onPointerUp={onStickUp}
                onPointerCancel={onStickUp}
              >
                {/* Directional hairline notches */}
                <span className="pointer-events-none absolute top-2 h-2 w-[1px] bg-white/30" />
                <span className="pointer-events-none absolute bottom-2 h-2 w-[1px] bg-white/30" />
                <span className="pointer-events-none absolute left-2 w-2 h-[1px] bg-white/30" />
                <span className="pointer-events-none absolute right-2 w-2 h-[1px] bg-white/30" />
                <div
                  className="h-11 w-11 rounded-full border border-[#e6d5b2]/80 bg-[#ebe2d0]/28"
                  style={{ transform: `translate3d(${knob.x}px, ${knob.y}px, 0)` }}
                />
              </div>

              {/* Curved Ergonomic Bottom-Right Thumb Arc */}
              <div className="absolute safe-right safe-bottom z-20 flex items-end gap-3">
                {/* Secondary lower buttons */}
                <div className="flex flex-col gap-2.5 pb-1">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleFlashlight()}
                    className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${
                      snap.flashlightOn
                        ? 'border-[#e6be70] bg-[#3b2e16]/88 text-[#ffe6a8]'
                        : 'border-white/20 bg-[#0b0e14]/78 text-[#929eab]'
                    }`}
                    aria-label="Toggle flashlight"
                  >
                    <Flashlight className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleCrouch()}
                    className={`flex h-12 w-12 items-center justify-center rounded-full border font-mono text-[10px] uppercase tracking-wider ${
                      snap.isCrouching
                        ? 'border-[#6ee7b7] bg-[#143028]/88 text-[#d7fff0]'
                        : 'border-white/20 bg-[#0b0e14]/78 text-[#d2cab9]'
                    }`}
                    aria-label="Toggle crouch"
                  >
                    {snap.isCrouching ? 'Low' : 'Duck'}
                  </button>
                </div>

                {/* Primary Interact & Hold-Run Stack */}
                <div className="flex flex-col items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.triggerInteract()}
                    className={`flex h-14 w-14 items-center justify-center rounded-full border transition-colors ${
                      snap.prompt
                        ? 'border-[#e8c68a] bg-[#b83227]/92 text-white'
                        : 'border-white/25 bg-[#0d1118]/78 text-[#dfd8c8]'
                    }`}
                    aria-label="Interact"
                  >
                    <Hand className="h-6 w-6" />
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => engineRef.current?.setRunning(true)}
                    onPointerUp={() => engineRef.current?.setRunning(false)}
                    onPointerCancel={() => engineRef.current?.setRunning(false)}
                    onPointerLeave={() => engineRef.current?.setRunning(false)}
                    className={`flex h-12 w-12 items-center justify-center rounded-full border ${
                      snap.isRunning
                        ? 'border-[#e6be70] bg-[#453214]/90 text-[#ffe6a8]'
                        : 'border-white/20 bg-[#0b0e14]/78 text-[#d2cab9]'
                    }`}
                    aria-label="Hold to run"
                  >
                    <Footprints className="h-5 w-5" />
                  </button>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {/* ==================== PAUSE ==================== */}
      {snap.phase === 'paused' && modal === 'none' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#07090d]/88 p-6">
          <div className="w-full max-w-xs border-l-2 border-[#b83227] pl-6">
            <h2 className="font-display text-3xl tracking-[0.22em] uppercase text-[#f4ede0]">
              Paused
            </h2>
            <p className="mt-1 font-mono text-[11px] tracking-[0.14em] text-[#9aa5b5] tabular-nums">
              {formatTime(snap.elapsedSeconds)} · TASKS {snap.tasks.tasksCompleted}/4
            </p>
            <div className="mt-6 flex flex-col items-start gap-2">
              <button
                type="button"
                onClick={() => engineRef.current?.setPaused(false)}
                className="min-h-[42px] font-display text-base tracking-[0.2em] uppercase text-[#f5eee0] hover:text-[#ff6a5c]"
              >
                Resume Shift
              </button>
              <button
                type="button"
                onClick={() => setModal('notes')}
                className="min-h-[40px] font-display text-sm tracking-[0.2em] uppercase text-[#c7d0db] hover:text-white"
              >
                Case Notes ({foundCount}/4)
              </button>
              <button
                type="button"
                onClick={() => setModal('settings')}
                className="min-h-[40px] font-display text-sm tracking-[0.2em] uppercase text-[#c7d0db] hover:text-white"
              >
                Settings
              </button>
              <button
                type="button"
                onClick={() => setModal('controls')}
                className="min-h-[40px] font-display text-sm tracking-[0.2em] uppercase text-[#c7d0db] hover:text-white"
              >
                Controls
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="mt-3 min-h-[40px] font-mono text-xs tracking-[0.18em] uppercase text-[#8f9baa] hover:text-white"
              >
                Return to Title
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== CAUGHT ==================== */}
      {snap.phase === 'caught' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#1e0605]/94 p-6">
          <div className="max-w-md text-center">
            <p className="font-mono text-xs tracking-[0.3em] uppercase text-[#e05b4f]">
              Shift Terminated
            </p>
            <h2 className="mt-2 font-display text-5xl tracking-[0.18em] uppercase text-[#f8ece9] horror-title-glow">
              Caught
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[#d9bbb7]">
              It smiled beneath the flickering fluorescents and took back your
              badge.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-4">
              <button
                type="button"
                onClick={() => engineRef.current?.retryCheckpoint()}
                className="min-h-[46px] border border-[#b83227] bg-[#b83227] px-6 font-mono text-xs tracking-[0.2em] uppercase text-white hover:bg-[#d13a2e]"
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="min-h-[46px] border border-white/25 px-6 font-mono text-xs tracking-[0.2em] uppercase text-[#e6d7d4] hover:border-white/55"
              >
                Title
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TWISTED ENDING ==================== */}
      {snap.phase === 'escaped' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#090d14]/94 p-6">
          <div className="max-w-xl border-l-2 border-[#b83227] pl-6 sm:pl-8">
            <p className="font-mono text-xs tracking-[0.3em] uppercase text-[#e6c47c]">
              {snap.trueEndingUnlocked ? 'True Ending · Tape 04 Complete' : 'Ending A · Escaped'}
            </p>
            <h2 className="mt-2 font-display text-3xl sm:text-5xl tracking-[0.14em] uppercase text-[#f5eee1]">
              {snap.trueEndingUnlocked ? '23:12 Never Ended' : 'After Closing'}
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[#ced6e0]">
              {snap.endingText}
            </p>
            <div className="mt-6 flex items-center gap-8 border-y border-white/15 py-3.5 font-mono tabular-nums text-xs">
              <div>
                <div className="text-[#8a97a8] uppercase">Shift Time</div>
                <div className="mt-0.5 text-lg text-[#f5eee1]">{formatTime(snap.elapsedSeconds)}</div>
              </div>
              <div>
                <div className="text-[#8a97a8] uppercase">Best</div>
                <div className="mt-0.5 text-lg text-[#e6c47c]">
                  {snap.bestEscapeSeconds !== null
                    ? formatTime(snap.bestEscapeSeconds)
                    : formatTime(snap.elapsedSeconds)}
                </div>
              </div>
              <div>
                <div className="text-[#8a97a8] uppercase">Evidence</div>
                <div className="mt-0.5 text-lg text-[#5ce8b8]">{foundCount} / 4</div>
              </div>
            </div>
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => engineRef.current?.startNewGame()}
                className="min-h-[44px] border border-[#b83227] bg-[#b83227] px-5 font-mono text-xs tracking-[0.18em] uppercase text-white hover:bg-[#d13a2e]"
              >
                Play Again
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="min-h-[44px] border border-white/25 px-5 font-mono text-xs tracking-[0.18em] uppercase text-[#ded6c6] hover:border-white/50"
              >
                Title
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: CASE NOTES ==================== */}
      {modal === 'notes' && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#07090d]/88 p-5">
          <div className="w-full max-w-lg max-h-[86vh] overflow-y-auto border border-white/15 bg-[#0e1118] p-6">
            <div className="flex items-center justify-between border-b border-white/15 pb-3">
              <h2 className="font-display text-xl tracking-[0.2em] uppercase text-[#f3eadb]">
                Case Notes
              </h2>
              <button
                type="button"
                onClick={() => setModal('none')}
                className="flex h-10 w-10 items-center justify-center text-[#b8c2ce] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-4">
              {snap.clues.map((c) => (
                <div
                  key={c.id}
                  className={`border-l-2 pl-3.5 py-1 ${
                    c.found ? 'border-[#b83227]' : 'border-white/15'
                  }`}
                >
                  <div className="font-mono text-[10px] tracking-[0.2em] uppercase text-[#8f9baa]">
                    {c.found ? c.tag : 'LOCKED'}
                  </div>
                  <h3 className="text-sm font-medium text-[#f2eadb]">
                    {c.found ? c.title : 'Uncollected Evidence'}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#bfc8d4]">
                    {c.found
                      ? c.body
                      : 'Inspect the Konbini checkout, patrol entrance, disconnected phone, and CAM-04.'}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: SETTINGS ==================== */}
      {modal === 'settings' && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#07090d]/90 p-5">
          <div className="w-full max-w-md max-h-[88vh] overflow-y-auto border border-white/15 bg-[#0e1118] p-6">
            <div className="flex items-center justify-between border-b border-white/15 pb-3">
              <h2 className="font-display text-xl tracking-[0.2em] uppercase text-[#f3eadb]">
                Settings
              </h2>
              <button
                type="button"
                onClick={() => setModal('none')}
                className="flex h-10 w-10 items-center justify-center text-[#b8c2ce] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-5 space-y-5 text-xs">
              <div>
                <div className="mb-2 font-mono uppercase tracking-[0.16em] text-[#98a3b3]">
                  Visual Fidelity
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['ps1', 'PS1 Retro'],
                      ['balanced', 'Balanced'],
                      ['crisp', 'Crisp'],
                    ] as Array<[GraphicsPreset, string]>
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => applySetting({ graphicsPreset: val })}
                      className={`min-h-[42px] border font-mono uppercase tracking-wider ${
                        settings.graphicsPreset === val
                          ? 'border-[#b83227] bg-[#b83227] text-white'
                          : 'border-white/20 bg-[#151922] text-[#d6cfc1]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 font-mono uppercase tracking-[0.16em] text-[#98a3b3]">
                  Camera Perspective
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['first', 'First-Person'],
                      ['third', 'Third-Person'],
                    ] as Array<[CameraMode, string]>
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => applySetting({ cameraMode: val })}
                      className={`min-h-[42px] border font-mono uppercase tracking-wider ${
                        settings.cameraMode === val
                          ? 'border-[#c99c4a] bg-[#c99c4a] font-semibold text-[#11141a]'
                          : 'border-white/20 bg-[#151922] text-[#d6cfc1]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 font-mono uppercase tracking-[0.16em] text-[#98a3b3]">
                  Touch Controls
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['auto', 'Auto'],
                      ['on', 'Always On'],
                      ['off', 'Off'],
                    ] as Array<[TouchPref, string]>
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setTouchPref(val)}
                      className={`min-h-[42px] border font-mono uppercase tracking-wider ${
                        touchPref === val
                          ? 'border-[#48d1a8] bg-[#143028] text-[#d6fff0]'
                          : 'border-white/20 bg-[#151922] text-[#d6cfc1]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-white/10 pt-4">
                <span className="font-mono uppercase tracking-[0.14em] text-[#d8d1c2]">
                  VHS Scanlines
                </span>
                <button
                  type="button"
                  onClick={() => applySetting({ vhsOverlay: !settings.vhsOverlay })}
                  className={`min-h-[38px] min-w-[74px] border font-mono uppercase ${
                    settings.vhsOverlay
                      ? 'border-[#b83227] bg-[#361311] text-[#f5b4ae]'
                      : 'border-white/20 bg-[#151922] text-[#9faab8]'
                  }`}
                >
                  {settings.vhsOverlay ? 'On' : 'Off'}
                </button>
              </div>

              <div className="border-t border-white/10 pt-4">
                <div className="mb-2 flex justify-between font-mono uppercase tracking-[0.14em] text-[#98a3b3]">
                  <span>Audio Volume</span>
                  <span className="tabular-nums text-[#ebe2d0]">
                    {settings.muted ? 'MUTED' : `${Math.round(settings.volume * 100)}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.volume}
                  onChange={(e) => applySetting({ volume: Number(e.target.value), muted: false })}
                  className="horror-slider w-full"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: CONTROLS ==================== */}
      {modal === 'controls' && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#07090d]/90 p-5">
          <div className="w-full max-w-md max-h-[86vh] overflow-y-auto border border-white/15 bg-[#0e1118] p-6">
            <div className="flex items-center justify-between border-b border-white/15 pb-3">
              <h2 className="font-display text-xl tracking-[0.2em] uppercase text-[#f3eadb]">
                Controls
              </h2>
              <button
                type="button"
                onClick={() => setModal('none')}
                className="flex h-10 w-10 items-center justify-center text-[#b8c2ce] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-4 text-xs">
              <div>
                <div className="mb-2 font-mono uppercase tracking-[0.18em] text-[#c99c4a]">
                  Desktop / Laptop
                </div>
                <div className="space-y-1.5 text-[#d6cfc2]">
                  {[
                    ['Move', 'WASD / Arrow Keys'],
                    ['Look', 'Drag Mouse'],
                    ['Interact / Hide', 'E'],
                    ['Flashlight', 'F'],
                    ['Run (Hold)', 'Shift'],
                    ['Crouch', 'C / Ctrl'],
                    ['Case Notes', 'Tab'],
                    ['Pause', 'Esc / P'],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between border-b border-white/10 pb-1">
                      <span>{k}</span>
                      <span className="font-mono text-[#f3eadb]">{v}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1.5 font-mono uppercase tracking-[0.18em] text-[#48d1a8]">
                  Android / Touch (Landscape)
                </div>
                <p className="leading-relaxed text-[#bfc8d4]">
                  Use the left radial thumbstick to walk, drag anywhere on the
                  right half of the screen to look around, and tap the curved
                  thumb buttons to interact, toggle your flashlight, duck, or
                  hold to sprint.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
