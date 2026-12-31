import { useEffect, useState } from 'react';
import { getNightMeta } from '../core/saveSystem';
import type { LanguageCode, NightId } from '../core/types';

interface NightCardOverlayProps {
  nightId: NightId;
  language: LanguageCode;
  subtitleOverride?: string;
  onComplete: () => void;
}

/**
 * Solemn minimalist "NIGHT 01" title card shown when entering a night.
 * No chapter labels, no "Complete" screens, no comic elements.
 */
export function NightCardOverlay({
  nightId,
  language,
  subtitleOverride,
  onComplete,
}: NightCardOverlayProps) {
  const ja = language === 'ja';
  const meta = getNightMeta(nightId);
  const [phase, setPhase] = useState<'in' | 'hold' | 'out'>('in');

  useEffect(() => {
    const tIn = window.setTimeout(() => setPhase('hold'), 80);
    const tOut = window.setTimeout(() => setPhase('out'), 2300);
    const tDone = window.setTimeout(onComplete, 3100);
    return () => {
      window.clearTimeout(tIn);
      window.clearTimeout(tOut);
      window.clearTimeout(tDone);
    };
  }, [onComplete]);

  const cardLabel = ja ? meta.cardJa : meta.cardEn;
  const locationLabel = subtitleOverride ?? (ja ? meta.locationJa : meta.locationEn);

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-black px-6 text-center transition-opacity duration-700 ease-out ${
        phase === 'hold' ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <div className="koji-film-grain pointer-events-none absolute inset-0 opacity-18" />
      <div className="relative z-10 flex flex-col items-center">
        <div className="mb-4 h-[1px] w-12 bg-[#d93a3a]/75" />
        <h2 className="font-serif text-[clamp(2rem,4.5vw,3.4rem)] font-normal tracking-[0.28em] text-[#f4f1ea] uppercase">
          {cardLabel}
        </h2>
        <p className="mt-3 font-mono text-[11px] tracking-[0.22em] text-[#ece8df]/55 uppercase sm:text-xs">
          {locationLabel}
        </p>
        <div className="mt-4 h-[1px] w-12 bg-[#ece8df]/20" />
      </div>
    </div>
  );
}
