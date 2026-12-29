import { useRef, useState } from 'react';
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
  const lookTouchRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const joyRef = useRef<HTMLDivElement | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const joyActiveId = useRef<number | null>(null);

  const handleJoyPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    joyActiveId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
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
    joyActiveId.current = null;
    setJoyKnob({ x: 0, y: 0 });
    onMoveJoy(0, 0);
  };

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

  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!showTouch) {
      onPointerLockRequest();
      return;
    }
    lookTouchRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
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
      lookTouchRef.current = null;
    }
  };

  const isBlocked = snap.dialogueQueue.length > 0 || Boolean(snap.activeNote);

  return (
    <div className="pointer-events-none fixed inset-0 z-20">
      {/* Transparent drag/click surface for FPS look */}
      {!isBlocked && (
        <div
          onPointerDown={handleLookDown}
          onPointerMove={handleLookMove}
          onPointerUp={handleLookUp}
          onPointerCancel={handleLookUp}
          className="pointer-events-auto absolute inset-0"
        />
      )}

      {/* Top HUD bar (minimal, zero clutter) */}
      <div className="relative z-10 flex items-start justify-between px-4 pt-3.5 sm:px-6 sm:pt-4">
        <div className="pointer-events-auto max-w-[62vw]">
          <button
            type="button"
            onClick={() => setTasksOpen((v) => !v)}
            className="flex min-h-[40px] items-center gap-2.5 text-left text-xs text-[#ece8df]/90 transition-colors hover:text-white"
          >
            <ClipboardList className="h-4 w-4 shrink-0 text-[#d95d4c]" />
            <span className="truncate font-medium tracking-wide">{snap.objective}</span>
          </button>

          {tasksOpen && snap.tasks.length > 0 && (
            <div className="mt-2 w-64 max-w-[72vw] border border-[#ece8df]/16 bg-[#0a0c11]/92 px-4 py-3 text-xs">
              <p className="mb-2 tracking-[0.18em] text-[#ece8df]/50 uppercase">
                {snap.chapterLabel}
              </p>
              <ul className="space-y-1.5">
                {snap.tasks.map((t) => (
                  <li
                    key={t.id}
                    className={`flex items-start gap-2 ${
                      t.done ? 'text-[#ece8df]/38 line-through' : 'text-[#ece8df]/88'
                    }`}
                  >
                    <span className="mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center border border-[#ece8df]/25">
                      {t.done && <Check className="h-2.5 w-2.5 text-[#d95d4c]" />}
                    </span>
                    <span>{t.label}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Right clock + compact controls */}
        <div className="pointer-events-auto flex items-center gap-2">
          <div className="mr-1 hidden text-right sm:block">
            <p className="font-mono text-sm text-[#f5f2eb] tabular-nums">{snap.clockText}</p>
            <p className="text-[11px] text-[#ece8df]/50">{snap.sceneLabel}</p>
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="flex h-10 w-10 items-center justify-center border border-[#ece8df]/18 bg-[#0b0d12]/78 text-[#ece8df]/85 hover:border-[#ece8df]/45"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onPause}
            aria-label="Pause"
            className="flex h-10 w-10 items-center justify-center border border-[#ece8df]/18 bg-[#0b0d12]/78 text-[#ece8df]/85 hover:border-[#ece8df]/45"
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
                ? 'h-2.5 w-2.5 border border-[#f5f2eb] bg-[#d95d4c]/80'
                : 'h-1.5 w-1.5 bg-[#f5f2eb]/70'
            }`}
          />
        </div>
      )}

      {/* Interact prompt */}
      {!isBlocked && snap.prompt && (
        <button
          type="button"
          onClick={onInteract}
          className="pointer-events-auto absolute top-[57%] left-1/2 z-10 flex min-h-[40px] -translate-x-1/2 items-center gap-2.5 border border-[#ece8df]/25 bg-[#080a0e]/85 px-4 py-1.5 text-xs text-[#f5f2eb] hover:border-[#d95d4c]"
        >
          <span className="font-mono text-[#ff9384]">{snap.prompt.key}</span>
          <span className="whitespace-nowrap">{snap.prompt.label}</span>
        </button>
      )}

      {/* Subtle transient notice */}
      {snap.noticeText && (
        <div className="pointer-events-none absolute top-16 left-1/2 z-10 -translate-x-1/2 border border-[#ece8df]/14 bg-[#090b10]/85 px-4 py-1.5 text-xs text-[#ece8df]/90">
          {snap.noticeText}
        </div>
      )}

      {/* Desktop hint before first pointer lock */}
      {!showTouch && !snap.pointerLocked && !isBlocked && (
        <div className="pointer-events-none absolute bottom-5 left-1/2 z-10 -translate-x-1/2 text-xs text-[#ece8df]/50">
          Click to look · WASD move · E interact{snap.hasFlashlight ? ' · F torch' : ''}
        </div>
      )}

      {/* Inner monologue / ambient subtitle */}
      {!isBlocked && snap.subtitle && (
        <div className="pointer-events-none absolute bottom-10 left-1/2 z-10 w-[min(680px,88vw)] -translate-x-1/2 text-center">
          <p className="text-[11px] tracking-[0.22em] text-[#ff9384] uppercase">
            {snap.subtitle.speaker}
          </p>
          <p className="mt-1 font-serif text-base leading-relaxed text-[#f5f2eb] sm:text-lg">
            {snap.subtitle.text}
          </p>
        </div>
      )}

      {/* Touch Controls for Android / mobile landscape */}
      {showTouch && !isBlocked && (
        <>
          <div
            ref={joyRef}
            onPointerDown={handleJoyPointerDown}
            onPointerMove={handleJoyPointerMove}
            onPointerUp={handleJoyPointerUp}
            onPointerCancel={handleJoyPointerUp}
            className="pointer-events-auto absolute bottom-6 left-6 z-20 flex h-28 w-28 items-center justify-center rounded-full border border-[#ece8df]/25 bg-[#090b10]/55"
          >
            <div
              className="h-11 w-11 rounded-full border border-[#ece8df]/55 bg-[#ece8df]/22"
              style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
            />
          </div>

          <div className="pointer-events-auto absolute right-6 bottom-6 z-20 flex items-center gap-3">
            {snap.hasFlashlight && (
              <button
                type="button"
                onClick={onFlashlight}
                aria-label="Toggle torch"
                className={`flex h-12 w-12 items-center justify-center rounded-full border text-xs ${
                  snap.flashlightOn
                    ? 'border-[#d95d4c] bg-[#d95d4c]/28 text-[#fff3e8]'
                    : 'border-[#ece8df]/24 bg-[#0b0d12]/72 text-[#ece8df]/80'
                }`}
              >
                <Flashlight className="h-5 w-5" />
              </button>
            )}
            <button
              type="button"
              onPointerDown={() => onSprint(true)}
              onPointerUp={() => onSprint(false)}
              onPointerCancel={() => onSprint(false)}
              className="flex h-12 min-w-[56px] items-center justify-center rounded-full border border-[#ece8df]/24 bg-[#0b0d12]/72 px-3 text-xs font-medium text-[#ece8df]/85 active:border-[#d95d4c]"
            >
              Run
            </button>
            <button
              type="button"
              onClick={onInteract}
              disabled={!snap.prompt}
              className="flex h-14 min-w-[82px] items-center justify-center rounded-full border border-[#d95d4c]/80 bg-[#d95d4c]/30 px-4 text-xs font-medium text-white disabled:border-[#ece8df]/16 disabled:bg-[#0b0d12]/60 disabled:text-[#ece8df]/40"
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
  onNext,
}: {
  speaker: string;
  text: string;
  index: number;
  total: number;
  onNext: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onNext}
      className="fixed inset-x-0 bottom-0 z-30 flex flex-col items-center bg-gradient-to-t from-[#050609]/95 via-[#050609]/78 to-transparent px-6 pt-14 pb-8 text-center focus-visible:outline-none"
    >
      <span className="text-xs tracking-[0.24em] text-[#ff9384] uppercase">{speaker}</span>
      <p className="mt-2 max-w-2xl font-serif text-lg leading-relaxed text-[#f5f2eb] sm:text-xl">
        {text}
      </p>
      <span className="mt-4 font-mono text-[11px] tracking-[0.18em] text-[#ece8df]/50 uppercase tabular-nums">
        {index + 1} / {total} · Tap or Space
      </span>
    </button>
  );
}

export function NoteViewer({ doc, onClose }: { doc: NoteDocument; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#040508]/82 px-5">
      <div className="w-full max-w-md border border-[#4f483d]/60 bg-[#dfd8c8] px-7 py-6 text-[#1e1b18] shadow-2xl">
        <p className="text-[11px] tracking-[0.2em] text-[#6d6252] uppercase">{doc.subtitle}</p>
        <h3 className="mt-1 font-serif text-2xl font-semibold text-[#181512]">{doc.title}</h3>
        <div className="my-4 h-px bg-[#1e1b18]/18" />
        <div className="space-y-3 font-serif text-[15px] leading-relaxed text-[#26221e]">
          {doc.body.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
        <div className="mt-6 flex items-center justify-between border-t border-[#1e1b18]/15 pt-4">
          <span className="text-xs text-[#6d6252]">{doc.stamp ?? ''}</span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] bg-[#1c1916] px-5 text-xs font-medium text-[#f2eee6] hover:bg-[#332c25]"
          >
            Put Away
          </button>
        </div>
      </div>
    </div>
  );
}
