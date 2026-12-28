import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ENDING_A_LINES,
  ENDING_B_LINES,
  LOCATION_LABELS,
  PROLOGUE_LINES,
} from './kieta/kietaData';
import { KietaEngine } from './kieta/kietaEngine';
import { loadKietaSettings, loadSaveSlots } from './kieta/kietaSave';
import type { KietaSettings, KietaSnapshot } from './kieta/kietaTypes';
import {
  CreditsModal,
  EndingScreen,
  ExitScreen,
  LoadingScreen,
  MainMenu,
  PauseMenu,
  PrologueScreen,
  RotateDeviceGuard,
  SaveLoadModal,
  SettingsModal,
} from './kieta/components/KietaOverlays';
import {
  DialogueBar,
  DocumentViewer,
  DrivingHud,
  FinalChoiceModal,
  InvestigationHud,
  NotebookModal,
  TravelModal,
} from './kieta/components/KietaHud';

function createInitialSnapshot(): KietaSnapshot {
  const slots = loadSaveSlots();
  return {
    phase: 'menu',
    loadingProgress: 0,
    loadingQuote: 'Some records are never closed.',
    prologueLine: PROLOGUE_LINES[0],
    prologueVisibleChars: 0,
    prologueLineIndex: 0,
    prologueTotalLines: PROLOGUE_LINES.length,
    prologueDone: false,
    chapter: 1,
    chapterTitle: 'Chapter 1 — The Arrival',
    location: 'police',
    locationLabel: LOCATION_LABELS.police,
    objective: 'Examine the 2008 Case File & Line Map inside Mizunose Police Station.',
    playtimeSeconds: 0,
    driveProgress: 0,
    driveSpeedKmh: 0,
    clockText: '23:43',
    flashlightOn: true,
    isRunning: false,
    prompt: null,
    subtitle: null,
    dialogueQueue: [],
    dialogueIndex: 0,
    activeDocument: null,
    activeChoice: null,
    evidenceIds: [],
    flags: {},
    endingId: null,
    endingStep: 0,
    endingText: '',
    endingTitle: 'ENDING A — THE RETURN',
    statusToast: null,
    hasAnySave: slots.some((s) => !s.empty),
    slots,
    anomaliesCount: 0,
  };
}

export function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<KietaEngine | null>(null);

  const [settings, setSettings] = useState<KietaSettings>(() => loadKietaSettings());
  const [snap, setSnap] = useState<KietaSnapshot>(() => createInitialSnapshot());
  const [modal, setModal] = useState<
    null | 'load' | 'save' | 'settings' | 'credits' | 'notebook' | 'travel'
  >(null);

  const isTouchDevice = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  }, []);

  const showTouch =
    settings.touchMode === 'on' || (settings.touchMode === 'auto' && isTouchDevice);

  useEffect(() => {
    if (!mountRef.current) return;
    const engine = new KietaEngine(mountRef.current, loadKietaSettings(), (nextSnap) => {
      setSnap(nextSnap);
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleSettingsChange = (next: KietaSettings) => {
    setSettings(next);
    engineRef.current?.applySettings(next);
  };

  const handleDisplayMode = (mode: 'fullscreen' | 'windowed') => {
    const next = { ...settings, displayMode: mode };
    setSettings(next);
    engineRef.current?.setDisplayMode(mode);
  };

  const activeDialogue =
    snap.dialogueQueue.length > 0 ? snap.dialogueQueue[snap.dialogueIndex] : null;
  const endingLines = snap.endingId === 'B' ? ENDING_B_LINES : ENDING_A_LINES;

  return (
    <div className="relative h-[100dvh] w-[100dvw] overflow-hidden bg-[#070809] text-[#e6e2da]">
      {/* Persistent WebGL Canvas */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Compositor-safe subtle film grain & vignette during gameplay */}
      {(snap.phase === 'driving' || snap.phase === 'playing') && (
        <>
          <div className="kieta-grain pointer-events-none fixed inset-0 z-10" />
          <div className="kieta-vignette pointer-events-none fixed inset-0 z-10" />
        </>
      )}

      {/* Landscape-only guard for portrait phones */}
      <RotateDeviceGuard />

      {/* Main Menu */}
      {snap.phase === 'menu' && (
        <MainMenu
          hasAnySave={snap.hasAnySave}
          onNewGame={() => {
            setModal(null);
            engineRef.current?.startNewGame();
          }}
          onContinue={() => {
            setModal(null);
            engineRef.current?.continueLatest();
          }}
          onOpenLoad={() => setModal('load')}
          onOpenSettings={() => setModal('settings')}
          onOpenCredits={() => setModal('credits')}
          onExit={() => engineRef.current?.exitGame()}
          onHover={() => engineRef.current?.playMenuHover()}
        />
      )}

      {/* Loading Screen */}
      {snap.phase === 'loading' && (
        <LoadingScreen progress={snap.loadingProgress} quote={snap.loadingQuote} />
      )}

      {/* Black-Screen Typewriter Prologue */}
      {snap.phase === 'prologue' && (
        <PrologueScreen
          line={snap.prologueLine}
          visibleChars={snap.prologueVisibleChars}
          lineIndex={snap.prologueLineIndex}
          totalLines={snap.prologueTotalLines}
          onSkip={() => engineRef.current?.skipPrologue()}
        />
      )}

      {/* Chapter 1 Driving HUD */}
      {snap.phase === 'driving' && (
        <DrivingHud
          snap={snap}
          showTouch={showTouch}
          onDriveInput={(s, t) => engineRef.current?.setDriveInputs(s, t)}
          onPause={() => engineRef.current?.pause()}
        />
      )}

      {/* First-Person Investigation HUD */}
      {snap.phase === 'playing' && (
        <InvestigationHud
          snap={snap}
          muted={settings.muted}
          showTouch={showTouch}
          onMoveJoy={(x, y) => engineRef.current?.setTouchMove(x, y)}
          onInteract={() => engineRef.current?.interact()}
          onFlashlight={() => engineRef.current?.toggleFlashlight()}
          onOpenNotebook={() => setModal('notebook')}
          onOpenTravel={() => setModal('travel')}
          onToggleMute={() => {
            engineRef.current?.toggleMute();
            setSettings((prev) => ({ ...prev, muted: !prev.muted }));
          }}
          onPause={() => engineRef.current?.pause()}
        />
      )}

      {/* Dialogue & Documents & Final Choice */}
      {snap.phase === 'playing' && activeDialogue && (
        <DialogueBar
          speaker={activeDialogue.speaker}
          text={activeDialogue.text}
          onNext={() => engineRef.current?.advanceDialogue()}
        />
      )}

      {snap.phase === 'playing' && snap.activeDocument && (
        <DocumentViewer
          doc={snap.activeDocument}
          onClose={() => engineRef.current?.closeDocument()}
        />
      )}

      {snap.phase === 'playing' && snap.activeChoice && (
        <FinalChoiceModal
          choice={snap.activeChoice}
          onSelect={(id) => engineRef.current?.selectChoice(id)}
        />
      )}

      {/* Pause Menu */}
      {snap.phase === 'paused' && modal === null && (
        <PauseMenu
          snap={snap}
          onResume={() => engineRef.current?.resume()}
          onOpenSave={() => setModal('save')}
          onOpenLoad={() => setModal('load')}
          onOpenSettings={() => setModal('settings')}
          onMenu={() => {
            setModal(null);
            engineRef.current?.returnToMenu();
          }}
        />
      )}

      {/* Ending Screens */}
      {snap.phase === 'ending' && (
        <EndingScreen
          title={snap.endingTitle}
          text={snap.endingText}
          step={snap.endingStep}
          totalSteps={endingLines.length}
          onAdvance={() => engineRef.current?.advanceEnding()}
          onReturnMenu={() => {
            setModal(null);
            engineRef.current?.returnToMenu();
          }}
        />
      )}

      {/* Exit Screen */}
      {snap.phase === 'exited' && (
        <ExitScreen onReturn={() => engineRef.current?.returnToMenu()} />
      )}

      {/* Active Modals */}
      {modal === 'load' && (
        <SaveLoadModal
          mode="load"
          slots={snap.slots}
          onClose={() => setModal(null)}
          onSelect={(idx) => {
            setModal(null);
            engineRef.current?.loadFromSlot(idx);
          }}
        />
      )}

      {modal === 'save' && (
        <SaveLoadModal
          mode="save"
          slots={snap.slots}
          onClose={() => setModal(null)}
          onSelect={(idx) => {
            engineRef.current?.saveToSlot(idx, false);
            setModal(null);
          }}
        />
      )}

      {modal === 'settings' && (
        <SettingsModal
          settings={settings}
          onChange={handleSettingsChange}
          onDisplayMode={handleDisplayMode}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'credits' && <CreditsModal onClose={() => setModal(null)} />}

      {modal === 'notebook' && (
        <NotebookModal snap={snap} onClose={() => setModal(null)} />
      )}

      {modal === 'travel' && (
        <TravelModal
          current={snap.location}
          chapter={snap.chapter}
          onSelect={(loc) => {
            setModal(null);
            engineRef.current?.travelToLocation(loc);
          }}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}

export default App;
