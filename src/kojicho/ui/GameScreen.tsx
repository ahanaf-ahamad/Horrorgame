import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause } from 'lucide-react';
import { menuAudio } from '../audio/MenuAudio';
import { getNightMeta } from '../core/saveSystem';
import type { GreyTestRoomHandle } from '../scenes/GreyTestRoom';
import { createRoom202Scene } from '../scenes/Room202Scene';
import type { GameSettings, PlayerHudState, SaveData } from '../core/types';
import { CrouchActiveIcon, CrouchInactiveIcon, RunIcon } from './ControlIcons';
import { NightCardOverlay } from './NightCardOverlay';
import { SettingsModal } from './SettingsAndModals';
import { TouchControls } from './TouchControls';

interface GameScreenProps {
  save: SaveData;
  settings: GameSettings;
  onUpdateSettings: (next: GameSettings) => void;
  onBackToMenu: () => void;
}

const INITIAL_HUD: PlayerHudState = {
  prompt: null,
  crouched: false,
  sprinting: false,
  grounded: true,
  pointerLocked: false,
  debugVisible: false,
  fps: 60,
  pos: [0, 0, 0],
  doorOpen: false,
  moveState: 'idle',
};

export function GameScreen({ save, settings, onUpdateSettings, onBackToMenu }: GameScreenProps) {
  const ja = settings.language === 'ja';
  const mountRef = useRef<HTMLDivElement | null>(null);
  const roomRef = useRef<GreyTestRoomHandle | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const [paused, setPaused] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showNightCard, setShowNightCard] = useState(true);
  const [hud, setHud] = useState<PlayerHudState>(INITIAL_HUD);
  const [initError, setInitError] = useState<string | null>(null);
  const nightMeta = getNightMeta(save.nightId);

  const isTouchCapable = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia?.('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0 ||
      'ontouchstart' in window
    );
  }, []);

  const showTouch =
    !paused &&
    !showNightCard &&
    (settings.touchMode === 'always' || (settings.touchMode === 'auto' && isTouchCapable));

  const pausedRef = useRef(false);
  pausedRef.current = paused || showNightCard;

  const applyPaused = useCallback((next: boolean) => {
    pausedRef.current = next;
    setPaused(next);
    if (!next) setShowSettings(false);
    roomRef.current?.setPaused(next);
  }, []);

  const togglePause = useCallback(() => {
    applyPaused(!paused);
  }, [applyPaused, paused]);

  // Mount Room 202 (Three.js + Rapier) once; pause physics/input while Night card fades in/out
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    let cancelled = false;

    void createRoom202Scene(
      container,
      settingsRef.current,
      (nextHud) => {
        if (!cancelled) setHud(nextHud);
      },
      () => {
        if (!cancelled) {
          applyPaused(!pausedRef.current);
        }
      },
    )
      .then((handle) => {
        if (cancelled) {
          handle.dispose();
          return;
        }
        roomRef.current = handle;
        if (pausedRef.current) {
          handle.setPaused(true);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setInitError(err instanceof Error ? err.message : 'Failed to load Room 202');
        }
      });

    return () => {
      cancelled = true;
      roomRef.current?.dispose();
      roomRef.current = null;
    };
  }, [applyPaused]);

  const handleNightCardComplete = useCallback(() => {
    setShowNightCard(false);
    if (!paused) {
      roomRef.current?.setPaused(false);
    }
  }, [paused]);

  // Live settings sync
  useEffect(() => {
    roomRef.current?.setSettings(settings);
  }, [settings]);

  if (initError) {
    return (
      <section className="fixed inset-0 flex flex-col items-center justify-center bg-black px-6 text-center text-[#ece8df]">
        <p className="text-sm text-[#d93a3a]">{initError}</p>
        <button
          type="button"
          onClick={onBackToMenu}
          className="mt-5 min-h-[48px] border border-[#ece8df]/28 px-5 text-xs tracking-[0.14em] uppercase"
        >
          {ja ? 'メニューに戻る' : 'Back to Menu'}
        </button>
      </section>
    );
  }

  return (
    <section className="fixed inset-0 overflow-hidden bg-[#13191e] text-[#ece8df]">
      {/* WebGL 3D Canvas Container (brightness handled in WebGL exposure for zero compositor lag) */}
      <div ref={mountRef} className="absolute inset-0" />

      {/* Center Reticle */}
      {!paused && !showNightCard && (
        <div className="pointer-events-none fixed top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
          <div
            className={`h-2 w-2 rounded-full border transition-all duration-150 ${
              hud.prompt
                ? 'scale-150 border-[#d93a3a] bg-[#d93a3a]/60'
                : 'border-[#f4f1ea]/70 bg-transparent'
            }`}
          />
        </div>
      )}

      {/* Interact Prompt */}
      {!paused && !showNightCard && hud.prompt && (
        <div className="pointer-events-none fixed top-[58%] left-1/2 z-10 -translate-x-1/2 text-center">
          <p className="bg-black/65 px-3 py-1 font-mono text-xs tracking-[0.1em] text-[#f4f1ea]">
            {showTouch ? hud.prompt : `[E] ${hud.prompt}`}
          </p>
        </div>
      )}

      {/* Top-right Pause button (touch safe >= 48px) */}
      {!paused && !showNightCard && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={togglePause}
          aria-label="Pause"
          className="fixed top-[max(0.85rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))] z-30 flex h-12 w-12 items-center justify-center border border-[#ece8df]/20 bg-black/45 text-[#f4f1ea]/85 transition-colors hover:border-[#d93a3a]"
        >
          <Pause className="h-5 w-5" />
        </button>
      )}

      {/* Solemn "NIGHT 01" card on entry */}
      {showNightCard && (
        <NightCardOverlay
          nightId={save.nightId}
          language={settings.language}
          onComplete={handleNightCardComplete}
        />
      )}

      {/* Subtle developer collider readout — ONLY visible when toggled with F2 or Pause menu */}
      {hud.debugVisible && (
        <div className="pointer-events-none fixed top-[max(0.85rem,env(safe-area-inset-top))] left-[max(1rem,env(safe-area-inset-left))] z-30 border border-[#d93a3a]/45 bg-black/72 px-3 py-2 font-mono text-[10px] leading-relaxed text-[#ece8df]/90 tabular-nums">
          <p>FPS {hud.fps} · {hud.moveState.toUpperCase()} · {hud.grounded ? 'GROUND' : 'AIR'}</p>
          <p>
            POS {hud.pos[0].toFixed(2)}, {hud.pos[1].toFixed(2)}, {hud.pos[2].toFixed(2)}
          </p>
          <p>
            CROUCH {hud.crouched ? 'YES' : 'NO'} · DOOR {hud.doorOpen ? 'OPEN' : 'CLOSED'}
          </p>
        </div>
      )}

      {/* Subtle Desktop/Laptop Posture Indicator using custom SVG icons */}
      {!paused && !showTouch && (
        <div className="pointer-events-none fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-[max(1.25rem,env(safe-area-inset-left))] z-10 flex items-center gap-2 text-[#ece8df]/72">
          <div
            className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
              hud.crouched || hud.sprinting
                ? 'border-[#d93a3a]/85 bg-[#d93a3a]/24 text-[#f4f1ea]'
                : 'border-[#ece8df]/22 bg-black/45 text-[#ece8df]/78'
            }`}
          >
            {hud.sprinting ? (
              <RunIcon className="h-5 w-5" />
            ) : hud.crouched ? (
              <CrouchActiveIcon className="h-5 w-5" />
            ) : (
              <CrouchInactiveIcon className="h-5 w-5" />
            )}
          </div>
          <span className="font-mono text-[10px] tracking-[0.14em] uppercase">
            {hud.sprinting
              ? ja
                ? '走行中'
                : 'Run'
              : hud.crouched
                ? ja
                  ? 'しゃがみ'
                  : 'Crouch'
                : ja
                  ? '立ち'
                  : 'Stand'}
          </span>
        </div>
      )}

      {/* Minimal one-line key hint for desktop before pointer lock (auto disappears when locked or on touch) */}
      {!paused && !showTouch && !hud.pointerLocked && !hud.debugVisible && (
        <div className="pointer-events-none fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-10 hidden -translate-x-1/2 bg-black/55 px-3.5 py-1.5 font-mono text-[10px] tracking-[0.1em] text-[#ece8df]/72 whitespace-nowrap sm:block">
          {ja
            ? 'クリックで視点固定 · WASD 移動 · Shift 走る · C しゃがむ · E 使う · F2 当たり判定'
            : 'Click to look · WASD move · Shift run · C crouch · E use · F2 colliders'}
        </div>
      )}

      {/* Multi-touch Controls */}
      <TouchControls
        visible={showTouch}
        crouched={hud.crouched}
        sprinting={hud.sprinting}
        canInteract={Boolean(hud.prompt)}
        language={settings.language}
        onMove={(x, y) => roomRef.current?.setTouchMove(x, y)}
        onLook={(dx, dy) => roomRef.current?.addLookDelta(dx, dy)}
        onSprintChange={(a) => roomRef.current?.setTouchSprint(a)}
        onToggleCrouch={() => roomRef.current?.toggleCrouch()}
        onInteract={() => roomRef.current?.triggerInteract()}
      />

      {/* Pause Menu */}
      {paused && !showSettings && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/78 p-6">
          <div className="flex w-full max-w-xs flex-col items-start gap-1">
            <p className="font-mono text-[10px] tracking-[0.22em] text-[#d93a3a]/90 uppercase">
              {ja ? nightMeta.cardJa : nightMeta.cardEn}
            </p>
            <h2 className="mb-4 font-serif text-2xl tracking-[0.16em] text-[#f4f1ea]">
              {ja ? '一時停止' : 'Paused'}
            </h2>
            <button
              type="button"
              onPointerEnter={() => menuAudio.playHover()}
              onClick={() => {
                menuAudio.playConfirm();
                applyPaused(false);
                roomRef.current?.requestLock();
              }}
              className="flex min-h-[48px] w-full items-center text-left font-serif text-lg tracking-[0.1em] text-[#ece8df]/85 transition-transform hover:translate-x-1 hover:text-white"
            >
              <span className="mr-3 inline-block h-4 w-[3px] bg-[#d93a3a]" />
              {ja ? '再開' : 'Resume'}
            </button>
            <button
              type="button"
              onPointerEnter={() => menuAudio.playHover()}
              onClick={() => {
                menuAudio.playConfirm();
                const next = !hud.debugVisible;
                roomRef.current?.setDebugVisible(next);
                setHud((h) => ({ ...h, debugVisible: next }));
              }}
              className="flex min-h-[48px] w-full items-center text-left font-serif text-lg tracking-[0.1em] text-[#ece8df]/70 transition-transform hover:translate-x-1 hover:text-white"
            >
              {ja
                ? `当たり判定表示: ${hud.debugVisible ? 'オン' : 'オフ'}`
                : `Collider View: ${hud.debugVisible ? 'On' : 'Off'}`}
            </button>
            <button
              type="button"
              onPointerEnter={() => menuAudio.playHover()}
              onClick={() => {
                menuAudio.playConfirm();
                setShowSettings(true);
              }}
              className="flex min-h-[48px] w-full items-center text-left font-serif text-lg tracking-[0.1em] text-[#ece8df]/70 transition-transform hover:translate-x-1 hover:text-white"
            >
              {ja ? '設定' : 'Settings'}
            </button>
            <button
              type="button"
              onPointerEnter={() => menuAudio.playHover()}
              onClick={() => {
                menuAudio.playConfirm();
                onBackToMenu();
              }}
              className="flex min-h-[48px] w-full items-center text-left font-serif text-lg tracking-[0.1em] text-[#ece8df]/70 transition-transform hover:translate-x-1 hover:text-white"
            >
              {ja ? 'メインメニューへ' : 'Main Menu'}
            </button>
          </div>
        </div>
      )}

      {paused && showSettings && (
        <SettingsModal
          settings={settings}
          onChange={onUpdateSettings}
          onHover={() => menuAudio.playHover()}
          onConfirm={() => menuAudio.playConfirm()}
          onClose={() => setShowSettings(false)}
        />
      )}
    </section>
  );
}
