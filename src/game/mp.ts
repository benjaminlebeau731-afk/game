/**
 * Multiplayer layer: remote players, shared 3D lobby movement, host-authoritative match state,
 * snapshots (interpolated + delta compressed), game events, nameplates.
 */
import * as THREE from "three";
import { buildAvatar, type Avatar } from "./characters";
import { ENEMY_DEFS } from "./enemies";
import { rayCyl, raySphere } from "./geom";
import type { Enemy, Game } from "./Game";
import {
  ENEMY_TYPES,
  F_ADS,
  F_AIR,
  F_ARMED,
  F_CROUCH,
  F_DEAD,
  F_LOBBY,
  F_SHOOT,
  F_SPRINT,
  Interp,
  PT_SHOT,
  PT_SNAP,
  PT_STATE,
  decodeShot,
  decodeSnap,
  encodeShot,
  encodeSnap,
  encodeState,
  lerpAngle,
  readPState,
  type EShot,
  type EState,
  type MatchPublic,
  type Msg,
  type MpMode,
  type PState,
  type ScoreRow,
} from "./net/protocol";
import type { Party } from "./net/party";
import { LOBBY_POS } from "./scenes";
import type { Profile } from "./profile";

const lerp = THREE.MathUtils.lerp;
const DUEL_LIMIT = 10;
const DUEL_TIME = 300;

export interface Remote {
  id: number;
  name: string;
  profile: Profile;
  avatar: Avatar;
  interp: Interp<PState>;
  raw: PState | null;
  pos: THREE.Vector3;
  yaw: number;
  pitch: number;
  speed: number;
  flags: number;
  hp: number;
  wep: number;
  dead: boolean;
  lastRx: number;
  lastPos: THREE.Vector3;
  fallT: number;
  stat: { score: number; kills: number; hs: number; deaths: number };
  charKey: string;
}

/* ------------------------------------------------------------- nameplates */
class Plates {
  root: HTMLDivElement;
  els = new Map<number, { el: HTMLDivElement; name: HTMLSpanElement; chip: HTMLSpanElement; bar: HTMLDivElement; fill: HTMLDivElement; last: string }>();
  constructor(parent: HTMLElement) {
    this.root = document.createElement("div");
    this.root.className = "plates";
    parent.appendChild(this.root);
  }
  get(id: number) {
    let p = this.els.get(id);
    if (!p) {
      const el = document.createElement("div");
      el.className = "plate";
      const top = document.createElement("div");
      top.className = "plate-top";
      const chip = document.createElement("span");
      chip.className = "plate-chip";
      const name = document.createElement("span");
      name.className = "plate-name";
      top.append(chip, name);
      const bar = document.createElement("div");
      bar.className = "plate-bar";
      const fill = document.createElement("div");
      fill.className = "plate-fill";
      bar.appendChild(fill);
      el.append(top, bar);
      this.root.appendChild(el);
      p = { el, name, chip, bar, fill, last: "" };
      this.els.set(id, p);
    }
    return p;
  }
  set(id: number, o: { name: string; chip: string; show: boolean; x: number; y: number; scale: number; alpha: number; hp: number | null; ready: boolean; bad: boolean; ally: boolean }) {
    const p = this.get(id);
    if (!o.show) {
      if (p.el.style.display !== "none") p.el.style.display = "none";
      return;
    }
    p.el.style.display = "flex";
    const key = o.name + "|" + o.chip + "|" + o.ready + "|" + o.bad + "|" + o.ally;
    if (key !== p.last) {
      p.last = key;
      p.name.textContent = o.name;
      p.chip.textContent = o.chip;
      p.chip.style.display = o.chip ? "inline-block" : "none";
      p.el.classList.toggle("ready", o.ready);
      p.el.classList.toggle("bad", o.bad);
      p.el.classList.toggle("enemy", !o.ally);
    }
    p.bar.style.display = o.hp === null ? "none" : "block";
    if (o.hp !== null) p.fill.style.width = `${Math.max(0, Math.min(100, o.hp))}%`;
    p.el.style.transform = `translate(-50%, -100%) translate(${o.x.toFixed(1)}px, ${o.y.toFixed(1)}px) scale(${o.scale.toFixed(3)})`;
    p.el.style.opacity = String(o.alpha);
  }
  remove(id: number) {
    const p = this.els.get(id);
    if (p) {
      p.el.remove();
      this.els.delete(id);
    }
  }
  clear() {
    for (const id of [...this.els.keys()]) this.remove(id);
  }
  dispose() {
    this.root.remove();
  }
}

interface Row extends ScoreRow {
  credits: number;
}

export class MP {
  g: Game;
  party: Party;
  remotes = new Map<number, Remote>();
  plates: Plates;
  // lobby local player
  lobbyAvatar: Avatar | null = null;
  lobbyPos = new THREE.Vector3();
  lobbyYaw = 0;
  lobbyCamYaw = 0;
  lobbyCamPitch = 0.28;
  lobbyCamDist = 5.2;
  lobbySpeed = 0;
  /** time spent standing still in the lobby (used to turn back toward the camera) */
  lobbyIdleT = 0;
  lobbyVel = new THREE.Vector3();
  lobbyKey = "";
  // net timing
  private seq = 0;
  private sendT = 0;
  private snapSeq = 0;
  private lastSeq = -1;
  private statT = 0;
  private matchT = 0;
  private rosterDirty = true;
  private unsub: () => void;
  // host state
  rows = new Map<number, Row>();
  ms: { phase: MatchPublic["phase"]; countdown: number; timeLeft: number; winner: number; outcome: MatchPublic["outcome"]; endT: number } = { phase: "countdown", countdown: 3, timeLeft: DUEL_TIME, winner: -1, outcome: "", endT: 0 };
  lastSent = new Map<number, EState>();
  enemyShots: EShot[] = [];
  private keyframeT = 0;
  respawnQ: { id: number; t: number }[] = [];
  /** public match state (host-computed, guests receive it) */
  match: MatchPublic | null = null;
  netLeft = 0;
  private lastPlateT = 0;
  private occl = new Map<number, boolean>();
  lastHitBy = -1;
  private plateTmp = new THREE.Vector3();
  private claimSeq = 1;

  constructor(g: Game, party: Party) {
    this.g = g;
    this.party = party;
    this.plates = new Plates(g.container);
    this.unsub = party.subscribe(() => (this.rosterDirty = true));
    party.onFast = (from, b) => this.onFast(from, b);
    party.onMsg = (from, m) => this.onMsg(from, m);
    party.onMemberLeft = (id) => this.onLeft(id);
  }

  get active() {
    return this.party.active && this.party.members.length > 0;
  }
  get isHost() {
    return this.party.role === "host";
  }
  get selfId() {
    return this.party.selfId;
  }
  get mode(): MpMode {
    return this.party.mode;
  }

  dispose() {
    this.unsub();
    this.party.onFast = this.party.onMsg = this.party.onMemberLeft = undefined;
    for (const r of this.remotes.values()) this.dropRemote(r);
    this.remotes.clear();
    this.disposeLobbyAvatar();
    this.plates.dispose();
  }

  /* --------------------------------------------------------------- remotes */
  private charKey(p: Profile) {
    return p.character;
  }

  syncRoster() {
    if (!this.rosterDirty) return;
    this.rosterDirty = false;
    const ids = new Set<number>();
    for (const m of this.party.members) {
      if (m.id === this.selfId) continue;
      ids.add(m.id);
      let r = this.remotes.get(m.id);
      const inMatch = this.g.status !== "lobby" && this.g.status !== "character" && this.g.status !== "menu";
      if (!r) {
        const avatar = buildAvatar(m.profile, inMatch);
        avatar.root.visible = false;
        this.g.scene.add(avatar.root);
        const sp = this.g.lobby.spawn(m.id);
        r = {
          id: m.id,
          name: m.name,
          profile: m.profile,
          avatar,
          interp: new Interp<PState>(),
          raw: null,
          pos: new THREE.Vector3(sp.x, 0, sp.z),
          yaw: sp.yaw,
          pitch: 0,
          speed: 0,
          flags: F_LOBBY,
          hp: 100,
          wep: 0,
          dead: false,
          lastRx: performance.now(),
          lastPos: new THREE.Vector3(sp.x, 0, sp.z),
          fallT: 0,
          stat: { score: 0, kills: 0, hs: 0, deaths: 0 },
          charKey: this.charKey(m.profile),
        };
        // appear immediately next to the host until the first real packet arrives
        r.interp.push({ id: m.id, x: sp.x, y: 0, z: sp.z, yaw: sp.yaw, pitch: 0, speed: 0, flags: F_LOBBY, hp: 100, wep: 0 }, performance.now() - 500);
        this.remotes.set(m.id, r);
        this.rows.set(m.id, this.rows.get(m.id) ?? { id: m.id, name: m.name, score: 0, kills: 0, deaths: 0, headshots: 0, dead: false, credits: 0 });
      } else {
        r.name = m.name;
        if (this.charKey(m.profile) !== r.charKey) {
          // different character model: rebuild
          this.g.scene.remove(r.avatar.root);
          r.avatar.dispose();
          r.avatar = buildAvatar(m.profile, inMatch);
          this.g.scene.add(r.avatar.root);
          r.charKey = this.charKey(m.profile);
        } else if (JSON.stringify(m.profile) !== JSON.stringify(r.profile)) r.avatar.setProfile(m.profile);
        r.profile = m.profile;
      }
    }
    for (const r of [...this.remotes.values()]) if (!ids.has(r.id)) this.dropRemote(r, true);
    const me = this.party.self;
    if (me && this.lobbyAvatar && JSON.stringify(me.profile) !== this.lobbyKey) {
      this.lobbyKey = JSON.stringify(me.profile);
      this.lobbyAvatar.setProfile(me.profile);
    }
    // keep board in sync
    const label = this.party.mode === "duel" ? "1V1 DUEL" : "COOP WAVE SURVIVAL";
    this.g.lobby.drawScreen(label, this.party.members.length);
  }

  private dropRemote(r: Remote, remove = false) {
    this.g.scene.remove(r.avatar.root);
    r.avatar.dispose();
    this.plates.remove(r.id);
    if (remove) this.remotes.delete(r.id);
  }

  private onLeft(id: number) {
    const r = this.remotes.get(id);
    if (r) this.dropRemote(r, true);
    this.rosterDirty = true;
    if (id !== this.selfId) this.g.pushFeed(`${r?.name ?? "A player"} left`, "warn");
  }

  /** (re)configure avatars for lobby or match */
  setArmedAll(armed: boolean) {
    for (const r of this.remotes.values()) r.avatar.setArmed(armed);
  }

  /* ------------------------------------------------------------------ lobby */
  enterLobby() {
    this.rosterDirty = true;
    const me = this.party.self;
    const prof = me?.profile ?? this.party.profile;
    if (!this.lobbyAvatar) {
      this.lobbyAvatar = buildAvatar(prof, false);
      this.g.scene.add(this.lobbyAvatar.root);
      this.lobbyKey = JSON.stringify(prof);
    }
    const sp = this.g.lobby.spawn(this.selfId);
    this.lobbyPos.set(sp.x, 0, sp.z);
    this.lobbyYaw = sp.yaw;
    this.lobbyIdleT = 0;
    this.lobbyCamYaw = 0;
    this.lobbyVel.set(0, 0, 0);
    this.lobbyAvatar.root.visible = true;
    this.setArmedAll(false);
    for (const r of this.remotes.values()) r.dead = false;
  }

  private disposeLobbyAvatar() {
    if (this.lobbyAvatar) {
      this.g.scene.remove(this.lobbyAvatar.root);
      this.lobbyAvatar.dispose();
      this.lobbyAvatar = null;
    }
  }
  exitLobby() {
    if (this.lobbyAvatar) this.lobbyAvatar.root.visible = false;
  }

  lobbyFrame(dt: number) {
    const g = this.g;
    const k = g.keys;
    const av = this.lobbyAvatar;
    if (!av) return;
    const fz = (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) - (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0);
    const rx = (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) - (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0);
    const sprint = k.has("ShiftLeft");
    const sp = (sprint ? 5.2 : 2.9) * (fz || rx ? 1 : 0);
    const cy = this.lobbyCamYaw;
    // movement relative to camera
    let wx = -Math.sin(cy) * fz + Math.cos(cy) * rx,
      wz = -Math.cos(cy) * fz - Math.sin(cy) * rx;
    const l = Math.hypot(wx, wz);
    if (l > 0) {
      wx /= l;
      wz /= l;
    }
    const tx = wx * sp,
      tz = wz * sp;
    const acc = Math.min(1, dt * 10);
    this.lobbyVel.x += (tx - this.lobbyVel.x) * acc;
    this.lobbyVel.z += (tz - this.lobbyVel.z) * acc;
    this.lobbyPos.x += this.lobbyVel.x * dt;
    this.lobbyPos.z += this.lobbyVel.z * dt;
    g.lobby.resolve(this.lobbyPos, 0.4);
    this.lobbySpeed = Math.hypot(this.lobbyVel.x, this.lobbyVel.z);
    if (this.lobbySpeed > 0.3) {
      const want = Math.atan2(-this.lobbyVel.x, -this.lobbyVel.z);
      this.lobbyYaw = lerpAngle(this.lobbyYaw, want, Math.min(1, dt * 12));
      this.lobbyIdleT = 0;
    } else {
      // Standing in the hangar: face the camera instead of showing the player their own back.
      // (the avatar still turns to face the walk direction the moment you move)
      this.lobbyIdleT += dt;
      if (this.lobbyIdleT > 0.45) {
        const faceCam = this.lobbyCamYaw + Math.PI;
        this.lobbyYaw = lerpAngle(this.lobbyYaw, faceCam, Math.min(1, dt * 3.2));
      }
    }
    av.root.position.copy(this.lobbyPos);
    av.root.rotation.y = this.lobbyYaw;
    av.animate(dt, this.lobbySpeed, 0, false);
    // third-person camera
    const cam = g.camera;
    const target = this.tmpTarget.set(this.lobbyPos.x, 1.45, this.lobbyPos.z);
    const dist = this.lobbyCamDist;
    const pitch = this.lobbyCamPitch;
    const wantPos = this.tmpWant.set(target.x + Math.sin(cy) * Math.cos(pitch) * dist, target.y + Math.sin(pitch) * dist, target.z + Math.cos(cy) * Math.cos(pitch) * dist);
    // keep the camera inside the hangar
    const lb = g.lobby.bounds;
    wantPos.x = THREE.MathUtils.clamp(wantPos.x, LOBBY_POS.x + lb.minX + 0.6, LOBBY_POS.x + lb.maxX - 0.6);
    wantPos.z = THREE.MathUtils.clamp(wantPos.z, LOBBY_POS.z + lb.minZ + 0.6, LOBBY_POS.z + lb.maxZ + 6);
    wantPos.y = Math.max(0.5, Math.min(8, wantPos.y));
    cam.position.lerp(wantPos, Math.min(1, dt * 9));
    cam.lookAt(target);
    cam.fov = 58;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    g.audio.setListener(cam.position, cy);
  }
  private tmpTarget = new THREE.Vector3();
  private tmpWant = new THREE.Vector3();

  /* ----------------------------------------------------------------- frame */
  frame(dt: number) {
    if (!this.active) return;
    this.syncRoster();
    const g = this.g;
    const now = performance.now();
    const lobby = g.status === "lobby";
    // sending
    this.sendT += dt;
    if (this.sendT >= 0.05) {
      this.sendT = 0;
      const st = this.localState(lobby);
      if (!this.isHost) this.party.sendFast(0, encodeState(this.seq++, st));
      else this.sendSnapshot(st);
    }
    // remote updates
    for (const r of this.remotes.values()) this.updateRemote(r, dt, now, lobby);
    if (lobby && this.lobbyAvatar) this.lobbyFrame(dt);
    this.updatePlates(now);
    if (g.mode !== "solo" && !lobby) this.matchFrame(dt);
    // stats from guests
    this.statT += dt;
    if (!this.isHost && g.mode !== "solo" && this.statT > 0.8) {
      this.statT = 0;
      this.party.send(0, { t: "stat", score: g.score, kills: g.kills, hs: g.headshots, credits: g.credits, dead: g.p.dead, hp: Math.ceil(g.p.hp) });
    }
  }

  localState(lobby: boolean): PState {
    const g = this.g;
    if (lobby) {
      return { id: this.selfId, x: this.lobbyPos.x, y: 0, z: this.lobbyPos.z, yaw: this.lobbyYaw, pitch: 0, speed: this.lobbySpeed, flags: F_LOBBY, hp: 100, wep: 0 };
    }
    const p = g.p;
    let f = F_ARMED;
    if (p.crouch > 0.5) f |= F_CROUCH;
    if (p.sprinting) f |= F_SPRINT;
    if (g.ads > 0.5) f |= F_ADS;
    if (g.flashT > 0) f |= F_SHOOT;
    if (p.dead) f |= F_DEAD;
    if (!p.onGround) f |= F_AIR;
    return { id: this.selfId, x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw, pitch: p.pitch, speed: p.speed, flags: f, hp: Math.max(0, p.hp), wep: g.cur };
  }

  private updateRemote(r: Remote, dt: number, now: number, lobby: boolean) {
    const s = r.interp.sample(now);
    const av = r.avatar;
    if (s) {
      const [a, b, k] = s;
      r.pos.set(lerp(a.x, b.x, k), lerp(a.y, b.y, k), lerp(a.z, b.z, k));
      r.yaw = lerpAngle(a.yaw, b.yaw, k);
      r.pitch = lerp(a.pitch, b.pitch, k);
      r.speed = lerp(a.speed, b.speed, k);
      r.flags = k > 0.5 ? b.flags : a.flags;
      r.hp = b.hp;
      r.wep = b.wep;
    }
    const wasDead = r.dead;
    r.dead = !lobby && (r.flags & F_DEAD) !== 0;
    if (r.dead && !wasDead) r.fallT = 0;
    if (!r.dead && wasDead) {
      av.body.rotation.x = 0;
      av.body.position.y = 0;
    }
    av.root.visible = lobby ? (r.flags & F_LOBBY) !== 0 || true : this.g.status !== "menu" && this.g.status !== "character";
    if ((this.g.status === "menu" || this.g.status === "character")) av.root.visible = false;
    av.root.position.copy(r.pos);
    av.root.rotation.y = r.yaw;
    av.setArmed(!lobby && (r.flags & F_ARMED) !== 0);
    if (!lobby) av.setGun(r.wep === 1 ? "smg" : "rifle");
    if (r.dead) {
      r.fallT = Math.min(1, r.fallT + dt / 0.6);
      const e = r.fallT * r.fallT * (3 - 2 * r.fallT);
      av.body.rotation.x = e * 1.52;
      av.body.position.y = -e * 0.12;
    } else {
      const moveSpeed = r.speed;
      av.animate(dt, moveSpeed, r.pitch, (r.flags & F_SHOOT) !== 0, (r.flags & F_CROUCH) !== 0 ? 1 : 0);
    }
  }

  /* ------------------------------------------------------------- nameplates */
  private updatePlates(now: number) {
    const g = this.g;
    const cam = g.camera;
    const w = g.container.clientWidth,
      h = g.container.clientHeight;
    const lobby = g.status === "lobby";
    const show = g.status === "lobby" || g.status === "playing" || g.status === "dead" || g.status === "paused" || g.status === "shop";
    const check = now - this.lastPlateT > 250;
    if (check) this.lastPlateT = now;
    const put = (id: number, name: string, pos: THREE.Vector3, hgt: number, ready: boolean, leader: boolean, conn: string, ping: number, hp: number | null, ally: boolean) => {
      if (!show) return this.plates.set(id, { name, chip: "", show: false, x: 0, y: 0, scale: 1, alpha: 0, hp: null, ready, bad: false, ally });
      const v = this.plateTmp.set(pos.x, pos.y + hgt + 0.32, pos.z);
      const dist = cam.position.distanceTo(v);
      v.project(cam);
      let vis = v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15;
      if (!lobby && check && id !== this.selfId) {
        const p0 = cam.position;
        this.occl.set(id, !g.world.visible(p0.x, p0.y, p0.z, pos.x, pos.y + hgt * 0.8, pos.z));
      }
      const occluded = !lobby && (this.occl.get(id) ?? false);
      const maxD = lobby ? 70 : 60;
      if (dist > maxD) vis = false;
      const chip = (leader ? "★ " : "") + (ready && lobby ? "✔ " : "") + (conn !== "connected" ? "⚠ " : "") + (ping > 0 && lobby ? `${ping}ms` : "");
      this.plates.set(id, {
        name,
        chip: chip.trim(),
        show: vis && !(occluded && dist > 4),
        x: (v.x * 0.5 + 0.5) * w,
        y: (-v.y * 0.5 + 0.5) * h,
        scale: THREE.MathUtils.clamp(15 / Math.max(dist, 1), 0.62, 1.2),
        alpha: THREE.MathUtils.clamp((maxD - dist) / 18, 0.25, 1) * (occluded ? 0.4 : 1),
        hp,
        ready,
        bad: conn !== "connected",
        ally,
      });
    };
    for (const r of this.remotes.values()) {
      const m = this.party.member(r.id);
      const isFoe = g.mode === "duel";
      put(r.id, r.name, r.pos, r.avatar.height, !!m?.ready, r.id === 0, m?.conn ?? "connected", m?.ping ?? 0, lobby ? null : r.dead ? 0 : r.hp, !isFoe);
    }
    // own plate in the lobby (readable status above your own character)
    if (lobby && this.lobbyAvatar) {
      const m = this.party.self;
      put(this.selfId, (m?.name ?? "You") + " (you)", this.lobbyPos, this.lobbyAvatar.height, !!m?.ready, this.selfId === 0, "connected", 0, null, true);
    } else this.plates.remove(this.selfId);
  }

  /* ------------------------------------------------------------- net rx/tx */
  onFast(from: number, b: ArrayBuffer) {
    const dv = new DataView(b);
    if (dv.byteLength < 2) return;
    const t = dv.getUint8(0);
    if (t === PT_STATE && this.isHost) {
      const st = readPState(dv, 3);
      st.id = from;
      const r = this.remotes.get(from);
      if (!r) return;
      r.raw = st;
      r.interp.push(st);
      r.lastRx = performance.now();
    } else if (t === PT_SNAP && !this.isHost) {
      this.applySnap(decodeSnap(dv));
    } else if (t === PT_SHOT) {
      const s = decodeShot(dv);
      if (s.id === this.selfId) return;
      this.remoteShot(s.id, s.wep, new THREE.Vector3(s.ox, s.oy, s.oz), new THREE.Vector3(s.ex, s.ey, s.ez));
      if (this.isHost) this.party.broadcastFast(b, from);
    }
  }

  /** local player fired – show it to everyone else */
  sendShot(wep: number, o: THREE.Vector3, e: THREE.Vector3) {
    if (!this.active || this.g.mode === "solo") return;
    const b = encodeShot({ id: this.selfId, wep, ox: o.x, oy: o.y, oz: o.z, ex: e.x, ey: e.y, ez: e.z });
    if (this.isHost) this.party.broadcastFast(b);
    else this.party.sendFast(0, b);
  }

  private remoteShot(id: number, wep: number, o: THREE.Vector3, e: THREE.Vector3) {
    const g = this.g;
    const r = this.remotes.get(id);
    g.fx.tracer(o, e, 0xffe0a0, 320, 4);
    g.fx.spawn({ pos: o, life: 0.06, s0: 0.5, s1: 0.8, color: 0xffd080, add: true, tex: "flash", a0: 1 });
    const kind = (["rifle", "smg", "pistol", "shotgun", "sniper"] as const)[Math.max(0, Math.min(4, wep))];
    g.audio.gun(kind, o);
    if (r) r.flags |= F_SHOOT;
  }

  private onMsg(from: number, m: Msg) {
    this.g.onNetMsg(from, m);
  }

  /* host: build + send a snapshot to every guest */
  private sendSnapshot(own: PState) {
    const g = this.g;
    const players: PState[] = [own];
    for (const r of this.remotes.values()) if (r.raw) players.push({ ...r.raw, id: r.id });
    const enemies: EState[] = [];
    this.keyframeT += 0.05;
    const key = this.keyframeT >= 1;
    if (key) this.keyframeT = 0;
    if (g.mode === "coop") {
      const seen = new Set<number>();
      for (const e of g.enemies) {
        seen.add(e.id);
        const es: EState = {
          id: e.id,
          type: Math.max(0, ENEMY_TYPES.indexOf(e.type)),
          flags: (e.state === "dying" ? 1 : 0) | (e.alert ? 2 : 0) | (e.shootT > 0 ? 4 : 0),
          x: e.pos.x,
          z: e.pos.z,
          yaw: e.yaw,
          pitch: e.pitch,
          speed: e.speedCur,
          hp: Math.round((Math.max(0, e.hp) / e.maxHp) * 255),
        };
        const l = this.lastSent.get(e.id);
        if (key || !l || Math.abs(l.x - es.x) + Math.abs(l.z - es.z) > 0.05 || Math.abs(l.yaw - es.yaw) > 0.04 || l.flags !== es.flags || Math.abs(l.speed - es.speed) > 0.25 || l.hp !== es.hp) {
          enemies.push(es);
          this.lastSent.set(e.id, es);
        }
      }
      for (const id of this.lastSent.keys()) if (!seen.has(id)) this.lastSent.delete(id);
    }
    const shots = this.enemyShots.splice(0, 8);
    this.enemyShots.length = 0;
    const buf = encodeSnap(this.snapSeq++, performance.now(), key, players, enemies.slice(0, 60), shots);
    this.party.broadcastFast(buf);
  }

  /* guest: apply snapshot */
  private applySnap(s: ReturnType<typeof decodeSnap>) {
    if (this.lastSeq >= 0) {
      const d = (s.seq - this.lastSeq) & 0xffff;
      if (d === 0 || d > 0x8000) return; // old / duplicate
    }
    this.lastSeq = s.seq;
    const g = this.g;
    const now = performance.now();
    for (const p of s.players) {
      if (p.id === this.selfId) continue;
      const r = this.remotes.get(p.id);
      if (!r) continue;
      r.raw = p;
      r.interp.push(p, now);
    }
    if (g.mode === "coop") g.applyEnemySnapshot(s.enemies, s.keyframe, now);
    for (const sh of s.shots) g.enemyShotVisual(sh);
  }

  /* ------------------------------------------------------------ match logic */
  beginMatch(mode: MpMode) {
    const g = this.g;
    this.rows.clear();
    for (const m of this.party.members) this.rows.set(m.id, { id: m.id, name: m.name, score: 0, kills: 0, deaths: 0, headshots: 0, dead: false, credits: 0 });
    this.ms = { phase: "countdown", countdown: 3.2, timeLeft: DUEL_TIME, winner: -1, outcome: "", endT: 0 };
    this.respawnQ = [];
    this.lastSent.clear();
    this.enemyShots = [];
    this.lastSeq = -1;
    this.netLeft = 0;
    this.match = null;
    this.buildMatch(mode);
    void g;
  }

  spawnFor(id: number, mode: MpMode): { x: number; z: number; yaw: number } {
    const map = this.g.world.map;
    if (mode === "duel") return id === 0 ? map.duel[0] : map.duel[1];
    const xs = [0, 2.2, -2.2, 4.4];
    return { x: map.spawn.x + xs[id % 4], z: map.spawn.z, yaw: map.spawn.yaw };
  }

  private buildMatch(mode: MpMode): MatchPublic {
    const g = this.g;
    const rows: ScoreRow[] = [];
    for (const m of this.party.members) {
      const r = this.rows.get(m.id) ?? { id: m.id, name: m.name, score: 0, kills: 0, deaths: 0, headshots: 0, dead: false, credits: 0 };
      r.name = m.name;
      if (m.id === this.selfId) {
        if (mode === "coop") {
          r.score = g.score;
          r.kills = g.kills;
          r.headshots = g.headshots;
        }
        r.dead = g.p.dead;
      }
      this.rows.set(m.id, r);
      rows.push({ id: r.id, name: r.name, score: r.score, kills: r.kills, deaths: r.deaths, headshots: r.headshots, dead: r.dead });
    }
    const pub: MatchPublic = {
      mode,
      phase: this.ms.phase,
      countdown: Math.max(0, this.ms.countdown),
      timeLeft: Math.max(0, this.ms.timeLeft),
      scoreLimit: DUEL_LIMIT,
      rows,
      wave: g.wave,
      winner: this.ms.winner,
      outcome: this.ms.outcome,
      teamKills: rows.reduce((a, r) => a + r.kills, 0),
    };
    this.match = pub;
    return pub;
  }

  private matchFrame(dt: number) {
    const g = this.g;
    const mode = this.mode;
    if (this.isHost) {
      const ms = this.ms;
      if (ms.phase === "countdown") {
        ms.countdown -= dt;
        if (ms.countdown <= 0) {
          ms.phase = "playing";
          if (mode === "coop") {
            g.spawnStartPickups();
            g.startWave(1);
          }
        }
      } else if (ms.phase === "playing") {
        if (mode === "duel") {
          ms.timeLeft -= dt;
          const top = [...this.rows.values()].sort((a, b) => b.kills - a.kills);
          if ((top[0] && top[0].kills >= DUEL_LIMIT) || ms.timeLeft <= 0) this.finishDuel();
        } else {
          // all down → defeat
          const alive = g.p.dead ? [...this.remotes.values()].filter((r) => !r.dead && r.raw).length : 1;
          if (alive === 0) this.finish("defeat");
        }
        // timed respawns (duel)
        for (let i = this.respawnQ.length - 1; i >= 0; i--) {
          const q = this.respawnQ[i];
          q.t -= dt;
          if (q.t <= 0) {
            this.respawnQ.splice(i, 1);
            this.respawn(q.id);
          }
        }
      }
      this.matchT += dt;
      if (this.matchT > 0.25) {
        this.matchT = 0;
        const pub = this.buildMatch(mode);
        this.party.broadcast({ t: "match", m: pub, left: g.enemiesLeft(), wave: g.wave, ws: g.waveState, inter: g.intermission });
      }
    }
    // everyone: apply phase to local game
    const m = this.match;
    if (m) {
      g.frozen = m.phase === "countdown";
      if (m.phase === "results" && g.status !== "results") g.showResults();
    }
  }

  /** host: a guest/own claim about a death in a duel, or all-dead in coop */
  onPlayerDied(id: number, by: number) {
    if (!this.isHost || this.ms.phase !== "playing") return;
    const row = this.rows.get(id);
    if (row) {
      row.deaths++;
      row.dead = true;
    }
    if (this.mode === "duel") {
      const k = this.rows.get(by);
      if (k && by !== id) {
        k.kills++;
        k.score += 100;
      }
      this.respawnQ.push({ id, t: 3 });
    }
  }

  private respawn(id: number) {
    const other = [...this.rows.keys()].find((k) => k !== id) ?? 0;
    const sp = this.spawnFor(other === 0 ? 1 : 0, "duel");
    const row = this.rows.get(id);
    if (row) row.dead = false;
    if (id === this.selfId) this.g.revive(sp.x, sp.z, sp.yaw, 100);
    else this.party.send(id, { t: "rev", x: sp.x, z: sp.z, yaw: sp.yaw, hp: 100 });
  }

  reviveAll() {
    // coop: dead players come back at the start of each wave
    for (const r of this.remotes.values()) if (r.dead || r.raw && (r.raw.flags & F_DEAD)) {
      const sp = this.spawnFor(r.id, "coop");
      this.party.send(r.id, { t: "rev", x: sp.x, z: sp.z + 2, yaw: sp.yaw, hp: 70 });
    }
    if (this.g.p.dead) {
      const sp = this.spawnFor(0, "coop");
      this.g.revive(sp.x, sp.z, sp.yaw, 70);
    }
  }

  private finishDuel() {
    const rows = [...this.rows.values()].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    const tie = rows.length > 1 && rows[0].kills === rows[1].kills && rows[0].deaths === rows[1].deaths;
    this.ms.winner = tie ? -1 : rows[0].id;
    this.finish(tie ? "draw" : "win");
  }

  finish(outcome: MatchPublic["outcome"]) {
    if (!this.isHost || this.ms.phase === "results") return;
    this.ms.phase = "results";
    this.ms.outcome = outcome;
    const pub = this.buildMatch(this.mode);
    this.party.broadcast({ t: "match", m: pub, left: 0, wave: this.g.wave, ws: this.g.waveState, inter: 0 });
    this.g.showResults();
  }

  /** the outcome label from the local player's point of view */
  outcomeFor(m: MatchPublic): "victory" | "defeat" | "win" | "lose" | "draw" | "" {
    if (m.mode === "coop") return m.outcome === "victory" ? "victory" : m.outcome === "defeat" ? "defeat" : "";
    if (m.outcome === "draw") return "draw";
    if (m.outcome === "win") return m.winner === this.selfId ? "win" : "lose";
    return "";
  }

  /* ------------------------------------------------------- host-side helpers */
  remoteTargets(): { id: number; pos: THREE.Vector3; h: number; speed: number; crouch: number; dead: boolean }[] {
    const out: { id: number; pos: THREE.Vector3; h: number; speed: number; crouch: number; dead: boolean }[] = [];
    for (const r of this.remotes.values()) {
      if (!r.raw) continue;
      const f = r.raw.flags;
      out.push({ id: r.id, pos: this.rawPos(r), h: f & F_CROUCH ? 1.25 : 1.78, speed: r.raw.speed, crouch: f & F_CROUCH ? 1 : 0, dead: (f & F_DEAD) !== 0 });
    }
    return out;
  }
  private rawPosCache = new Map<number, THREE.Vector3>();
  private rawPos(r: Remote) {
    let v = this.rawPosCache.get(r.id);
    if (!v) {
      v = new THREE.Vector3();
      this.rawPosCache.set(r.id, v);
    }
    return v.set(r.raw!.x, r.raw!.y, r.raw!.z);
  }

  /** ray vs remote players (duel) – returns closest hit */
  rayRemotes(o: THREE.Vector3, d: THREE.Vector3, maxT: number): { id: number; t: number; head: boolean } | null {
    let best: { id: number; t: number; head: boolean } | null = null;
    const c = new THREE.Vector3();
    for (const r of this.remotes.values()) {
      if (r.dead || (r.flags & F_LOBBY)) continue;
      const crouch = (r.flags & F_CROUCH) !== 0;
      const hgt = crouch ? 1.25 : 1.8;
      c.set(r.pos.x, r.pos.y + hgt - 0.13, r.pos.z);
      const th = raySphere(o, d, c, 0.19, maxT);
      const tb = rayCyl(o, d, r.pos.x, r.pos.z, 0.34, r.pos.y + 0.02, r.pos.y + hgt * 0.8, maxT);
      let t = -1,
        head = false;
      if (th >= 0 && (tb < 0 || th <= tb + 0.15)) {
        t = th;
        head = true;
      } else if (tb >= 0) t = tb;
      if (t >= 0 && (!best || t < best.t)) best = { id: r.id, t, head };
    }
    return best;
  }

  newId() {
    return this.selfId * 100000 + this.claimSeq++;
  }

  /** send a reliable event: host → everyone (except `except`), guest → host */
  emit(m: Msg, except = -1) {
    if (!this.active) return;
    if (this.isHost) this.party.broadcast(m, except);
    else this.party.send(0, m);
  }
  toPlayer(id: number, m: Msg) {
    if (id === this.selfId) return this.g.onNetMsg(this.selfId, m);
    this.party.send(id, m);
  }
  stat(id: number, s: { score: number; kills: number; hs: number; credits: number; dead: boolean; hp: number }) {
    const row = this.rows.get(id);
    if (!row) return;
    row.score = s.score;
    row.headshots = s.hs;
    if (this.mode === "coop") row.kills = s.kills;
    row.credits = s.credits;
    row.dead = s.dead;
    const r = this.remotes.get(id);
    if (r) r.stat = { score: s.score, kills: s.kills, hs: s.hs, deaths: row.deaths };
  }
  /** deliver a match message from the host (guest side) */
  applyMatch(m: Msg) {
    this.match = m.m as MatchPublic;
    this.netLeft = m.left ?? 0;
    this.g.netWave(m.wave ?? 0, m.ws ?? "idle", m.inter ?? 0);
  }
  enemyShot(es: EShot) {
    if (this.enemyShots.length < 12) this.enemyShots.push(es);
  }
  enemyDefOf(t: number) {
    return ENEMY_DEFS[ENEMY_TYPES[t] ?? "grunt"];
  }
  asEnemy(e: Enemy) {
    return e;
  }
}
