import * as THREE from "three";

// Fully synthesized audio – no external assets.

interface NoiseOpts {
  type?: BiquadFilterType;
  freq?: number;
  freqEnd?: number;
  q?: number;
  gain?: number;
  attack?: number;
  decay?: number;
  dest?: AudioNode;
  delay?: number;
}

export type ShotKind = "rifle" | "pistol" | "shotgun" | "sniper" | "enemy" | "smg";

export class AudioEngine {
  ctx: AudioContext | null = null;
  master!: GainNode;
  sfx!: GainNode;
  reverbIn!: GainNode;
  noiseBuf!: AudioBuffer;
  volume = 0.7;
  private windGain?: GainNode;
  private lastWhiz = 0;

  init() {
    if (this.ctx) {
      this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 5;
    this.master.connect(comp);
    comp.connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.connect(this.master);

    // noise buffer
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // reverb (generated impulse response)
    const irLen = Math.floor(ctx.sampleRate * 1.8);
    const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      for (let i = 0; i < irLen; i++) {
        const t = i / irLen;
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * (t < 0.01 ? t * 100 : 1);
      }
    }
    const conv = ctx.createConvolver();
    conv.buffer = ir;
    this.reverbIn = ctx.createGain();
    this.reverbIn.gain.value = 0.5;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 3500;
    this.reverbIn.connect(lp);
    lp.connect(conv);
    const rg = ctx.createGain();
    rg.gain.value = 0.55;
    conv.connect(rg);
    rg.connect(this.master);

    this.startWind();
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  private startWind() {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 380;
    bp.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.05;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.12;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.03;
    lfo.connect(lfoG);
    lfoG.connect(this.windGain.gain);
    lfo.start();
    src.connect(bp);
    bp.connect(this.windGain);
    this.windGain.connect(this.master);
    src.start();
  }

  setListener(pos: THREE.Vector3, yaw: number) {
    if (!this.ctx) return;
    const l = this.ctx.listener as any;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    if (l.positionX) {
      const t = this.ctx.currentTime;
      l.positionX.setValueAtTime(pos.x, t);
      l.positionY.setValueAtTime(pos.y, t);
      l.positionZ.setValueAtTime(pos.z, t);
      l.forwardX.setValueAtTime(fx, t);
      l.forwardY.setValueAtTime(0, t);
      l.forwardZ.setValueAtTime(fz, t);
      l.upX.setValueAtTime(0, t);
      l.upY.setValueAtTime(1, t);
      l.upZ.setValueAtTime(0, t);
    } else if (l.setPosition) {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(fx, 0, fz, 0, 1, 0);
    }
  }

  private out(pos?: THREE.Vector3, ref = 8): AudioNode {
    const ctx = this.ctx!;
    if (!pos) return this.sfx;
    const p = ctx.createPanner();
    p.panningModel = "HRTF";
    p.distanceModel = "inverse";
    p.refDistance = ref;
    p.rolloffFactor = 1.3;
    p.maxDistance = 400;
    if ((p as any).positionX) {
      p.positionX.value = pos.x;
      p.positionY.value = pos.y;
      p.positionZ.value = pos.z;
    } else (p as any).setPosition(pos.x, pos.y, pos.z);
    p.connect(this.sfx);
    return p;
  }

  private noise(dur: number, o: NoiseOpts = {}) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + (o.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = o.type ?? "lowpass";
    f.frequency.setValueAtTime(o.freq ?? 2000, t);
    if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqEnd), t + dur);
    f.Q.value = o.q ?? 0.7;
    const g = ctx.createGain();
    const peak = o.gain ?? 1;
    const atk = o.attack ?? 0.002;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (o.decay ?? dur));
    src.connect(f);
    f.connect(g);
    g.connect(o.dest ?? this.sfx);
    src.start(t, Math.random() * 1.5, dur + 0.05);
    src.stop(t + dur + 0.05);
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, gain: number, dest?: AudioNode, delay = 0) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest ?? this.sfx);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private send(node: AudioNode, amount: number) {
    const g = this.ctx!.createGain();
    g.gain.value = amount;
    node.connect(g);
    g.connect(this.reverbIn);
  }

  shot(kind: ShotKind, pos?: THREE.Vector3) {
    if (!this.ctx) return;
    const out = this.out(pos, kind === "enemy" ? 10 : 6);
    const wet = this.ctx.createGain();
    wet.gain.value = 1;
    wet.connect(out);
    this.send(wet, 0.55);
    const m = kind === "enemy" ? 0.7 : 1;
    switch (kind) {
      case "rifle":
      case "enemy":
        this.noise(0.12, { type: "highpass", freq: 1500, gain: 0.9 * m, decay: 0.09, dest: wet });
        this.noise(0.3, { type: "lowpass", freq: 1400, freqEnd: 250, gain: 1 * m, decay: 0.28, dest: wet });
        this.tone("sine", 140, 40, 0.18, 0.9 * m, wet);
        break;
      case "smg":
        this.noise(0.1, { type: "highpass", freq: 1800, gain: 0.7 * m, decay: 0.07, dest: wet });
        this.noise(0.2, { type: "lowpass", freq: 2200, freqEnd: 400, gain: 0.7 * m, decay: 0.18, dest: wet });
        this.tone("sine", 170, 60, 0.12, 0.6 * m, wet);
        break;
      case "pistol":
        this.noise(0.1, { type: "highpass", freq: 1800, gain: 0.8, decay: 0.07, dest: wet });
        this.noise(0.22, { type: "bandpass", freq: 1800, freqEnd: 500, q: 0.6, gain: 0.8, decay: 0.2, dest: wet });
        this.tone("sine", 200, 70, 0.12, 0.7, wet);
        break;
      case "shotgun":
        this.noise(0.14, { type: "highpass", freq: 900, gain: 1, decay: 0.1, dest: wet });
        this.noise(0.55, { type: "lowpass", freq: 1000, freqEnd: 120, gain: 1.3, decay: 0.5, dest: wet });
        this.tone("sine", 90, 28, 0.35, 1.2, wet);
        break;
      case "sniper":
        this.noise(0.18, { type: "highpass", freq: 1000, gain: 1, decay: 0.12, dest: wet });
        this.noise(0.8, { type: "lowpass", freq: 900, freqEnd: 90, gain: 1.4, decay: 0.75, dest: wet });
        this.tone("sine", 80, 22, 0.5, 1.3, wet);
        break;
    }
  }

  click(kind: "empty" | "mag-out" | "mag-in" | "bolt" | "pump" | "shell" | "switch") {
    if (!this.ctx) return;
    switch (kind) {
      case "empty":
        this.noise(0.03, { type: "highpass", freq: 3000, gain: 0.5, decay: 0.03 });
        this.tone("square", 1200, 800, 0.03, 0.08);
        break;
      case "mag-out":
        this.noise(0.05, { type: "bandpass", freq: 2200, q: 2, gain: 0.5, decay: 0.05 });
        this.tone("square", 600, 300, 0.05, 0.08);
        this.noise(0.08, { type: "lowpass", freq: 600, gain: 0.5, decay: 0.08, delay: 0.12 });
        break;
      case "mag-in":
        this.noise(0.05, { type: "lowpass", freq: 900, gain: 0.8, decay: 0.05 });
        this.noise(0.04, { type: "bandpass", freq: 2800, q: 3, gain: 0.7, decay: 0.04, delay: 0.05 });
        this.tone("square", 900, 500, 0.04, 0.1, undefined, 0.05);
        break;
      case "bolt":
        this.noise(0.05, { type: "bandpass", freq: 1800, q: 3, gain: 0.8, decay: 0.05 });
        this.noise(0.06, { type: "bandpass", freq: 2600, q: 3, gain: 0.8, decay: 0.06, delay: 0.14 });
        this.tone("square", 500, 250, 0.05, 0.1, undefined, 0.14);
        break;
      case "pump":
        this.noise(0.07, { type: "bandpass", freq: 900, q: 1.5, gain: 0.9, decay: 0.07 });
        this.noise(0.08, { type: "bandpass", freq: 1500, q: 2, gain: 0.9, decay: 0.08, delay: 0.16 });
        break;
      case "shell":
        this.noise(0.05, { type: "bandpass", freq: 1600, q: 2.5, gain: 0.6, decay: 0.05 });
        this.tone("triangle", 700, 400, 0.05, 0.1);
        break;
      case "switch":
        this.noise(0.06, { type: "bandpass", freq: 1200, q: 1.5, gain: 0.5, decay: 0.06 });
        break;
    }
  }

  casing(pos: THREE.Vector3) {
    if (!this.ctx) return;
    const o = this.out(pos, 2);
    this.tone("triangle", 4200 + Math.random() * 800, 3000, 0.06, 0.05, o, Math.random() * 0.03);
  }

  step(running: boolean) {
    if (!this.ctx) return;
    const f = 350 + Math.random() * 250;
    this.noise(0.09, { type: "lowpass", freq: f, gain: running ? 0.38 : 0.25, decay: 0.09 });
    this.noise(0.05, { type: "highpass", freq: 2500, gain: running ? 0.14 : 0.07, decay: 0.05 });
  }

  land() {
    if (!this.ctx) return;
    this.noise(0.14, { type: "lowpass", freq: 300, gain: 0.7, decay: 0.14 });
  }

  hitMarker(head: boolean, kill: boolean) {
    if (!this.ctx) return;
    if (kill) {
      this.tone("triangle", 1500, 900, 0.14, 0.18);
      this.tone("triangle", 2200, 1400, 0.1, 0.12);
    } else if (head) {
      this.tone("sine", 2800, 2400, 0.07, 0.22);
    } else {
      this.tone("sine", 1800, 1500, 0.05, 0.16);
    }
  }

  impact(kind: "dirt" | "concrete" | "metal" | "flesh" | "wood", pos: THREE.Vector3) {
    if (!this.ctx) return;
    const o = this.out(pos, 4);
    switch (kind) {
      case "metal":
        this.noise(0.12, { type: "bandpass", freq: 3200, q: 4, gain: 0.5, decay: 0.12, dest: o });
        this.tone("triangle", 2400 + Math.random() * 800, 1600, 0.12, 0.08, o);
        break;
      case "concrete":
        this.noise(0.08, { type: "highpass", freq: 2000, gain: 0.5, decay: 0.07, dest: o });
        break;
      case "wood":
        this.noise(0.1, { type: "bandpass", freq: 800, q: 1, gain: 0.6, decay: 0.09, dest: o });
        break;
      case "flesh":
        this.noise(0.1, { type: "lowpass", freq: 600, gain: 0.7, decay: 0.1, dest: o });
        break;
      default:
        this.noise(0.1, { type: "lowpass", freq: 1200, gain: 0.5, decay: 0.1, dest: o });
    }
  }

  whiz(pos: THREE.Vector3) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastWhiz < 0.08) return;
    this.lastWhiz = now;
    const o = this.out(pos, 3);
    this.noise(0.18, { type: "bandpass", freq: 3500, freqEnd: 1200, q: 3, gain: 0.45, attack: 0.04, decay: 0.18, dest: o });
  }

  hurt() {
    if (!this.ctx) return;
    this.noise(0.12, { type: "lowpass", freq: 500, gain: 0.9, decay: 0.12 });
    this.tone("sawtooth", 140, 90, 0.18, 0.12);
  }

  heartbeat() {
    if (!this.ctx) return;
    this.tone("sine", 70, 40, 0.14, 0.6);
    this.tone("sine", 65, 38, 0.14, 0.45, undefined, 0.17);
  }

  enemyDie(pos: THREE.Vector3) {
    if (!this.ctx) return;
    const o = this.out(pos, 5);
    this.tone("sawtooth", 180 + Math.random() * 40, 70, 0.35, 0.14, o);
    this.noise(0.3, { type: "lowpass", freq: 700, freqEnd: 200, gain: 0.35, decay: 0.3, dest: o });
  }

  enemyHurt(pos: THREE.Vector3) {
    if (!this.ctx) return;
    const o = this.out(pos, 5);
    this.tone("sawtooth", 220 + Math.random() * 60, 120, 0.14, 0.08, o);
  }

  explosion(pos: THREE.Vector3) {
    if (!this.ctx) return;
    const o = this.out(pos, 14);
    const wet = this.ctx.createGain();
    wet.connect(o);
    this.send(wet, 0.9);
    this.noise(1.6, { type: "lowpass", freq: 1800, freqEnd: 60, gain: 2, decay: 1.5, dest: wet });
    this.noise(0.3, { type: "highpass", freq: 1200, gain: 1, decay: 0.25, dest: wet });
    this.tone("sine", 80, 20, 1.0, 1.8, wet);
  }

  pickup() {
    if (!this.ctx) return;
    this.tone("sine", 660, 880, 0.1, 0.15);
    this.tone("sine", 990, 1320, 0.14, 0.12, undefined, 0.08);
  }

  beep(high = false) {
    if (!this.ctx) return;
    this.tone("sine", high ? 1100 : 700, high ? 1100 : 700, 0.12, 0.12);
  }

  waveStart() {
    if (!this.ctx) return;
    this.tone("sawtooth", 110, 110, 0.5, 0.08);
    this.tone("sawtooth", 165, 165, 0.5, 0.06);
    this.noise(0.6, { type: "lowpass", freq: 300, gain: 0.4, attack: 0.2, decay: 0.6 });
  }

  grenadePin() {
    if (!this.ctx) return;
    this.noise(0.04, { type: "bandpass", freq: 3000, q: 4, gain: 0.5, decay: 0.04 });
    this.tone("triangle", 1800, 1200, 0.08, 0.1, undefined, 0.05);
  }

  grenadeBounce(pos: THREE.Vector3) {
    if (!this.ctx) return;
    const o = this.out(pos, 3);
    this.tone("triangle", 900, 500, 0.06, 0.15, o);
    this.noise(0.05, { type: "bandpass", freq: 1500, q: 2, gain: 0.3, decay: 0.05, dest: o });
  }
}
