import { clamp } from '../core/math';

export type ShotKind = 'rifle' | 'shotgun' | 'marksman' | 'cannon';

export class Sfx {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private crowdGain: GainNode | null = null;
  private lastThud = 0;
  private lastArrow = 0;
  private voices = 0;
  volume = 0.7;

  init() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(comp).connect(ctx.destination);

    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 480;
    const pk = ctx.createBiquadFilter();
    pk.type = 'peaking';
    pk.frequency.value = 240;
    pk.gain.value = 9;
    this.crowdGain = ctx.createGain();
    this.crowdGain.gain.value = 0;
    src.connect(lp).connect(pk).connect(this.crowdGain).connect(this.master);
    src.start();
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  private out(vol: number, pan = 0): AudioNode | null {
    const ctx = this.ctx;
    if (!ctx || vol < 0.015 || this.voices > 48) return null;
    this.voices++;
    setTimeout(() => this.voices--, 600);
    const g = ctx.createGain();
    g.gain.value = vol;
    if (pan !== 0 && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      g.connect(p).connect(this.master);
    } else g.connect(this.master);
    return g;
  }

  private burst(dest: AudioNode, t: number, dur: number, type: BiquadFilterType, freq: number, q: number, gain: number, attack = 0.002) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(dest);
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + 0.05);
    return f;
  }

  private tone(dest: AudioNode, t: number, type: OscillatorType, f0: number, f1: number, dur: number, gain: number, attack = 0.002) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  shot(kind: ShotKind, vol = 1, pan = 0) {
    const o = this.out(vol, pan);
    if (!o) return;
    const t = this.ctx!.currentTime;
    switch (kind) {
      case 'rifle':
        this.burst(o, t, 0.16, 'bandpass', 1400, 0.8, 1.0);
        this.burst(o, t, 0.4, 'lowpass', 600, 0.5, 0.6);
        this.tone(o, t, 'triangle', 190, 45, 0.14, 0.8);
        break;
      case 'shotgun':
        this.burst(o, t, 0.45, 'lowpass', 1800, 0.4, 1.2);
        this.burst(o, t, 0.7, 'lowpass', 380, 0.5, 0.9);
        this.tone(o, t, 'sine', 120, 35, 0.28, 1.0);
        break;
      case 'marksman':
        this.burst(o, t, 0.12, 'highpass', 2500, 0.6, 1.0);
        this.burst(o, t, 1.0, 'lowpass', 480, 0.4, 0.8);
        this.tone(o, t, 'triangle', 230, 40, 0.22, 1.0);
        break;
      case 'cannon':
        this.burst(o, t, 1.6, 'lowpass', 320, 0.5, 1.4, 0.005);
        this.tone(o, t, 'sine', 90, 25, 0.9, 1.3);
        break;
    }
  }

  explosion(vol = 1, pan = 0) {
    const o = this.out(vol, pan);
    if (!o) return;
    const t = this.ctx!.currentTime;
    this.burst(o, t, 1.8, 'lowpass', 850, 0.4, 1.5, 0.004);
    this.burst(o, t, 0.5, 'highpass', 1800, 0.4, 0.5);
    this.tone(o, t, 'sine', 75, 20, 1.0, 1.4);
  }

  hit(head: boolean) {
    const o = this.out(head ? 0.22 : 0.13);
    if (!o) return;
    const t = this.ctx!.currentTime;
    this.tone(o, t, 'square', head ? 2300 : 1600, head ? 2100 : 1500, 0.06, 0.6);
  }

  kill() {
    const o = this.out(0.12);
    if (!o) return;
    const t = this.ctx!.currentTime;
    this.tone(o, t, 'sine', 900, 600, 0.12, 0.8);
  }

  thud(vol = 1, pan = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (t - this.lastThud < 0.09) return;
    this.lastThud = t;
    const o = this.out(vol, pan);
    if (!o) return;
    this.burst(o, t, 0.3, 'lowpass', 220, 0.6, 1.0);
    this.tone(o, t, 'sine', 85, 38, 0.3, 1.0);
  }

  arrow(vol = 0.4, pan = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (t - this.lastArrow < 0.05) return;
    this.lastArrow = t;
    const o = this.out(vol, pan);
    if (!o) return;
    const f = this.burst(o, t, 0.35, 'bandpass', 2600, 4, 0.5, 0.05);
    f.frequency.exponentialRampToValueAtTime(900, t + 0.35);
  }

  hurt() {
    const o = this.out(0.5);
    if (!o) return;
    const t = this.ctx!.currentTime;
    this.tone(o, t, 'sawtooth', 160, 80, 0.25, 0.4);
    this.burst(o, t, 0.2, 'lowpass', 500, 0.5, 0.6);
  }

  click() {
    const o = this.out(0.25);
    if (!o) return;
    this.tone(o, this.ctx!.currentTime, 'square', 900, 700, 0.03, 0.5);
  }

  reload(dur: number) {
    const o = this.out(0.3);
    if (!o) return;
    const t = this.ctx!.currentTime;
    this.tone(o, t + 0.05, 'square', 700, 500, 0.04, 0.5);
    this.burst(o, t + dur * 0.45, 0.08, 'bandpass', 1800, 2, 0.6);
    this.tone(o, t + dur * 0.9, 'square', 1100, 800, 0.05, 0.6);
  }

  throwWhoosh() {
    const o = this.out(0.3);
    if (!o) return;
    const t = this.ctx!.currentTime;
    const f = this.burst(o, t, 0.3, 'bandpass', 600, 2, 0.6, 0.05);
    f.frequency.exponentialRampToValueAtTime(1800, t + 0.3);
  }

  coin() {
    const o = this.out(0.25);
    if (!o) return;
    const t = this.ctx!.currentTime;
    this.tone(o, t, 'sine', 1200, 1250, 0.1, 0.5);
    this.tone(o, t + 0.08, 'sine', 1600, 1650, 0.18, 0.5);
  }

  horn() {
    const o = this.out(0.55);
    if (!o) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 800;
    lp.connect(o);
    for (const f of [98, 147, 196]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * 0.97, t);
      osc.frequency.linearRampToValueAtTime(f, t + 0.3);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.35, t + 0.35);
      g.gain.setValueAtTime(0.35, t + 1.8);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
      osc.connect(g).connect(lp);
      osc.start(t);
      osc.stop(t + 2.7);
    }
  }

  fanfare() {
    const o = this.out(0.35);
    if (!o) return;
    const t = this.ctx!.currentTime;
    [523, 659, 784, 1047].forEach((f, i) => this.tone(o, t + i * 0.14, 'triangle', f, f, 0.5, 0.5, 0.01));
  }

  setCrowd(level: number) {
    if (!this.ctx || !this.crowdGain) return;
    this.crowdGain.gain.setTargetAtTime(clamp(level, 0, 1) * 0.3, this.ctx.currentTime, 0.6);
  }
}
