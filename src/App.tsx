import { useCallback, useEffect, useState } from 'react';
import { STUDIO_INFO } from './kojicho/core/assets';
import {
  CHAPTER_LIST,
  loadSettings,
  saveSettings,
  writeSave,
} from './kojicho/core/saveSystem';
import type { AppScreen, GameSettings } from './kojicho/core/types';
import { BootScreen } from './kojicho/ui/BootScreen';
import { LoadingScreen } from './kojicho/ui/LoadingScreen';
import { MainMenu } from './kojicho/ui/MainMenu';

export function App() {
  const [screen, setScreen] = useState<AppScreen>('boot');
  const [bootKey, setBootKey] = useState(0);
  const [activeChapter, setActiveChapter] = useState(1);
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());

  const handleUpdateSettings = useCallback((next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
  }, []);

  const handleBootComplete = useCallback(() => {
    setScreen('menu');
  }, []);

  const handleReplayIntro = useCallback(() => {
    setBootKey((k) => k + 1);
    setScreen('boot');
  }, []);

  const handleStartChapter = useCallback((chapterId: number) => {
    setActiveChapter(chapterId);
    writeSave(chapterId);
    setScreen('loading');
  }, []);

  const handleLoaded = useCallback(() => {
    setScreen('game_placeholder');
  }, []);

  useEffect(() => {
    const prevent = (e: Event) => e.preventDefault();
    document.addEventListener('gesturestart', prevent);
    document.addEventListener('selectstart', prevent);
    return () => {
      document.removeEventListener('gesturestart', prevent);
      document.removeEventListener('selectstart', prevent);
    };
  }, []);

  const ja = settings.language === 'ja';
  const chapter = CHAPTER_LIST.find((c) => c.id === activeChapter) ?? CHAPTER_LIST[0];

  return (
    <main
      onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-0 h-full w-full overflow-hidden bg-black text-[#ece8df] select-none"
    >
      {screen === 'boot' && <BootScreen key={bootKey} onComplete={handleBootComplete} />}

      {screen === 'menu' && (
        <MainMenu
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onStartChapter={handleStartChapter}
          onReplayIntro={handleReplayIntro}
        />
      )}

      {screen === 'loading' && (
        <LoadingScreen
          chapterId={activeChapter}
          language={settings.language}
          onLoaded={handleLoaded}
          onCancel={() => setScreen('menu')}
        />
      )}

      {screen === 'game_placeholder' && (
        <section className="fixed inset-0 flex flex-col items-center justify-center bg-[#04070a] px-6 text-center text-[#ece8df]">
          <p className="font-mono text-[11px] tracking-[0.2em] text-[#d93a3a]/90 uppercase">
            {ja ? `第${chapter.id}章` : `Chapter ${chapter.id}`}
          </p>
          <h1 className="mt-2 font-serif text-3xl tracking-[0.08em] text-[#f4f1ea] sm:text-4xl">
            {ja ? chapter.titleJa : chapter.titleEn}
          </h1>
          <p className="mt-4 max-w-md text-xs leading-relaxed text-[#ece8df]/55 sm:text-sm">
            {ja
              ? '次のステップで一人称コントローラーと物理演算を実装します。'
              : 'Step 4 will build the first-person Rapier controller and grey test room here.'}
          </p>
          <button
            type="button"
            onClick={() => setScreen('menu')}
            className="mt-8 min-h-[48px] border border-[#ece8df]/28 px-6 font-serif text-sm tracking-[0.14em] text-[#f4f1ea] transition-colors hover:border-[#d93a3a] hover:bg-[#d93a3a]/15"
          >
            {ja ? 'メニューに戻る' : 'Back to Menu'}
          </button>
          <span className="absolute bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-[max(2rem,env(safe-area-inset-left))] font-mono text-[11px] tracking-[0.14em] text-[#ece8df]/35">
            v{STUDIO_INFO.version}
          </span>
        </section>
      )}
    </main>
  );
}

export default App;
