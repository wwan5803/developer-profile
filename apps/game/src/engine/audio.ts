// Synthesised sound: whoosh, collect blip, gate chime and hit thud. No files.
// Muted by default; the AudioContext is only created after a user gesture.

interface Tone {
  type: OscillatorType;
  /** Start time in context seconds. */
  at: number;
  freq: number;
  /** Optional exponential glide: [target frequency, seconds after `at`]. */
  glide?: [number, number];
  peak: number;
  attack: number;
  release: number;
  stop: number;
}

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private lastBlip = 0;
  muted = true;

  /** Toggle sound. Call from a click or key handler so the context can start. */
  setMuted(m: boolean) {
    this.muted = m;
    if (!m) this.ensure();
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.02);
  }

  private ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  private ready(): AudioContext | null {
    return this.muted || !this.ctx || !this.master ? null : this.ctx;
  }

  /** A gain that swells from silence to `peak` at `at + attack`, then dies away by `at + release`. */
  private envelope(c: AudioContext, at: number, peak: number, attack: number, release: number) {
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + release);
    return g;
  }

  /** One enveloped oscillator note into the master bus. */
  private tone(c: AudioContext, n: Tone) {
    const o = c.createOscillator();
    o.type = n.type;
    o.frequency.setValueAtTime(n.freq, n.at);
    if (n.glide) o.frequency.exponentialRampToValueAtTime(n.glide[0], n.at + n.glide[1]);
    o.connect(this.envelope(c, n.at, n.peak, n.attack, n.release)).connect(this.master!);
    o.start(n.at);
    o.stop(n.at + n.stop);
  }

  whoosh(dur = 1.4) {
    const c = this.ready();
    if (!c || !this.noise) return;
    const t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(220, t);
    f.frequency.exponentialRampToValueAtTime(2600, t + dur * 0.55);
    f.frequency.exponentialRampToValueAtTime(400, t + dur);
    src
      .connect(f)
      .connect(this.envelope(c, t, 0.5, dur * 0.45, dur))
      .connect(this.master!);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  blip(pitch = 1) {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime;
    if (t - this.lastBlip < 0.04) return;
    this.lastBlip = t;
    this.tone(c, {
      type: 'triangle',
      at: t,
      freq: 660 * pitch,
      glide: [1320 * pitch, 0.08],
      peak: 0.28,
      attack: 0.01,
      release: 0.18,
      stop: 0.2,
    });
  }

  chime() {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime;
    for (const [i, freq] of [523.25, 783.99, 1046.5].entries()) {
      this.tone(c, { type: 'sine', at: t + i * 0.05, freq, peak: 0.18, attack: 0.01, release: 0.5, stop: 0.55 });
    }
  }

  thud() {
    const c = this.ready();
    if (!c || !this.noise) return;
    const t = c.currentTime;
    this.tone(c, {
      type: 'sine',
      at: t,
      freq: 140,
      glide: [42, 0.25],
      peak: 0.7,
      attack: 0.01,
      release: 0.35,
      stop: 0.4,
    });
    const n = c.createBufferSource();
    n.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    const ng = c.createGain();
    ng.gain.setValueAtTime(0.35, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    n.connect(f).connect(ng).connect(this.master!);
    n.start(t);
    n.stop(t + 0.2);
  }

  /** Rising chord for the finale. */
  online() {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime;
    for (const [i, freq] of [261.63, 329.63, 392, 523.25, 659.25].entries()) {
      const type = i % 2 ? 'sine' : 'triangle';
      this.tone(c, { type, at: t + i * 0.07, freq, peak: 0.14, attack: 0.05, release: 2.2, stop: 2.3 });
    }
  }
}
