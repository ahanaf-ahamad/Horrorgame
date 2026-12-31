import { KOJICHO_ASSETS, MENU_AUDIO_CONFIG } from '../core/assets';
import type { GameSettings } from '../core/types';

type SoundKey = 'theme' | 'hover' | 'confirm';

/**
 * Local Web Audio engine for Kōji-chō no Heya.
 * Drives the uploaded dark ambient horror MP3 as continuous background music across
 * Menu -> Loading -> Gameplay (smoothly ducked inside gameplay so footsteps/SFX cut through),
 * plus zero-latency trimmed UI hover/confirm SFX and a soft procedural rain bed in the menu.
 *
 * Measured audio calibration (ffprobe/ffmpeg):
 * - BG theme: 176.09 s, 44.1 kHz stereo, mean -14.2 dB, peak 0.0 dB (0 clipped samples, L/R corr 0.541)
 *   -> gentle bus attenuation + soft compressor + 3.5 s crossfade (173.5 s -> 1.5 s drone entry)
 * - uiHover: 0.72 s, mean -46.1 dB -> skip 55 ms leading silence, 2.8x gain boost
 * - uiConfirm: 0.552 s, mean -36.0 dB -> skip 210 ms leading silence, 1.9x gain boost
 */
class MenuAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicCompressor: DynamicsCompressorNode | null = null;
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
  private ducked = false;
  private rainActive = false;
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

      // Soft limiter/compressor protects phone/tablet speakers during 0.0 dB bass swells
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 12;
      comp.ratio.value = 4;
      comp.attack.value = 0.01;
      comp.release.value = 0.18;
      this.musicCompressor = comp;

      this.musicGain.connect(this.musicCompressor);
      this.musicCompressor.connect(this.masterGain);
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

  public setDucked(nextDucked: boolean): void {
    this.ducked = nextDucked;
    if (this.settings) {
      this.applySettings(this.settings);
    }
  }

  public applySettings(settings: GameSettings): void {
    this.settings = settings;
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || !this.musicGain || !this.sfxGain || !this.rainGain) return;

    const now = ctx.currentTime;
    const master = settings.muted ? 0 : settings.masterVolume;
    const duckFactor = this.ducked ? MENU_AUDIO_CONFIG.theme.gameplayDuckFactor : 1;
    const music = settings.musicVolume * MENU_AUDIO_CONFIG.theme.baseGain * duckFactor;
    const sfx = settings.sfxVolume;
    const rain = this.rainActive ? settings.sfxVolume * MENU_AUDIO_CONFIG.rainBed.baseGain : 0;

    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(master, now, 0.05);

    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setTargetAtTime(music, now, 0.25);

    this.sfxGain.gain.cancelScheduledValues(now);
    this.sfxGain.gain.setTargetAtTime(sfx, now, 0.04);

    this.rainGain.gain.cancelScheduledValues(now);
    this.rainGain.gain.setTargetAtTime(rain, now, 0.16);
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

  /** Ensures the uploaded dark ambient BG music is playing smoothly without restarting if active. */
  public ensureBackgroundMusic(settings: GameSettings): void {
    this.settings = settings;
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    this.applySettings(settings);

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

  public setRainBedActive(active: boolean): void {
    this.rainActive = active;
    if (active) {
      this.startRainBed();
    }
    if (this.settings) {
      this.applySettings(this.settings);
    }
  }

  public startMenuAmbience(settings: GameSettings): void {
    this.ducked = false;
    this.ensureBackgroundMusic(settings);
    this.setRainBedActive(true);
  }

  private scheduleThemePass(buffer: AudioBuffer, isFirst: boolean): void {
    const ctx = this.ctx;
    const bus = this.musicGain;
    if (!ctx || !bus || !this.themeRunning) return;

    const cfg = MENU_AUDIO_CONFIG.theme;
    const startOffset = isFirst ? 0 : cfg.loopStartSec;
    const endPoint = Math.min(cfg.loopEndSec, Math.max(startOffset + 4, buffer.duration - 0.3));
    const playDuration = Math.max(1, endPoint - startOffset);
    const fade = Math.min(cfg.crossfadeSec, playDuration * 0.25);

    const lateReturn = !isFirst && this.themeNextStartTime < ctx.currentTime - 1.0;
    const startTime =
      isFirst || lateReturn
        ? ctx.currentTime + 0.05
        : Math.max(ctx.currentTime + 0.05, this.themeNextStartTime);

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    if (isFirst || lateReturn) {
      env.gain.linearRampToValueAtTime(1, startTime + 1.4);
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

  public fadeOutAndStop(durationSec = 0.65): void {
    this.themeRunning = false;
    this.rainActive = false;
    if (this.themeLoopTimer !== null) {
      window.clearTimeout(this.themeLoopTimer);
      this.themeLoopTimer = null;
    }

    const ctx = this.ctx;
    if (!ctx) {
      this.themeActiveNodes = [];
      this.rainSource = null;
      return;
    }
    const now = ctx.currentTime;
    const stopAt = now + Math.max(0.08, durationSec);

    if (this.musicGain) {
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setTargetAtTime(0.0001, now, Math.max(0.04, durationSec * 0.25));
    }
    if (this.rainGain) {
      this.rainGain.gain.cancelScheduledValues(now);
      this.rainGain.gain.setTargetAtTime(0.0001, now, Math.max(0.04, durationSec * 0.25));
    }

    for (const node of this.themeActiveNodes) {
      try {
        node.stop(stopAt + 0.05);
      } catch {
        // Ignore already stopped source
      }
    }
    this.themeActiveNodes = [];

    if (this.rainSource) {
      try {
        this.rainSource.stop(stopAt + 0.05);
        this.rainSource.disconnect();
      } catch {
        // Ignore already stopped source
      }
      this.rainSource = null;
    }
  }

  public stopMenuAmbience(): void {
    this.fadeOutAndStop(0.08);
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
