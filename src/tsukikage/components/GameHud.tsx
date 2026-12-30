import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ClipboardList, Flashlight, Pause, Volume2, VolumeX } from 'lucide-react';
import type { GameSnapshot, NoteDocument } from '../types';

interface GameplayHudProps {
  snap: GameSnapshot;
  muted: boolean;
  showTouch: boolean;
  onPointerLockRequest: () => void;
  onMoveJoy: (x: number, y: number) => void;
  onLookDrag: (dx: number, dy: number) => void;
  onInteract: () => void;
  onFlashlight: () => void;
  onSprint: (active: boolean) => void;
  onToggleMute: () => void;
  onPause: () => void;
}

export function GameplayHud({
  snap,
  muted,
  showTouch,
  onPointerLockRequest,
  onMoveJoy,
  onLookDrag,
  onInteract,
  onFlashlight,
  onSprint,
  onToggleMute,
  onPause,
}: GameplayHudProps) {
  const [tasksOpen, setTasksOpen] = useState(false);
  const [taskVisible, setTaskVisible] = useState(true);
  const [sprintHeld, setSprintHeld] = useState(false);

  const lookTouchRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const joyRef = useRef<HTMLDivElement | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const joyActiveId = useRef<number | null>(null);
  const sprintTouchId = useRef<number | null>(null);
  const torchTouchId = useRef<number | null>(null);
  const interactTouchId = useRef<number | null>(null);
  const promptTouchId = useRef<number | null>(null);
  const taskTouchId = useRef<number | null>(null);
  const muteTouchId = useRef<number | null>(null);
  const pauseTouchId = useRef<number | null>(null);
  const lastTouchTapRef = useRef<number>(0);

  const resetAllTouchControls = useCallback(() => {
    joyActiveId.current = null;
    lookTouchRef.current = null;
    sprintTouchId.current = null;
    torchTouchId.current = null;
    interactTouchId.current = null;
    promptTouchId.current = null;
    taskTouchId.current = null;
    muteTouchId.current = null;
    pauseTouchId.current = null;
    setJoyKnob({ x: 0, y: 0 });
    setSprintHeld(false);
    onMoveJoy(0, 0);
    onSprint(false);
  }, [onMoveJoy, onSprint]);

  // Minimal HUD: reveal objective briefly on change, then fade after 4.2s
  useEffect(() => {
    if (!snap.objective) return;
    setTaskVisible(true);
    const timer = window.setTimeout(() => {
      setTaskVisible(false);
    }, 4200);
    return () => window.clearTimeout(timer);
  }, [snap.objective, snap.stage]);

  // Ensure sprint & joystick reset whenever HUD becomes blocked (dialogue/note)
  const isBlocked = snap.dialogueQueue.length > 0 || Boolean(snap.activeNote);
  useEffect(() => {
    if (isBlocked) {
      resetAllTouchControls();
    }
  }, [isBlocked, resetAllTouchControls]);

  // Clear stuck controls on blur, tab switch, app background, resize, rotation, or unmount
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) resetAllTouchControls();
    };
    window.addEventListener('blur', resetAllTouchControls);
    window.addEventListener('orientationchange', resetAllTouchControls);
    window.addEventListener('resize', resetAllTouchControls);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('blur', resetAllTouchControls);
      window.removeEventListener('orientationchange', resetAllTouchControls);
      window.removeEventListener('resize', resetAllTouchControls);
      document.removeEventListener('visibilitychange', handleVisibility);
      resetAllTouchControls();
    };
  }, [resetAllTouchControls]);

  const updateJoy = (cx: number, cy: number) => {
    const el = joyRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ox = rect.left + rect.width / 2;
    const oy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    let dx = cx - ox;
    let dy = cy - oy;
    const d = Math.hypot(dx, dy);
    if (d > maxR) {
      dx = (dx / d) * maxR;
      dy = (dy / d) * maxR;
    }
    setJoyKnob({ x: dx, y: dy });
    onMoveJoy(dx / maxR, dy / maxR);
  };

  const handleJoyPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (joyActiveId.current !== null) return;
    joyActiveId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture error
    }
    updateJoy(e.clientX, e.clientY);
  };

  const handleJoyPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyActiveId.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoy(e.clientX, e.clientY);
  };

  const handleJoyPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyActiveId.current !== e.pointerId) return;
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    joyActiveId.current = null;
    setJoyKnob({ x: 0, y: 0 });
    onMoveJoy(0, 0);
  };

  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!showTouch && e.pointerType === 'mouse') {
      onPointerLockRequest();
      return;
    }
    if (lookTouchRef.current !== null) return;
    lookTouchRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture error
    }
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const prev = lookTouchRef.current;
    if (!prev || prev.id !== e.pointerId) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    lookTouchRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    onLookDrag(dx, dy);
  };

  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookTouchRef.current?.id === e.pointerId) {
      try {
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      lookTouchRef.current = null;
    }
  };

  const handleSprintDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (sprintTouchId.current !== null) return;
    sprintTouchId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    setSprintHeld(true);
    onSprint(true);
  };

  const handleSprintUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (sprintTouchId.current !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    sprintTouchId.current = null;
    setSprintHeld(false);
    onSprint(false);
  };

  const bindFirstTapButton = (
    idRef: React.MutableRefObject<number | null>,
    action: () => void,
    enabled = true,
  ) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (!enabled || e.pointerType === 'mouse' || idRef.current !== null) return;
      idRef.current = e.pointerId;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (idRef.current !== e.pointerId) return;
      idRef.current = null;
      try {
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      if (!enabled) return;
      lastTouchTapRef.current = performance.now();
      action();
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (idRef.current === e.pointerId) idRef.current = null;
    },
    onLostPointerCapture: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (idRef.current === e.pointerId) idRef.current = null;
    },
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (!enabled) return;
      if (performance.now() - lastTouchTapRef.current < 450) return;
      action();
    },
  });

  const toggleTasks = () => {
    setTasksOpen((v) => !v);
    setTaskVisible(true);
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* Look surface: right side drag on touch, full canvas click on desktop */}
      {!isBlocked && (
        <div
          onPointerDown={handleLookDown}
          onPointerMove={handleLookMove}
          onPointerUp={handleLookUp}
          onPointerCancel={handleLookUp}
          onLostPointerCapture={handleLookUp}
          className={`pointer-events-auto touch-none ${
            showTouch ? 'absolute inset-y-0 right-0 left-[38%]' : 'absolute inset-0'
          }`}
        />
      )}

      {/* Top HUD bar respecting device safe-areas (48dp touch targets) */}
      <div className="relative z-10 flex items-start justify-between pt-[max(0.5rem,env(safe-area-inset-top))] pr-[max(0.85rem,env(safe-area-inset-right))] pl-[max(0.85rem,env(safe-area-inset-left))]">
        {/* Left fading objective + toggleable checklist */}
        <div className="pointer-events-auto flex max-w-[46vw] flex-col items-start">
          <button
            type="button"
            {...bindFirstTapButton(taskTouchId, toggleTasks)}
            aria-label="Toggle task objective"
            className="flex min-h-[48px] min-w-[48px] touch-manipulation items-center gap-2 rounded border border-[#ece8df]/14 bg-[#07090e]/65 px-3 py-1.5 text-left text-xs text-[#ece8df]/90 backdrop-blur-[2px] transition-colors hover:border-[#ece8df]/35"
          >
            <ClipboardList className="h-4 w-4 shrink-0 text-[#d95d4c]" />
            <span
              className={`max-w-[34vw] truncate font-medium tracking-wide transition-opacity duration-500 ${
                taskVisible || tasksOpen ? 'opacity-100' : 'max-w-0 overflow-hidden opacity-0'
              }`}
            >
              {snap.objective}
            </span>
          </button>

          {tasksOpen && snap.tasks.length > 0 && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              className="mt-1.5 w-60 max-w-[68vw] rounded border border-[#ece8df]/16 bg-[#07090e]/92 px-3.5 py-2.5 text-[11px] shadow-lg"
            >
              <p className="mb-1.5 tracking-[0.16em] text-[#ece8df]/55 uppercase">
                {snap.chapterLabel}
              </p>
              <ul className="space-y-1">
                {snap.tasks.map((t) => (
                  <li
                    key={t.id}
                    className={`flex items-start gap-2 ${
                      t.done ? 'text-[#ece8df]/40 line-through' : 'text-[#ece8df]/90'
                    }`}
                  >
                    <span className="mt-0.5 flex h-3 w-3 shrink-0 items-center justify-center border border-[#ece8df]/25">
                      {t.done && <Check className="h-2.5 w-2.5 text-[#d95d4c]" />}
                    </span>
                    <span>{t.label}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Center live perf counter (compact chip) */}
        <div className="pointer-events-none hidden items-center gap-1.5 rounded border border-[#ece8df]/12 bg-[#07090e]/55 px-2 py-0.5 font-mono text-[10px] tracking-wider text-[#ece8df]/80 tabular-nums sm:flex">
          <span>{snap.perfStats.fps} FPS</span>
          <span aria-hidden="true" className="text-[#ece8df]/28">·</span>
          <span>{snap.perfStats.calls}</span>
          <span aria-hidden="true" className="text-[#ece8df]/28">·</span>
          <span>
            {snap.perfStats.triangles >= 1000
              ? `${(snap.perfStats.triangles / 1000).toFixed(1)}k`
              : snap.perfStats.triangles}
          </span>
        </div>

        {/* Right clock + 48dp Mute / Pause */}
        <div className="pointer-events-auto flex items-center gap-2">
          <div className="mr-1 hidden rounded bg-[#07090e]/45 px-2 py-1 text-right md:block">
            <p className="font-mono text-xs text-[#f5f2eb] tabular-nums">{snap.clockText}</p>
            <p className="text-[10px] text-[#ece8df]/55">{snap.sceneLabel}</p>
          </div>
          <button
            type="button"
            {...bindFirstTapButton(muteTouchId, onToggleMute)}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="flex h-12 w-12 touch-manipulation items-center justify-center rounded border border-[#ece8df]/20 bg-[#090b10]/65 text-[#ece8df]/90 transition-colors hover:border-[#ece8df]/45"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            {...bindFirstTapButton(pauseTouchId, onPause)}
            aria-label="Pause"
            className="flex h-12 w-12 touch-manipulation items-center justify-center rounded border border-[#ece8df]/20 bg-[#090b10]/65 text-[#ece8df]/90 transition-colors hover:border-[#ece8df]/45"
          >
            <Pause className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Tiny centered reticle dot */}
      {!isBlocked && (
        <div className="pointer-events-none absolute top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
          <div
            className={`rounded-full transition-all duration-150 ${
              snap.prompt
                ? 'h-2.5 w-2.5 border border-[#f5f2eb] bg-[#d95d4c]/85'
                : 'h-1.5 w-1.5 bg-[#f5f2eb]/65'
            }`}
          />
        </div>
      )}

      {/* Interact prompt (>= 48dp touch target) */}
      {!isBlocked && snap.prompt && (
        <button
          type="button"
          {...bindFirstTapButton(promptTouchId, onInteract)}
          className="pointer-events-auto absolute top-[55%] left-1/2 z-10 flex min-h-[48px] -translate-x-1/2 touch-manipulation items-center gap-2 rounded border border-[#ece8df]/28 bg-[#06080d]/88 px-4 py-1.5 text-xs text-[#f5f2eb] shadow-md hover:border-[#d95d4c]"
        >
          <span className="font-mono text-[#ff9384]">
            {showTouch ? 'Tap' : snap.prompt.key}
          </span>
          <span className="whitespace-nowrap">{snap.prompt.label}</span>
        </button>
      )}

      {/* Subtle transient notice on readable backing */}
      {snap.noticeText && (
        <div className="pointer-events-none absolute top-[max(3.6rem,calc(env(safe-area-inset-top)+3.25rem))] left-1/2 z-10 -translate-x-1/2 rounded border border-[#ece8df]/16 bg-[#06080d]/88 px-3.5 py-1 text-[11px] text-[#ece8df]/95 shadow">
          {snap.noticeText}
        </div>
      )}

      {/* Desktop hint before first pointer lock */}
      {!showTouch && !snap.pointerLocked && !isBlocked && (
        <div className="pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded bg-[#06080d]/70 px-3 py-1 text-[11px] text-[#ece8df]/70">
          Click to look · WASD move · E interact{snap.hasFlashlight ? ' · F torch' : ''}
        </div>
      )}

      {/* Inner monologue / ambient subtitle — readable dark backing, lifted clear of touch buttons */}
      {!isBlocked && snap.subtitle && (
        <div
          className={`pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 text-center ${
            showTouch
              ? 'bottom-[max(6.25rem,calc(env(safe-area-inset-bottom)+5.6rem))] w-[min(520px,calc(100vw-2.5rem))]'
              : 'bottom-8 w-[min(640px,86vw)]'
          }`}
        >
          <div className="inline-block rounded-md border border-[#ece8df]/16 bg-[#05070b]/90 px-4 py-2 shadow-xl">
            <p className="text-[10px] font-semibold tracking-[0.2em] text-[#ff9384] uppercase">
              {snap.subtitle.speaker}
            </p>
            <p className="mt-0.5 font-serif text-sm leading-snug text-[#f5f2eb] sm:text-base">
              {snap.subtitle.text}
            </p>
          </div>
        </div>
      )}

      {/* Semi-transparent 48dp+ multi-touch controls respecting safe areas */}
      {showTouch && !isBlocked && (
        <>
          <div
            ref={joyRef}
            onPointerDown={handleJoyPointerDown}
            onPointerMove={handleJoyPointerMove}
            onPointerUp={handleJoyPointerUp}
            onPointerCancel={handleJoyPointerUp}
            onLostPointerCapture={handleJoyPointerUp}
            className="pointer-events-auto absolute bottom-[max(0.85rem,env(safe-area-inset-bottom))] left-[max(0.95rem,env(safe-area-inset-left))] z-20 flex h-[88px] w-[88px] touch-none items-center justify-center rounded-full border border-[#ece8df]/24 bg-[#090b10]/36"
          >
            <div
              className="h-8 w-8 rounded-full border border-[#ece8df]/55 bg-[#ece8df]/24"
              style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
            />
          </div>

          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto absolute right-[max(0.95rem,env(safe-area-inset-right))] bottom-[max(0.85rem,env(safe-area-inset-bottom))] z-20 flex items-center gap-2"
          >
            {snap.hasFlashlight && (
              <button
                type="button"
                {...bindFirstTapButton(torchTouchId, onFlashlight)}
                aria-label="Toggle torch"
                className={`flex h-12 w-12 touch-none items-center justify-center rounded-full border text-xs transition-colors ${
                  snap.flashlightOn
                    ? 'border-[#d95d4c]/85 bg-[#d95d4c]/32 text-[#fff3e8]'
                    : 'border-[#ece8df]/24 bg-[#090b10]/42 text-[#ece8df]/85'
                }`}
              >
                <Flashlight className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onPointerDown={handleSprintDown}
              onPointerUp={handleSprintUp}
              onPointerCancel={handleSprintUp}
              onLostPointerCapture={handleSprintUp}
              className={`flex h-12 min-w-[56px] touch-none items-center justify-center rounded-full border px-3 text-xs font-medium transition-colors ${
                sprintHeld
                  ? 'border-[#d95d4c]/85 bg-[#d95d4c]/34 text-white'
                  : 'border-[#ece8df]/24 bg-[#090b10]/42 text-[#ece8df]/85'
              }`}
            >
              Run
            </button>
            <button
              type="button"
              {...bindFirstTapButton(interactTouchId, onInteract, Boolean(snap.prompt))}
              disabled={!snap.prompt}
              className="flex h-12 min-w-[84px] touch-none items-center justify-center rounded-full border border-[#d95d4c]/85 bg-[#d95d4c]/36 px-3.5 text-xs font-medium text-white disabled:border-[#ece8df]/18 disabled:bg-[#090b10]/36 disabled:text-[#ece8df]/40"
            >
              Interact
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function DialogueOverlay({
  speaker,
  text,
  index,
  total,
  choices,
  onNext,
  onSelectChoice,
}: {
  speaker: string;
  text: string;
  index: number;
  total: number;
  choices?: { id: string; label: string }[];
  onNext: () => void;
  onSelectChoice?: (choiceId: string) => void;
}) {
  const hasChoices = Boolean(choices && choices.length > 0);
  return (
    <div
      role={hasChoices ? 'dialog' : 'button'}
      tabIndex={0}
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        if (!hasChoices) onNext();
      }}
      className="fixed inset-x-0 bottom-0 z-30 flex min-h-[130px] touch-manipulation flex-col items-center bg-gradient-to-t from-[#040508]/96 via-[#040508]/90 to-transparent pt-8 pr-[max(1.5rem,env(safe-area-inset-right))] pb-[max(1.25rem,env(safe-area-inset-bottom))] pl-[max(1.5rem,env(safe-area-inset-left))] text-center focus-visible:outline-none"
    >
      <span className="text-[11px] font-semibold tracking-[0.24em] text-[#ff9384] uppercase">
        {speaker}
      </span>
      <p className="mt-1.5 max-w-2xl font-serif text-base leading-relaxed text-[#f5f2eb] sm:text-xl">
        {text}
      </p>
      {hasChoices && choices ? (
        <div className="mt-3.5 flex w-full max-w-xl flex-col gap-2 sm:flex-row sm:justify-center">
          {choices.map((ch) => (
            <button
              key={ch.id}
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onSelectChoice?.(ch.id);
              }}
              className="min-h-[48px] flex-1 touch-manipulation rounded border border-[#ece8df]/28 bg-[#0e1118]/92 px-4 py-2 text-xs font-medium text-[#f5f2eb] transition-colors hover:border-[#d95d4c] hover:bg-[#1a161b] sm:text-sm"
            >
              {ch.label}
            </button>
          ))}
        </div>
      ) : (
        <span className="mt-3 font-mono text-[10px] tracking-[0.18em] text-[#ece8df]/55 uppercase tabular-nums sm:text-[11px]">
          {index + 1} / {total} · Tap or Space
        </span>
      )}
    </div>
  );
}

export function NoteViewer({ doc, onClose }: { doc: NoteDocument; onClose: () => void }) {
  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#040508]/84 px-4 py-3"
    >
      <div className="tsuki-scroll-panel max-h-[calc(100dvh-24px)] w-full max-w-md border border-[#4f483d]/60 bg-[#dfd8c8] px-6 py-5 text-[#1e1b18] shadow-2xl">
        <p className="text-[10px] tracking-[0.2em] text-[#6d6252] uppercase">{doc.subtitle}</p>
        <h3 className="mt-1 font-serif text-xl font-semibold text-[#181512] sm:text-2xl">{doc.title}</h3>
        <div className="my-3 h-px bg-[#1e1b18]/18" />
        <div className="space-y-2.5 font-serif text-sm leading-relaxed text-[#26221e] sm:text-[15px]">
          {doc.body.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
        <div className="mt-5 flex items-center justify-between border-t border-[#1e1b18]/15 pt-3.5">
          <span className="text-xs text-[#6d6252]">{doc.stamp ?? ''}</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="min-h-[48px] touch-manipulation bg-[#1c1916] px-5 text-xs font-medium text-[#f2eee6] hover:bg-[#332c25]"
          >
            Put Away
          </button>
        </div>
      </div>
    </div>
  );
}
