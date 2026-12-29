import type { SceneId, TimeMood } from './types';

type ReverbPreset = 'outdoor' | 'apartment' | 'classroom' | 'konbini' | 'basement';

interface ActiveEmitter {
  osc?: OscillatorNode;
  lfo?: OscillatorNode;
  gain: GainNode;
  panner: PannerNode;
}

export class TsukikageAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private dryBus: GainNode | null = null;
  private reverbBus: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private activeReverbPreset: ReverbPreset = 'outdoor';
  private reverbCache = new Map<ReverbPreset, AudioBuffer>();

  private ambientGain: GainNode | null = null;
  private ambientOscA: OscillatorNode | null = null;
  private ambientOscB: OscillatorNode | null = null;
  private noiseSource: AudioBufferSourceNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private cricketGain: GainNode | null = null;
  private cricketOsc: OscillatorNode | null = null;
  private cricketLfo: OscillatorNode | null = null;
  private sceneEmitters: ActiveEmitter[] = [];

  private volume = 0.72;
  private muted = false;
  private activeScene: SceneId = 'street';
  private activeMood: TimeMood = 'night';
  private dripTimer = 1.6;
  private groanTimer = 12.0;

  unlock(): void {
    try {
      if (!this.ctx) {
        const AC =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();

        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -12;
        this.compressor.knee.value = 18;
        this.compressor.ratio.value = 4;
        this.compressor.attack.value = 0.008;
        this.compressor.release.value = 0.18;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.volume;

        this.dryBus = this.ctx.createGain();
        this.dryBus.gain.value = 0.92;

        this.reverbBus = this.ctx.createGain();
        this.reverbBus.gain.value = 0.16;

        this.activeReverbPreset = this.getReverbPreset(this.activeScene);
        this.convolver = this.ctx.createConvolver();
        this.convolver.buffer = this.buildImpulseResponse(this.activeReverbPreset);

        this.dryBus.connect(this.compressor);
        this.reverbBus.connect(this.convolver);
        this.convolver.connect(this.compressor);
        this.compressor.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);

        this.startAmbientBed();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
    } catch {
      // Never allow browser audio restrictions to block gameplay
    }
  }

  private getReverbPreset(scene: SceneId): ReverbPreset {
    if (scene === 'basement') return 'basement';
    if (scene === 'classroom') return 'classroom';
    if (scene === 'konbini') return 'konbini';
    if (scene === 'apartment') return 'apartment';
    return 'outdoor';
  }

  private buildImpulseResponse(preset: ReverbPreset): AudioBuffer {
    const cached = this.reverbCache.get(preset);
    if (cached) return cached;

    const ctx = this.ctx!;
    const sr = ctx.sampleRate;
    const duration =
      preset === 'basement'
        ? 2.15
        : preset === 'classroom'
          ? 1.25
          : preset === 'outdoor'
            ? 0.85
            : preset === 'konbini'
              ? 0.68
              : 0.48;
    const decay =
      preset === 'basement' ? 2.1 : preset === 'classroom' ? 2.7 : preset === 'outdoor' ? 3.5 : 3.2;
    const length = Math.max(1, Math.floor(sr * duration));
    const buf = ctx.createBuffer(2, length, sr);

    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      const damp = preset === 'basement' ? 0.34 : preset === 'apartment' ? 0.45 : 0.62;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decay);
        const white = Math.random() * 2 - 1;
        lp = lp + (white - lp) * damp;
        // Subtle early reflection spikes for room feel
        const early =
          i === Math.floor(sr * 0.018) || i === Math.floor(sr * 0.037) || i === Math.floor(sr * 0.064)
            ? 0.35
            : 0;
        data[i] = (lp * env * 0.85 + early * (ch === 0 ? 1 : -0.9));
      }
    }
    this.reverbCache.set(preset, buf);
    return buf;
  }

  private connectToMix(node: AudioNode, wetSend = 0.25): void {
    if (!this.dryBus || !this.reverbBus || !this.ctx) return;
    node.connect(this.dryBus);
    if (wetSend > 0.001) {
      const send = this.ctx.createGain();
      send.gain.value = wetSend;
      node.connect(send);
      send.connect(this.reverbBus);
    }
  }

  private createPanner(pos: [number, number, number], refDist = 1.6, maxDist = 18): PannerNode {
    const p = this.ctx!.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = refDist;
    p.maxDistance = maxDist;
    p.rolloffFactor = 1.25;
    p.coneInnerAngle = 360;
    const now = this.ctx!.currentTime;
    if ('positionX' in p) {
      p.positionX.setValueAtTime(pos[0], now);
      p.positionY.setValueAtTime(pos[1], now);
      p.positionZ.setValueAtTime(pos[2], now);
    } else {
      (p as PannerNode & { setPosition: (x: number, y: number, z: number) => void }).setPosition(
        pos[0],
        pos[1],
        pos[2],
      );
    }
    return p;
  }

  updateListener(
    posX: number,
    posY: number,
    posZ: number,
    fwdX: number,
    fwdY: number,
    fwdZ: number,
    upX: number,
    upY: number,
    upZ: number,
  ): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    try {
      const l = this.ctx.listener;
      const now = this.ctx.currentTime;
      if ('positionX' in l) {
        l.positionX.setTargetAtTime(posX, now, 0.02);
        l.positionY.setTargetAtTime(posY, now, 0.02);
        l.positionZ.setTargetAtTime(posZ, now, 0.02);
        l.forwardX.setTargetAtTime(fwdX, now, 0.02);
        l.forwardY.setTargetAtTime(fwdY, now, 0.02);
        l.forwardZ.setTargetAtTime(fwdZ, now, 0.02);
        l.upX.setTargetAtTime(upX, now, 0.02);
        l.upY.setTargetAtTime(upY, now, 0.02);
        l.upZ.setTargetAtTime(upZ, now, 0.02);
      } else {
        const legacy = l as AudioListener & {
          setPosition: (x: number, y: number, z: number) => void;
          setOrientation: (fx: number, fy: number, fz: number, ux: number, uy: number, uz: number) => void;
        };
        legacy.setPosition(posX, posY, posZ);
        legacy.setOrientation(fwdX, fwdY, fwdZ, upX, upY, upZ);
      }
    } catch {
      // Ignore transient audio listener errors
    }
  }

  setVolume(volume: number, muted: boolean): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
    }
  }

  private stopSceneEmitters(): void {
    this.sceneEmitters.forEach((em) => {
      try {
        em.osc?.stop();
        em.lfo?.stop();
        em.osc?.disconnect();
        em.lfo?.disconnect();
        em.gain.disconnect();
        em.panner.disconnect();
      } catch {
        // Ignore already-stopped emitter errors
      }
    });
    this.sceneEmitters = [];
  }

  private addHumEmitter(
    pos: [number, number, number],
    freq: number,
    gainLevel: number,
    type: OscillatorType = 'sawtooth',
    filterHz = 360,
    refDist = 1.4,
    maxDist = 14,
    modHz = 0,
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;

    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = filterHz;

    const gain = this.ctx.createGain();
    gain.gain.value = gainLevel;

    let lfo: OscillatorNode | undefined;
    if (modHz > 0) {
      lfo = this.ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = modHz;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = gainLevel * 0.35;
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      lfo.start();
    }

    const panner = this.createPanner(pos, refDist, maxDist);
    osc.connect(filt);
    filt.connect(gain);
    gain.connect(panner);
    this.connectToMix(panner, 0.32);
    osc.start();

    this.sceneEmitters.push({ osc, lfo, gain, panner });
  }

  private rebuildSceneEmitters(scene: SceneId): void {
    this.stopSceneEmitters();
    if (!this.ctx) return;
    if (scene === 'apartment') {
      // Kitchen fridge compressor + subtle window wind resonance
      this.addHumEmitter([1.9, 1.0, 2.2], 58, 0.032, 'triangle', 190, 1.1, 7.5);
    } else if (scene === 'street') {
      // Suburban vending machine buzz
      this.addHumEmitter([-5.8, 1.2, 4.0], 60, 0.026, 'sawtooth', 260, 1.8, 13.0, 0.25);
    } else if (scene === 'classroom') {
      // Overhead fluorescent tube ballast
      this.addHumEmitter([0, 2.75, -0.8], 120, 0.022, 'sawtooth', 420, 1.5, 11.0, 0.4);
    } else if (scene === 'konbini') {
      // Chiller display unit + ceiling tubes
      this.addHumEmitter([-0.4, 1.25, -2.9], 62, 0.034, 'sawtooth', 240, 1.6, 10.5);
      this.addHumEmitter([3.7, 0.9, 0.4], 76, 0.022, 'triangle', 220, 1.4, 9.0);
    } else if (scene === 'basement') {
      // Flickering far cage bulb + sub-pipe low drone
      this.addHumEmitter([0, 2.65, -5.2], 120, 0.038, 'sawtooth', 500, 1.4, 12.5, 6.2);
      this.addHumEmitter([-3.2, 1.6, -2.5], 44, 0.048, 'triangle', 130, 1.8, 13.0, 0.16);
    }
  }

  setAmbience(scene: SceneId, mood: TimeMood): void {
    this.activeScene = scene;
    this.activeMood = mood;
    if (!this.ctx || !this.ambientGain || !this.ambientOscA || !this.ambientOscB || !this.noiseFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    const preset = this.getReverbPreset(scene);
    if (this.reverbBus && this.compressor) {
      if (preset !== this.activeReverbPreset || !this.convolver) {
        try {
          if (this.convolver) {
            this.reverbBus.disconnect(this.convolver);
            this.convolver.disconnect();
          }
          const nextConv = this.ctx.createConvolver();
          nextConv.buffer = this.buildImpulseResponse(preset);
          this.reverbBus.connect(nextConv);
          nextConv.connect(this.compressor);
          this.convolver = nextConv;
          this.activeReverbPreset = preset;
        } catch {
          // Keep previous convolver if browser rejects swap
        }
      }
      const wet =
        preset === 'basement'
          ? 0.44
          : preset === 'classroom'
            ? 0.28
            : preset === 'konbini'
              ? 0.18
              : preset === 'apartment'
                ? 0.14
                : 0.1;
      this.reverbBus.gain.setTargetAtTime(wet, now, 0.35);
    }

    if (this.cricketGain) {
      const wantCrickets = (scene === 'street' || scene === 'oldwing') && mood !== 'day';
      this.cricketGain.gain.setTargetAtTime(wantCrickets ? 0.014 : 0.0, now, 0.8);
    }

    if (scene === 'basement') {
      this.ambientOscA.frequency.setTargetAtTime(42, now, 0.6);
      this.ambientOscB.frequency.setTargetAtTime(63, now, 0.6);
      this.noiseFilter.frequency.setTargetAtTime(220, now, 0.6);
      this.ambientGain.gain.setTargetAtTime(0.095, now, 0.6);
    } else if (scene === 'classroom' || scene === 'konbini') {
      this.ambientOscA.frequency.setTargetAtTime(60, now, 0.5);
      this.ambientOscB.frequency.setTargetAtTime(120, now, 0.5);
      this.noiseFilter.frequency.setTargetAtTime(520, now, 0.5);
      this.ambientGain.gain.setTargetAtTime(scene === 'konbini' ? 0.042 : 0.062, now, 0.5);
    } else if (scene === 'apartment') {
      this.ambientOscA.frequency.setTargetAtTime(52, now, 0.5);
      this.ambientOscB.frequency.setTargetAtTime(104, now, 0.5);
      this.noiseFilter.frequency.setTargetAtTime(mood === 'day' ? 680 : 300, now, 0.5);
      this.ambientGain.gain.setTargetAtTime(mood === 'night' ? 0.048 : 0.03, now, 0.5);
    } else {
      this.ambientOscA.frequency.setTargetAtTime(mood === 'night' ? 48 : 88, now, 0.6);
      this.ambientOscB.frequency.setTargetAtTime(mood === 'night' ? 72 : 132, now, 0.6);
      this.noiseFilter.frequency.setTargetAtTime(mood === 'night' ? 380 : 860, now, 0.6);
      this.ambientGain.gain.setTargetAtTime(mood === 'night' ? 0.072 : 0.048, now, 0.6);
    }

    this.rebuildSceneEmitters(scene);
  }

  tick(dt: number): void {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
    if (this.activeScene === 'basement') {
      this.dripTimer -= dt;
      if (this.dripTimer <= 0) {
        this.dripTimer = 1.6 + Math.random() * 2.9;
        this.playWaterDrip([
          (Math.random() - 0.5) * 6.4,
          2.6,
          (Math.random() - 0.5) * 12.0,
        ]);
      }
      this.groanTimer -= dt;
      if (this.groanTimer <= 0) {
        this.groanTimer = 13.0 + Math.random() * 10.0;
        this.playDistantGroan([
          (Math.random() < 0.5 ? -1 : 1) * (2.6 + Math.random() * 1.4),
          1.4,
          -2.0 - Math.random() * 4.5,
        ]);
      }
    }
  }

  private startAmbientBed(): void {
    if (!this.ctx || !this.dryBus) return;
    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = 0.055;
    this.connectToMix(this.ambientGain, 0.12);

    this.ambientOscA = this.ctx.createOscillator();
    this.ambientOscA.type = 'sine';
    this.ambientOscA.frequency.value = 48;
    const gA = this.ctx.createGain();
    gA.gain.value = 0.24;
    this.ambientOscA.connect(gA);
    gA.connect(this.ambientGain);
    this.ambientOscA.start();

    this.ambientOscB = this.ctx.createOscillator();
    this.ambientOscB.type = 'triangle';
    this.ambientOscB.frequency.value = 96;
    const gB = this.ctx.createGain();
    gB.gain.value = 0.075;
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
    nGain.gain.value = 0.62;
    this.noiseSource.connect(this.noiseFilter);
    this.noiseFilter.connect(nGain);
    nGain.connect(this.ambientGain);
    this.noiseSource.start();

    // Subtle night cricket shimmer for Tokyo dusk/night exteriors
    this.cricketOsc = this.ctx.createOscillator();
    this.cricketOsc.type = 'sine';
    this.cricketOsc.frequency.value = 4150;
    this.cricketLfo = this.ctx.createOscillator();
    this.cricketLfo.type = 'sine';
    this.cricketLfo.frequency.value = 3.8;
    const lfoScale = this.ctx.createGain();
    lfoScale.gain.value = 0.009;
    this.cricketGain = this.ctx.createGain();
    this.cricketGain.gain.value = 0;
    this.cricketLfo.connect(lfoScale);
    lfoScale.connect(this.cricketGain.gain);
    this.cricketOsc.connect(this.cricketGain);
    this.connectToMix(this.cricketGain, 0.08);
    this.cricketOsc.start();
    this.cricketLfo.start();

    this.setAmbience(this.activeScene, this.activeMood);
  }

  playFootstep(
    surface: 'wood' | 'asphalt' | 'concrete' | 'tile',
    worldPos?: [number, number, number],
  ): void {
    if (!this.ctx || !this.dryBus || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = 0.085;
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
    gain.gain.setValueAtTime(worldPos ? 0.22 : surface === 'asphalt' ? 0.14 : 0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filt);
    filt.connect(gain);

    if (worldPos) {
      const panner = this.createPanner(worldPos, 1.8, 18);
      gain.connect(panner);
      this.connectToMix(panner, 0.45);
    } else {
      this.connectToMix(gain, this.activeScene === 'basement' ? 0.35 : 0.18);
    }
    src.start(now);
  }

  playClick(pitch = 620, gainVal = 0.08): void {
    if (!this.ctx || !this.dryBus || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.45, now + 0.065);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(g);
    this.connectToMix(g, 0.08);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playSwitch(): void {
    this.playClick(920, 0.12);
    window.setTimeout(() => this.playClick(420, 0.08), 35);
  }

  playDoorLatch(): void {
    if (!this.ctx || !this.dryBus || this.muted) return;
    this.playClick(260, 0.14);
    window.setTimeout(() => this.playClick(160, 0.12), 110);
  }

  playKonbiniChime(): void {
    if (!this.ctx || !this.dryBus || this.muted) return;
    const notes = [659.25, 523.25, 392.0, 523.25, 587.33, 783.99];
    const now = this.ctx.currentTime;
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.dryBus) return;
      const t = now + i * 0.2;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.09, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g);
      this.connectToMix(g, 0.25);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  playMicrowaveDing(worldPos?: [number, number, number]): void {
    if (!this.ctx || !this.dryBus || this.muted) return;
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

    if (worldPos) {
      const panner = this.createPanner(worldPos, 1.4, 12);
      g.connect(panner);
      g2.connect(panner);
      this.connectToMix(panner, 0.22);
    } else {
      this.connectToMix(g, 0.2);
      this.connectToMix(g2, 0.2);
    }
    osc.start(now);
    overtone.start(now);
    osc.stop(now + 1.45);
    overtone.stop(now + 0.75);
  }

  playPickup(): void {
    if (!this.ctx || !this.dryBus || this.muted) return;
    this.playClick(520, 0.09);
    window.setTimeout(() => this.playClick(740, 0.07), 55);
  }

  playDoorKnock(worldPos?: [number, number, number]): void {
    if (!this.ctx || !this.dryBus || this.muted) return;
    [0, 0.34, 1.05].forEach((delay) => {
      window.setTimeout(() => {
        if (!this.ctx || !this.dryBus || this.muted) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(118, now);
        osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.32, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.connect(g);

        if (worldPos) {
          const panner = this.createPanner(worldPos, 1.6, 16);
          g.connect(panner);
          this.connectToMix(panner, 0.45);
        } else {
          this.connectToMix(g, 0.35);
        }
        osc.start(now);
        osc.stop(now + 0.2);
      }, delay * 1000);
    });
  }

  playSting(): void {
    if (!this.ctx || !this.dryBus || this.muted) return;
    const now = this.ctx.currentTime;
    [55, 58.27, 110].forEach((freq, idx) => {
      if (!this.ctx || !this.dryBus) return;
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
      this.connectToMix(g, 0.42);
      osc.start(now);
      osc.stop(now + 2.0);
    });
  }

  private playDistantGroan(worldPos: [number, number, number]): void {
    if (!this.ctx || !this.dryBus || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(76 + Math.random() * 18, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 1.6);

    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 180;
    filt.Q.value = 4.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.065, now + 0.45);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.75);

    const panner = this.createPanner(worldPos, 1.5, 18);
    osc.connect(filt);
    filt.connect(g);
    g.connect(panner);
    this.connectToMix(panner, 0.65);
    osc.start(now);
    osc.stop(now + 1.8);
  }

  private playWaterDrip(worldPos: [number, number, number]): void {
    if (!this.ctx || !this.dryBus || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const startF = 1100 + Math.random() * 450;
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(startF * 1.65, now + 0.055);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.085, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    const panner = this.createPanner(worldPos, 1.2, 16);
    osc.connect(g);
    g.connect(panner);
    this.connectToMix(panner, 0.72);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  dispose(): void {
    this.stopSceneEmitters();
    try {
      this.ambientOscA?.stop();
      this.ambientOscB?.stop();
      this.noiseSource?.stop();
      this.cricketOsc?.stop();
      this.cricketLfo?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore audio dispose errors
    }
    this.reverbCache.clear();
    this.ctx = null;
  }
}
