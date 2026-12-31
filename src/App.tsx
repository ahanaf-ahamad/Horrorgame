import { useCallback, useEffect, useState } from 'react';
import { menuAudio } from './kojicho/audio/MenuAudio';
import {
  createInitialSave,
  loadSave,
  loadSettings,
  saveSettings,
  writeSave,
} from './kojicho/core/saveSystem';
import type { AppScreen, GameSettings, SaveData } from './kojicho/core/types';
import { BootScreen } from './kojicho/ui/BootScreen';
import { GameScreen } from './kojicho/ui/GameScreen';
import { LoadingScreen } from './kojicho/ui/LoadingScreen';
import { MainMenu } from './kojicho/ui/MainMenu';
import { StoryIntro } from './kojicho/ui/StoryIntro';
import { CharacterViewer } from './kojicho/ui/CharacterViewer';

export function App() {
  const [screen, setScreen] = useState<AppScreen>('boot');
  const [bootKey, setBootKey] = useState(0);
  const [activeSave, setActiveSave] = useState<SaveData>(() => loadSave() ?? createInitialSave());
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());

  const handleUpdateSettings = useCallback((next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
    menuAudio.applySettings(next);
  }, []);

  const handleBootComplete = useCallback(() => {
    setScreen('menu');
  }, []);

  const handleReplayIntro = useCallback(() => {
    menuAudio.stopMenuAmbience();
    setBootKey((k) => k + 1);
    setScreen('boot');
  }, []);

  const handleStartGame = useCallback((save: SaveData) => {
    setActiveSave(save);
    setScreen('loading');
  }, []);

  const handleLoaded = useCallback(() => {
    if (
      !activeSave.introSeen &&
      (activeSave.nightId === 'night_01' || activeSave.nightId === 'repeat_01')
    ) {
      setScreen('intro');
    } else {
      setScreen('game');
    }
  }, [activeSave.introSeen, activeSave.nightId]);

  const handleStoryIntroComplete = useCallback(() => {
    const updated = writeSave({
      ...activeSave,
      introSeen: true,
    });
    setActiveSave(updated);
    setScreen('game');
  }, [activeSave]);

  // Main menu music plays ONLY on the menu screen; stops cleanly on loading/intro/gameplay
  useEffect(() => {
    if (screen === 'boot') {
      menuAudio.stopMenuAmbience();
    } else if (screen === 'menu') {
      menuAudio.setDucked(false);
      menuAudio.ensureBackgroundMusic(settings);
    } else if (screen === 'loading') {
      menuAudio.fadeOutAndStop(0.6);
    } else if (screen === 'intro' || screen === 'game') {
      menuAudio.stopMenuAmbience();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);

  useEffect(() => {
    const prevent = (e: Event) => e.preventDefault();
    document.addEventListener('gesturestart', prevent);
    document.addEventListener('selectstart', prevent);
    return () => {
      document.removeEventListener('gesturestart', prevent);
      document.removeEventListener('selectstart', prevent);
    };
  }, []);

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
          onStartGame={handleStartGame}
          onReplayIntro={handleReplayIntro}
          onOpenViewer={() => setScreen('viewer')}
        />
      )}

      {screen === 'loading' && (
        <LoadingScreen
          nightId={activeSave.nightId}
          language={settings.language}
          onLoaded={handleLoaded}
          onCancel={() => setScreen('menu')}
        />
      )}

      {screen === 'intro' && (
        <StoryIntro
          settings={settings}
          isRepeatNight={activeSave.nightId === 'repeat_01'}
          onComplete={handleStoryIntroComplete}
        />
      )}

      {screen === 'game' && (
        <GameScreen
          save={activeSave}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onBackToMenu={() => setScreen('menu')}
        />
      )}

      {screen === 'viewer' && (
        <CharacterViewer settings={settings} onClose={() => setScreen('menu')} />
      )}
    </main>
  );
}

export default App;
