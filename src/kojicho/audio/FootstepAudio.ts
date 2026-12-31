import type { GameSettings } from '../core/types';

export type FootstepSurface = 'tatami' | 'vinyl' | 'tile' | 'concrete';

/**
 * Lightweight Web Audio synthesizer for surface-aware footsteps (tatami, vinyl, tile, concrete),
 * sliding doors, switches, locked door rattle, and subtle muffled indoor rain ambience.
 */
export class FootstepAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private rainNoiseSrc: AudioBufferSourceNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private waterSrc: AudioBufferSourceNode | null = null;
  private waterGain: GainNode | null = null;
  private tvSrc: AudioBufferSourceNode | null = null;
  private tvGain: GainNode | null = null;
  private humOsc: OscillatorNode | null = null;
  private humGain: GainNode | null = null;
  private roomAmbienceWanted = false;
  private humActive = true;
  private rainOutdoor = false;
  private waterActive = false;
  private tvActive = false;
  private settings: GameSettings;

  constructor(settings: GameSettings) {
    this.settings = settings;
  }

  public updateSettings(settings: GameSettings): void {
    this.settings = settings;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      const vol = settings.muted ? 0 : settings.masterVolume * settings.sfxVolume;
      this.masterGain.gain.setTargetAtTime(vol, now, 0.04);
      this.applyLoopTargets(now);
    }
  }

  private applyLoopTargets(now: number): void {
    if (this.humGain) {
      this.humGain.gain.setTargetAtTime(this.roomAmbienceWanted && this.humActive ? 0.015 : 0, now, 0.09);
    }
    if (this.rainGain && this.rainFilter) {
      const targetRainVol = this.roomAmbienceWanted ? (this.rainOutdoor ? 0.24 : 0.08) : 0;
      const targetRainFreq = this.rainOutdoor ? 2900 : 540;
      this.rainGain.gain.setTargetAtTime(targetRainVol, now, 0.22);
      this.rainFilter.frequency.setTargetAtTime(targetRainFreq, now, 0.25);
    }
    if (this.waterGain) {
      this.waterGain.gain.setTargetAtTime(this.roomAmbienceWanted && this.waterActive ? 0.14 : 0, now, 0.12);
    }
    if (this.tvGain) {
      this.tvGain.gain.setTargetAtTime(this.roomAmbienceWanted && this.tvActive ? 0.048 : 0, now, 0.08);
    }
  }

  public setRoomAmbience(active: boolean, humOn = true): void {
    this.roomAmbienceWanted = active;
    this.humActive = humOn;
    this.syncAmbienceNodes();
  }

  public setLightHum(on: boolean): void {
    this.humActive = on;
    if (this.ctx) this.applyLoopTargets(this.ctx.currentTime);
  }

  public setRainOutdoor(outdoor: boolean): void {
    if (this.rainOutdoor === outdoor) return;
    this.rainOutdoor = outdoor;
    if (this.ctx) this.applyLoopTargets(this.ctx.currentTime);
  }

  public setWaterRunning(active: boolean): void {
    if (this.waterActive === active) return;
    this.waterActive = active;
    if (this.ctx) this.applyLoopTargets(this.ctx.currentTime);
  }

  public setTvStatic(active: boolean): void {
    if (this.tvActive === active) return;
    this.tvActive = active;
    if (this.ctx) this.applyLoopTargets(this.ctx.currentTime);
  }

  private syncAmbienceNodes(): void {
    if (!this.ctx || !this.masterGain) return;
    if (this.roomAmbienceWanted && !this.rainNoiseSrc) {
      // Looping 2s brown/pink-filtered rain bed (muffled inside, crisp pouring outside)
      const len = Math.floor(this.ctx.sampleRate * 2.0);
      const rainBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const rData = rainBuf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.07 * w) / 1.07;
        rData[i] = last * 2.6 + w * 0.14;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = rainBuf;
      src.loop = true;

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = this.rainOutdoor ? 2900 : 540;

      const gain = this.ctx.createGain();
      gain.gain.value = 0;

      src.connect(lp);
      lp.connect(gain);
      gain.connect(this.masterGain);
      src.start();
      this.rainNoiseSrc = src;
      this.rainFilter = lp;
      this.rainGain = gain;

      // Running faucet/shower noise loop (reusable white buffer)
      const whiteBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const wData = whiteBuf.getChannelData(0);
      for (let i = 0; i < len; i++) wData[i] = Math.random() * 2 - 1;

      const wSrc = this.ctx.createBufferSource();
      wSrc.buffer = whiteBuf;
      wSrc.loop = true;
      const wBp = this.ctx.createBiquadFilter();
      wBp.type = 'bandpass';
      wBp.frequency.value = 1450;
      wBp.Q.value = 0.65;
      const wGain = this.ctx.createGain();
      wGain.gain.value = 0;
      wSrc.connect(wBp);
      wBp.connect(wGain);
      wGain.connect(this.masterGain);
      wSrc.start();
      this.waterSrc = wSrc;
      this.waterGain = wGain;

      // Faint CRT analog static hiss loop
      const tSrc = this.ctx.createBufferSource();
      tSrc.buffer = whiteBuf;
      tSrc.loop = true;
      const tHp = this.ctx.createBiquadFilter();
      tHp.type = 'highpass';
      tHp.frequency.value = 2400;
      const tGain = this.ctx.createGain();
      tGain.gain.value = 0;
      tSrc.connect(tHp);
      tHp.connect(tGain);
      tGain.connect(this.masterGain);
      tSrc.start();
      this.tvSrc = tSrc;
      this.tvGain = tGain;

      // Subtle 100 Hz Japanese fluorescent ballast hum
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 100;
      const humFilter = this.ctx.createBiquadFilter();
      humFilter.type = 'bandpass';
      humFilter.frequency.value = 120;
      humFilter.Q.value = 6;
      const hGain = this.ctx.createGain();
      hGain.gain.value = 0;
      osc.connect(humFilter);
      humFilter.connect(hGain);
      hGain.connect(this.masterGain);
      osc.start();
      this.humOsc = osc;
      this.humGain = hGain;
    }

    this.applyLoopTargets(this.ctx.currentTime);
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      this.ctx = new AudioCtor();
      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.ctx.destination);
      this.updateSettings(this.settings);

      // Short white noise buffer for filtered footstep bursts
      const len = Math.floor(this.ctx.sampleRate * 0.25);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    this.syncAmbienceNodes();
  }

  public playStep(mode: 'walk' | 'sprint' | 'crouch', surface: FootstepSurface = 'concrete'): void {
    if (this.settings.muted || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const surfaceFreq =
      surface === 'tatami'
        ? 195
        : surface === 'tile'
          ? 740
          : surface === 'vinyl'
            ? 430
            : 300;
    const surfaceGain =
      surface === 'tatami' ? 0.72 : surface === 'tile' ? 1.05 : surface === 'vinyl' ? 0.85 : 1.0;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const modeShift = mode === 'sprint' ? 1.25 : mode === 'crouch' ? 0.74 : 1.0;
    filter.frequency.setValueAtTime(surfaceFreq * modeShift + (Math.random() - 0.5) * 65, now);
    filter.Q.value = surface === 'tile' ? 2.4 : surface === 'tatami' ? 0.9 : 1.3;

    const gain = this.ctx.createGain();
    const peak = (mode === 'sprint' ? 0.26 : mode === 'crouch' ? 0.09 : 0.16) * surfaceGain;
    const dur = surface === 'tatami' ? 0.12 : mode === 'sprint' ? 0.08 : 0.095;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now, Math.random() * 0.08, dur + 0.02);

    // Subtle low heel thud (warmer/deeper on hollow tatami floor)
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const baseThud = surface === 'tatami' ? 62 : surface === 'tile' ? 102 : 76;
    const thudFreq = mode === 'sprint' ? baseThud + 18 : baseThud;
    osc.frequency.setValueAtTime(thudFreq, now);
    osc.frequency.exponentialRampToValueAtTime(30, now + 0.08);

    const oscGain = this.ctx.createGain();
    oscGain.gain.setValueAtTime(peak * (surface === 'tatami' ? 0.65 : 0.42), now);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playDoorSlide(opening: boolean): void {
    if (this.settings.muted || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(opening ? 62 : 76, now);
    osc.frequency.linearRampToValueAtTime(opening ? 84 : 52, now + 0.48);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 210;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.05);
    gain.gain.setValueAtTime(0.11, now + 0.36);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.64);
  }

  public playDoorRattle(): void {
    if (this.settings.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.11;
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(118 - i * 18, t);
      osc.frequency.exponentialRampToValueAtTime(48, t + 0.06);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 320;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.075);
    }
  }

  public playInteractSwitch(): void {
    if (this.settings.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(580, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.045);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playBreakerClunk(on: boolean): void {
    if (this.settings.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(on ? 155 : 112, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.085);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 340;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playFridgeSeal(opening: boolean): void {
    if (this.settings.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(opening ? 95 : 140, now);
    osc.frequency.exponentialRampToValueAtTime(opening ? 210 : 52, now + 0.09);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playPropBump(intensity: number): void {
    if (this.settings.muted || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const clamped = Math.max(0.12, Math.min(1, intensity));
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(160 + Math.random() * 90, now);
    bp.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14 * clamped, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now, Math.random() * 0.06, 0.095);

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(92 + Math.random() * 24, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.08);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.12 * clamped, now);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public dispose(): void {
    for (const src of [this.rainNoiseSrc, this.waterSrc, this.tvSrc]) {
      if (src) {
        try {
          src.stop();
        } catch {
          // Ignore already stopped
        }
      }
    }
    this.rainNoiseSrc = null;
    this.waterSrc = null;
    this.tvSrc = null;
    if (this.humOsc) {
      try {
        this.humOsc.stop();
      } catch {
        // Ignore already stopped
      }
      this.humOsc = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.noiseBuffer = null;
      this.rainFilter = null;
      this.rainGain = null;
      this.waterGain = null;
      this.tvGain = null;
      this.humGain = null;
    }
  }
}
