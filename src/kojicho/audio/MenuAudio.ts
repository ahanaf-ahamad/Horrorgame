import { KOJICHO_ASSETS, MENU_AUDIO_CONFIG } from '../core/assets';
import type { GameSettings } from '../core/types';

type SoundKey = 'theme' | 'hover' | 'confirm';

/**
 * Local Web Audio engine for the Kōji-chō main menu and UI feedback.
 * Applies measured trim offsets and gain leveling from ffprobe/ffmpeg analysis:
 * - menuTheme: attenuated base gain (-11.2 dB master) + smooth 3.6 s crossfade loop
 * - uiHover: skips 55 ms leading silence, boosts quiet (-46.1 dB mean) clip
 * - uiConfirm: skips 210 ms leading silence so taps sound instant, boosts quiet (-36.0 dB mean) clip
 */
class MenuAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private rainGain: GainNode | null = null;

  private buffers = new Map<SoundKey, AudioBuffer>();
  private loadingPromises = new Map<SoundKey, Promise<AudioBuffer | null>>();

  private rainSource: AudioBufferSourceNode | null = null;
  private themeLoopTimer: number | null = null;
  private themeActiveNodes: AudioBufferSourceNode[] = [];
  private themeRunning = false;
  private themeNextStartTime = 0;

  private settings: GameSettings | null = null;
  private lastHoverAt = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      this.ctx = new AudioCtor();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.rainGain = this.ctx.createGain();

      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.rainGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      if (this.settings) {
        this.applySettings(this.settings);
      }
    }
    return this.ctx;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  }

  public applySettings(settings: GameSettings): void {
    this.settings = settings;
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || !this.musicGain || !this.sfxGain || !this.rainGain) return;

    const now = ctx.currentTime;
    const master = settings.muted ? 0 : settings.masterVolume;
    const music = settings.musicVolume * MENU_AUDIO_CONFIG.theme.baseGain;
    const sfx = settings.sfxVolume;
    const rain = settings.sfxVolume * MENU_AUDIO_CONFIG.rainBed.baseGain;

    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(master, now, 0.04);

    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setTargetAtTime(music, now, 0.05);

    this.sfxGain.gain.cancelScheduledValues(now);
    this.sfxGain.gain.setTargetAtTime(sfx, now, 0.04);

    this.rainGain.gain.cancelScheduledValues(now);
    this.rainGain.gain.setTargetAtTime(rain, now, 0.08);
  }

  private getAssetUrl(key: SoundKey): string {
    if (key === 'theme') return KOJICHO_ASSETS.menuTheme;
    if (key === 'hover') return KOJICHO_ASSETS.uiHover;
    return KOJICHO_ASSETS.uiConfirm;
  }

  public async loadBuffer(key: SoundKey): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(key);
    if (cached) return cached;

    const existing = this.loadingPromises.get(key);
    if (existing) return existing;

    const promise = (async () => {
      const ctx = this.ensureContext();
      if (!ctx) return null;
      const response = await fetch(this.getAssetUrl(key));
      if (!response.ok) {
        throw new Error(`Failed to fetch audio: ${key} (${response.status})`);
      }
      const arrayBuf = await response.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      this.buffers.set(key, decoded);
      return decoded;
    })();

    this.loadingPromises.set(key, promise);
    try {
      return await promise;
    } catch (err) {
      this.loadingPromises.delete(key);
      throw err;
    }
  }

  public async preloadMenuAudio(): Promise<void> {
    await Promise.allSettled([
      this.loadBuffer('hover'),
      this.loadBuffer('confirm'),
      this.loadBuffer('theme'),
    ]);
  }

  public startMenuAmbience(settings: GameSettings): void {
    this.applySettings(settings);
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain || !this.rainGain) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    this.startRainBed();

    if (this.themeRunning) return;
    this.themeRunning = true;

    void this.loadBuffer('theme')
      .then((buffer) => {
        if (!buffer || !this.themeRunning) return;
        this.scheduleThemePass(buffer, true);
      })
      .catch(() => {
        this.themeRunning = false;
      });
  }

  private scheduleThemePass(buffer: AudioBuffer, isFirst: boolean): void {
    const ctx = this.ctx;
    const bus = this.musicGain;
    if (!ctx || !bus || !this.themeRunning) return;

    const cfg = MENU_AUDIO_CONFIG.theme;
    const startOffset = isFirst ? 0 : cfg.loopStartSec;
    const endPoint = Math.min(cfg.loopEndSec, Math.max(startOffset + 4, buffer.duration - 0.5));
    const playDuration = Math.max(1, endPoint - startOffset);
    const fade = Math.min(cfg.crossfadeSec, playDuration * 0.25);

    const startTime = isFirst
      ? ctx.currentTime + 0.05
      : Math.max(ctx.currentTime + 0.05, this.themeNextStartTime);

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    if (isFirst) {
      env.gain.linearRampToValueAtTime(1, startTime + 1.8);
    } else {
      env.gain.linearRampToValueAtTime(1, startTime + fade);
    }
    env.gain.setValueAtTime(1, startTime + playDuration - fade);
    env.gain.linearRampToValueAtTime(0.0001, startTime + playDuration);

    source.connect(env);
    env.connect(bus);
    source.start(startTime, startOffset, playDuration + 0.1);

    this.themeActiveNodes.push(source);
    source.onended = () => {
      this.themeActiveNodes = this.themeActiveNodes.filter((n) => n !== source);
      try {
        env.disconnect();
      } catch {
        // Ignore already disconnected node
      }
    };

    const nextStart = startTime + playDuration - fade;
    this.themeNextStartTime = nextStart;
    const leadMs = Math.max(250, (nextStart - ctx.currentTime - 1.5) * 1000);

    if (this.themeLoopTimer !== null) {
      window.clearTimeout(this.themeLoopTimer);
    }
    this.themeLoopTimer = window.setTimeout(() => {
      if (this.themeRunning) {
        this.scheduleThemePass(buffer, false);
      }
    }, leadMs);
  }

  private startRainBed(): void {
    const ctx = this.ctx;
    const bus = this.rainGain;
    if (!ctx || !bus || this.rainSource) return;

    const length = ctx.sampleRate * 3;
    const noiseBuffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = noiseBuffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.08) * 0.45;
      }
    }

    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;

    const lowShelf = ctx.createBiquadFilter();
    lowShelf.type = 'highpass';
    lowShelf.frequency.value = 340;

    const topCut = ctx.createBiquadFilter();
    topCut.type = 'lowpass';
    topCut.frequency.value = 2600;

    src.connect(lowShelf);
    lowShelf.connect(topCut);
    topCut.connect(bus);
    src.start();
    this.rainSource = src;
  }

  public stopMenuAmbience(): void {
    this.themeRunning = false;
    if (this.themeLoopTimer !== null) {
      window.clearTimeout(this.themeLoopTimer);
      this.themeLoopTimer = null;
    }

    const ctx = this.ctx;
    const now = ctx?.currentTime ?? 0;

    for (const node of this.themeActiveNodes) {
      try {
        node.stop(now + 0.08);
      } catch {
        // Ignore already stopped source
      }
    }
    this.themeActiveNodes = [];

    if (this.rainSource) {
      try {
        this.rainSource.stop(now + 0.08);
        this.rainSource.disconnect();
      } catch {
        // Ignore already stopped source
      }
      this.rainSource = null;
    }
  }

  public playHover(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastHoverAt < 55) return;
    this.lastHoverAt = nowMs;

    this.unlock();
    const buffer = this.buffers.get('hover');
    if (buffer) {
      this.playTrimmed(
        buffer,
        MENU_AUDIO_CONFIG.hover.offsetSec,
        MENU_AUDIO_CONFIG.hover.durationSec,
        MENU_AUDIO_CONFIG.hover.baseGain,
      );
    } else {
      void this.loadBuffer('hover')
        .then((loaded) => {
          if (loaded) {
            this.playTrimmed(
              loaded,
              MENU_AUDIO_CONFIG.hover.offsetSec,
              MENU_AUDIO_CONFIG.hover.durationSec,
              MENU_AUDIO_CONFIG.hover.baseGain,
            );
          }
        })
        .catch(() => {});
    }
  }

  public playConfirm(): void {
    this.unlock();
    const buffer = this.buffers.get('confirm');
    if (buffer) {
      this.playTrimmed(
        buffer,
        MENU_AUDIO_CONFIG.confirm.offsetSec,
        MENU_AUDIO_CONFIG.confirm.durationSec,
        MENU_AUDIO_CONFIG.confirm.baseGain,
      );
    } else {
      void this.loadBuffer('confirm')
        .then((loaded) => {
          if (loaded) {
            this.playTrimmed(
              loaded,
              MENU_AUDIO_CONFIG.confirm.offsetSec,
              MENU_AUDIO_CONFIG.confirm.durationSec,
              MENU_AUDIO_CONFIG.confirm.baseGain,
            );
          }
        })
        .catch(() => {});
    }
  }

  private playTrimmed(
    buffer: AudioBuffer,
    offsetSec: number,
    durationSec: number,
    gainValue: number,
  ): void {
    const ctx = this.ctx;
    const bus = this.sfxGain;
    if (!ctx || !bus || !this.settings || this.settings.muted) return;

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const env = ctx.createGain();
    const t = ctx.currentTime;
    const safeOffset = Math.min(offsetSec, Math.max(0, buffer.duration - 0.05));
    const safeDur = Math.min(durationSec, Math.max(0.04, buffer.duration - safeOffset));

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gainValue, t + 0.008);
    env.gain.setValueAtTime(gainValue, t + Math.max(0.02, safeDur - 0.04));
    env.gain.linearRampToValueAtTime(0.0001, t + safeDur);

    src.connect(env);
    env.connect(bus);
    src.start(t, safeOffset, safeDur + 0.02);
    src.onended = () => {
      try {
        env.disconnect();
      } catch {
        // Ignore already disconnected node
      }
    };
  }
}

export const menuAudio = new MenuAudioEngine();
