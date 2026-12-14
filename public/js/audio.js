// All sound is synthesised in the browser: no external files, no licence problems.
export class Sfx {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.started = false;
    this.noiseBuffer = null;
    this.ambient = null;
    settings.onChange(() => this.applyVolumes());
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.fx = this.ctx.createGain();
    this.fx.connect(this.master);
    this.steps = this.ctx.createGain();
    this.steps.connect(this.master);
    this.amb = this.ctx.createGain();
    this.amb.connect(this.master);

    const len = Math.floor(this.ctx.sampleRate * 2);
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    this.started = true;
  }

  applyVolumes() {
    if (!this.ctx) return;
    const d = this.settings.data;
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(d.master / 100, now, 0.05);
    this.fx.gain.setTargetAtTime(d.sfx / 100, now, 0.05);
    this.steps.gain.setTargetAtTime(d.steps / 100, now, 0.05);
    this.amb.gain.setTargetAtTime(d.ambient / 100, now, 0.05);
  }

  ready() { return this.ctx && this.ctx.state === 'running'; }

  noise(dur, gain, filterFreq, type = 'lowpass', pan = 0, dest = this.fx, freqEnd = null, q = 1) {
    if (!this.ready()) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(filterFreq, t);
    f.Q.value = q;
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    src.connect(f); f.connect(g); g.connect(p); p.connect(dest);
    src.start(t); src.stop(t + dur + 0.02);
  }

  tone(freq, dur, gain, type = 'sine', pan = 0, dest = this.fx, slideTo = null, delay = 0) {
    if (!this.ready()) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    o.connect(g); g.connect(p); p.connect(dest);
    o.start(t); o.stop(t + dur + 0.03);
  }

  spatial(pos, listenerPos) {
    if (!pos || !listenerPos) return { gain: 1, pan: 0 };
    const dx = pos[0] - listenerPos[0], dz = pos[2] - listenerPos[2];
    const dist = Math.hypot(dx, dz);
    const gain = 1 / (1 + dist / 9);
    return { gain, pan: Math.max(-1, Math.min(1, dx / Math.max(2, dist))) * 0.8, dist };
  }

  shot(weaponId, pos, listener) {
    this.init();
    if (!this.ready()) return;
    const s = pos && listener ? this.spatial(pos, listener) : { gain: 1, pan: 0, dist: 0 };
    const g = s.gain;
    if (weaponId === 'sniper') {
      this.noise(0.34, 0.55 * g, 2600, 'lowpass', s.pan, this.fx, 220);
      this.tone(120, 0.28, 0.5 * g, 'sawtooth', s.pan, this.fx, 45);
      if (s.dist < 40) this.noise(0.06, 0.4 * g, 5200, 'highpass', s.pan);
    } else if (weaponId === 'rifle') {
      this.noise(0.15, 0.38 * g, 3400, 'lowpass', s.pan, this.fx, 400);
      this.tone(95, 0.13, 0.32 * g, 'square', s.pan, this.fx, 48);
    } else if (weaponId === 'pistol') {
      this.noise(0.11, 0.3 * g, 3000, 'bandpass', s.pan, this.fx, 900, 0.8);
      this.tone(170, 0.1, 0.26 * g, 'square', s.pan, this.fx, 70);
    } else if (weaponId === 'knife') {
      this.noise(0.16, 0.2, 1800, 'bandpass', s.pan, this.fx, 600, 0.7);
    } else if (weaponId === 'grenade') {
      this.noise(0.1, 0.22, 1200, 'lowpass', s.pan);
    }
  }

  step(pos, listener, sprint = false) {
    if (!this.ready()) return;
    const s = pos && listener ? this.spatial(pos, listener) : { gain: 1, pan: 0 };
    this.noise(0.07, (sprint ? 0.12 : 0.08) * Math.max(0.15, s.gain), 700 + Math.random() * 300, 'lowpass', s.pan, this.steps);
    this.tone(70 + Math.random() * 20, 0.05, 0.05 * Math.max(0.2, s.gain), 'sine', s.pan, this.steps);
  }

  jump() { this.init(); this.noise(0.09, 0.09, 900, 'lowpass', 0, this.steps); }
  land() { this.init(); this.noise(0.12, 0.16, 500, 'lowpass', 0, this.steps); this.tone(60, 0.1, 0.12, 'sine', 0, this.steps, 40); }
  hit(head) {
    this.init();
    this.tone(head ? 1900 : 1050, 0.045, head ? 0.3 : 0.18, 'square');
    if (head) this.tone(2600, 0.09, 0.2, 'sine', 0, this.fx, 1800);
  }
  headKill() {
    this.init();
    this.tone(1500, 0.14, 0.22, 'sine', 0, this.fx, 2600);
    this.noise(0.16, 0.18, 4200, 'highpass');
  }
  kill() { this.init(); this.tone(620, 0.12, 0.16, 'triangle', 0, this.fx, 900); }
  hurt() { this.init(); this.noise(0.2, 0.24, 500, 'lowpass'); this.tone(90, 0.2, 0.22, 'sawtooth', 0, this.fx, 55); }
  death() { this.init(); this.tone(160, 0.7, 0.28, 'sine', 0, this.fx, 50); this.noise(0.4, 0.15, 700, 'lowpass'); }
  reloadStart() { this.init(); this.tone(300, 0.04, 0.12, 'square'); }
  reloadEnd() { this.init(); this.tone(520, 0.05, 0.11, 'square'); this.tone(700, 0.05, 0.09, 'square', 0, this.fx, null, 0.07); }
  empty() { this.init(); this.tone(900, 0.03, 0.09, 'square'); }
  explosion(pos, listener) {
    this.init();
    const s = pos && listener ? this.spatial(pos, listener) : { gain: 1, pan: 0 };
    const g = Math.max(0.25, Math.min(1.4, s.gain));
    this.noise(0.9, 0.6 * g, 1800, 'lowpass', s.pan, this.fx, 90);
    this.tone(70, 0.8, 0.5 * g, 'sine', s.pan, this.fx, 28);
    this.noise(0.25, 0.3 * g, 120, 'lowpass', s.pan);
  }
  bounce(pos, listener) {
    this.init();
    const s = pos && listener ? this.spatial(pos, listener) : { gain: 1, pan: 0 };
    this.tone(360, 0.05, 0.08 * s.gain, 'triangle', s.pan);
  }
  beep(high = false) { this.init(); this.tone(high ? 1250 : 820, 0.09, 0.16, 'square'); }
  plantTick() { this.init(); this.tone(760, 0.05, 0.12, 'square'); }
  roundStart() { this.init(); this.tone(220, 0.28, 0.16, 'triangle'); this.tone(330, 0.5, 0.14, 'triangle', 0, this.fx, null, 0.12); }
  roundWin() { this.init(); [392, 523, 659].forEach((f, i) => this.tone(f, 0.28, 0.15, 'triangle', 0, this.fx, null, i * 0.09)); }
  roundLose() { this.init(); [300, 240, 190].forEach((f, i) => this.tone(f, 0.34, 0.14, 'sine', 0, this.fx, null, i * 0.1)); }
  uiClick() { this.init(); this.tone(680, 0.03, 0.1, 'square'); }
  uiHover() { this.init(); this.tone(1100, 0.02, 0.04, 'sine'); }
  buy() { this.init(); this.tone(880, 0.06, 0.12, 'square'); this.tone(1320, 0.08, 0.1, 'square', 0, this.fx, null, 0.06); }
  cash() { this.init(); this.tone(1250, 0.07, 0.1, 'triangle'); this.tone(1680, 0.1, 0.08, 'triangle', 0, this.fx, null, 0.07); }
  heal() { this.init(); this.tone(600, 0.18, 0.1, 'sine', 0, this.fx, 900); }
  scopeIn() { this.init(); this.noise(0.09, 0.06, 1500, 'highpass'); }
  scopeOut() { this.init(); this.noise(0.07, 0.05, 900, 'highpass'); }
  chair() { this.init(); this.noise(0.12, 0.12, 1200, 'bandpass'); }

  startAmbient() {
    this.init();
    if (!this.ready() || this.ambient) return;
    const t = this.ctx.currentTime;
    const o1 = this.ctx.createOscillator();
    o1.type = 'sine'; o1.frequency.value = 55;
    const o2 = this.ctx.createOscillator();
    o2.type = 'sine'; o2.frequency.value = 82.5;
    const g = this.ctx.createGain();
    g.gain.value = 0.05;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 220;
    const ns = this.ctx.createBufferSource();
    ns.buffer = this.noiseBuffer; ns.loop = true;
    const ng = this.ctx.createGain(); ng.gain.value = 0.035;
    const nf = this.ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 380; nf.Q.value = 0.6;
    o1.connect(g); o2.connect(g); g.connect(lp); lp.connect(this.amb);
    ns.connect(nf); nf.connect(ng); ng.connect(this.amb);
    o1.start(t); o2.start(t); ns.start(t);
    this.ambient = { o1, o2, g, ns, ng };
  }

  stopAmbient() {
    if (!this.ambient) return;
    try {
      this.ambient.o1.stop(); this.ambient.o2.stop(); this.ambient.ns.stop();
    } catch { /* already stopped */ }
    this.ambient = null;
  }

  test() {
    this.init();
    this.shot('rifle');
    setTimeout(() => this.shot('sniper'), 220);
    setTimeout(() => this.hit(true), 500);
    setTimeout(() => this.beep(true), 700);
  }
}
