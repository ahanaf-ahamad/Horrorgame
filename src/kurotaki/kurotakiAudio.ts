/**
 * Procedural Web Audio Horror Engine for KUROTAKI — Closing Shift.
 * Zero external audio files — works completely offline on mobile WebViews & desktop.
 */
export class KurotakiAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private humOsc: OscillatorNode | null = null;
  private humGain: GainNode | null = null;
  private droneOsc: OscillatorNode | null = null;
  private droneGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume = 0.8;
  private muted = false;
  private started = false;
  private heartTimer = 0;
  private ringTimer = 0;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);

      // Build reusable filtered noise buffer
      const sr = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sr * 2, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.started && this.ctx && this.masterGain) {
      this.started = true;
      // 60Hz fluorescent ballast hum + subtle dark ventilation sub-drone
      this.humOsc = this.ctx.createOscillator();
      this.humOsc.type = 'sawtooth';
      this.humOsc.frequency.value = 118;
      const humFilter = this.ctx.createBiquadFilter();
      humFilter.type = 'lowpass';
      humFilter.frequency.value = 260;
      this.humGain = this.ctx.createGain();
      this.humGain.gain.value = 0.0;
      this.humOsc.connect(humFilter).connect(this.humGain).connect(this.masterGain);
      this.humOsc.start();

      this.droneOsc = this.ctx.createOscillator();
      this.droneOsc.type = 'sine';
      this.droneOsc.frequency.value = 46;
      this.droneGain = this.ctx.createGain();
      this.droneGain.gain.value = 0.0;
      this.droneOsc.connect(this.droneGain).connect(this.masterGain);
      this.droneOsc.start();
    }
  }

  public setVolume(vol: number, muted: boolean): void {
    this.volume = Math.max(0, Math.min(1, vol));
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
    }
  }

  public updateAmbience(
    dt: number,
    playing: boolean,
    powerOn: boolean,
    tension: number,
    phoneRinging: boolean
  ): void {
    if (!this.ctx || !this.humGain || !this.droneGain) return;
    const now = this.ctx.currentTime;
    const humTarget = playing ? (powerOn ? 0.022 : 0.004) : 0.01;
    const droneTarget = playing ? 0.045 + tension * 0.09 + (powerOn ? 0 : 0.04) : 0.028;
    this.humGain.gain.setTargetAtTime(humTarget, now, 0.25);
    this.droneGain.gain.setTargetAtTime(droneTarget, now, 0.3);

    // Heartbeat thump when dread/tension builds or blackout occurs
    if (playing && (tension > 0.28 || !powerOn)) {
      const interval = Math.max(0.46, 1.08 - tension * 0.52);
      this.heartTimer += dt;
      if (this.heartTimer >= interval) {
        this.heartTimer = 0;
        this.playHeartbeat(0.12 + tension * 0.26);
      }
    }

    // Classic Japanese payphone double-ring echo when active
    if (playing && phoneRinging) {
      this.ringTimer += dt;
      if (this.ringTimer >= 3.2) {
        this.ringTimer = 0;
        this.playPayphoneRing();
      }
    } else {
      this.ringTimer = 2.6;
    }
  }

  public playFootstep(surface: 'tile' | 'metal', sprint: boolean): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = surface === 'metal' ? 1450 + Math.random() * 250 : 620 + Math.random() * 140;
    filter.Q.value = surface === 'metal' ? 4.8 : 2.1;

    const gain = this.ctx.createGain();
    const vol = sprint ? 0.19 : 0.11;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (surface === 'metal' ? 0.14 : 0.085));

    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start(now, Math.random() * 1.2, 0.18);
  }

  public playHeartbeat(intensity: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    for (const [offset, freq, amp] of [
      [0, 56, intensity],
      [0.18, 48, intensity * 0.65],
    ]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      osc.frequency.exponentialRampToValueAtTime(28, now + offset + 0.14);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(amp, now + offset + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.16);
      osc.connect(gain).connect(this.masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.18);
    }
  }

  public playClick(high = false): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(high ? 920 : 420, now);
    osc.frequency.exponentialRampToValueAtTime(high ? 380 : 120, now + 0.04);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public playShutterRattle(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(340, now);
    filter.frequency.linearRampToValueAtTime(180, now + 0.85);
    filter.Q.value = 1.6;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.08);
    gain.gain.setValueAtTime(0.2, now + 0.65);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start(now, 0, 1.0);
  }

  public playPowerSlam(turningOn: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(turningOn ? 48 : 135, now);
    osc.frequency.exponentialRampToValueAtTime(turningOn ? 115 : 26, now + 0.42);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(filter).connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  public playStinger(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Unnerving detuned metallic-porcelain cluster chord
    for (const freq of [196, 207, 466, 912]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.96, now + 1.1);
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = freq * 1.4;
      filter.Q.value = 3.2;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
      osc.connect(filter).connect(gain).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 1.3);
    }
  }

  public playPaChime(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Classic Japanese department store 4-note closing chime (slightly flattened/eerie)
    const notes = [523.25, 659.25, 587.33, 391.0];
    notes.forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const gain = this.ctx!.createGain();
      const t = now + i * 0.42;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      osc.connect(gain).connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.95);
    });
  }

  public playPayphoneRing(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    for (const offset of [0, 0.22]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = 415;
      const mod = this.ctx.createOscillator();
      mod.frequency.value = 18;
      const modGain = this.ctx.createGain();
      modGain.gain.value = 45;
      mod.connect(modGain).connect(osc.frequency);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.linearRampToValueAtTime(0.13, now + offset + 0.015);
      gain.gain.setValueAtTime(0.11, now + offset + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.17);
      osc.connect(gain).connect(this.masterGain);
      mod.start(now + offset);
      osc.start(now + offset);
      mod.stop(now + offset + 0.18);
      osc.stop(now + offset + 0.18);
    }
  }

  public playPaperRustle(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1600;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start(now, Math.random(), 0.2);
  }

  public playDoorOpen(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.linearRampToValueAtTime(85, now + 0.28);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  public dispose(): void {
    try {
      this.humOsc?.stop();
      this.droneOsc?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore audio teardown errors
    }
    this.ctx = null;
  }
}
