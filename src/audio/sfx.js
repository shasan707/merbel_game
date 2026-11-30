// Procedural Web Audio sound effects.
import { clamp } from '../core/util.js';

/* =====================================================================
   AUDIO (procedural Web Audio — no files)
   ===================================================================== */
export const sfx = {
  ctx: null, out: null, vol: 0.85, muted: false, roll: null, noise: null,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = (this.ctx = new AC());
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -12; comp.knee.value = 10; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.15;
    this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : this.vol;
    this.out.connect(comp); comp.connect(c.destination);
    const N = c.sampleRate * 2, nb = c.createBuffer(1, N, c.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < N; i++) nd[i] = Math.random() * 2 - 1;
    this.noise = nb;
    const src = c.createBufferSource(); src.buffer = nb; src.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 400; bp.Q.value = 0.9;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1600;
    const g = c.createGain(); g.gain.value = 0;
    src.connect(bp); bp.connect(lp); lp.connect(g); g.connect(this.out); src.start();
    this.roll = { bp, g };
  },
  ok() { return this.ctx && this.ctx.state === 'running'; },
  osc(type, f0, f1, t0, dur, vol, attack = 0.002) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t0);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.out); o.start(t0); o.stop(t0 + dur + 0.05);
  },
  nz(type, freq, q, t0, dur, vol) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(Math.max(vol, 0.0002), t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(this.out); s.start(t0, Math.random() * 1.5); s.stop(t0 + dur + 0.05);
  },
  clink(s) {
    if (!this.ok()) return; const t = this.ctx.currentTime, v = clamp(s / 6, 0.06, 1), b = 2300 + Math.random() * 900;
    [[1, 0.25, 0.5], [2.41, 0.14, 0.32], [3.93, 0.09, 0.22], [5.86, 0.05, 0.14]].forEach(([m, d, a]) => this.osc('sine', b * m, b * m * 0.995, t, d * (0.6 + v * 0.6), a * v));
    this.nz('highpass', 5000, 0.7, t, 0.015, 0.35 * v);
    if (v > 0.4) this.osc('sine', b * 0.5, b * 0.5, t + 0.004, 0.12, 0.08 * v);
  },
  crack(dmg) {   // a dry glass "tick" when a marble cracks
    if (!this.ok()) return; const t = this.ctx.currentTime + 0.03, v = clamp(dmg / 40, 0.2, 1);
    this.nz('bandpass', 3800, 3, t, 0.04, 0.35 * v); this.nz('highpass', 6000, 1, t + 0.02, 0.03, 0.25 * v);
    this.osc('sine', 1800, 1500, t, 0.05, 0.1 * v);
  },
  shatter() {    // loud breaking glass: noise burst + low thud + a shower of high tinkles
    if (!this.ok()) return; const t = this.ctx.currentTime;
    this.nz('highpass', 2200, 0.7, t, 0.5, 0.95); this.nz('bandpass', 5200, 1.5, t, 0.3, 0.6);
    this.osc('sine', 170, 55, t, 0.32, 0.75); this.nz('lowpass', 600, 1, t, 0.12, 0.5);
    for (let k = 0; k < 36; k++) {
      const d = Math.pow(Math.random(), 1.8) * 0.95, f = 2400 + Math.random() * 6500;
      this.osc('sine', f, f * 0.985, t + 0.02 + d, 0.05 + Math.random() * 0.12, 0.05 + Math.random() * 0.12);
      if (Math.random() < 0.5) this.nz('bandpass', f, 4, t + 0.02 + d, 0.03, 0.08);
    }
  },
  thud(s) { if (!this.ok()) return; const t = this.ctx.currentTime, v = clamp(s / 6, 0.05, 1); this.osc('sine', 150, 55, t, 0.18, 0.5 * v); this.nz('lowpass', 700, 0.8, t, 0.09, 0.4 * v); },
  knock(s) { if (!this.ok()) return; const t = this.ctx.currentTime, v = clamp(s / 6, 0.05, 1); this.osc('triangle', 620 + Math.random() * 120, 380, t, 0.07, 0.35 * v); this.nz('bandpass', 1400, 1.2, t, 0.05, 0.35 * v); this.osc('sine', 2600, 2500, t, 0.05, 0.06 * v); },
  flick(p) { if (!this.ok()) return; const t = this.ctx.currentTime; this.nz('highpass', 3000, 0.8, t, 0.02, 0.45); this.osc('sine', 1100, 1600, t, 0.035, 0.12); this.nz('bandpass', 600 + p * 900, 0.7, t, 0.12 + p * 0.1, 0.12 + p * 0.15); },
  plop() {
    if (!this.ok()) return; const t = this.ctx.currentTime;
    this.osc('sine', 240, 85, t, 0.28, 0.55); this.nz('lowpass', 500, 1, t, 0.12, 0.35);
    [0.13, 0.21, 0.27, 0.31].forEach((d, i) => { const b = 1700 + Math.random() * 400; this.osc('sine', b, b, t + d, 0.06, 0.12 / (i + 1)); this.osc('sine', b * 2.4, b * 2.4, t + d, 0.04, 0.06 / (i + 1)); });
  },
  pop() { if (!this.ok()) return; const t = this.ctx.currentTime; this.osc('sine', 320, 720, t, 0.1, 0.3); this.nz('highpass', 2000, 0.7, t, 0.03, 0.15); },
  ui() { if (!this.ok()) return; const t = this.ctx.currentTime; this.osc('triangle', 880, 990, t, 0.06, 0.12); },
  dhol(d = 0) {
    if (!this.ok()) return; const t = this.ctx.currentTime + d;
    this.osc('sine', 120, 52, t, 0.32, 0.8); this.nz('lowpass', 300, 1, t, 0.07, 0.5);
    this.osc('sine', 210, 120, t + 0.17, 0.16, 0.4); this.nz('bandpass', 900, 1.5, t + 0.17, 0.05, 0.2);
  },
  chime(n) {
    if (!this.ok()) return; const t = this.ctx.currentTime, sc = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5], b = n % 3;
    for (let k = 0; k < 3; k++) { const f = sc[(b + k * 2) % sc.length]; this.osc('triangle', f, f, t + 0.06 + k * 0.08, 0.5, 0.16); this.osc('sine', f * 2, f * 2, t + 0.06 + k * 0.08, 0.35, 0.05); }
  },
  sad() { if (!this.ok()) return; const t = this.ctx.currentTime; [523.25, 466.16, 392, 311.13].forEach((f, k) => this.osc('triangle', f, f * 0.98, t + 0.55 + k * 0.16, 0.3, 0.12)); },
  fanfare() {
    if (!this.ok()) return; const t = this.ctx.currentTime;
    [[523.25, 0, 0.18], [659.25, 0.16, 0.18], [783.99, 0.32, 0.18], [1046.5, 0.48, 0.35], [783.99, 0.82, 0.14], [1046.5, 0.96, 0.6]]
      .forEach(([f, d, l]) => { this.osc('square', f, f, t + d, l + 0.1, 0.07); this.osc('triangle', f, f, t + d, l + 0.25, 0.18); });
    [523.25, 659.25, 783.99, 1046.5].forEach((f) => this.osc('triangle', f, f, t + 1.55, 1.6, 0.12, 0.02));
    [0, 0.48, 0.96, 1.55].forEach((d) => this.dhol(d));
  },
  setRoll(level, low) {
    if (!this.ok()) return; const t = this.ctx.currentTime, L = clamp(level, 0, 1);
    this.roll.g.gain.setTargetAtTime(L * 0.3 * (0.7 + Math.random() * 0.6), t, 0.04);
    this.roll.bp.frequency.setTargetAtTime((low ? 180 : 260) + L * 650, t, 0.06);
  },
  setMuted(m) { this.muted = m; if (this.out) this.out.gain.value = m ? 0 : this.vol; },
};
