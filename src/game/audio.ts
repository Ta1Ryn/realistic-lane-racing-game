/** Fully synthesised sound: engine, wind, tyres, passes, impacts. */
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private osc: OscillatorNode[] = [];
  private engine!: GainNode;
  private filter!: BiquadFilterNode;
  private wind!: GainNode;
  private windF!: BiquadFilterNode;
  private skid!: GainNode;
  private noise!: AudioBuffer;
  muted = false;

  /** Must be called from a user gesture. */
  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    try {
      const c = (this.ctx = new AudioContext());
      this.master = c.createGain();
      this.master.gain.value = this.muted ? 0 : 0.7;
      const comp = c.createDynamicsCompressor();
      this.master.connect(comp).connect(c.destination);

      this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

      this.engine = c.createGain();
      this.engine.gain.value = 0;
      this.filter = c.createBiquadFilter();
      this.filter.type = "lowpass";
      this.filter.Q.value = 1.2;
      const shaper = c.createWaveShaper();
      const curve = new Float32Array(257);
      for (let i = 0; i < 257; i++) curve[i] = Math.tanh(((i - 128) / 128) * 2.4);
      shaper.curve = curve;
      this.filter.connect(shaper).connect(this.engine).connect(this.master);
      ([["sawtooth", 0.4], ["square", 0.22], ["sawtooth", 0.28], ["triangle", 0.5]] as [OscillatorType, number][]).forEach(([type, vol]) => {
        const o = c.createOscillator(), g = c.createGain();
        o.type = type; g.gain.value = vol;
        o.connect(g).connect(this.filter); o.start();
        this.osc.push(o);
      });

      const loop = (type: BiquadFilterType, f: number, q: number) => {
        const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
        const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q;
        const g = c.createGain(); g.gain.value = 0;
        s.connect(b).connect(g).connect(this.master); s.start();
        return [g, b] as const;
      };
      [this.wind, this.windF] = loop("bandpass", 600, 0.5);
      [this.skid] = loop("bandpass", 1150, 5);
    } catch { this.ctx = null; }
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.05);
  }

  suspend(on: boolean) { if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume()); }

  update(rpm: number, load: number, v: number, skid: number, on: boolean) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime, f = 34 + rpm * 118;
    [1, 0.5, 2.01, 1.5].forEach((k, i) => this.osc[i].frequency.setTargetAtTime(f * k, t, 0.035));
    this.filter.frequency.setTargetAtTime(260 + rpm * 900 + load * 1100, t, 0.06);
    this.engine.gain.setTargetAtTime(on ? 0.09 + load * 0.08 : 0, t, 0.08);
    this.wind.gain.setTargetAtTime(on ? Math.min(0.3, (v / 80) ** 2 * 0.24) : 0, t, 0.1);
    this.windF.frequency.setTargetAtTime(350 + v * 14, t, 0.1);
    this.skid.gain.setTargetAtTime(on ? skid * 0.14 : 0, t, 0.05);
  }

  private burst(freq: number, to: number, dur: number, vol: number, pan = 0, q = 0.8) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
    s.buffer = this.noise; b.type = "bandpass"; b.Q.value = q; p.pan.value = pan;
    b.frequency.setValueAtTime(freq, t); b.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(b).connect(g).connect(p).connect(this.master);
    s.start(t, Math.random()); s.stop(t + dur);
  }

  private tone(f: number, at: number, dur: number, vol: number, type: OscillatorType = "triangle", pan = 0) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner();
    o.type = type; o.frequency.value = f; p.pan.value = pan;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.setValueAtTime(vol, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(p).connect(this.master); o.start(t); o.stop(t + dur);
  }

  pass(pan: number, close: boolean) {
    this.burst(close ? 1500 : 900, 260, 0.42, close ? 0.7 : 0.35, pan);
    if (close && Math.random() < 0.45) { this.tone(392, 0.12, 0.45, 0.07, "square", pan); this.tone(494, 0.12, 0.45, 0.07, "square", pan); }
  }
  chain(n: number) { this.tone(520 * 2 ** (Math.min(n, 12) / 12), 0, 0.14, 0.1); }
  hit(power: number) { this.burst(420, 70, 0.35 + power * 0.7, 0.8 + power, 0, 0.5); this.burst(3200, 900, 0.25 + power * 0.5, 0.3 + power * 0.4, 0, 1.5); }
  level() { [523, 659, 784].forEach((f, i) => this.tone(f, i * 0.11, 0.3, 0.12)); }
  tick() { this.tone(980, 0, 0.06, 0.08, "square"); }

  dispose() { void this.ctx?.close(); this.ctx = null; }
}
