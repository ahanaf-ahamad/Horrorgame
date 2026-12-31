import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameSettings } from '../core/types';
import {
  createStoryIntroScene,
  type IntroShotId,
  type StoryIntroHandle,
} from '../scenes/StoryIntroScene';

interface StoryIntroProps {
  settings: GameSettings;
  isRepeatNight?: boolean;
  onComplete: () => void;
}

interface IntroCaption {
  speaker?: string;
  text: string;
}

const TYPEWRITER_LINES_EN = [
  'I have transferred to Kōji-chō.',
  'It was late. I needed a room.',
  'Daiki said this building was practically empty.',
  'I should call him back.',
];

const TYPEWRITER_LINES_JA = [
  '工事町へ転勤になった。',
  '夜も遅かった。部屋が必要だった。',
  '大樹はこの建物はほとんど空き室だと言っていた。',
  'あとで掛け直そう。',
];

export function StoryIntro({ settings, isRepeatNight = false, onComplete }: StoryIntroProps) {
  const ja = settings.language === 'ja';
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<StoryIntroHandle | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const doneRef = useRef(false);

  const shotRef = useRef<IntroShotId>('typewriter');

  const [shot, setShot] = useState<IntroShotId>('typewriter');
  shotRef.current = shot;
  const [curtainAlpha, setCurtainAlpha] = useState(1);
  const [typedLines, setTypedLines] = useState<string[]>(['', '', '', '']);
  const [activeLineIdx, setActiveLineIdx] = useState(0);
  const [caption, setCaption] = useState<IntroCaption | null>(null);
  const [skipVisible, setSkipVisible] = useState(false);

  const finishIntro = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    setCurtainAlpha(1);
    window.setTimeout(() => {
      onComplete();
    }, 650);
  }, [onComplete]);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    let cancelled = false;
    const rafId = window.requestAnimationFrame(() => {
      if (cancelled) return;
      const handle = createStoryIntroScene(el, settingsRef.current, settingsRef.current.language);
      sceneRef.current = handle;
      handle.setShot(shotRef.current);
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.setSettings(settings);
  }, [settings]);

  useEffect(() => {
    let cancelled = false;
    const timers: number[] = [];
    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        const id = window.setTimeout(resolve, ms);
        timers.push(id);
      });

    const lines = ja ? TYPEWRITER_LINES_JA : TYPEWRITER_LINES_EN;

    const run = async () => {
      // Allow subtle Skip button after 1.8s
      timers.push(window.setTimeout(() => !cancelled && setSkipVisible(true), 1800));

      // ---- BEAT 1: Black screen, rain, typewriter ----
      setShot('typewriter');
      sceneRef.current?.setShot('typewriter');
      setCurtainAlpha(1);
      await wait(750);

      for (let li = 0; li < lines.length; li++) {
        if (cancelled) return;
        setActiveLineIdx(li);
        const full = lines[li];
        for (let ci = 1; ci <= full.length; ci++) {
          if (cancelled) return;
          const slice = full.slice(0, ci);
          setTypedLines((prev) => {
            const next = [...prev];
            next[li] = slice;
            return next;
          });
          if (ci % 2 === 1 && full[ci - 1] !== ' ') {
            sceneRef.current?.playTypeTick();
          }
          await wait(ja ? 62 : 42);
        }
        await wait(li === lines.length - 1 ? 1200 : 650);
      }

      if (cancelled) return;
      await wait(350);

      // ---- BEAT 2: Train window reflection ----
      setShot('train');
      sceneRef.current?.setShot('train');
      setCaption(null);
      setCurtainAlpha(0);
      await wait(3800);
      if (cancelled) return;
      setCurtainAlpha(1);
      await wait(550);

      // ---- BEAT 3: The phone message ----
      setShot('phone');
      sceneRef.current?.setShot('phone');
      setCurtainAlpha(0);
      sceneRef.current?.playPhoneBuzz();
      setCaption(
        isRepeatNight
          ? {
              text: ja
                ? '「202にしろ。ほとんど誰もいない。」 — その文面を覚えている。'
                : '"Take 202, it’s practically empty." — Somehow I already knew every word.',
            }
          : {
              text: ja
                ? '最後のメッセージはそれだけだった。返事をしなかった。'
                : 'That was the last message he sent. I never called him back.',
            },
      );
      await wait(4100);
      if (cancelled) return;
      setCurtainAlpha(1);
      await wait(550);

      // ---- BEAT 4: A wet street ----
      setShot('street');
      sceneRef.current?.setShot('street');
      setCaption(null);
      setCurtainAlpha(0);
      await wait(3700);
      if (cancelled) return;
      setCurtainAlpha(1);
      await wait(550);

      // ---- BEAT 5: The building ----
      setShot('building');
      sceneRef.current?.setShot('building');
      setCurtainAlpha(0);
      setCaption({
        text: ja
          ? '工事町アパート。二階の廊下だけが薄い光を落としていた。'
          : 'Kōji-chō Apartments. Only one corridor bulb burned on the second floor.',
      });
      await wait(3900);
      if (cancelled) return;
      setCurtainAlpha(1);
      await wait(600);

      // ---- BEAT 6: Sato's hands offering a warm key ----
      setShot('sato_hands');
      sceneRef.current?.setShot('sato_hands');
      setCaption(null);
      setCurtainAlpha(0);
      await wait(650);
      if (cancelled) return;
      sceneRef.current?.playKeyClink();
      setCaption({
        text: ja
          ? '受け取った鍵は、なぜかすでに温かかった。'
          : 'The key resting in his palm was already warm.',
      });
      await wait(2300);
      if (cancelled) return;
      setCaption({
        speaker: ja ? '佐藤' : 'Sato',
        text: ja
          ? '「名前を言ってもらえますか。昔からの癖でして。」'
          : '"Say your name for me. Old habit."',
      });
      await wait(2900);
      if (cancelled) return;
      finishIntro();
    };

    void run();

    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [finishIntro, isRepeatNight, ja]);

  return (
    <section className="fixed inset-0 z-40 overflow-hidden bg-black text-[#ece8df] select-none">
      {/* Live In-Engine 3D Canvas */}
      <div ref={mountRef} className="absolute inset-0" />

      {/* Subtle Letterbox & Film Vignette */}
      <div className="koji-menu-vignette pointer-events-none absolute inset-0" />
      <div className="koji-film-grain pointer-events-none absolute inset-0 opacity-20" />

      {/* Black Fade Curtain Between Cuts */}
      <div
        className="pointer-events-none absolute inset-0 bg-black transition-opacity duration-500 ease-in-out"
        style={{ opacity: curtainAlpha }}
      />

      {/* Opening Typewriter Overlay on Black Rain */}
      {shot === 'typewriter' && (
        <div className="relative z-10 flex h-full w-full items-center justify-center px-8 sm:px-14">
          <div className="flex w-full max-w-2xl flex-col gap-4 font-serif text-[clamp(1rem,2.4vw,1.45rem)] leading-relaxed tracking-[0.06em] text-[#eae5dc]">
            {typedLines.map((line, i) => (
              <p
                key={i}
                className={`min-h-[1.6em] transition-opacity duration-300 ${
                  i <= activeLineIdx ? 'opacity-100' : 'opacity-0'
                }`}
              >
                <span>{line}</span>
                {i === activeLineIdx && line.length > 0 && (
                  <span className="ml-1 inline-block h-[1em] w-[2px] animate-pulse bg-[#d93a3a] align-middle" />
                )}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Dialogue / Monologue Subtitle Bar */}
      {shot !== 'typewriter' && caption && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[max(1.6rem,env(safe-area-inset-bottom))] z-20 flex justify-center px-6 text-center">
          <div className="max-w-2xl bg-black/72 px-5 py-2.5">
            {caption.speaker && (
              <p className="mb-0.5 font-mono text-[10px] tracking-[0.22em] text-[#d93a3a]/90 uppercase">
                {caption.speaker}
              </p>
            )}
            <p className="font-serif text-sm leading-relaxed tracking-[0.05em] text-[#f4f1ea] sm:text-base">
              {caption.text}
            </p>
          </div>
        </div>
      )}

      {/* Quiet Skip Button */}
      {skipVisible && (
        <button
          type="button"
          onClick={finishIntro}
          className="fixed top-[max(1rem,env(safe-area-inset-top))] right-[max(1.25rem,env(safe-area-inset-right))] z-30 min-h-[44px] border border-[#ece8df]/18 bg-black/55 px-4 font-mono text-[11px] tracking-[0.18em] text-[#ece8df]/68 uppercase transition-colors hover:border-[#d93a3a] hover:text-white"
        >
          {ja ? 'スキップ' : 'Skip'}
        </button>
      )}
    </section>
  );
}
