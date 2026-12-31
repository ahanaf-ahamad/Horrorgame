import { useEffect, useRef, useState } from 'react';
import type { LanguageCode } from '../core/types';
import { CrouchActiveIcon, CrouchInactiveIcon, RunIcon } from './ControlIcons';

interface TouchControlsProps {
  visible: boolean;
  crouched: boolean;
  sprinting: boolean;
  canInteract: boolean;
  language: LanguageCode;
  onMove: (x: number, y: number) => void;
  onLook: (dx: number, dy: number) => void;
  onSprintChange: (active: boolean) => void;
  onToggleCrouch: () => void;
  onInteract: () => void;
}

function getStickRadius(): number {
  if (typeof window === 'undefined') return 46;
  return window.innerWidth >= 900 ? 54 : 44;
}

function safeSetPointerCapture(el: Element | null, pointerId: number): void {
  if (!el || !el.isConnected || typeof el.setPointerCapture !== 'function') return;
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // Some WebViews, iframes, or inactive/synthetic pointers reject capture with InvalidStateError.
  }
}

/**
 * Multi-touch controls optimized for Android phones, tablets, and touch laptops:
 * - Each finger is tracked strictly by pointerId (move + look + buttons simultaneously)
 * - Safe pointer capture + window pointerup/cancel/blur/resize/visibility reset guards
 * - Uses owner-supplied Run and Crouch (standing / crouched) SVG icons inside >= 56px targets
 */
export function TouchControls({
  visible,
  crouched,
  sprinting,
  canInteract,
  language,
  onMove,
  onLook,
  onSprintChange,
  onToggleCrouch,
  onInteract,
}: TouchControlsProps) {
  const ja = language === 'ja';
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [stickOrigin, setStickOrigin] = useState<{ x: number; y: number } | null>(null);

  const stickPointerId = useRef<number | null>(null);
  const stickCenter = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const stickRadiusRef = useRef<number>(46);
  const lookPointerId = useRef<number | null>(null);
  const lookLast = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const sprintPointerId = useRef<number | null>(null);

  const releaseAll = () => {
    stickPointerId.current = null;
    lookPointerId.current = null;
    sprintPointerId.current = null;
    setStickOrigin(null);
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
    onSprintChange(false);
  };

  useEffect(() => {
    if (!visible) {
      releaseAll();
      return;
    }
    const handleReset = () => {
      stickRadiusRef.current = getStickRadius();
      releaseAll();
    };
    const handleWindowPointerEnd = (e: PointerEvent) => {
      if (e.pointerId === stickPointerId.current) {
        stickPointerId.current = null;
        setStickOrigin(null);
        setKnob({ x: 0, y: 0 });
        onMove(0, 0);
      }
      if (e.pointerId === lookPointerId.current) {
        lookPointerId.current = null;
      }
      if (e.pointerId === sprintPointerId.current) {
        sprintPointerId.current = null;
        onSprintChange(false);
      }
    };
    stickRadiusRef.current = getStickRadius();
    window.addEventListener('pointerup', handleWindowPointerEnd);
    window.addEventListener('pointercancel', handleWindowPointerEnd);
    window.addEventListener('blur', handleReset);
    window.addEventListener('resize', handleReset);
    document.addEventListener('visibilitychange', handleReset);
    return () => {
      window.removeEventListener('pointerup', handleWindowPointerEnd);
      window.removeEventListener('pointercancel', handleWindowPointerEnd);
      window.removeEventListener('blur', handleReset);
      window.removeEventListener('resize', handleReset);
      document.removeEventListener('visibilitychange', handleReset);
      if (stickPointerId.current !== null || sprintPointerId.current !== null) {
        releaseAll();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!visible) return null;

  const updateStick = (clientX: number, clientY: number) => {
    const maxR = stickRadiusRef.current;
    const dx = clientX - stickCenter.current.x;
    const dy = clientY - stickCenter.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const angle = dist > 0.001 ? Math.atan2(dy, dx) : 0;
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;
    setKnob({ x: kx, y: ky });
    const norm = clamped / maxR;
    if (norm < 0.08) {
      onMove(0, 0);
      return;
    }
    const scaled = (norm - 0.08) / 0.92;
    // Screen Y grows downward, so negate ky so pushing up = +1 (forward) and down = -1 (backward)
    onMove(Math.cos(angle) * scaled, -Math.sin(angle) * scaled);
  };

  const handleZonePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const isLeftHalf = e.clientX < window.innerWidth * 0.48;

    if (isLeftHalf && stickPointerId.current === null) {
      stickRadiusRef.current = getStickRadius();
      stickPointerId.current = e.pointerId;
      stickCenter.current = { x: e.clientX, y: e.clientY };
      setStickOrigin({ x: e.clientX, y: e.clientY });
      setKnob({ x: 0, y: 0 });
      safeSetPointerCapture(e.currentTarget, e.pointerId);
    } else if (!isLeftHalf && lookPointerId.current === null) {
      lookPointerId.current = e.pointerId;
      lookLast.current = { x: e.clientX, y: e.clientY };
      safeSetPointerCapture(e.currentTarget, e.pointerId);
    }
  };

  const handleZonePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId === stickPointerId.current) {
      e.stopPropagation();
      updateStick(e.clientX, e.clientY);
    } else if (e.pointerId === lookPointerId.current) {
      e.stopPropagation();
      const dx = e.clientX - lookLast.current.x;
      const dy = e.clientY - lookLast.current.y;
      lookLast.current = { x: e.clientX, y: e.clientY };
      onLook(dx, dy);
    }
  };

  const handleZonePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId === stickPointerId.current) {
      e.stopPropagation();
      stickPointerId.current = null;
      setStickOrigin(null);
      setKnob({ x: 0, y: 0 });
      onMove(0, 0);
    } else if (e.pointerId === lookPointerId.current) {
      e.stopPropagation();
      lookPointerId.current = null;
    }
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* Full-screen dual-zone touch pad (left = floating joystick, right = look drag) */}
      <div
        onPointerDown={handleZonePointerDown}
        onPointerMove={handleZonePointerMove}
        onPointerUp={handleZonePointerUp}
        onPointerCancel={handleZonePointerUp}
        onLostPointerCapture={handleZonePointerUp}
        className="pointer-events-auto absolute inset-0 touch-none"
      />

      {/* Dynamic floating joystick ring */}
      {stickOrigin ? (
        <div
          style={{ left: stickOrigin.x, top: stickOrigin.y }}
          className="pointer-events-none fixed h-28 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#ece8df]/34 bg-black/28 sm:h-32 sm:w-32"
        >
          <div
            style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
            className="absolute top-1/2 left-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#f4f1ea]/58 bg-[#d93a3a]/55 sm:h-14 sm:w-14"
          />
        </div>
      ) : (
        /* Subtle fixed home ring bottom-left scaled for phone & tablet */
        <div className="pointer-events-none absolute bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-[max(1.5rem,env(safe-area-inset-left))] flex h-24 w-24 items-center justify-center rounded-full border border-[#ece8df]/20 bg-black/20 sm:bottom-[max(1.75rem,env(safe-area-inset-bottom))] sm:left-[max(2.25rem,env(safe-area-inset-left))] sm:h-28 sm:w-28">
          <div className="h-9 w-9 rounded-full border border-[#ece8df]/26 bg-[#ece8df]/12 sm:h-10 sm:w-10" />
        </div>
      )}

      {/* Right-hand thumb action buttons with custom SVG icons (tablet/mobile scaled) */}
      <div className="pointer-events-auto absolute right-[max(1.25rem,env(safe-area-inset-right))] bottom-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col items-end gap-3 sm:right-[max(2rem,env(safe-area-inset-right))] sm:bottom-[max(1.75rem,env(safe-area-inset-bottom))] sm:gap-3.5">
        {canInteract && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onInteract();
            }}
            aria-label={ja ? '使う' : 'Use'}
            className="flex h-13 min-w-[92px] items-center justify-center border border-[#d93a3a] bg-[#d93a3a]/34 px-5 font-mono text-xs tracking-[0.14em] text-[#f4f1ea] uppercase transition-colors active:bg-[#d93a3a]/60 sm:h-14 sm:min-w-[104px]"
          >
            {ja ? '使う' : 'Use'}
          </button>
        )}

        <div className="flex items-center gap-3 sm:gap-3.5">
          {/* Crouch Toggle Button — swaps Standing vs Crouched SVG icons */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onToggleCrouch();
            }}
            aria-label={crouched ? (ja ? '立つ' : 'Stand up') : ja ? 'しゃがむ' : 'Crouch'}
            aria-pressed={crouched}
            className={`flex h-14 w-14 flex-col items-center justify-center rounded-full border transition-all duration-150 sm:h-16 sm:w-16 ${
              crouched
                ? 'scale-[0.96] border-[#d93a3a] bg-[#d93a3a]/38 text-white shadow-[0_0_16px_rgba(217,58,58,0.28)]'
                : 'border-[#ece8df]/30 bg-black/42 text-[#ece8df]/85 active:border-[#ece8df]/60'
            }`}
          >
            {crouched ? (
              <CrouchActiveIcon className="h-6 w-6 sm:h-7 sm:w-7" />
            ) : (
              <CrouchInactiveIcon className="h-6 w-6 sm:h-7 sm:w-7" />
            )}
          </button>

          {/* Hold-to-Run Button — uses owner-supplied Run SVG icon */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              sprintPointerId.current = e.pointerId;
              safeSetPointerCapture(e.currentTarget, e.pointerId);
              onSprintChange(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              if (e.pointerId === sprintPointerId.current) {
                sprintPointerId.current = null;
                onSprintChange(false);
              }
            }}
            onPointerCancel={(e) => {
              e.stopPropagation();
              if (e.pointerId === sprintPointerId.current) {
                sprintPointerId.current = null;
                onSprintChange(false);
              }
            }}
            onLostPointerCapture={() => {
              sprintPointerId.current = null;
              onSprintChange(false);
            }}
            aria-label={ja ? '走る' : 'Run'}
            aria-pressed={sprinting}
            className={`flex h-16 w-16 flex-col items-center justify-center rounded-full border transition-all duration-150 sm:h-[72px] sm:w-[72px] ${
              sprinting
                ? 'scale-[0.96] border-[#d93a3a] bg-[#d93a3a]/42 text-white shadow-[0_0_18px_rgba(217,58,58,0.34)]'
                : 'border-[#ece8df]/30 bg-black/42 text-[#ece8df]/85 active:border-[#ece8df]/60'
            }`}
          >
            <RunIcon className="h-7 w-7 sm:h-8 sm:w-8" />
          </button>
        </div>
      </div>
    </div>
  );
}
