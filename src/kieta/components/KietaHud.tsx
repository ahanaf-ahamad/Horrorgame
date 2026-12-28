import React, { useRef, useState } from 'react';
import {
  BookOpen,
  Compass,
  Flashlight,
  Pause,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  EVIDENCE_CATALOG,
  LOCATION_LABELS,
  NOTEBOOK_LOCATIONS,
  NOTEBOOK_QUESTIONS,
  NOTEBOOK_SUSPECTS,
  NOTEBOOK_WITNESSES,
  TIMELINE_ENTRIES,
} from '../kietaData';
import type { KietaSnapshot, LocationId } from '../kietaTypes';

type NotebookTab =
  | 'summary'
  | 'suspects'
  | 'witnesses'
  | 'locations'
  | 'evidence'
  | 'timeline'
  | 'questions';

export const DrivingHud: React.FC<{
  snap: KietaSnapshot;
  showTouch: boolean;
  onDriveInput: (steer: number, throttle: number) => void;
  onPause: () => void;
}> = ({ snap, showTouch, onDriveInput, onPause }) => {
  const steerRef = useRef(0);
  const thrRef = useRef(0);
  const push = (s: number, t: number) => {
    steerRef.current = s;
    thrRef.current = t;
    onDriveInput(s, t);
  };

  return (
    <div
      className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 text-[#e6e2da]"
      style={{
        paddingLeft: 'max(16px, env(safe-area-inset-left))',
        paddingRight: 'max(16px, env(safe-area-inset-right))',
        paddingTop: 'max(12px, env(safe-area-inset-top))',
        paddingBottom: 'max(12px, env(safe-area-inset-bottom))',
      }}
    >
      <div className="kieta-windshield-rain pointer-events-none fixed inset-0 -z-10 opacity-75" />
      <div className="flex items-start justify-between">
        <div>
          <p className="font-mono text-[10px] tracking-[0.28em] text-[#8b2d26]">23:39 JST</p>
          <p className="mt-0.5 font-serif text-sm tracking-[0.12em] text-[#e6e2da]/90">
            Mizunose Mountain Road
          </p>
          <div className="mt-2 h-px w-36 bg-[#e6e2da]/20">
            <div
              className="h-full bg-[#e6e2da]/75"
              style={{ width: `${Math.round(snap.driveProgress * 100)}%` }}
            />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs tracking-[0.2em] text-[#e6e2da]/65">
            {snap.driveSpeedKmh} KM/H
          </span>
          <button
            type="button"
            onClick={onPause}
            className="pointer-events-auto cursor-pointer border border-[#e6e2da]/25 bg-[#070809]/75 p-2 hover:border-[#8b2d26]"
          >
            <Pause className="h-4 w-4" />
          </button>
        </div>
      </div>

      {snap.subtitle && (
        <div className="mx-auto max-w-lg bg-[#070809]/78 px-4 py-1.5 text-center font-mono text-xs tracking-[0.06em] text-[#e6e2da]/90">
          {snap.subtitle}
        </div>
      )}

      {showTouch ? (
        <div className="flex items-end justify-between pb-2">
          <div className="flex gap-2">
            <button
              type="button"
              onPointerDown={() => push(1, thrRef.current)}
              onPointerUp={() => push(0, thrRef.current)}
              onPointerLeave={() => push(0, thrRef.current)}
              className="pointer-events-auto h-12 w-16 border border-[#e6e2da]/30 bg-[#070809]/65 font-mono text-xs tracking-[0.2em] active:border-[#8b2d26]"
            >
              LEFT
            </button>
            <button
              type="button"
              onPointerDown={() => push(-1, thrRef.current)}
              onPointerUp={() => push(0, thrRef.current)}
              onPointerLeave={() => push(0, thrRef.current)}
              className="pointer-events-auto h-12 w-16 border border-[#e6e2da]/30 bg-[#070809]/65 font-mono text-xs tracking-[0.2em] active:border-[#8b2d26]"
            >
              RIGHT
            </button>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onPointerDown={() => push(steerRef.current, -1)}
              onPointerUp={() => push(steerRef.current, 0)}
              onPointerLeave={() => push(steerRef.current, 0)}
              className="pointer-events-auto h-12 w-18 border border-[#e6e2da]/30 bg-[#070809]/65 font-mono text-xs tracking-[0.18em] active:border-[#8b2d26]"
            >
              BRAKE
            </button>
            <button
              type="button"
              onPointerDown={() => push(steerRef.current, 1)}
              onPointerUp={() => push(steerRef.current, 0)}
              onPointerLeave={() => push(steerRef.current, 0)}
              className="pointer-events-auto h-12 w-18 border border-[#8b2d26]/65 bg-[#070809]/70 font-mono text-xs tracking-[0.18em] active:bg-[#8b2d26]/30"
            >
              GAS
            </button>
          </div>
        </div>
      ) : (
        <p className="text-center font-mono text-[10px] tracking-[0.26em] text-[#e6e2da]/45">
          A / D STEER · W / S SPEED
        </p>
      )}
    </div>
  );
};

export const InvestigationHud: React.FC<{
  snap: KietaSnapshot;
  muted: boolean;
  showTouch: boolean;
  onMoveJoy: (x: number, y: number) => void;
  onInteract: () => void;
  onFlashlight: () => void;
  onOpenNotebook: () => void;
  onOpenTravel: () => void;
  onToggleMute: () => void;
  onPause: () => void;
}> = ({
  snap,
  muted,
  showTouch,
  onMoveJoy,
  onInteract,
  onFlashlight,
  onOpenNotebook,
  onOpenTravel,
  onToggleMute,
  onPause,
}) => {
  const joyOrigin = useRef<{ x: number; y: number } | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const handleJoyStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    joyOrigin.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  };
  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!joyOrigin.current) return;
    const dx = e.clientX - joyOrigin.current.x;
    const dy = e.clientY - joyOrigin.current.y;
    const max = 32;
    const len = Math.hypot(dx, dy);
    const clamped = len > max ? max / len : 1;
    const cx = dx * clamped;
    const cy = dy * clamped;
    setKnob({ x: cx, y: cy });
    onMoveJoy(cx / max, cy / max);
  };
  const handleJoyEnd = () => {
    joyOrigin.current = null;
    setKnob({ x: 0, y: 0 });
    onMoveJoy(0, 0);
  };

  return (
    <div
      className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 text-[#e6e2da]"
      style={{
        paddingLeft: 'max(16px, env(safe-area-inset-left))',
        paddingRight: 'max(16px, env(safe-area-inset-right))',
        paddingTop: 'max(12px, env(safe-area-inset-top))',
        paddingBottom: 'max(12px, env(safe-area-inset-bottom))',
      }}
    >
      {/* Minimal top strip */}
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.26em] text-[#8b2d26]">
            <span>{snap.clockText}</span>
            <span className="text-[#e6e2da]/30">|</span>
            <span className="text-[#e6e2da]/75">{snap.locationLabel}</span>
          </div>
          <p className="mt-1 max-w-md font-mono text-[11px] text-[#e6e2da]/62">
            {snap.objective}
          </p>
        </div>
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            title="Travel"
            onClick={onOpenTravel}
            className="flex cursor-pointer items-center gap-1.5 border border-[#e6e2da]/22 bg-[#070809]/78 px-2.5 py-1.5 font-mono text-[10px] tracking-[0.18em] hover:border-[#8b2d26]"
          >
            <Compass className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">TRAVEL</span>
          </button>
          <button
            type="button"
            title="Detective Notebook"
            onClick={onOpenNotebook}
            className="flex cursor-pointer items-center gap-1.5 border border-[#e6e2da]/22 bg-[#070809]/78 px-2.5 py-1.5 font-mono text-[10px] tracking-[0.18em] hover:border-[#8b2d26]"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">NOTES</span>
          </button>
          <button
            type="button"
            title="Audio"
            onClick={onToggleMute}
            className="cursor-pointer border border-[#e6e2da]/22 bg-[#070809]/78 p-1.5 hover:border-[#8b2d26]"
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            title="Pause"
            onClick={onPause}
            className="cursor-pointer border border-[#e6e2da]/22 bg-[#070809]/78 p-1.5 hover:border-[#8b2d26]"
          >
            <Pause className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Crisp minimal center reticle + contextual prompt */}
      <div className="pointer-events-none flex flex-col items-center justify-center">
        <div className="h-1 w-1 bg-[#e6e2da]/75" />
        {snap.prompt && !snap.activeDocument && !snap.activeChoice && snap.dialogueQueue.length === 0 && (
          <button
            type="button"
            onClick={onInteract}
            className="pointer-events-auto mt-5 cursor-pointer border border-[#e6e2da]/30 bg-[#070809]/85 px-4 py-1.5 text-center hover:border-[#8b2d26]"
          >
            <span className="font-mono text-[10px] tracking-[0.26em] text-[#8b2d26]">
              [E] {snap.prompt.verb}
            </span>
            <span className="ml-2 font-serif text-xs text-[#e6e2da]">{snap.prompt.label}</span>
          </button>
        )}
      </div>

      {/* Toast / Subtitle / Mobile Controls */}
      <div className="flex flex-col gap-2">
        {snap.statusToast && (
          <div className="mx-auto border-l-2 border-[#8b2d26] bg-[#070809]/88 px-3 py-1 font-mono text-[11px] tracking-[0.12em] text-[#e6e2da]/90">
            {snap.statusToast}
          </div>
        )}
        {snap.subtitle && snap.dialogueQueue.length === 0 && (
          <div className="mx-auto max-w-xl bg-[#070809]/82 px-4 py-1.5 text-center font-mono text-xs text-[#e6e2da]/90">
            {snap.subtitle}
          </div>
        )}

        {showTouch ? (
          <div className="flex items-end justify-between pb-1">
            <div
              onPointerDown={handleJoyStart}
              onPointerMove={handleJoyMove}
              onPointerUp={handleJoyEnd}
              onPointerCancel={handleJoyEnd}
              className="pointer-events-auto relative flex h-24 w-24 touch-none items-center justify-center rounded-full border border-[#e6e2da]/28 bg-[#070809]/55"
            >
              <div
                className="h-9 w-9 rounded-full border border-[#e6e2da]/60 bg-[#e6e2da]/18"
                style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
              />
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onFlashlight}
                className={`pointer-events-auto flex h-12 w-12 items-center justify-center border bg-[#070809]/70 ${
                  snap.flashlightOn ? 'border-[#8b2d26] text-[#e6e2da]' : 'border-[#e6e2da]/25 text-[#e6e2da]/50'
                }`}
              >
                <Flashlight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onInteract}
                className="pointer-events-auto flex h-14 px-4 items-center justify-center border border-[#8b2d26]/70 bg-[#070809]/82 font-mono text-[11px] tracking-[0.2em]"
              >
                USE
              </button>
            </div>
          </div>
        ) : (
          <p className="text-center font-mono text-[10px] tracking-[0.24em] text-[#e6e2da]/42">
            WASD MOVE · DRAG LOOK · F FLASHLIGHT · E INTERACT · ESC PAUSE
          </p>
        )}
      </div>
    </div>
  );
};

export const TravelModal: React.FC<{
  current: LocationId;
  chapter: number;
  onSelect: (loc: LocationId) => void;
  onClose: () => void;
}> = ({ current, chapter, onSelect, onClose }) => {
  const destinations: Array<{ id: LocationId; unlocked: boolean; hint: string }> = [
    { id: 'police', unlocked: true, hint: '2008 Case File & Cassette Restoration' },
    { id: 'masaru', unlocked: chapter >= 2, hint: 'Retired Station Master’s Home' },
    { id: 'station', unlocked: chapter >= 3, hint: 'Waiting Room, Clock & Station Office' },
    { id: 'apartment', unlocked: chapter >= 4, hint: 'Haruto Sakamoto’s Residence' },
    { id: 'platform_final', unlocked: chapter >= 8, hint: '23:43 Commuter Train Platform' },
  ];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#070809]/92 p-6 text-[#e6e2da]">
      <div className="w-full max-w-lg border border-[#e6e2da]/20 bg-[#0b0d10] p-6">
        <div className="mb-4 flex items-center justify-between border-b border-[#e6e2da]/15 pb-3">
          <h2 className="font-serif text-lg tracking-[0.2em] uppercase">Mizunose Travel</h2>
          <button type="button" onClick={onClose} className="cursor-pointer font-mono text-xs text-[#e6e2da]/60 hover:text-[#e6e2da]">
            CLOSE
          </button>
        </div>
        <div className="flex flex-col gap-2">
          {destinations.map((d) => (
            <button
              key={d.id}
              type="button"
              disabled={!d.unlocked || d.id === current}
              onClick={() => onSelect(d.id)}
              className={`flex items-center justify-between border px-4 py-3 text-left ${
                !d.unlocked
                  ? 'cursor-not-allowed border-[#e6e2da]/10 text-[#e6e2da]/28'
                  : d.id === current
                  ? 'border-[#8b2d26] bg-[#8b2d26]/12 text-[#e6e2da]'
                  : 'cursor-pointer border-[#e6e2da]/20 bg-[#0f1216] hover:border-[#8b2d26]'
              }`}
            >
              <div>
                <p className="font-serif text-sm">{LOCATION_LABELS[d.id]}</p>
                <p className="mt-0.5 font-mono text-[10px] text-[#e6e2da]/50">{d.hint}</p>
              </div>
              <span className="font-mono text-[10px] tracking-[0.2em] text-[#8b2d26]">
                {d.id === current ? 'HERE' : d.unlocked ? 'GO' : 'LOCKED'}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export const NotebookModal: React.FC<{
  snap: KietaSnapshot;
  onClose: () => void;
}> = ({ snap, onClose }) => {
  const [tab, setTab] = useState<NotebookTab>('summary');
  const tabs: Array<{ id: NotebookTab; label: string }> = [
    { id: 'summary', label: 'Case Summary' },
    { id: 'suspects', label: 'Suspects' },
    { id: 'witnesses', label: 'Witnesses' },
    { id: 'locations', label: 'Locations' },
    { id: 'evidence', label: `Evidence (${snap.evidenceIds.length})` },
    { id: 'timeline', label: 'Timeline' },
    { id: 'questions', label: 'Unresolved' },
  ];

  const collected = EVIDENCE_CATALOG.filter((e) => snap.evidenceIds.includes(e.id));

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#070809]/92 p-4 text-[#e6e2da]">
      <div className="flex h-[84vh] w-full max-w-3xl flex-col border border-[#e6e2da]/20 bg-[#0d0f12]">
        <div className="flex items-center justify-between border-b border-[#e6e2da]/15 px-5 py-3">
          <div>
            <p className="font-mono text-[10px] tracking-[0.28em] text-[#8b2d26]">
              DETECTIVE NOTEBOOK · K. SHIMIZU
            </p>
            <h2 className="font-serif text-base tracking-[0.14em]">{snap.chapterTitle}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer font-mono text-xs tracking-[0.22em] text-[#e6e2da]/60 hover:text-[#e6e2da]"
          >
            CLOSE
          </button>
        </div>

        <div className="flex overflow-x-auto border-b border-[#e6e2da]/15 px-3">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`shrink-0 cursor-pointer border-b-2 px-3 py-2.5 font-mono text-[10px] tracking-[0.18em] uppercase ${
                tab === t.id
                  ? 'border-[#8b2d26] text-[#e6e2da]'
                  : 'border-transparent text-[#e6e2da]/45 hover:text-[#e6e2da]/80'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5 text-sm leading-relaxed text-[#e6e2da]/82">
          {tab === 'summary' && (
            <div className="space-y-3">
              <p className="font-mono text-[10px] tracking-[0.22em] text-[#8b2d26]">ACTIVE OBJECTIVE</p>
              <p className="border-l-2 border-[#8b2d26] pl-3 font-serif text-base">{snap.objective}</p>
              <p className="pt-2 text-xs text-[#e6e2da]/65">
                On October 17, 2008 at 11:43 PM, railway attendant Haruto Sakamoto vanished from Mizunose Station.
                Eighteen years later, a cassette bearing his voice was recovered from a sealed steel cabinet inside
                the precinct archive — labeled October 17, 2026.
              </p>
            </div>
          )}

          {tab === 'suspects' && (
            <div className="space-y-4">
              {NOTEBOOK_SUSPECTS.map((s) => (
                <div key={s.name} className="border border-[#e6e2da]/15 p-3.5">
                  <p className="font-serif text-base">{s.name}</p>
                  <p className="font-mono text-[10px] text-[#8b2d26]">{s.role}</p>
                  <p className="mt-1.5 text-xs text-[#e6e2da]/68">{s.note}</p>
                </div>
              ))}
            </div>
          )}

          {tab === 'witnesses' && (
            <div className="space-y-4">
              {NOTEBOOK_WITNESSES.map((w) => (
                <div key={w.name} className="border border-[#e6e2da]/15 p-3.5">
                  <p className="font-serif text-base">{w.name}</p>
                  <p className="font-mono text-[10px] text-[#8b2d26]">{w.role}</p>
                  <p className="mt-1.5 text-xs text-[#e6e2da]/68">{w.note}</p>
                </div>
              ))}
            </div>
          )}

          {tab === 'locations' && (
            <div className="space-y-3">
              {NOTEBOOK_LOCATIONS.map((l) => (
                <div key={l.name} className="border-b border-[#e6e2da]/12 pb-3">
                  <p className="font-serif text-sm text-[#e6e2da]">{l.name}</p>
                  <p className="mt-1 text-xs text-[#e6e2da]/62">{l.detail}</p>
                </div>
              ))}
            </div>
          )}

          {tab === 'evidence' && (
            <div className="space-y-3">
              {collected.length === 0 ? (
                <p className="font-mono text-xs text-[#e6e2da]/45">No evidence collected yet.</p>
              ) : (
                collected.map((ev) => (
                  <div key={ev.id} className="border border-[#e6e2da]/15 bg-[#121519] p-3.5">
                    <div className="flex items-center justify-between font-mono text-[10px] text-[#8b2d26]">
                      <span>{ev.code}</span>
                      <span>{ev.dateLabel ?? ev.locationLabel}</span>
                    </div>
                    <p className="mt-1 font-serif text-sm text-[#e6e2da]">{ev.title}</p>
                    <p className="mt-1 text-xs text-[#e6e2da]/65">{ev.summary}</p>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'timeline' && (
            <div className="space-y-3">
              {TIMELINE_ENTRIES.map((t) => (
                <div key={t.date} className="flex gap-4 border-b border-[#e6e2da]/10 pb-2.5 text-xs">
                  <span className="w-40 shrink-0 font-mono text-[10px] text-[#8b2d26]">{t.date}</span>
                  <span className="text-[#e6e2da]/75">{t.text}</span>
                </div>
              ))}
            </div>
          )}

          {tab === 'questions' && (
            <ul className="space-y-3 text-xs text-[#e6e2da]/78">
              {NOTEBOOK_QUESTIONS.map((q) => (
                <li key={q} className="border-l border-[#8b2d26]/65 pl-3">
                  {q}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};

export const DocumentViewer: React.FC<{
  doc: NonNullable<KietaSnapshot['activeDocument']>;
  onClose: () => void;
}> = ({ doc, onClose }) => {
  const isCctv = doc.style === 'cctv';
  const isTape = doc.style === 'cassette';
  const isDiary = doc.style === 'diary';
  const isRegister = doc.style === 'register';
  const isPhoto = doc.style === 'photo';
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#050607]/90 p-6 text-[#e6e2da]">
      <div
        className={`relative w-full max-w-xl overflow-hidden border p-6 shadow-2xl ${
          isCctv
            ? 'border-[#3b6e5e] bg-[#08120f] text-[#b8e5d3]'
            : isTape
            ? 'border-[#8b2d26]/70 bg-[#0b0a0d] text-[#e6e2da]'
            : 'border-[#b9af98]/45 bg-[#dfd7c6] text-[#1c1a16]'
        }`}
      >
        {isCctv && (
          <div className="kieta-crt-lines pointer-events-none absolute inset-0 opacity-65" />
        )}

        <div className="relative z-10 mb-3 flex items-center justify-between border-b border-current/20 pb-2 font-mono text-[10px] tracking-[0.24em]">
          <span className="flex items-center gap-2">
            {isCctv && <span className="inline-block h-2 w-2 animate-pulse bg-[#b84238]" />}
            {doc.code}
          </span>
          <span>{doc.dateLabel ?? ''}</span>
        </div>

        <h3 className="relative z-10 font-serif text-lg tracking-[0.06em]">{doc.title}</h3>

        {isTape && (
          <div className="relative z-10 mt-4 flex items-center justify-center gap-10 border border-[#e6e2da]/15 bg-[#070809] py-4">
            <div className="kieta-reel-spin flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#e6e2da]/50">
              <div className="h-3 w-3 rounded-full bg-[#8b2d26]" />
            </div>
            <div className="flex flex-col items-center font-mono text-[9px] tracking-[0.25em] text-[#8b2d26]">
              <span>PLAYING SIDE A</span>
              <div className="mt-1.5 h-1 w-24 bg-[#e6e2da]/15">
                <div className="h-full w-2/3 animate-pulse bg-[#8b2d26]" />
              </div>
            </div>
            <div className="kieta-reel-spin flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#e6e2da]/50">
              <div className="h-3 w-3 rounded-full bg-[#8b2d26]" />
            </div>
          </div>
        )}

        {isPhoto && (
          <div className="relative z-10 mt-4 flex items-center justify-between border border-[#1c1a16]/30 bg-[#2a2c30] p-3 text-[#d6d2c8]">
            <div className="flex h-20 w-16 flex-col items-center justify-center border border-[#d6d2c8]/30 bg-[#15171a] font-mono text-[9px] text-[#d6d2c8]/55">
              <span>ARCHIVE</span>
              <span>ID</span>
            </div>
            <div className="ml-4 flex-1 font-mono text-[10px] leading-relaxed text-[#d6d2c8]/85">
              <p>OFFICIAL ATTACHMENT — MIZUNOSE PRECINCT</p>
              <p className="mt-1 text-[#b85249]">MATCH STATUS: UNEXPLAINED</p>
            </div>
          </div>
        )}

        <div
          className={`relative z-10 mt-4 space-y-2.5 font-mono text-xs leading-relaxed ${
            isDiary ? 'border-l-2 border-[#8b2d26]/45 pl-4 italic' : ''
          } ${isRegister ? 'border border-[#1c1a16]/25 bg-[#ece6d8] p-3' : ''}`}
        >
          {doc.lines.map((line, idx) => (
            <p
              key={idx}
              className={
                isRegister
                  ? 'border-b border-[#1c1a16]/12 pb-1.5 last:border-b-0 last:pb-0'
                  : ''
              }
            >
              {line}
            </p>
          ))}
        </div>

        {!isCctv && !isTape && (
          <div className="pointer-events-none absolute right-5 bottom-12 rotate-[-10deg] border border-[#8b2d26]/55 px-2.5 py-0.5 font-mono text-[10px] tracking-[0.22em] text-[#8b2d26]/65">
            {isRegister ? '2008 LEDGER' : 'CASE ARCHIVE'}
          </div>
        )}

        <div className="relative z-10 mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className={`cursor-pointer border px-4 py-1.5 font-mono text-[10px] tracking-[0.24em] ${
              isCctv || isTape
                ? 'border-[#e6e2da]/35 hover:border-[#8b2d26]'
                : 'border-[#1f1c18]/45 hover:bg-[#1f1c18] hover:text-[#e6dfd1]'
            }`}
          >
            CLOSE [E]
          </button>
        </div>
      </div>
    </div>
  );
};

export const DialogueBar: React.FC<{
  speaker: string;
  text: string;
  onNext: () => void;
}> = ({ speaker, text, onNext }) => (
  <button
    type="button"
    onClick={onNext}
    className="fixed bottom-5 left-1/2 z-40 w-[92vw] max-w-2xl -translate-x-1/2 cursor-pointer border border-[#e6e2da]/25 bg-[#070809]/92 px-6 py-4 text-left text-[#e6e2da]"
  >
    <p className="font-mono text-[10px] tracking-[0.26em] text-[#8b2d26] uppercase">{speaker}</p>
    <p className="mt-1.5 font-serif text-sm leading-relaxed sm:text-base">{text}</p>
    <p className="mt-2 text-right font-mono text-[9px] tracking-[0.24em] text-[#e6e2da]/40">
      TAP / ENTER
    </p>
  </button>
);

export const FinalChoiceModal: React.FC<{
  choice: NonNullable<KietaSnapshot['activeChoice']>;
  onSelect: (id: string) => void;
}> = ({ choice, onSelect }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070809]/90 p-6 text-[#e6e2da]">
    <div className="w-full max-w-xl border border-[#8b2d26]/60 bg-[#0b0d10] p-7">
      <p className="font-mono text-[10px] tracking-[0.3em] text-[#8b2d26] uppercase">
        {choice.title}
      </p>
      <p className="mt-2 font-serif text-base leading-relaxed text-[#e6e2da]/85">
        {choice.subtitle}
      </p>
      <div className="mt-6 flex flex-col gap-3">
        {choice.options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onSelect(opt.id)}
            className="cursor-pointer border border-[#e6e2da]/22 bg-[#101318] p-4 text-left transition-colors hover:border-[#8b2d26]"
          >
            <p className="font-mono text-xs tracking-[0.22em] text-[#e6e2da]">{opt.label}</p>
            <p className="mt-1 text-xs text-[#e6e2da]/55">{opt.description}</p>
          </button>
        ))}
      </div>
    </div>
  </div>
);
