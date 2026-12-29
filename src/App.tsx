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
  };
}

export function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TsukikageEngine | null>(null);

  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [snap, setSnap] = useState<GameSnapshot>(() => makeInitialSnapshot());
  const [modal, setModal] = useState<null | 'save' | 'load' | 'settings' | 'credits'>(null);

  const isTouchDevice = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  }, []);

  const showTouch =
    settings.touchMode === 'on' || (settings.touchMode === 'auto' && isTouchDevice);

  useEffect(() => {
    if (!mountRef.current) return;
    const engine = new TsukikageEngine(mountRef.current, loadSettings(), (next) => {
      setSnap(next);
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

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
    <div className="relative h-[100dvh] w-[100dvw] overflow-hidden bg-[#06070a] text-[#ece8df]">
      {/* Isolated WebGL canvas container */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Subtle compositor-safe vignette & fine grain during active play */}
      {(snap.phase === 'playing' || snap.phase === 'menu') && (
        <>
          <div className="tsuki-vignette pointer-events-none fixed inset-0 z-10" />
          <div className="tsuki-grain pointer-events-none fixed inset-0 z-10" />
        </>
      )}

      <RotateDeviceGuard />

      {snap.phase === 'menu' && (
        <MainMenu
          hasAnySave={snap.hasAnySave}
          muted={settings.muted}
          onNewGame={() => {
            setModal(null);
            engineRef.current?.startNewGame();
          }}
          onContinue={() => {
            setModal(null);
            engineRef.current?.continueLatest();
          }}
          onLoad={() => setModal('load')}
          onSettings={() => setModal('settings')}
          onCredits={() => setModal('credits')}
          onToggleMute={handleToggleMute}
          onHover={() => engineRef.current?.playHover()}
        />
      )}

      {snap.phase === 'loading' && (
        <LoadingScreen progress={snap.loadingProgress} hint={snap.loadingHint} />
      )}

      {snap.phase === 'prologue' && (
        <BlackStoryScreen
          title="Prologue · Suginami"
          text={snap.prologueLine.slice(0, snap.prologueChars)}
          index={snap.prologueIndex}
          total={snap.prologueTotal}
          ctaLabel="Tap or Space"
          onAdvance={() => engineRef.current?.skipPrologue()}
        />
      )}

      {snap.phase === 'transition' && (
        <BlackStoryScreen
          title={snap.transitionTitle}
          text={(snap.transitionLines[snap.transitionIndex] ?? '').slice(0, snap.transitionChars)}
          index={snap.transitionIndex}
          total={snap.transitionLines.length}
          ctaLabel={snap.transitionReady ? 'Continue' : 'Tap or Space'}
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

      {snap.phase === 'playing' && (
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

      {modal === 'settings' && (
        <SettingsModal
          settings={settings}
          onChange={handleSettingsChange}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'credits' && <CreditsModal onClose={() => setModal(null)} />}
    </div>
  );
}

export default App;
