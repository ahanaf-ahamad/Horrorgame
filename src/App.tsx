import { useEffect, useMemo, useRef, useState } from 'react';
import {
  PART_ONE_END_LINES,
  PROLOGUE_LINES,
  SCENE_LABELS,
  STAGE_LABELS,
} from './tsukikage/data';
import { TsukikageEngine } from './tsukikage/engine';
import { listSaveSlots, loadSettings } from './tsukikage/save';
import type { GameSettings, GameSnapshot } from './tsukikage/types';
import {
  BlackStoryScreen,
  CreditsModal,
  LoadingScreen,
  MainMenu,
  PauseMenu,
  RotateDeviceGuard,
  SaveLoadModal,
  SettingsModal,
} from './tsukikage/components/GameMenus';
import {
  DialogueOverlay,
  GameplayHud,
  NoteViewer,
} from './tsukikage/components/GameHud';

function makeInitialSnapshot(): GameSnapshot {
  const slots = listSaveSlots();
  return {
    phase: 'menu',
    stage: 'd1_morning',
    scene: 'street',
    sceneLabel: SCENE_LABELS.street,
    chapterLabel: STAGE_LABELS.d1_morning,
    clockText: '22:08',
    mood: 'night',
    loadingProgress: 0,
    loadingHint: 'The white house by the forest has not had an electric meter since 1998.',
    prologueLine: PROLOGUE_LINES[0],
    prologueChars: 0,
    prologueIndex: 0,
    prologueTotal: PROLOGUE_LINES.length,
    transitionTitle: '',
    transitionLines: [],
    transitionIndex: 0,
    transitionChars: 0,
    transitionReady: false,
    tasks: [],
    objective: '',
    prompt: null,
    subtitle: null,
    dialogueQueue: [],
    dialogueIndex: 0,
    activeNote: null,
    flashlightOn: false,
    hasFlashlight: false,
    isSprinting: false,
    noticeText: null,
    hasAnySave: slots.some((s) => !s.empty),
    slots,
    playtimeSeconds: 0,
    microwaveTimer: 0,
    pointerLocked: false,
    isEndingScreen: false,
    endingLines: PART_ONE_END_LINES,
    endingIndex: 0,
    materialDebugOpen: false,
    materialChannel: 'pbr',
    usesWebglPostFx: false,
    cutsceneActive: false,
    cutsceneSubtitle: null,
    fadeSeq: 0,
    perfStats: { fps: 0, calls: 0, triangles: 0, lights: 0, shadowLights: 0 },
  };
}

export function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TsukikageEngine | null>(null);

  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [snap, setSnap] = useState<GameSnapshot>(() => makeInitialSnapshot());
  const [modal, setModal] = useState<null | 'save' | 'load' | 'settings' | 'credits'>(null);
  const [fadeOpacity, setFadeOpacity] = useState(0);
  const [initError, setInitError] = useState<string | null>(null);

  const isTouchDevice = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  }, []);

  const showTouch =
    settings.touchMode === 'on' || (settings.touchMode === 'auto' && isTouchDevice);

  useEffect(() => {
    if (!mountRef.current) return;
    let engine: TsukikageEngine | null = null;
    try {
      engine = new TsukikageEngine(
        mountRef.current,
        loadSettings(),
        (next) => {
          setSnap(next);
        },
        (nextSettings) => {
          setSettings(nextSettings);
        },
      );
      engineRef.current = engine;
      setInitError(null);
    } catch (err) {
      console.error('Failed to initialize TsukikageEngine:', err);
      setInitError(err instanceof Error ? err.message : String(err));
    }
    return () => {
      engine?.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (snap.fadeSeq === 0) return;
    setFadeOpacity(1);
    let innerRaf = 0;
    const outerRaf = window.requestAnimationFrame(() => {
      innerRaf = window.requestAnimationFrame(() => {
        setFadeOpacity(0);
      });
    });
    return () => {
      window.cancelAnimationFrame(outerRaf);
      window.cancelAnimationFrame(innerRaf);
    };
  }, [snap.fadeSeq]);

  useEffect(() => {
    const preventDefault = (e: Event) => e.preventDefault();
    document.addEventListener('gesturestart', preventDefault);
    document.addEventListener('selectstart', preventDefault);
    const onEsc = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && modal !== null) {
        setModal(null);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('gesturestart', preventDefault);
      document.removeEventListener('selectstart', preventDefault);
      window.removeEventListener('keydown', onEsc);
    };
  }, [modal]);

  const handleSettingsChange = (next: GameSettings) => {
    setSettings(next);
    engineRef.current?.applySettings(next);
  };

  const handleToggleMute = () => {
    engineRef.current?.toggleMute();
    setSettings((prev) => ({ ...prev, muted: !prev.muted }));
  };

  const activeDialogue =
    snap.dialogueQueue.length > 0 ? snap.dialogueQueue[snap.dialogueIndex] : null;

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className="relative h-full w-full overflow-hidden bg-[#06070a] text-[#ece8df] select-none"
    >
      {/* Isolated WebGL canvas container */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full touch-none" />

      {/* Subtle CSS fallback vignette when WebGL post-processing is bypassed (grain only on High) */}
      {!snap.usesWebglPostFx && !snap.materialDebugOpen && (snap.phase === 'playing' || snap.phase === 'menu') && (
        <>
          {settings.quality !== 'low' && (
            <div className="tsuki-vignette pointer-events-none fixed inset-0 z-10" />
          )}
          {settings.quality === 'high' && (
            <div className="tsuki-grain pointer-events-none fixed inset-0 z-10" />
          )}
        </>
      )}

      <RotateDeviceGuard />

      {snap.materialDebugOpen && (
        <div className="pointer-events-none fixed inset-0 z-40">
          {/* Interactive look surface inside material studio */}
          <div
            onPointerDown={(e) => {
              if (!showTouch) {
                engineRef.current?.requestPointerLock();
                return;
              }
              const target = e.currentTarget;
              target.dataset.lx = String(e.clientX);
              target.dataset.ly = String(e.clientY);
              target.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!showTouch || e.currentTarget.dataset.lx === undefined) return;
              const dx = e.clientX - Number(e.currentTarget.dataset.lx);
              const dy = e.clientY - Number(e.currentTarget.dataset.ly);
              e.currentTarget.dataset.lx = String(e.clientX);
              e.currentTarget.dataset.ly = String(e.clientY);
              engineRef.current?.addTouchLook(dx, dy);
            }}
            onPointerUp={(e) => {
              delete e.currentTarget.dataset.lx;
              delete e.currentTarget.dataset.ly;
            }}
            className="pointer-events-auto absolute inset-0"
          />

          <div className="pointer-events-auto absolute inset-x-0 top-4 z-10 flex flex-wrap items-center justify-between gap-2 px-5">
            <div className="border border-[#ece8df]/16 bg-[#0a0d12]/88 px-3.5 py-2 text-xs">
              <span className="font-serif text-sm text-[#f5f2eb]">PBR Material Studio</span>
              <span className="ml-2.5 text-[#ece8df]/55">12 GPU GLSL seamless recipes · 2×2 tile check</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(['pbr', 'albedo', 'normal', 'roughness', 'ao'] as const).map((ch, i) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => engineRef.current?.setMaterialChannel(ch)}
                  className={`min-h-[36px] border px-3 text-xs capitalize transition-colors ${
                    snap.materialChannel === ch
                      ? 'border-[#d95d4c] bg-[#d95d4c]/25 text-white'
                      : 'border-[#ece8df]/18 bg-[#0a0d12]/85 text-[#ece8df]/75 hover:text-white'
                  }`}
                >
                  {i + 1} {ch === 'pbr' ? 'PBR' : ch === 'ao' ? 'AO' : ch}
                </button>
              ))}
              <button
                type="button"
                onClick={() => engineRef.current?.closeMaterialDebug()}
                className="min-h-[36px] border border-[#ece8df]/30 bg-[#1a1f28]/92 px-3.5 text-xs font-medium text-[#f5f2eb] hover:border-[#d95d4c]"
              >
                Close (M)
              </button>
            </div>
          </div>

          <div className="pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2 border border-[#ece8df]/14 bg-[#0a0d12]/80 px-4 py-1.5 text-[11px] text-[#ece8df]/65">
            Click to look · WASD walk closer · 1–5 switch channel · M or Esc to exit
          </div>
        </div>
      )}

      {initError && (
        <div className="fixed inset-x-6 bottom-6 z-[70] mx-auto max-w-xl border border-[#d95d4c]/60 bg-[#120b0c]/95 px-4 py-3 text-xs text-[#f5e6e4]">
          <strong className="mr-2 uppercase tracking-[0.14em] text-[#d95d4c]">Engine error:</strong>
          <span>{initError}</span>
        </div>
      )}

      {!snap.materialDebugOpen && snap.phase === 'menu' && (
        <MainMenu
          hasAnySave={snap.hasAnySave}
          muted={settings.muted}
          onNewGame={() => {
            setModal(null);
            if (isTouchDevice) engineRef.current?.tryEnterLandscapeFullscreen();
            engineRef.current?.startNewGame();
          }}
          onContinue={() => {
            setModal(null);
            if (isTouchDevice) engineRef.current?.tryEnterLandscapeFullscreen();
            engineRef.current?.continueLatest();
          }}
          onLoad={() => setModal('load')}
          onSettings={() => setModal('settings')}
          onCredits={() => setModal('credits')}
          onToggleMute={handleToggleMute}
          onFullscreen={() => engineRef.current?.tryEnterLandscapeFullscreen()}
          onHover={() => engineRef.current?.playHover()}
        />
      )}

      {snap.phase === 'loading' && (
        <LoadingScreen
          progress={snap.loadingProgress}
          hint={snap.loadingHint}
          sceneLabel={snap.sceneLabel}
          chapterLabel={snap.chapterLabel}
        />
      )}

      {snap.phase === 'prologue' && (
        <BlackStoryScreen
          title="Prologue · Suginami"
          text={snap.prologueLine.slice(0, snap.prologueChars)}
          index={snap.prologueIndex}
          total={snap.prologueTotal}
          ctaLabel={showTouch ? 'Tap to Continue' : 'Tap or Space'}
          onAdvance={() => engineRef.current?.skipPrologue()}
        />
      )}

      {snap.phase === 'transition' && (
        <BlackStoryScreen
          title={snap.transitionTitle}
          text={(snap.transitionLines[snap.transitionIndex] ?? '').slice(0, snap.transitionChars)}
          index={snap.transitionIndex}
          total={snap.transitionLines.length}
          ctaLabel={snap.transitionReady ? 'Continue' : showTouch ? 'Tap' : 'Tap or Space'}
          onAdvance={() => engineRef.current?.advanceTransition()}
        />
      )}

      {snap.phase === 'chapter_end' && (
        <BlackStoryScreen
          title="End of Part I"
          text={snap.endingLines[snap.endingIndex] ?? ''}
          index={snap.endingIndex}
          total={snap.endingLines.length}
          ctaLabel={
            snap.endingIndex < snap.endingLines.length - 1 ? 'Next' : 'Return to Title'
          }
          onAdvance={() => engineRef.current?.advanceEnding()}
        />
      )}

      {!snap.materialDebugOpen && snap.phase === 'playing' && !snap.cutsceneActive && (
        <GameplayHud
          snap={snap}
          muted={settings.muted}
          showTouch={showTouch}
          onPointerLockRequest={() => engineRef.current?.requestPointerLock()}
          onMoveJoy={(x, y) => engineRef.current?.setTouchMove(x, y)}
          onLookDrag={(dx, dy) => engineRef.current?.addTouchLook(dx, dy)}
          onInteract={() => engineRef.current?.interact()}
          onFlashlight={() => engineRef.current?.toggleFlashlight()}
          onSprint={(v) => engineRef.current?.setSprint(v)}
          onToggleMute={handleToggleMute}
          onPause={() => engineRef.current?.pause()}
        />
      )}

      {!snap.materialDebugOpen && snap.phase === 'playing' && snap.cutsceneActive && (
        <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between">
          <div className="h-[10vh] min-h-[38px] max-h-[84px] w-full bg-black transition-transform duration-500" />
          <div className="pointer-events-auto flex min-h-[56px] w-full items-center justify-between gap-3 bg-black/95 pt-2 pr-[max(1.25rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(1.25rem,env(safe-area-inset-left))]">
            <div className="min-w-0 flex-1">
              {snap.cutsceneSubtitle && (
                <div className="max-w-3xl">
                  {snap.cutsceneSubtitle.speaker && (
                    <span className="mr-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#d95d4c] sm:text-[11px]">
                      {snap.cutsceneSubtitle.speaker}
                    </span>
                  )}
                  <span className="font-serif text-sm text-[#f2eee6] sm:text-base">
                    {snap.cutsceneSubtitle.text}
                  </span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => engineRef.current?.skipCutscene()}
              className="min-h-[34px] shrink-0 rounded border border-[#ece8df]/28 bg-[#12141a]/90 px-3.5 text-[11px] uppercase tracking-[0.14em] text-[#ece8df] transition-colors hover:border-[#d95d4c] hover:text-white"
            >
              {showTouch ? 'Skip' : 'Skip (Space)'}
            </button>
          </div>
        </div>
      )}

      {/* Smooth black scene / cutscene transition curtain */}
      <div
        style={{ opacity: fadeOpacity }}
        className={`pointer-events-none fixed inset-0 z-50 bg-black ${
          fadeOpacity === 1 ? 'transition-none' : 'transition-opacity duration-700 ease-out'
        }`}
      />

      {snap.phase === 'playing' && activeDialogue && (
        <DialogueOverlay
          speaker={activeDialogue.speaker}
          text={activeDialogue.text}
          index={snap.dialogueIndex}
          total={snap.dialogueQueue.length}
          onNext={() => engineRef.current?.advanceDialogue()}
        />
      )}

      {snap.phase === 'playing' && snap.activeNote && (
        <NoteViewer doc={snap.activeNote} onClose={() => engineRef.current?.closeNote()} />
      )}

      {snap.phase === 'paused' && modal === null && (
        <PauseMenu
          snap={snap}
          onResume={() => engineRef.current?.resume()}
          onSave={() => setModal('save')}
          onLoad={() => setModal('load')}
          onSettings={() => setModal('settings')}
          onMenu={() => {
            setModal(null);
            engineRef.current?.returnToMenu();
          }}
        />
      )}

      {modal === 'save' && (
        <SaveLoadModal
          mode="save"
          slots={snap.slots}
          onSelect={(idx) => {
            engineRef.current?.saveSlot(idx);
            setModal(null);
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'load' && (
        <SaveLoadModal
          mode="load"
          slots={snap.slots}
          onSelect={(idx) => {
            setModal(null);
            engineRef.current?.loadSlot(idx);
          }}
          onClose={() => setModal(null)}
        />
      )}

      {!snap.materialDebugOpen && modal === 'settings' && (
        <SettingsModal
          settings={settings}
          onChange={handleSettingsChange}
          onClose={() => setModal(null)}
          onOpenMaterialDebug={() => {
            setModal(null);
            engineRef.current?.openMaterialDebug();
          }}
        />
      )}

      {modal === 'credits' && <CreditsModal onClose={() => setModal(null)} />}
    </div>
  );
}

export default App;
