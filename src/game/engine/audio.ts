// Synthesised sound: whoosh, collect blip, gate chime and hit thud. No files.
// Muted by default; the AudioContext is only created after a user gesture.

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
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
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
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + dur * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master!);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  blip(pitch = 1) {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime;
    if (t - this.lastBlip < 0.04) return;
    this.lastBlip = t;
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(660 * pitch, t);
    o.frequency.exponentialRampToValueAtTime(1320 * pitch, t + 0.08);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.28, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + 0.2);
  }

  chime() {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime;
    for (const [i, f] of [523.25, 783.99, 1046.5].entries()) {
      const o = c.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = c.createGain();
      const s = t + i * 0.05;
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(0.18, s + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.5);
      o.connect(g).connect(this.master!);
      o.start(s);
      o.stop(s + 0.55);
    }
  }

  thud() {
    const c = this.ready();
    if (!c || !this.noise) return;
    const t = c.currentTime;
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.25);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.7, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + 0.4);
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
    for (const [i, f] of [261.63, 329.63, 392, 523.25, 659.25].entries()) {
      const o = c.createOscillator();
      o.type = i % 2 ? 'sine' : 'triangle';
      o.frequency.value = f;
      const g = c.createGain();
      const s = t + i * 0.07;
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(0.14, s + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 2.2);
      o.connect(g).connect(this.master!);
      o.start(s);
      o.stop(s + 2.3);
    }
  }

  dispose() {
    void this.ctx?.close();
    this.ctx = null;
  }
}
