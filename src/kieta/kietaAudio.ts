/**
 * Restrained, realistic procedural Web Audio API sound engine for KIETA KIROKU.
 * Zero external audio URLs — works reliably offline and inside Median.co Android WebView.
 */
export class KietaAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private humGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  private masterVol = 0.82;
  private musicVol = 0.55;
  private sfxVol = 0.85;
  private muted = false;
  private ready = false;

  public unlock(): void {
    if (this.ready) {
      if (this.ctx?.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;

    const ctx = new AC();
    this.ctx = ctx;

    const master = ctx.createGain();
    const music = ctx.createGain();
    const sfx = ctx.createGain();
    music.connect(master);
    sfx.connect(master);
    master.connect(ctx.destination);
    this.masterGain = master;
    this.musicGain = music;
    this.sfxGain = sfx;

    // 3s organic pink/brown noise buffer
    const sr = ctx.sampleRate;
    const buf = ctx.createBuffer(1, sr * 3, sr);
    const d = buf.getChannelData(0);
    let b0 = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = (b0 + 0.03 * w) / 1.03;
      d[i] = w * 0.35 + b0 * 1.45;
    }
    this.noiseBuf = buf;

    // Continuous cold countryside rain bed
    const rain = ctx.createBufferSource();
    rain.buffer = buf;
    rain.loop = true;
    const rf = ctx.createBiquadFilter();
    rf.type = 'bandpass';
    rf.frequency.value = 1150;
    rf.Q.value = 0.55;
    const rainG = ctx.createGain();
    rainG.gain.value = 0;
    rain.connect(rf);
    rf.connect(rainG);
    rainG.connect(music);
    rain.start();
    this.rainGain = rainG;

    // Low forest wind swell
    const wind = ctx.createBufferSource();
    wind.buffer = buf;
    wind.loop = true;
    const wf = ctx.createBiquadFilter();
    wf.type = 'lowpass';
    wf.frequency.value = 240;
    const windG = ctx.createGain();
    windG.gain.value = 0;
    wind.connect(wf);
    wf.connect(windG);
    windG.connect(music);
    wind.start();
    this.windGain = windG;

    // Subtle electrical / fluorescent ballast hum
    const hum = ctx.createOscillator();
    hum.type = 'sine';
    hum.frequency.value = 100;
    const humG = ctx.createGain();
    humG.gain.value = 0;
    hum.connect(humG);
    humG.connect(music);
    hum.start();
    this.humGain = humG;

    // Police sedan low engine idle / cruising oscillator
    const eng = ctx.createOscillator();
    eng.type = 'sawtooth';
    eng.frequency.value = 44;
    const ef = ctx.createBiquadFilter();
    ef.type = 'lowpass';
    ef.frequency.value = 140;
    const engG = ctx.createGain();
    engG.gain.value = 0;
    eng.connect(ef);
    ef.connect(engG);
    engG.connect(sfx);
    eng.start();
    this.engineOsc = eng;
    this.engineGain = engG;

    this.ready = true;
    this.applyVolumes();
  }

  public setVolumes(master: number, music: number, sfx: number, muted: boolean): void {
    this.masterVol = Math.max(0, Math.min(1, master));
    this.musicVol = Math.max(0, Math.min(1, music));
    this.sfxVol = Math.max(0, Math.min(1, sfx));
    this.muted = muted;
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVol, now, 0.05);
    this.musicGain.gain.setTargetAtTime(this.musicVol, now, 0.05);
    this.sfxGain.gain.setTargetAtTime(this.sfxVol, now, 0.05);
  }

  public setAmbience(mode: 'silent' | 'menu' | 'driving' | 'indoor' | 'outdoor', speedRatio = 0): void {
    if (!this.ctx || !this.rainGain || !this.windGain || !this.humGain || !this.engineGain || !this.engineOsc) return;
    const now = this.ctx.currentTime;
    if (mode === 'silent') {
      this.rainGain.gain.setTargetAtTime(0, now, 0.12);
      this.windGain.gain.setTargetAtTime(0, now, 0.12);
      this.humGain.gain.setTargetAtTime(0, now, 0.12);
      this.engineGain.gain.setTargetAtTime(0, now, 0.12);
    } else if (mode === 'menu') {
      this.rainGain.gain.setTargetAtTime(0.025, now, 0.4);
      this.windGain.gain.setTargetAtTime(0.032, now, 0.4);
      this.humGain.gain.setTargetAtTime(0.015, now, 0.4);
      this.engineGain.gain.setTargetAtTime(0, now, 0.25);
    } else if (mode === 'driving') {
      this.rainGain.gain.setTargetAtTime(0.085, now, 0.35);
      this.windGain.gain.setTargetAtTime(0.05, now, 0.35);
      this.humGain.gain.setTargetAtTime(0, now, 0.25);
      this.engineGain.gain.setTargetAtTime(0.065 + speedRatio * 0.035, now, 0.18);
      this.engineOsc.frequency.setTargetAtTime(42 + speedRatio * 34, now, 0.15);
    } else if (mode === 'indoor') {
      this.rainGain.gain.setTargetAtTime(0.028, now, 0.3);
      this.windGain.gain.setTargetAtTime(0.012, now, 0.3);
      this.humGain.gain.setTargetAtTime(0.02, now, 0.3);
      this.engineGain.gain.setTargetAtTime(0, now, 0.2);
    } else {
      this.rainGain.gain.setTargetAtTime(0.075, now, 0.3);
      this.windGain.gain.setTargetAtTime(0.048, now, 0.3);
      this.humGain.gain.setTargetAtTime(0.008, now, 0.3);
      this.engineGain.gain.setTargetAtTime(0, now, 0.2);
    }
  }

  public playTypewriterTick(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1180 + Math.random() * 240, now);
    g.gain.setValueAtTime(0.032, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.018);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.02);
  }

  public playMenuHover(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    g.gain.setValueAtTime(0.035, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public playMenuConfirm(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.14);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playWiperSwish(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuf) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(480, now);
    f.frequency.linearRampToValueAtTime(920, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.055, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    src.start(now, Math.random(), 0.24);
  }

  public playFootstep(surface: 'asphalt' | 'wood' | 'concrete' | 'gravel', running: boolean): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuf) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = surface === 'wood' ? 'lowpass' : 'bandpass';
    f.frequency.value =
      surface === 'wood' ? 310 : surface === 'gravel' ? 1480 : surface === 'asphalt' ? 920 : 760;
    f.Q.value = surface === 'gravel' ? 1.8 : 1.0;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(running ? 0.16 : 0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (surface === 'wood' ? 0.09 : 0.1));
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    src.start(now, Math.random() * 1.8, 0.11);
  }

  public playPaperRustle(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuf) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 1800;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    src.start(now, Math.random(), 0.26);
  }

  public playDoorLatch(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.16);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playCassetteClick(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuf) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(120, now + 0.05);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.07);

    // Tape hiss swell
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 2200;
    const hg = this.ctx.createGain();
    hg.gain.setValueAtTime(0.001, now + 0.05);
    hg.gain.linearRampToValueAtTime(0.055, now + 0.25);
    hg.gain.exponentialRampToValueAtTime(0.001, now + 2.6);
    src.connect(f);
    f.connect(hg);
    hg.connect(this.sfxGain);
    src.start(now + 0.05, Math.random(), 2.7);
  }

  public playDistantTrainHorn(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    for (const freq of [196, 246.9]) {
      const osc = this.ctx.createOscillator();
      const f = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      f.type = 'lowpass';
      f.frequency.value = 460;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.06, now + 0.35);
      g.gain.exponentialRampToValueAtTime(0.001, now + 3.2);
      osc.connect(f);
      f.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 3.3);
    }
  }

  public playFlashlightClick(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(840, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.025);
    g.gain.setValueAtTime(0.075, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.ready = false;
  }
}
