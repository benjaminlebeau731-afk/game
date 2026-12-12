import * as THREE from "three";

interface NoiseOpts {
  type?: BiquadFilterType;
  freq?: number;
  freqEnd?: number;
  q?: number;
  gain?: number;
  decay?: number;
  attack?: number;
  delay?: number;
  dest?: AudioNode;
}

export type GunSound = "rifle" | "pistol" | "shotgun" | "sniper" | "smg" | "enemy";

export class AudioEngine {
  ctx: AudioContext | null = null;
  master!: GainNode;
  sfx!: GainNode;
  reverbIn!: GainNode;
  noiseBuf!: AudioBuffer;
  volume = 0.7;
  lPos = new THREE.Vector3();
  lYaw = 0;
  ambient: GainNode | null = null;
  sfxVol = 1;
  musicVol = 0.6;
  ambVol = 0.8;
  musicGain: GainNode | null = null;
  private nodes: AudioScheduledSourceNode[] = [];

  init() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.sfx = ctx.createGain();
    this.sfx.connect(comp);
    comp.connect(this.master);
    this.master.connect(ctx.destination);
    // noise buffer
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // reverb
    const conv = ctx.createConvolver();
    const irLen = ctx.sampleRate * 1.8;
    const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const ch = ir.getChannelData(c);
      for (let i = 0; i < irLen; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 3.2);
    }
    conv.buffer = ir;
    this.reverbIn = ctx.createGain();
    this.reverbIn.gain.value = 1;
    const rg = ctx.createGain();
    rg.gain.value = 0.28;
    this.reverbIn.connect(conv);
    conv.connect(rg);
    rg.connect(this.sfx);
    this.startAmbient();
    this.startMusic();
    this.setVolumes(this.volume, this.sfxVol, this.musicVol, this.ambVol);
  }

  /** slow evolving synthesized pad used behind the menus */
  private startMusic() {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 520;
    lp.Q.value = 2;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.06;
    const lg = ctx.createGain();
    lg.gain.value = 260;
    lfo.connect(lg);
    lg.connect(lp.frequency);
    lfo.start();
    this.nodes.push(lfo);
    const notes = [55, 110, 164.81, 220, 261.63, 329.63];
    notes.forEach((f, i) => {
      for (const det of [-6, 6]) {
        const o = ctx.createOscillator();
        o.type = i < 2 ? "sawtooth" : "triangle";
        o.frequency.value = f;
        o.detune.value = det;
        const og = ctx.createGain();
        og.gain.value = i < 2 ? 0.05 : 0.025;
        o.connect(og);
        og.connect(lp);
        o.start();
        this.nodes.push(o);
      }
    });
    lp.connect(g);
    g.connect(this.master);
    this.musicGain = g;
  }

  setVolumes(master: number, sfx: number, music: number, amb: number) {
    this.volume = master;
    this.sfxVol = sfx;
    this.musicVol = music;
    this.ambVol = amb;
    if (!this.ctx) return;
    this.master.gain.value = master;
    this.sfx.gain.value = sfx;
    if (this.musicGain) this.musicGain.gain.value = music * 0.35;
    if (this.ambient) this.ambient.gain.value = 0.05 * amb * 1.25;
  }

  dispose() {
    for (const n of this.nodes) {
      try {
        n.stop();
      } catch {
        /* already stopped */
      }
    }
    this.nodes = [];
    const c = this.ctx;
    this.ctx = null;
    if (c && c.state !== "closed") void c.close();
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  setListener(p: THREE.Vector3, yaw: number) {
    this.lPos.copy(p);
    this.lYaw = yaw;
  }

  private startAmbient() {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 420;
    f.Q.value = 0.6;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lg = ctx.createGain();
    lg.gain.value = 180;
    lfo.connect(lg);
    lg.connect(f.frequency);
    lfo.start();
    const g = ctx.createGain();
    g.gain.value = 0.05;
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start();
    this.ambient = g;
  }

  setAmbient(level: number) {
    if (this.ambient) this.ambient.gain.value = level;
  }

  /** spatialised output node */
  out(pos?: THREE.Vector3, ref = 8): AudioNode {
    const ctx = this.ctx!;
    if (!pos) return this.sfx;
    const dx = pos.x - this.lPos.x,
      dz = pos.z - this.lPos.z,
      dy = pos.y - this.lPos.y;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const rx = Math.cos(this.lYaw),
      rz = -Math.sin(this.lYaw);
    const pan = dist > 0.01 ? THREE.MathUtils.clamp((dx * rx + dz * rz) / Math.max(dist, 3), -1, 1) : 0;
    const g = ctx.createGain();
    g.gain.value = Math.min(1.4, ref / (ref + dist * 0.9)) * Math.max(0.15, 1 - dist / 220);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = Math.max(900, 16000 / (1 + dist * 0.06));
    const p = ctx.createStereoPanner();
    p.pan.value = pan * 0.9;
    g.connect(lp);
    lp.connect(p);
    p.connect(this.sfx);
    return g;
  }

  noise(dur: number, o: NoiseOpts = {}) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = o.type ?? "lowpass";
    f.frequency.setValueAtTime(o.freq ?? 1000, t0);
    if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqEnd), t0 + dur);
    f.Q.value = o.q ?? 0.8;
    const g = ctx.createGain();
    const peak = o.gain ?? 0.5;
    const atk = o.attack ?? 0.002;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + atk + (o.decay ?? dur));
    src.connect(f);
    f.connect(g);
    g.connect(o.dest ?? this.sfx);
    if (o.dest !== this.sfx && o.dest) {
      /* spatial: also feed reverb lightly */
    }
    src.start(t0, Math.random());
    src.stop(t0 + dur + 0.05);
  }

  tone(type: OscillatorType, f0: number, f1: number, dur: number, gain: number, dest?: AudioNode, delay = 0) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(dest ?? this.sfx);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  gun(kind: GunSound, pos?: THREE.Vector3) {
    if (!this.ctx) return;
    const d = this.out(pos, pos ? 10 : 6);
    const v = pos ? 0.7 : 1;
    if (pos) {
      const s = this.ctx.createGain();
      s.gain.value = 0.3;
      s.connect(this.reverbIn);
    } else {
      const s = this.ctx.createGain();
      s.gain.value = 0.5;
      s.connect(this.reverbIn);
      this.noise(0.25, { type: "lowpass", freq: 900, gain: 0.5, decay: 0.22, dest: s });
    }
    switch (kind) {
      case "rifle":
      case "enemy":
        this.noise(0.12, { type: "bandpass", freq: 1500, q: 0.7, gain: 0.9 * v, decay: 0.09, dest: d });
        this.noise(0.3, { type: "lowpass", freq: 1400, freqEnd: 250, gain: 1 * v, decay: 0.28, dest: d });
        this.tone("sine", 140, 40, 0.18, 0.9 * v, d);
        break;
      case "smg":
        this.noise(0.1, { type: "bandpass", freq: 1800, q: 0.7, gain: 0.7 * v, decay: 0.07, dest: d });
        this.noise(0.2, { type: "lowpass", freq: 2200, freqEnd: 400, gain: 0.7 * v, decay: 0.18, dest: d });
        this.tone("sine", 170, 60, 0.12, 0.6 * v, d);
        break;
      case "pistol":
        this.noise(0.1, { type: "bandpass", freq: 1800, q: 0.7, gain: 0.8, decay: 0.07, dest: d });
        this.noise(0.22, { type: "lowpass", freq: 1800, freqEnd: 500, q: 0.6, gain: 0.8, decay: 0.2, dest: d });
        this.tone("sine", 200, 70, 0.12, 0.7, d);
        break;
      case "shotgun":
        this.noise(0.14, { type: "bandpass", freq: 900, q: 0.6, gain: 1, decay: 0.1, dest: d });
        this.noise(0.55, { type: "lowpass", freq: 1000, freqEnd: 120, gain: 1.3, decay: 0.5, dest: d });
        this.tone("sine", 90, 28, 0.35, 1.2, d);
        break;
      case "sniper":
        this.noise(0.18, { type: "bandpass", freq: 1000, q: 0.6, gain: 1, decay: 0.12, dest: d });
        this.noise(0.8, { type: "lowpass", freq: 900, freqEnd: 90, gain: 1.4, decay: 0.75, dest: d });
        this.tone("sine", 80, 22, 0.5, 1.3, d);
        break;
    }
  }

  click(kind: "empty" | "switch" | "magout" | "magin" | "bolt" | "pump" | "pin") {
    if (!this.ctx) return;
    switch (kind) {
      case "empty":
        this.noise(0.03, { type: "highpass", freq: 3000, gain: 0.5, decay: 0.03 });
        this.tone("square", 1200, 800, 0.03, 0.08);
        break;
      case "switch":
        this.noise(0.05, { type: "bandpass", freq: 2200, q: 2, gain: 0.5, decay: 0.05 });
        this.tone("square", 600, 300, 0.05, 0.08);
        this.noise(0.08, { type: "lowpass", freq: 600, gain: 0.5, decay: 0.08, delay: 0.12 });
        break;
      case "magout":
        this.noise(0.06, { type: "lowpass", freq: 900, gain: 0.8, decay: 0.05 });
        this.noise(0.04, { type: "bandpass", freq: 2800, q: 3, gain: 0.7, decay: 0.04, delay: 0.05 });
        this.tone("square", 900, 500, 0.04, 0.1, undefined, 0.05);
        break;
      case "magin":
        this.noise(0.06, { type: "bandpass", freq: 1800, q: 3, gain: 0.8, decay: 0.05 });
        this.noise(0.06, { type: "bandpass", freq: 2600, q: 3, gain: 0.8, decay: 0.06, delay: 0.14 });
        this.tone("square", 500, 250, 0.05, 0.1, undefined, 0.14);
        break;
      case "bolt":
        this.noise(0.07, { type: "bandpass", freq: 900, q: 1.5, gain: 0.9, decay: 0.07 });
        this.noise(0.08, { type: "bandpass", freq: 1500, q: 2, gain: 0.9, decay: 0.08, delay: 0.16 });
        break;
      case "pump":
        this.noise(0.08, { type: "bandpass", freq: 700, q: 1.5, gain: 0.9, decay: 0.08 });
        this.noise(0.08, { type: "bandpass", freq: 1200, q: 2, gain: 0.9, decay: 0.08, delay: 0.18 });
        break;
      case "pin":
        this.noise(0.04, { type: "bandpass", freq: 3000, q: 4, gain: 0.5, decay: 0.04 });
        this.tone("sine", 1800, 1200, 0.08, 0.1, undefined, 0.05);
        break;
    }
  }

  casing(pos?: THREE.Vector3) {
    if (!this.ctx) return;
    const o = this.out(pos, 2);
    this.tone("triangle", 3200 + Math.random() * 1200, 2400, 0.08, 0.1, o);
    this.noise(0.05, { type: "highpass", freq: 2500, gain: 0.1, decay: 0.05, dest: o });
  }

  land() {
    if (this.ctx) this.noise(0.14, { type: "lowpass", freq: 300, gain: 0.7, decay: 0.14 });
  }

  step(sprint: boolean) {
    if (!this.ctx) return;
    this.noise(0.09, { type: "lowpass", freq: sprint ? 650 : 480, gain: sprint ? 0.3 : 0.18, decay: 0.08 });
  }

  hitMarker(head: boolean, kill: boolean) {
    if (!this.ctx) return;
    if (kill) {
      this.tone("sine", 1500, 900, 0.14, 0.18);
      this.tone("sine", 2200, 1400, 0.1, 0.12);
    } else if (head) this.tone("sine", 2800, 2400, 0.07, 0.22);
    else this.tone("sine", 1800, 1500, 0.05, 0.16);
  }

  impact(kind: "metal" | "concrete" | "sand" | "wood" | "flesh", pos?: THREE.Vector3) {
    if (!this.ctx) return;
    const d = this.out(pos, 4);
    switch (kind) {
      case "metal":
        this.noise(0.12, { type: "bandpass", freq: 3200, q: 4, gain: 0.5, decay: 0.12, dest: d });
        this.tone("triangle", 2400 + Math.random() * 800, 1600, 0.12, 0.08, d);
        break;
      case "concrete":
        this.noise(0.08, { type: "highpass", freq: 2000, gain: 0.5, decay: 0.07, dest: d });
        break;
      case "wood":
        this.noise(0.1, { type: "bandpass", freq: 800, q: 1, gain: 0.6, decay: 0.09, dest: d });
        break;
      case "sand":
        this.noise(0.12, { type: "lowpass", freq: 600, gain: 0.7, decay: 0.1, dest: d });
        break;
      case "flesh":
        this.noise(0.1, { type: "lowpass", freq: 500, gain: 0.9, decay: 0.12, dest: d });
        this.tone("sine", 140, 90, 0.18, 0.12, d);
        break;
    }
  }

  whiz(pos: THREE.Vector3) {
    if (!this.ctx) return;
    const d = this.out(pos, 6);
    this.noise(0.18, { type: "bandpass", freq: 3500, freqEnd: 1200, q: 2, gain: 0.4, decay: 0.16, dest: d });
  }

  heartbeat() {
    if (!this.ctx) return;
    this.tone("sine", 70, 40, 0.14, 0.6);
    this.tone("sine", 65, 38, 0.14, 0.45, undefined, 0.17);
  }

  hurt() {
    if (!this.ctx) return;
    this.noise(0.2, { type: "lowpass", freq: 700, gain: 0.8, decay: 0.18 });
    this.tone("sawtooth", 110, 60, 0.18, 0.15);
  }

  enemyDie(pos: THREE.Vector3) {
    if (!this.ctx) return;
    const d = this.out(pos, 5);
    this.tone("sawtooth", 180 + Math.random() * 40, 70, 0.35, 0.14, d);
    this.noise(0.3, { type: "lowpass", freq: 700, freqEnd: 200, gain: 0.35, decay: 0.3, dest: d });
  }

  enemyHurt(pos: THREE.Vector3) {
    if (!this.ctx) return;
    const d = this.out(pos, 5);
    this.tone("sawtooth", 260 + Math.random() * 60, 160, 0.14, 0.08, d);
  }

  explosion(pos: THREE.Vector3) {
    if (!this.ctx) return;
    const d = this.out(pos, 18);
    this.noise(1.5, { type: "lowpass", freq: 1800, freqEnd: 60, gain: 2, decay: 1.5, dest: d });
    this.noise(0.3, { type: "bandpass", freq: 1200, gain: 1, decay: 0.25, dest: d });
    this.tone("sine", 80, 20, 1, 1.8, d);
    const r = this.ctx.createGain();
    r.gain.value = 0.7;
    r.connect(this.reverbIn);
    this.noise(1, { type: "lowpass", freq: 700, freqEnd: 100, gain: 1.2, decay: 1, dest: r });
  }

  pickup() {
    if (!this.ctx) return;
    this.tone("sine", 660, 880, 0.1, 0.15);
    this.tone("sine", 990, 1320, 0.14, 0.12, undefined, 0.08);
  }

  beep(high = false) {
    if (this.ctx) this.tone("square", high ? 1100 : 700, high ? 1100 : 700, 0.12, 0.1);
  }

  buy() {
    if (!this.ctx) return;
    this.tone("triangle", 520, 520, 0.08, 0.15);
    this.tone("triangle", 780, 780, 0.12, 0.15, undefined, 0.07);
  }

  deny() {
    if (this.ctx) this.tone("sawtooth", 160, 120, 0.2, 0.15);
  }

  waveStart() {
    if (!this.ctx) return;
    this.tone("sawtooth", 110, 110, 0.6, 0.09);
    this.tone("sawtooth", 165, 165, 0.6, 0.07);
    this.tone("sine", 55, 55, 0.9, 0.3);
    this.noise(0.7, { type: "lowpass", freq: 300, gain: 0.4, attack: 0.25, decay: 0.6 });
  }

  medal() {
    if (!this.ctx) return;
    this.tone("triangle", 880, 880, 0.1, 0.12);
    this.tone("triangle", 1320, 1320, 0.16, 0.12, undefined, 0.09);
  }

  grenadeBounce(pos: THREE.Vector3) {
    if (!this.ctx) return;
    const d = this.out(pos, 3);
    this.tone("triangle", 900, 500, 0.06, 0.15, d);
    this.noise(0.05, { type: "bandpass", freq: 1500, q: 2, gain: 0.3, decay: 0.05, dest: d });
  }

  beepTick(pos: THREE.Vector3) {
    if (!this.ctx) return;
    this.tone("square", 1800, 1800, 0.04, 0.05, this.out(pos, 4));
  }
}
