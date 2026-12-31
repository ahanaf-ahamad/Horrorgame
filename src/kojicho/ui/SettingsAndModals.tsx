import { X } from 'lucide-react';
import { KOJICHO_ASSETS, STUDIO_INFO } from '../core/assets';
import { CHAPTER_LIST, DEFAULT_SETTINGS } from '../core/saveSystem';
import type {
  GameSettings,
  GraphicsQuality,
  LanguageCode,
  TouchLayoutMode,
} from '../core/types';

interface ModalShellProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

function ModalShell({ title, onClose, children }: ModalShellProps) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#020406]/82 p-4 sm:p-6"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[86dvh] w-full max-w-xl flex-col border border-[#ece8df]/16 bg-[#070b0f]/95 text-[#ece8df] shadow-2xl"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[#ece8df]/12 px-5 py-3.5 sm:px-6">
          <h2 className="font-serif text-lg tracking-[0.12em] text-[#f4f1ea] sm:text-xl">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-11 w-11 items-center justify-center text-[#ece8df]/68 transition-colors hover:text-[#f4f1ea]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="koji-scroll-panel flex-1 px-5 py-4 sm:px-6 sm:py-5">{children}</div>
      </div>
    </div>
  );
}

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onHover: () => void;
  onConfirm: () => void;
  onClose: () => void;
}

function SegmentedRow<T extends string>({
  label,
  value,
  options,
  onSelect,
  onHover,
}: {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onSelect: (id: T) => void;
  onHover?: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between">
      <span className="text-xs tracking-[0.12em] text-[#ece8df]/75 uppercase">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const active = opt.id === value;
          return (
            <button
              key={opt.id}
              type="button"
              onPointerEnter={onHover}
              onClick={() => onSelect(opt.id)}
              className={`min-h-[44px] min-w-[68px] border px-3 text-xs tracking-[0.08em] whitespace-nowrap transition-colors ${
                active
                  ? 'border-[#d93a3a] bg-[#d93a3a]/18 text-[#f4f1ea]'
                  : 'border-[#ece8df]/16 bg-transparent text-[#ece8df]/62 hover:border-[#ece8df]/36 hover:text-[#f4f1ea]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (val: number) => void;
}) {
  return (
    <div className="py-2">
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="tracking-[0.12em] text-[#ece8df]/75 uppercase">{label}</span>
        <span className="font-mono text-[#f4f1ea]/85 tabular-nums">{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="koji-range"
      />
    </div>
  );
}

export function SettingsModal({
  settings,
  onChange,
  onHover,
  onConfirm,
  onClose,
}: SettingsModalProps) {
  const ja = settings.language === 'ja';

  const update = <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  return (
    <ModalShell title={ja ? '設定' : 'Settings'} onClose={onClose}>
      <div className="divide-y divide-[#ece8df]/10">
        {/* Graphics */}
        <section className="pb-3">
          <p className="mb-1 font-mono text-[11px] tracking-[0.18em] text-[#d93a3a]/90 uppercase">
            {ja ? '映像' : 'Graphics'}
          </p>
          <SegmentedRow<GraphicsQuality>
            label={ja ? '品質' : 'Quality'}
            value={settings.graphics}
            options={[
              { id: 'low', label: ja ? '低' : 'Low' },
              { id: 'medium', label: ja ? '中' : 'Medium' },
              { id: 'high', label: ja ? '高' : 'High' },
            ]}
            onHover={onHover}
            onSelect={(v) => {
              onConfirm();
              update('graphics', v);
            }}
          />
          <SliderRow
            label={ja ? '明るさ' : 'Brightness'}
            value={settings.brightness}
            min={0.65}
            max={1.35}
            step={0.05}
            display={`${Math.round(settings.brightness * 100)}%`}
            onChange={(v) => update('brightness', v)}
          />
        </section>

        {/* Audio */}
        <section className="py-3">
          <p className="mb-1 font-mono text-[11px] tracking-[0.18em] text-[#d93a3a]/90 uppercase">
            {ja ? '音声' : 'Audio'}
          </p>
          <div className="flex items-center justify-between py-2">
            <span className="text-xs tracking-[0.12em] text-[#ece8df]/75 uppercase">
              {ja ? 'ミュート' : 'Mute'}
            </span>
            <button
              type="button"
              onPointerEnter={onHover}
              onClick={() => {
                onConfirm();
                update('muted', !settings.muted);
              }}
              className={`min-h-[44px] min-w-[84px] border px-4 text-xs tracking-[0.1em] uppercase transition-colors ${
                settings.muted
                  ? 'border-[#d93a3a] bg-[#d93a3a]/20 text-[#f4f1ea]'
                  : 'border-[#ece8df]/16 text-[#ece8df]/70 hover:border-[#ece8df]/36 hover:text-[#f4f1ea]'
              }`}
            >
              {settings.muted ? (ja ? 'オン' : 'On') : ja ? 'オフ' : 'Off'}
            </button>
          </div>
          <SliderRow
            label={ja ? 'マスター音量' : 'Master Volume'}
            value={settings.masterVolume}
            min={0}
            max={1}
            step={0.05}
            display={`${Math.round(settings.masterVolume * 100)}%`}
            onChange={(v) => update('masterVolume', v)}
          />
          <SliderRow
            label={ja ? '音楽' : 'Music'}
            value={settings.musicVolume}
            min={0}
            max={1}
            step={0.05}
            display={`${Math.round(settings.musicVolume * 100)}%`}
            onChange={(v) => update('musicVolume', v)}
          />
          <SliderRow
            label={ja ? '効果音' : 'SFX'}
            value={settings.sfxVolume}
            min={0}
            max={1}
            step={0.05}
            display={`${Math.round(settings.sfxVolume * 100)}%`}
            onChange={(v) => update('sfxVolume', v)}
          />
        </section>

        {/* Controls */}
        <section className="py-3">
          <p className="mb-1 font-mono text-[11px] tracking-[0.18em] text-[#d93a3a]/90 uppercase">
            {ja ? '操作' : 'Controls'}
          </p>
          <SliderRow
            label={ja ? '視点感度' : 'Look Sensitivity'}
            value={settings.lookSensitivity}
            min={0.4}
            max={2.0}
            step={0.05}
            display={`${settings.lookSensitivity.toFixed(2)}×`}
            onChange={(v) => update('lookSensitivity', v)}
          />
          <div className="flex items-center justify-between py-2">
            <span className="text-xs tracking-[0.12em] text-[#ece8df]/75 uppercase">
              {ja ? '上下反転' : 'Invert Y'}
            </span>
            <button
              type="button"
              onPointerEnter={onHover}
              onClick={() => {
                onConfirm();
                update('invertY', !settings.invertY);
              }}
              className={`min-h-[44px] min-w-[84px] border px-4 text-xs tracking-[0.1em] uppercase transition-colors ${
                settings.invertY
                  ? 'border-[#d93a3a] bg-[#d93a3a]/20 text-[#f4f1ea]'
                  : 'border-[#ece8df]/16 text-[#ece8df]/70 hover:border-[#ece8df]/36 hover:text-[#f4f1ea]'
              }`}
            >
              {settings.invertY ? (ja ? 'オン' : 'On') : ja ? 'オフ' : 'Off'}
            </button>
          </div>
          <SegmentedRow<TouchLayoutMode>
            label={ja ? 'タッチ操作' : 'Touch Controls'}
            value={settings.touchMode}
            options={[
              { id: 'auto', label: ja ? '自動' : 'Auto' },
              { id: 'always', label: ja ? '常時' : 'Always' },
              { id: 'off', label: ja ? 'オフ' : 'Off' },
            ]}
            onHover={onHover}
            onSelect={(v) => {
              onConfirm();
              update('touchMode', v);
            }}
          />
        </section>

        {/* Language */}
        <section className="pt-3">
          <p className="mb-1 font-mono text-[11px] tracking-[0.18em] text-[#d93a3a]/90 uppercase">
            {ja ? '言語' : 'Language'}
          </p>
          <SegmentedRow<LanguageCode>
            label={ja ? '表示言語' : 'Display'}
            value={settings.language}
            options={[
              { id: 'en', label: 'English' },
              { id: 'ja', label: '日本語' },
            ]}
            onHover={onHover}
            onSelect={(v) => {
              onConfirm();
              update('language', v);
            }}
          />
        </section>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-[#ece8df]/12 pt-4">
        <button
          type="button"
          onPointerEnter={onHover}
          onClick={() => {
            onConfirm();
            onChange({ ...DEFAULT_SETTINGS });
          }}
          className="min-h-[44px] px-2 text-xs tracking-[0.12em] text-[#ece8df]/55 uppercase transition-colors hover:text-[#f4f1ea]"
        >
          {ja ? '初期値に戻す' : 'Reset Defaults'}
        </button>
        <button
          type="button"
          onPointerEnter={onHover}
          onClick={() => {
            onConfirm();
            onClose();
          }}
          className="min-h-[44px] border border-[#ece8df]/28 px-5 text-xs tracking-[0.14em] text-[#f4f1ea] uppercase transition-colors hover:border-[#d93a3a] hover:bg-[#d93a3a]/15"
        >
          {ja ? '閉じる' : 'Done'}
        </button>
      </div>
    </ModalShell>
  );
}

interface ChaptersModalProps {
  unlocked: number[];
  language: LanguageCode;
  onSelectChapter: (chapterId: number) => void;
  onHover: () => void;
  onClose: () => void;
}

export function ChaptersModal({
  unlocked,
  language,
  onSelectChapter,
  onHover,
  onClose,
}: ChaptersModalProps) {
  const ja = language === 'ja';
  return (
    <ModalShell title={ja ? 'チャプター選択' : 'Chapters'} onClose={onClose}>
      <div className="divide-y divide-[#ece8df]/10">
        {CHAPTER_LIST.map((ch) => {
          const isUnlocked = unlocked.includes(ch.id);
          return (
            <button
              key={ch.id}
              type="button"
              disabled={!isUnlocked}
              onPointerEnter={() => {
                if (isUnlocked) onHover();
              }}
              onClick={() => {
                if (isUnlocked) onSelectChapter(ch.id);
              }}
              className={`flex min-h-[56px] w-full items-center justify-between gap-4 py-3 text-left transition-colors ${
                isUnlocked
                  ? 'cursor-pointer text-[#ece8df]/90 hover:text-[#f4f1ea]'
                  : 'cursor-not-allowed text-[#ece8df]/30'
              }`}
            >
              <div className="min-w-0">
                <p className="font-mono text-[11px] tracking-[0.16em] text-[#d93a3a]/85 uppercase tabular-nums">
                  {ja ? `第${ch.id}章` : `Chapter ${ch.id}`}
                </p>
                <p className="truncate font-serif text-base tracking-[0.06em] sm:text-lg">
                  {ja ? ch.titleJa : ch.titleEn}
                </p>
              </div>
              <span className="shrink-0 font-mono text-[11px] tracking-[0.14em] uppercase">
                {isUnlocked ? (ja ? 'プレイ' : 'Play') : ja ? '未解放' : 'Locked'}
              </span>
            </button>
          );
        })}
      </div>
    </ModalShell>
  );
}

interface CreditsModalProps {
  language: LanguageCode;
  onReplayIntro: () => void;
  onHover: () => void;
  onClose: () => void;
}

export function CreditsModal({ language, onReplayIntro, onHover, onClose }: CreditsModalProps) {
  const ja = language === 'ja';
  return (
    <ModalShell title={ja ? 'クレジット' : 'Credits'} onClose={onClose}>
      <div className="flex flex-col gap-5 text-sm leading-relaxed text-[#ece8df]/78">
        <div className="flex items-center gap-4 border-b border-[#ece8df]/12 pb-4">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full border border-[#ece8df]/25 bg-black">
            <img
              src={KOJICHO_ASSETS.developerAvatar}
              alt={STUDIO_INFO.developerName}
              className="h-full w-full object-cover object-[58%_38%] grayscale"
            />
          </div>
          <div>
            <p className="font-serif text-lg tracking-[0.08em] text-[#f4f1ea]">
              {STUDIO_INFO.studioName}
            </p>
            <p className="text-xs tracking-[0.1em] text-[#ece8df]/60">
              {ja ? '開発・監督' : 'Directed & Developed by'} {STUDIO_INFO.developerName}
            </p>
            <p className="mt-1 font-mono text-[11px] text-[#ece8df]/45 tabular-nums">
              {STUDIO_INFO.gameTitle} · v{STUDIO_INFO.version}
            </p>
          </div>
        </div>

        <div className="space-y-3 text-xs leading-relaxed text-[#ece8df]/68">
          <div>
            <p className="font-mono text-[10px] tracking-[0.18em] text-[#d93a3a]/90 uppercase">
              {ja ? 'スタジオ素材' : 'Studio & Developer Media'}
            </p>
            <p className="mt-1">
              Intro video, white &amp; colour studio logos, and developer avatar supplied locally by{' '}
              {STUDIO_INFO.studioName}.
            </p>
          </div>

          <div>
            <p className="font-mono text-[10px] tracking-[0.18em] text-[#d93a3a]/90 uppercase">
              {ja ? 'サウンド' : 'Menu Audio (Local Files)'}
            </p>
            <p className="mt-1">
              Ambient horror background music — apalonbeats (supplied local file).
              <br />
              Menu selection &amp; click SFX — freesound_community (supplied local files).
              <br />
              Rain atmosphere — synthesized locally at runtime via Web Audio.
            </p>
          </div>

          <div>
            <p className="font-mono text-[10px] tracking-[0.18em] text-[#d93a3a]/90 uppercase">
              {ja ? 'テクノロジー' : 'Runtime'}
            </p>
            <p className="mt-1">TypeScript, React, Vite, Three.js, Rapier3D, Web Audio API.</p>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-[#ece8df]/12 pt-4">
          <button
            type="button"
            onPointerEnter={onHover}
            onClick={onReplayIntro}
            className="min-h-[44px] px-1 text-xs tracking-[0.12em] text-[#ece8df]/65 uppercase transition-colors hover:text-[#f4f1ea]"
          >
            {ja ? 'イントロを再生' : 'Replay Intro'}
          </button>
          <button
            type="button"
            onPointerEnter={onHover}
            onClick={onClose}
            className="min-h-[44px] border border-[#ece8df]/28 px-5 text-xs tracking-[0.14em] text-[#f4f1ea] uppercase transition-colors hover:border-[#d93a3a] hover:bg-[#d93a3a]/15"
          >
            {ja ? '閉じる' : 'Close'}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

interface ConfirmOverwriteModalProps {
  language: LanguageCode;
  onConfirm: () => void;
  onCancel: () => void;
  onHover: () => void;
}

export function ConfirmOverwriteModal({
  language,
  onConfirm,
  onCancel,
  onHover,
}: ConfirmOverwriteModalProps) {
  const ja = language === 'ja';
  return (
    <ModalShell title={ja ? '新規ゲーム' : 'New Game'} onClose={onCancel}>
      <p className="text-sm leading-relaxed text-[#ece8df]/78">
        {ja
          ? '現在のセーブデータを上書きして最初から始めますか？'
          : 'Overwrite your current save and start from Chapter 1?'}
      </p>
      <div className="mt-6 flex items-center justify-end gap-3">
        <button
          type="button"
          onPointerEnter={onHover}
          onClick={onCancel}
          className="min-h-[48px] border border-[#ece8df]/20 px-5 text-xs tracking-[0.14em] text-[#ece8df]/75 uppercase transition-colors hover:border-[#ece8df]/45 hover:text-[#f4f1ea]"
        >
          {ja ? 'キャンセル' : 'Cancel'}
        </button>
        <button
          type="button"
          onPointerEnter={onHover}
          onClick={onConfirm}
          className="min-h-[48px] border border-[#d93a3a] bg-[#d93a3a]/22 px-5 text-xs tracking-[0.14em] text-[#f4f1ea] uppercase transition-colors hover:bg-[#d93a3a]/36"
        >
          {ja ? '上書きして開始' : 'Start New Game'}
        </button>
      </div>
    </ModalShell>
  );
}
