import type { Profile } from "../profile";

export type MpMode = "coop" | "duel";
export const MAX_PLAYERS = 4;

export type ConnState = "connected" | "reconnecting" | "lost";

export interface PlayerPublic {
  id: number;
  name: string;
  profile: Profile;
  ready: boolean;
  conn: ConnState;
  ping: number;
}

export interface ScoreRow {
  id: number;
  name: string;
  score: number;
  kills: number;
  deaths: number;
  headshots: number;
  dead: boolean;
}

export interface MatchPublic {
  mode: MpMode;
  phase: "countdown" | "playing" | "results";
  countdown: number;
  timeLeft: number;
  scoreLimit: number;
  rows: ScoreRow[];
  wave: number;
  winner: number; // player id, -1 none
  outcome: "" | "victory" | "defeat" | "win" | "lose" | "draw";
  teamKills: number;
}

/** reliable (JSON) message */
export interface Msg {
  t: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [k: string]: any;
}

/* --------------------------------------------------------------- binary */
export const F_CROUCH = 1,
  F_SPRINT = 2,
  F_ADS = 4,
  F_SHOOT = 8,
  F_DEAD = 16,
  F_AIR = 32,
  F_ARMED = 64,
  F_LOBBY = 128;

export interface PState {
  id: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  speed: number;
  flags: number;
  hp: number;
  wep: number;
}

export interface EState {
  id: number;
  type: number; // index into ENEMY_TYPES
  flags: number; // 1 dying 2 alert 4 shooting
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  speed: number;
  hp: number; // 0..255
}

export interface EShot {
  src: number; // enemy id
  x: number;
  y: number;
  z: number;
  hit: boolean;
}

export const ENEMY_TYPES = ["grunt", "runner", "heavy", "boss"] as const;
export const PT_STATE = 1,
  PT_SNAP = 2,
  PT_SHOT = 4;

const TAU = Math.PI * 2;
const q16 = (v: number, s: number) => Math.max(-32768, Math.min(32767, Math.round(v * s)));
const yawQ = (y: number) => Math.round((((y % TAU) + TAU) % TAU) * (65535 / TAU));
const yawD = (q: number) => {
  const y = q * (TAU / 65535);
  return y > Math.PI ? y - TAU : y;
};

export const PSTATE_BYTES = 14;
export function writePState(dv: DataView, o: number, s: PState): number {
  dv.setUint8(o, s.id);
  dv.setInt16(o + 1, q16(s.x, 32), true);
  dv.setInt16(o + 3, q16(s.y, 32), true);
  dv.setInt16(o + 5, q16(s.z, 32), true);
  dv.setUint16(o + 7, yawQ(s.yaw), true);
  dv.setInt8(o + 9, Math.max(-127, Math.min(127, Math.round((s.pitch / 1.6) * 127))));
  dv.setUint8(o + 10, Math.min(255, Math.round(s.speed * 16)));
  dv.setUint8(o + 11, s.flags);
  dv.setUint8(o + 12, Math.max(0, Math.min(255, Math.round(s.hp))));
  dv.setUint8(o + 13, s.wep);
  return o + PSTATE_BYTES;
}
export function readPState(dv: DataView, o: number): PState {
  return {
    id: dv.getUint8(o),
    x: dv.getInt16(o + 1, true) / 32,
    y: dv.getInt16(o + 3, true) / 32,
    z: dv.getInt16(o + 5, true) / 32,
    yaw: yawD(dv.getUint16(o + 7, true)),
    pitch: (dv.getInt8(o + 9) / 127) * 1.6,
    speed: dv.getUint8(o + 10) / 16,
    flags: dv.getUint8(o + 11),
    hp: dv.getUint8(o + 12),
    wep: dv.getUint8(o + 13),
  };
}

export const ESTATE_BYTES = 13;

export function encodeState(seq: number, s: PState): ArrayBuffer {
  const b = new ArrayBuffer(3 + PSTATE_BYTES);
  const dv = new DataView(b);
  dv.setUint8(0, PT_STATE);
  dv.setUint16(1, seq & 0xffff, true);
  writePState(dv, 3, s);
  return b;
}

export interface Snap {
  seq: number;
  time: number;
  players: PState[];
  enemies: EState[];
  keyframe: boolean;
  shots: EShot[];
}

export function encodeSnap(seq: number, time: number, keyframe: boolean, players: PState[], enemies: EState[], shots: EShot[]): ArrayBuffer {
  const n = 3 + 4 + 1 + 1 + players.length * PSTATE_BYTES + 1 + enemies.length * ESTATE_BYTES + 1 + shots.length * 9;
  const b = new ArrayBuffer(n);
  const dv = new DataView(b);
  let o = 0;
  dv.setUint8(o++, PT_SNAP);
  dv.setUint16(o, seq & 0xffff, true);
  o += 2;
  dv.setUint32(o, time >>> 0, true);
  o += 4;
  dv.setUint8(o++, keyframe ? 1 : 0);
  dv.setUint8(o++, players.length);
  for (const p of players) o = writePState(dv, o, p);
  dv.setUint8(o++, enemies.length);
  for (const e of enemies) {
    dv.setUint16(o, e.id, true);
    dv.setUint8(o + 2, e.type);
    dv.setUint8(o + 3, e.flags);
    dv.setInt16(o + 4, q16(e.x, 32), true);
    dv.setInt16(o + 6, q16(e.z, 32), true);
    dv.setUint16(o + 8, yawQ(e.yaw), true);
    dv.setInt8(o + 10, Math.max(-127, Math.min(127, Math.round((e.pitch / 1.6) * 127))));
    dv.setUint8(o + 11, Math.min(255, Math.round(e.speed * 32)));
    dv.setUint8(o + 12, e.hp);
    o += ESTATE_BYTES;
  }
  dv.setUint8(o++, shots.length);
  for (const s of shots) {
    dv.setUint16(o, s.src, true);
    dv.setInt16(o + 2, q16(s.x, 16), true);
    dv.setInt16(o + 4, q16(s.y, 16), true);
    dv.setInt16(o + 6, q16(s.z, 16), true);
    dv.setUint8(o + 8, s.hit ? 1 : 0);
    o += 9;
  }
  return b;
}

export function decodeSnap(dv: DataView): Snap {
  let o = 1;
  const seq = dv.getUint16(o, true);
  o += 2;
  const time = dv.getUint32(o, true);
  o += 4;
  const keyframe = dv.getUint8(o++) === 1;
  const np = dv.getUint8(o++);
  const players: PState[] = [];
  for (let i = 0; i < np; i++) {
    players.push(readPState(dv, o));
    o += PSTATE_BYTES;
  }
  const ne = dv.getUint8(o++);
  const enemies: EState[] = [];
  for (let i = 0; i < ne; i++) {
    enemies.push({
      id: dv.getUint16(o, true),
      type: dv.getUint8(o + 2),
      flags: dv.getUint8(o + 3),
      x: dv.getInt16(o + 4, true) / 32,
      z: dv.getInt16(o + 6, true) / 32,
      yaw: yawD(dv.getUint16(o + 8, true)),
      pitch: (dv.getInt8(o + 10) / 127) * 1.6,
      speed: dv.getUint8(o + 11) / 32,
      hp: dv.getUint8(o + 12),
    });
    o += ESTATE_BYTES;
  }
  const ns = dv.getUint8(o++);
  const shots: EShot[] = [];
  for (let i = 0; i < ns; i++) {
    shots.push({ src: dv.getUint16(o, true), x: dv.getInt16(o + 2, true) / 16, y: dv.getInt16(o + 4, true) / 16, z: dv.getInt16(o + 6, true) / 16, hit: dv.getUint8(o + 8) === 1 });
    o += 9;
  }
  return { seq, time, players, enemies, keyframe, shots };
}

export interface PShot {
  id: number;
  wep: number;
  ox: number;
  oy: number;
  oz: number;
  ex: number;
  ey: number;
  ez: number;
}
export function encodeShot(s: PShot): ArrayBuffer {
  const b = new ArrayBuffer(14);
  const dv = new DataView(b);
  dv.setUint8(0, PT_SHOT);
  dv.setUint8(1, s.id);
  dv.setUint8(2, s.wep);
  dv.setInt16(3, q16(s.ox, 32), true);
  dv.setInt16(5, q16(s.oy, 32), true);
  dv.setInt16(7, q16(s.oz, 32), true);
  dv.setInt16(9, q16(s.ex, 8), true);
  dv.setInt16(11, q16(s.ey, 8), true);
  // ez packed in remaining bytes via extra buffer
  const out = new ArrayBuffer(16);
  new Uint8Array(out).set(new Uint8Array(b));
  new DataView(out).setInt16(13, q16(s.ez, 8), true);
  return out;
}
export function decodeShot(dv: DataView): PShot {
  return {
    id: dv.getUint8(1),
    wep: dv.getUint8(2),
    ox: dv.getInt16(3, true) / 32,
    oy: dv.getInt16(5, true) / 32,
    oz: dv.getInt16(7, true) / 32,
    ex: dv.getInt16(9, true) / 8,
    ey: dv.getInt16(11, true) / 8,
    ez: dv.getInt16(13, true) / 8,
  };
}

/** Buffers timestamped samples and interpolates them with a fixed render delay. */
export class Interp<T extends { x: number; z: number }> {
  buf: { t: number; s: T }[] = [];
  push(s: T, t = performance.now()) {
    const b = this.buf;
    if (b.length && t <= b[b.length - 1].t) t = b[b.length - 1].t + 0.01;
    b.push({ t, s });
    if (b.length > 24) b.shift();
  }
  /** returns [a, b, k] such that value = a + (b-a)*k */
  sample(now: number, delay = 110): [T, T, number] | null {
    const b = this.buf;
    if (!b.length) return null;
    const rt = now - delay;
    if (rt <= b[0].t) return [b[0].s, b[0].s, 0];
    for (let i = b.length - 1; i > 0; i--) {
      if (b[i - 1].t <= rt) {
        const a = b[i - 1],
          c = b[i];
        if (rt >= c.t) return [c.s, c.s, 0];
        return [a.s, c.s, (rt - a.t) / (c.t - a.t)];
      }
    }
    return [b[b.length - 1].s, b[b.length - 1].s, 0];
  }
  last(): T | null {
    return this.buf.length ? this.buf[this.buf.length - 1].s : null;
  }
}

export function lerpAngle(a: number, b: number, k: number) {
  let d = b - a;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return a + d * k;
}
