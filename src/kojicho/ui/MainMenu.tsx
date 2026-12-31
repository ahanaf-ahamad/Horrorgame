import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { menuAudio } from '../audio/MenuAudio';
import { STUDIO_INFO } from '../core/assets';
import {
  canQuitApp,
  getNightMeta,
  loadSave,
  quitApp,
  resetSaveForNewGame,
} from '../core/saveSystem';
import { createMenuDiorama, type MenuDioramaHandle } from '../scenes/MenuDiorama';
import type { GameSettings, SaveData } from '../core/types';
import { ConfirmOverwriteModal, CreditsModal, SettingsModal } from './SettingsAndModals';

interface MainMenuProps {
  settings: GameSettings;
  onUpdateSettings: (next: GameSettings) => void;
  onStartGame: (save: SaveData) => void;
  onReplayIntro: () => void;
  onOpenViewer: () => void;
}

type MenuItemId = 'continue' | 'new_game' | 'settings' | 'credits' | 'viewer' | 'quit';
type ActiveModal = null | 'settings' | 'credits' | 'confirm_new';

export function MainMenu({
  settings,
  onUpdateSettings,
  onStartGame,
  onReplayIntro,
  onOpenViewer,
}: MainMenuProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const dioramaRef = useRef<MenuDioramaHandle | null>(null);
  const qualityRef = useRef(settings.graphics);
  qualityRef.current = settings.graphics;

  const [entered, setEntered] = useState(false);
  const [modal, setModal] = useState<ActiveModal>(null);
  const [savedProgress] = useState<SaveData | null>(() => loadSave());
  const saveExists = savedProgress !== null;
  const [quitSupported] = useState(() => canQuitApp());

  const ja = settings.language === 'ja';

  const continueHint = useMemo(() => {
    if (!savedProgress) return null;
    const meta = getNightMeta(savedProgress.nightId);
    return ja ? meta.cardJa : meta.cardEn;
  }, [ja, savedProgress]);

  const items = useMemo<{ id: MenuItemId; label: string; sub?: string | null }[]>(() => {
    const list: { id: MenuItemId; label: string; sub?: string | null }[] = [];
    if (saveExists) {
      list.push({
        id: 'continue',
        label: ja ? 'つづきから' : 'Continue',
        sub: continueHint,
      });
    }
    list.push({ id: 'new_game', label: ja ? 'はじめから' : 'New Game' });
    list.push({ id: 'settings', label: ja ? '設定' : 'Settings' });
    list.push({ id: 'credits', label: ja ? 'クレジット' : 'Credits' });
    list.push({ id: 'viewer', label: ja ? 'モデル確認' : 'Model Viewer' });
    if (quitSupported) {
      list.push({ id: 'quit', label: ja ? '終了' : 'Quit' });
    }
    return list;
  }, [continueHint, ja, quitSupported, saveExists]);

  const [selectedIndex, setSelectedIndex] = useState(0);

  // Fade in cleanly after BootScreen black curtain
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

  // Mount live 3D rainy apartment diorama once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const diorama = createMenuDiorama(container, qualityRef.current);
    dioramaRef.current = diorama;

    return () => {
      dioramaRef.current = null;
      diorama.dispose();
    };
  }, []);

  // Update renderer pixel ratio, rain count, and exposure when settings change
  useEffect(() => {
    dioramaRef.current?.setQuality(settings.graphics);
  }, [settings.graphics]);

  useEffect(() => {
    dioramaRef.current?.setBrightness(settings.brightness);
  }, [settings.brightness]);

  // Start local BG music + rain atmosphere; keep BG music playing smoothly across screens
  useEffect(() => {
    menuAudio.startMenuAmbience(settings);
    return () => {
      menuAudio.setRainBedActive(false);
    };
    // Start once on mount; volume updates happen in the next effect
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    menuAudio.applySettings(settings);
  }, [settings]);

  // Subtle camera parallax tracking pointer on desktop
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      dioramaRef.current?.setPointerOffset(nx, ny);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, []);

  const activateItem = useCallback(
    (id: MenuItemId) => {
      menuAudio.playConfirm();
      if (id === 'continue') {
        const latest = loadSave() ?? resetSaveForNewGame();
        onStartGame(latest);
      } else if (id === 'new_game') {
        if (saveExists) {
          setModal('confirm_new');
        } else {
          onStartGame(resetSaveForNewGame());
        }
      } else if (id === 'settings') {
        setModal('settings');
      } else if (id === 'credits') {
        setModal('credits');
      } else if (id === 'viewer') {
        onOpenViewer();
      } else if (id === 'quit') {
        quitApp();
      }
    },
    [onOpenViewer, onStartGame, saveExists],
  );

  // Clamp selection safely if dynamic menu items (Continue / Quit) change
  useEffect(() => {
    setSelectedIndex((prev) => Math.min(prev, Math.max(0, items.length - 1)));
  }, [items.length]);

  // Keyboard navigation when no modal is open
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      menuAudio.unlock();
      if (modal) {
        if (e.code === 'Escape') {
          e.preventDefault();
          menuAudio.playHover();
          setModal(null);
        }
        return;
      }

      if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        setSelectedIndex((prev) => {
          const next = (prev + 1) % items.length;
          if (next !== prev) menuAudio.playHover();
          return next;
        });
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        setSelectedIndex((prev) => {
          const next = (prev - 1 + items.length) % items.length;
          if (next !== prev) menuAudio.playHover();
          return next;
        });
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        const item = items[selectedIndex];
        if (item) activateItem(item.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activateItem, items, modal, selectedIndex]);

  const selectOnHover = useCallback((idx: number) => {
    setSelectedIndex((prev) => {
      if (prev !== idx) {
        menuAudio.playHover();
      }
      return idx;
    });
  }, []);

  return (
    <section
      onPointerDown={() => menuAudio.unlock()}
      className={`fixed inset-0 overflow-hidden bg-[#04070a] text-[#ece8df] transition-opacity duration-[900ms] ease-out ${
        entered ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Full-screen live 3D rainy apartment building (brightness handled in WebGL exposure for zero compositor lag) */}
      <div ref={mountRef} className="absolute inset-0" />

      {/* Atmospheric left-side darkening scrim + vignette + faint film grain */}
      <div className="koji-menu-scrim pointer-events-none absolute inset-0" />
      <div className="koji-menu-vignette pointer-events-none absolute inset-0" />
      <div className="koji-film-grain pointer-events-none absolute inset-0" />

      {/* Top-left game logo & plain vertical text list — NO cards, boxes, or icons */}
      <div className="relative z-10 flex h-full w-full flex-col justify-between pt-[max(1.25rem,env(safe-area-inset-top))] pr-[max(1.5rem,env(safe-area-inset-right))] pb-[max(0.85rem,env(safe-area-inset-bottom))] pl-[max(1.75rem,env(safe-area-inset-left))] sm:pt-[max(2.25rem,env(safe-area-inset-top))] sm:pl-[max(3rem,env(safe-area-inset-left))] lg:pt-[max(3.25rem,env(safe-area-inset-top))] lg:pl-[max(4.5rem,env(safe-area-inset-left))]">
        <div className="max-w-md">
          {/* Game Logo */}
          <header className="mb-4 sm:mb-7 lg:mb-10">
            <h1 className="font-serif text-[clamp(1.65rem,3.9vw,3.45rem)] leading-[1.06] font-normal tracking-[0.06em] text-[#f4f1ea] [text-wrap:balance]">
              {STUDIO_INFO.gameTitle}
            </h1>
            <p className="mt-1 font-serif text-xs tracking-[0.34em] text-[#d93a3a]/90 sm:mt-1.5 sm:text-sm lg:text-base">
              {STUDIO_INFO.gameTitleJp}
            </p>
          </header>

          {/* Plain Vertical Text Menu */}
          <nav aria-label="Main Menu" className="flex flex-col items-start gap-0 sm:gap-0.5 lg:gap-1">
            {items.map((item, idx) => {
              const selected = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') selectOnHover(idx);
                  }}
                  onFocus={() => selectOnHover(idx)}
                  onClick={() => {
                    setSelectedIndex(idx);
                    activateItem(item.id);
                  }}
                  className={`group flex min-h-[44px] origin-left items-center py-0.5 text-left font-serif text-[clamp(1.05rem,2vw,1.5rem)] tracking-[0.1em] whitespace-nowrap transition-all duration-150 ease-out focus:outline-none sm:min-h-[48px] sm:py-1 ${
                    selected
                      ? 'translate-x-1 scale-[1.07] text-[#f4f1ea]'
                      : 'text-[#ece8df]/62 hover:text-[#f4f1ea]/92'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`mr-3 inline-block h-[16px] w-[3px] bg-[#d93a3a] transition-opacity duration-150 sm:h-[18px] ${
                      selected ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                  <span>{item.label}</span>
                  {item.sub && (
                    <span className="ml-3 font-mono text-[10px] tracking-[0.18em] text-[#ece8df]/45 uppercase">
                      {item.sub}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom corner: small version number only. Nothing else. */}
        <div className="pointer-events-none flex justify-start">
          <span className="font-mono text-[11px] tracking-[0.16em] text-[#ece8df]/40 tabular-nums">
            v{STUDIO_INFO.version}
          </span>
        </div>
      </div>

      {/* Modals */}
      {modal === 'settings' && (
        <SettingsModal
          settings={settings}
          onChange={onUpdateSettings}
          onHover={() => menuAudio.playHover()}
          onConfirm={() => menuAudio.playConfirm()}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'credits' && (
        <CreditsModal
          language={settings.language}
          onHover={() => menuAudio.playHover()}
          onReplayIntro={() => {
            menuAudio.playConfirm();
            setModal(null);
            onReplayIntro();
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'confirm_new' && (
        <ConfirmOverwriteModal
          language={settings.language}
          onHover={() => menuAudio.playHover()}
          onCancel={() => {
            menuAudio.playHover();
            setModal(null);
          }}
          onConfirm={() => {
            menuAudio.playConfirm();
            const fresh = resetSaveForNewGame();
            setModal(null);
            onStartGame(fresh);
          }}
        />
      )}
    </section>
  );
}
