import { useCallback, useEffect, useRef, useState } from 'react';
import { menuAudio } from '../audio/MenuAudio';
import { KOJICHO_ASSETS, STUDIO_INFO } from '../core/assets';
import { CHAPTER_LIST } from '../core/saveSystem';
import type { LanguageCode } from '../core/types';
import { ensureRapier } from '../physics/PhysicsWorld';

interface LoadingScreenProps {
  chapterId: number;
  language: LanguageCode;
  onLoaded: () => void;
  onCancel: () => void;
}

interface LoadTask {
  labelEn: string;
  labelJa: string;
  run: () => Promise<void>;
}

function loadImageAsset(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve();
    img.onerror = () => reject(new Error(`Image failed: ${src}`));
    img.src = src;
  });
}

export function LoadingScreen({ chapterId, language, onLoaded, onCancel }: LoadingScreenProps) {
  const ja = language === 'ja';
  const [percent, setPercent] = useState(0);
  const [hintIndex, setHintIndex] = useState(() => (chapterId - 1) % CHAPTER_LIST.length);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const cancelledRef = useRef(false);
  const doneTimerRef = useRef<number | null>(null);

  const runRealPreload = useCallback(async () => {
    setErrorText(null);
    setPercent(0);

    const tasks: LoadTask[] = [
      {
        labelEn: 'Preparing visual assets',
        labelJa: '画像データを読み込み中',
        run: () => loadImageAsset(KOJICHO_ASSETS.studioLogoColor),
      },
      {
        labelEn: 'Loading profile media',
        labelJa: 'プロフィール画像を読み込み中',
        run: () => loadImageAsset(KOJICHO_ASSETS.developerAvatar),
      },
      {
        labelEn: 'Decoding menu hover audio',
        labelJa: '選択音をデコード中',
        run: async () => {
          await menuAudio.loadBuffer('hover');
        },
      },
      {
        labelEn: 'Decoding menu click audio',
        labelJa: '決定音をデコード中',
        run: async () => {
          await menuAudio.loadBuffer('confirm');
        },
      },
      {
        labelEn: 'Buffering ambient score',
        labelJa: '環境音をバッファリング中',
        run: async () => {
          await menuAudio.loadBuffer('theme');
        },
      },
      {
        labelEn: 'Initializing physics engine',
        labelJa: '物理エンジンを初期化中',
        run: async () => {
          await ensureRapier();
        },
      },
    ];

    let completed = 0;
    for (const task of tasks) {
      if (cancelledRef.current) return;
      try {
        await task.run();
      } catch (err) {
        if (!cancelledRef.current) {
          const msg = err instanceof Error ? err.message : 'Asset failed to load';
          setErrorText(msg);
        }
        return;
      }
      completed += 1;
      if (!cancelledRef.current) {
        setPercent(Math.round((completed / tasks.length) * 100));
      }
    }

    // Brief beat so 100% is visibly registered before transitioning
    if (doneTimerRef.current !== null) {
      window.clearTimeout(doneTimerRef.current);
    }
    doneTimerRef.current = window.setTimeout(() => {
      doneTimerRef.current = null;
      if (!cancelledRef.current) onLoaded();
    }, 280);
  }, [onLoaded]);

  useEffect(() => {
    cancelledRef.current = false;
    void runRealPreload();
    return () => {
      cancelledRef.current = true;
      if (doneTimerRef.current !== null) {
        window.clearTimeout(doneTimerRef.current);
        doneTimerRef.current = null;
      }
    };
  }, [attempt, runRealPreload]);

  // Rotate atmospheric story hint while loading
  useEffect(() => {
    const timer = window.setInterval(() => {
      setHintIndex((i) => (i + 1) % CHAPTER_LIST.length);
    }, 3400);
    return () => window.clearInterval(timer);
  }, []);

  const currentHint = CHAPTER_LIST[hintIndex] ?? CHAPTER_LIST[0];
  const chapter = CHAPTER_LIST.find((c) => c.id === chapterId) ?? CHAPTER_LIST[0];

  return (
    <section className="fixed inset-0 z-30 flex flex-col justify-between overflow-hidden bg-black pt-[max(2rem,env(safe-area-inset-top))] pr-[max(2.25rem,env(safe-area-inset-right))] pb-[max(2rem,env(safe-area-inset-bottom))] pl-[max(2.25rem,env(safe-area-inset-left))] text-[#ece8df]">
      <div className="koji-film-grain pointer-events-none absolute inset-0 opacity-15" />

      {/* Subtle top chapter indicator */}
      <div className="relative z-10 flex items-center justify-between">
        <span className="font-mono text-[11px] tracking-[0.2em] text-[#d93a3a]/90 uppercase">
          {ja ? `第${chapter.id}章` : `Chapter ${chapter.id}`}
        </span>
        <span className="font-mono text-[11px] tracking-[0.14em] text-[#ece8df]/42">
          v{STUDIO_INFO.version}
        </span>
      </div>

      {/* Centered large title & thin progress bar */}
      <div className="relative z-10 mx-auto flex w-full max-w-2xl flex-col items-center text-center">
        <h1 className="font-serif text-[clamp(2rem,5vw,3.75rem)] font-normal tracking-[0.08em] text-[#f4f1ea]">
          {STUDIO_INFO.gameTitle}
        </h1>
        <p className="mt-2 font-serif text-sm tracking-[0.28em] text-[#ece8df]/55">
          {ja ? chapter.titleJa : chapter.titleEn}
        </p>

        {!errorText ? (
          <div className="mt-10 w-full max-w-md">
            <div className="h-[2px] w-full overflow-hidden bg-[#ece8df]/16">
              <div
                className="h-full bg-[#d93a3a] transition-[width] duration-200 ease-out"
                style={{ width: `${percent}%` }}
              />
            </div>
            <div className="mt-2.5 flex items-center justify-between font-mono text-[11px] tracking-[0.16em] text-[#ece8df]/55 tabular-nums">
              <span>{ja ? '読み込み中' : 'Loading'}</span>
              <span>{percent}%</span>
            </div>
          </div>
        ) : (
          <div className="mt-9 flex w-full max-w-md flex-col items-center gap-4 border border-[#d93a3a]/40 bg-[#140707]/80 px-5 py-4">
            <p className="text-xs leading-relaxed text-[#f4f1ea]/85">{errorText}</p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onCancel}
                className="min-h-[44px] border border-[#ece8df]/22 px-4 text-xs tracking-[0.12em] text-[#ece8df]/75 uppercase hover:border-[#ece8df]/50 hover:text-white"
              >
                {ja ? '戻る' : 'Back'}
              </button>
              <button
                type="button"
                onClick={() => setAttempt((a) => a + 1)}
                className="min-h-[44px] border border-[#d93a3a] bg-[#d93a3a]/24 px-5 text-xs tracking-[0.12em] text-white uppercase hover:bg-[#d93a3a]/40"
              >
                {ja ? '再試行' : 'Retry'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom rotating story hint */}
      <div className="relative z-10 mx-auto max-w-xl text-center">
        <p className="font-serif text-xs leading-relaxed tracking-[0.06em] text-[#ece8df]/52 italic sm:text-sm">
          {ja ? currentHint.hintJa : currentHint.hintEn}
        </p>
      </div>
    </section>
  );
}
