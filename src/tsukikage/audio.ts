import type { SceneId, TimeMood } from './types';

export class TsukikageAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientOscA: OscillatorNode | null = null;
  private ambientOscB: OscillatorNode | null = null;
  private noiseSource: AudioBufferSourceNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private volume = 0.72;
  private muted = false;
  private activeScene: SceneId = 'street';
  private activeMood: TimeMood = 'night';
  private dripTimer = 0;

  unlock(): void {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
      this.startAmbientBed();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  setVolume(volume: number, muted: boolean): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
    }
  }

  setAmbience(scene: SceneId, mood: TimeMood): void {
    this.activeScene = scene;
    this.activeMood = mood;
    if (!this.ctx || !this.ambientGain || !this.ambientOscA || !this.ambientOscB || !this.noiseFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    if (scene === 'basement') {
      this.ambientOscA.frequency.setTargetAtTime(42, now, 0.6);
      this.ambientOscB.frequency.setTargetAtTime(63, now, 0.6);
      this.noiseFilter.frequency.setTargetAtTime(220, now, 0.6);
      this.ambientGain.gain.setTargetAtTime(0.11, now, 0.6);
    } else if (scene === 'classroom' || scene === 'konbini') {
      // Subtle fluorescent ballast hum
      this.ambientOscA.frequency.setTargetAtTime(60, now, 0.5);
      this.ambientOscB.frequency.setTargetAtTime(120, now, 0.5);
      this.noiseFilter.frequency.setTargetAtTime(520, now, 0.5);
      this.ambientGain.gain.setTargetAtTime(scene === 'konbini' ? 0.05 : 0.075, now, 0.5);
    } else if (scene === 'apartment') {
      // Quiet fridge hum + distant room air
      this.ambientOscA.frequency.setTargetAtTime(52, now, 0.5);
      this.ambientOscB.frequency.setTargetAtTime(104, now, 0.5);
      this.noiseFilter.frequency.setTargetAtTime(mood === 'day' ? 680 : 310, now, 0.5);
      this.ambientGain.gain.setTargetAtTime(mood === 'night' ? 0.06 : 0.038, now, 0.5);
    } else {
      // Outdoor suburban breeze & distant night hum
      this.ambientOscA.frequency.setTargetAtTime(mood === 'night' ? 48 : 88, now, 0.6);
      this.ambientOscB.frequency.setTargetAtTime(mood === 'night' ? 72 : 132, now, 0.6);
      this.noiseFilter.frequency.setTargetAtTime(mood === 'night' ? 380 : 840, now, 0.6);
      this.ambientGain.gain.setTargetAtTime(mood === 'night' ? 0.085 : 0.055, now, 0.6);
    }
  }

  tick(dt: number): void {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
    if (this.activeScene === 'basement') {
      this.dripTimer -= dt;
      if (this.dripTimer <= 0) {
        this.dripTimer = 1.9 + Math.random() * 2.8;
        this.playWaterDrip();
      }
    }
  }

  private startAmbientBed(): void {
    if (!this.ctx || !this.masterGain) return;
    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = 0.06;
    this.ambientGain.connect(this.masterGain);

    this.ambientOscA = this.ctx.createOscillator();
    this.ambientOscA.type = 'sine';
    this.ambientOscA.frequency.value = 48;
    const gA = this.ctx.createGain();
    gA.gain.value = 0.25;
    this.ambientOscA.connect(gA);
    gA.connect(this.ambientGain);
    this.ambientOscA.start();

    this.ambientOscB = this.ctx.createOscillator();
    this.ambientOscB.type = 'triangle';
    this.ambientOscB.frequency.value = 96;
    const gB = this.ctx.createGain();
    gB.gain.value = 0.08;
    this.ambientOscB.connect(gB);
    gB.connect(this.ambientGain);
    this.ambientOscB.start();

    // Filtered pink-ish air/wind bed
    const len = this.ctx.sampleRate * 3;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.03 * white) / 1.03;
      data[i] = last * 2.6;
    }
    this.noiseSource = this.ctx.createBufferSource();
    this.noiseSource.buffer = buf;
    this.noiseSource.loop = true;

    this.noiseFilter = this.ctx.createBiquadFilter();
    this.noiseFilter.type = 'lowpass';
    this.noiseFilter.frequency.value = 380;

    const nGain = this.ctx.createGain();
    nGain.gain.value = 0.6;
    this.noiseSource.connect(this.noiseFilter);
    this.noiseFilter.connect(nGain);
    nGain.connect(this.ambientGain);
    this.noiseSource.start();

    this.setAmbience(this.activeScene, this.activeMood);
  }

  playFootstep(surface: 'wood' | 'asphalt' | 'concrete' | 'tile'): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = 0.075;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.25));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    const baseFreq =
      surface === 'wood' ? 320 : surface === 'tile' ? 760 : surface === 'concrete' ? 490 : 410;
    filt.frequency.value = baseFreq + (Math.random() - 0.5) * 90;
    filt.Q.value = surface === 'tile' ? 2.4 : 1.1;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(surface === 'asphalt' ? 0.14 : 0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filt);
    filt.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
  }

  playClick(pitch = 620, gainVal = 0.08): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.45, now + 0.065);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playSwitch(): void {
    this.playClick(920, 0.12);
    window.setTimeout(() => this.playClick(420, 0.08), 35);
  }

  playDoorLatch(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.playClick(260, 0.14);
    window.setTimeout(() => this.playClick(160, 0.12), 110);
  }

  playKonbiniChime(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const notes = [659.25, 523.25, 392.0, 523.25, 587.33, 783.99];
    const now = this.ctx.currentTime;
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + i * 0.2;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.09, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  playMicrowaveDing(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1640, now);
    const overtone = this.ctx.createOscillator();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(3280, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(0.06, now);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    osc.connect(g);
    overtone.connect(g2);
    g.connect(this.masterGain);
    g2.connect(this.masterGain);
    osc.start(now);
    overtone.start(now);
    osc.stop(now + 1.45);
    overtone.stop(now + 0.75);
  }

  playPickup(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.playClick(520, 0.09);
    window.setTimeout(() => this.playClick(740, 0.07), 55);
  }

  playDoorKnock(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    [0, 0.34, 1.05].forEach((delay) => {
      window.setTimeout(() => {
        if (!this.ctx || !this.masterGain || this.muted) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(118, now);
        osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.28, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.2);
      }, delay * 1000);
    });
  }

  playSting(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [55, 58.27, 110].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = idx === 2 ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.linearRampToValueAtTime(freq * 0.92, now + 1.8);
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = idx === 2 ? 320 : 600;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(idx === 2 ? 0.08 : 0.18, now + 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.9);
      osc.connect(filt);
      filt.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 2.0);
    });
  }

  private playWaterDrip(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const startF = 1100 + Math.random() * 450;
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(startF * 1.65, now + 0.055);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  dispose(): void {
    try {
      this.ambientOscA?.stop();
      this.ambientOscB?.stop();
      this.noiseSource?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore audio dispose errors
    }
    this.ctx = null;
  }
}
