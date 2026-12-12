/**
 * Party / session manager on top of direct WebRTC links.
 * Topology: star – every guest connects directly to the host (RTCDataChannel), the host coordinates
 * and relays. There is no server of any kind; connection codes are exchanged by the players.
 */
import type { Profile } from "../profile";
import { Link } from "./rtc";
import { MAX_PLAYERS, type ConnState, type MpMode, type Msg, type PlayerPublic } from "./protocol";

export interface InviteSlot {
  key: string;
  link: Link;
  invite: string;
  state: "gathering" | "waiting" | "connecting" | "connected" | "failed";
  error?: string;
  memberId?: number;
}

export interface JoinState {
  state: "idle" | "answering" | "waiting" | "connected" | "failed";
  answer: string;
  error?: string;
}

export const NETWORK_HELP =
  "Direct peer-to-peer connections need both players to be able to reach each other. They work on the same Wi-Fi/LAN, over a VPN/overlay network (Tailscale, ZeroTier, Hamachi) or when one side has a public IPv6 address. " +
  "IRON DUST deliberately uses no STUN, TURN or relay servers, so strict NATs, mobile data (CGNAT), guest Wi-Fi with client isolation and some firewalls will block the connection.";

type Listener = () => void;
const GRACE_MS = 30000;
const RESERVE_MS = 180000;

export class Party {
  role: "none" | "host" | "guest" = "none";
  selfId = 0;
  profile: Profile;
  members: PlayerPublic[] = [];
  mode: MpMode = "coop";
  /** map chosen by the host (synchronised to every peer through the roster) */
  mapId = "compound";
  phase: "lobby" | "match" = "lobby";
  slots: InviteSlot[] = [];
  join: JoinState = { state: "idle", answer: "" };
  closedReason = "";
  onMsg?: (from: number, m: Msg) => void;
  onFast?: (from: number, b: ArrayBuffer) => void;
  onStart?: (m: Msg) => void;
  onToLobby?: () => void;
  onMemberLeft?: (id: number) => void;
  onMemberJoined?: (id: number) => void;

  private links = new Map<number, Link>();
  private reserved = new Map<string, { id: number; until: number }>();
  private lastSeen = new Map<number, number>();
  private listeners = new Set<Listener>();
  private guestLink: Link | null = null;
  private timer = 0;
  private slotSeq = 0;
  private lastPingT = 0;
  private lastRoster = 0;
  private joinTimer = 0;

  constructor(profile: Profile) {
    this.profile = profile;
  }

  get active() {
    return this.role !== "none";
  }
  get isHost() {
    return this.role === "host";
  }
  get self(): PlayerPublic | undefined {
    return this.members.find((m) => m.id === this.selfId);
  }
  member(id: number) {
    return this.members.find((m) => m.id === id);
  }
  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emit() {
    this.listeners.forEach((f) => f());
  }

  /* --------------------------------------------------------------- host */
  startHost(profile: Profile) {
    this.reset();
    this.profile = profile;
    this.role = "host";
    this.selfId = 0;
    this.members = [{ id: 0, name: profile.name, profile, ready: true, conn: "connected", ping: 0 }];
    this.startTimer();
    this.emit();
  }

  get openSlots() {
    return this.slots.filter((s) => s.state !== "failed" && s.state !== "connected").length;
  }
  get canInviteMore() {
    return this.isHost && this.members.length + this.openSlots < MAX_PLAYERS;
  }

  async addInvite(): Promise<InviteSlot | null> {
    if (!this.canInviteMore) return null;
    const link = new Link();
    const slot: InviteSlot = { key: "s" + ++this.slotSeq, link, invite: "", state: "gathering" };
    this.slots.push(slot);
    this.emit();
    link.onState = (s) => this.onHostLinkState(slot, s);
    link.onOpen = () => {
      slot.state = "connected";
      this.emit();
    };
    link.onRel = (m) => this.hostRx(slot, m);
    link.onFast = (b) => {
      if (slot.memberId !== undefined) {
        this.lastSeen.set(slot.memberId, performance.now());
        this.onFast?.(slot.memberId, b);
      }
    };
    try {
      slot.invite = await link.createInvite();
      slot.state = "waiting";
    } catch (e) {
      slot.state = "failed";
      slot.error = "Could not create an invitation: " + ((e as Error)?.message ?? e);
    }
    this.emit();
    return slot;
  }

  async submitResponse(key: string, text: string) {
    const slot = this.slots.find((s) => s.key === key);
    if (!slot || slot.state === "connected" || slot.state === "connecting") return;
    try {
      await slot.link.acceptAnswer(text);
      slot.state = "connecting";
      slot.error = undefined;
      this.emit();
      window.setTimeout(() => {
        if (slot.state === "connecting") {
          slot.state = "failed";
          slot.error = "The connection could not be established. " + NETWORK_HELP;
          this.emit();
        }
      }, 25000);
    } catch (e) {
      slot.state = "waiting";
      slot.error = (e as Error)?.message ?? "Invalid response code.";
      this.emit();
    }
  }

  removeSlot(key: string) {
    const i = this.slots.findIndex((s) => s.key === key);
    if (i < 0) return;
    const s = this.slots[i];
    if (s.state !== "connected") s.link.close();
    this.slots.splice(i, 1);
    this.emit();
  }

  private onHostLinkState(slot: InviteSlot, s: string) {
    const id = slot.memberId;
    if (s === "failed" && slot.state === "connecting") {
      slot.state = "failed";
      slot.error = "The connection failed. " + NETWORK_HELP;
    }
    if (id === undefined) return this.emit();
    const m = this.member(id);
    if (!m) return;
    if (s === "disconnected") this.setConn(m, "reconnecting");
    else if (s === "connected") this.setConn(m, "connected");
    else if (s === "failed" || s === "closed") this.dropMember(id, "connection lost");
  }

  private setConn(m: PlayerPublic, c: ConnState) {
    if (m.conn === c) return;
    m.conn = c;
    this.pushRoster();
  }

  private hostRx(slot: InviteSlot, m: Msg) {
    const now = performance.now();
    if (m.t === "hello") {
      const profile = m.profile as Profile;
      const cid = String(profile?.cid ?? "");
      const reserved = this.reserved.get(cid);
      let id = reserved?.id;
      const existing = id !== undefined ? this.member(id) : this.members.find((x) => x.profile.cid === cid);
      if (existing) id = existing.id;
      if (id === undefined) {
        if (this.members.length >= MAX_PLAYERS) return void slot.link.sendRel({ t: "reject", reason: "The party is full." });
        if (this.phase === "match") return void slot.link.sendRel({ t: "reject", reason: "A match is in progress. Ask the host to return to the lobby first." });
        for (let i = 1; i < MAX_PLAYERS; i++) if (!this.member(i) && ![...this.reserved.values()].some((r) => r.id === i)) {
          id = i;
          break;
        }
      }
      if (id === undefined) return void slot.link.sendRel({ t: "reject", reason: "The party is full." });
      // replace an old link of a reconnecting member
      const old = this.links.get(id);
      if (old && old !== slot.link) old.close();
      slot.memberId = id;
      this.links.set(id, slot.link);
      this.lastSeen.set(id, now);
      this.reserved.delete(cid);
      const entry: PlayerPublic = { id, name: profile.name, profile, ready: false, conn: "connected", ping: 0 };
      const idx = this.members.findIndex((x) => x.id === id);
      if (idx >= 0) this.members[idx] = { ...entry, ready: this.members[idx].ready };
      else this.members.push(entry);
      this.members.sort((a, b) => a.id - b.id);
      slot.link.sendRel({ t: "welcome", id, members: this.members, mode: this.mode, phase: this.phase, map: this.mapId });
      this.pushRoster();
      this.onMemberJoined?.(id);
      // finished slots disappear once the player is in
      window.setTimeout(() => {
        this.slots = this.slots.filter((s) => s !== slot);
        this.emit();
      }, 1500);
      return;
    }
    const from = slot.memberId;
    if (from === undefined) return;
    this.lastSeen.set(from, now);
    const mem = this.member(from);
    switch (m.t) {
      case "ready":
        if (mem) mem.ready = !!m.v;
        return this.pushRoster();
      case "profile":
        if (mem) {
          mem.profile = m.p;
          mem.name = m.p.name;
        }
        return this.pushRoster();
      case "pong":
        if (mem) mem.ping = Math.round(performance.now() - m.ts);
        return;
      case "leave":
        return this.dropMember(from, "left the party", true);
      default:
        this.onMsg?.(from, m);
    }
  }

  private dropMember(id: number, why: string, permanent = false) {
    const m = this.member(id);
    const link = this.links.get(id);
    if (!m) return;
    if (!permanent && this.phase === "match") this.reserved.set(m.profile.cid, { id, until: performance.now() + RESERVE_MS });
    this.members = this.members.filter((x) => x.id !== id);
    this.links.delete(id);
    this.lastSeen.delete(id);
    link?.close();
    this.slots = this.slots.filter((s) => s.memberId !== id);
    this.onMemberLeft?.(id);
    this.pushRoster();
    void why;
  }

  setMap(id: string) {
    if (!this.isHost || this.phase !== "lobby") return;
    this.mapId = id;
    this.pushRoster();
  }

  setMode(mode: MpMode) {
    if (!this.isHost || this.phase !== "lobby") return;
    this.mode = mode;
    this.members.forEach((m) => (m.ready = m.id === 0));
    this.pushRoster();
  }

  get everyoneReady() {
    return this.members.every((m) => m.id === 0 || (m.ready && m.conn === "connected"));
  }
  get canStart() {
    if (!this.isHost || this.phase !== "lobby" || !this.everyoneReady) return false;
    return this.mode === "duel" ? this.members.length === 2 : this.members.length >= 1;
  }
  get startBlocker(): string {
    if (this.mode === "duel" && this.members.length !== 2) return "1v1 needs exactly two players in the party.";
    if (!this.everyoneReady) return "Waiting for everyone to be ready.";
    return "";
  }

  startMatch(extra: Record<string, unknown> = {}) {
    if (!this.isHost || !this.canStart) return false;
    this.phase = "match";
    const m: Msg = { ...extra, t: "start", mode: this.mode, map: this.mapId, seed: (Math.random() * 1e9) | 0 };
    this.broadcast(m);
    this.pushRoster();
    this.onStart?.(m);
    return true;
  }

  rematch() {
    if (!this.isHost) return;
    this.phase = "match";
    const m: Msg = { t: "start", mode: this.mode, map: this.mapId, seed: (Math.random() * 1e9) | 0, rematch: true };
    this.broadcast(m);
    this.pushRoster();
    this.onStart?.(m);
  }

  backToLobby() {
    if (!this.isHost) return;
    this.phase = "lobby";
    this.members.forEach((m) => (m.ready = m.id === 0));
    this.broadcast({ t: "tolobby" });
    this.pushRoster();
    this.onToLobby?.();
  }

  /* -------------------------------------------------------------- guest */
  async joinWithInvite(code: string, profile: Profile) {
    this.reset();
    this.profile = profile;
    this.role = "guest";
    this.join = { state: "answering", answer: "" };
    this.emit();
    const link = new Link();
    this.guestLink = link;
    link.onRel = (m) => this.guestRx(m);
    link.onFast = (b) => {
      this.lastSeen.set(0, performance.now());
      this.onFast?.(0, b);
    };
    link.onOpen = () => link.sendRel({ t: "hello", profile: this.profile });
    link.onState = (s) => {
      if ((s === "failed" || s === "closed") && this.join.state !== "failed") this.guestClosed(this.join.state === "connected" ? "Connection to the host was lost." : "The connection failed. " + NETWORK_HELP);
      else if (s === "disconnected" && this.join.state === "connected") {
        const h = this.member(0);
        if (h) this.setConn(h, "reconnecting");
        this.emit();
      } else if (s === "connected" && this.join.state === "connected") {
        const h = this.member(0);
        if (h) this.setConn(h, "connected");
        this.emit();
      }
    };
    try {
      const answer = await link.acceptInvite(code);
      this.join = { state: "waiting", answer };
      this.startTimer();
      this.joinTimer = window.setTimeout(() => {
        if (this.join.state === "waiting") this.guestClosed("No connection was established. Make sure the host pasted your response code. " + NETWORK_HELP);
      }, 120000);
    } catch (e) {
      this.join = { state: "failed", answer: "", error: (e as Error)?.message ?? "Invalid invitation." };
      this.role = "none";
      link.close();
      this.guestLink = null;
    }
    this.emit();
  }

  private guestRx(m: Msg) {
    this.lastSeen.set(0, performance.now());
    switch (m.t) {
      case "welcome":
        this.selfId = m.id;
        this.members = m.members;
        this.mode = m.mode;
        this.phase = m.phase;
        if (m.map) this.mapId = m.map;
        this.join = { state: "connected", answer: this.join.answer };
        clearTimeout(this.joinTimer);
        return this.emit();
      case "reject":
        return this.guestClosed(m.reason ?? "The host rejected the connection.");
      case "roster":
        this.members = m.members;
        this.mode = m.mode;
        this.phase = m.phase;
        if (m.map) this.mapId = m.map;
        return this.emit();
      case "ping":
        this.guestLink?.sendRel({ t: "pong", ts: m.ts });
        return;
      case "start":
        this.phase = "match";
        this.onStart?.(m);
        return this.emit();
      case "tolobby":
        this.phase = "lobby";
        this.onToLobby?.();
        return this.emit();
      case "bye":
        return this.guestClosed("The host closed the party.");
      default:
        this.onMsg?.(0, m);
    }
  }

  private guestClosed(reason: string) {
    this.closedReason = reason;
    if (this.join.state !== "connected") this.join = { ...this.join, state: "failed", error: reason };
    this.guestLink?.close();
    this.guestLink = null;
    this.members = [];
    this.stopTimer();
    this.emit();
    this.onMemberLeft?.(0);
  }

  /* ------------------------------------------------------------- common */
  setReady(v: boolean) {
    const s = this.self;
    if (this.role === "guest") {
      if (s) s.ready = v;
      this.guestLink?.sendRel({ t: "ready", v });
      this.emit();
    }
  }

  updateProfile(p: Profile) {
    this.profile = p;
    if (this.role === "host") {
      const s = this.self;
      if (s) {
        s.profile = p;
        s.name = p.name;
      }
      this.pushRoster();
    } else if (this.role === "guest") {
      const s = this.self;
      if (s) {
        s.profile = p;
        s.name = p.name;
      }
      this.guestLink?.sendRel({ t: "profile", p });
      this.emit();
    }
  }

  /** reliable send. host: to a specific guest id; guest: always to the host */
  send(to: number, m: Msg) {
    if (this.role === "host") this.links.get(to)?.sendRel(m);
    else if (this.role === "guest") this.guestLink?.sendRel(m);
  }
  broadcast(m: Msg, except = -1) {
    if (this.role !== "host") return;
    for (const [id, l] of this.links) if (id !== except) l.sendRel(m);
  }
  sendFast(to: number, b: ArrayBuffer) {
    if (this.role === "host") this.links.get(to)?.sendFast(b);
    else if (this.role === "guest") this.guestLink?.sendFast(b);
  }
  broadcastFast(b: ArrayBuffer, except = -1) {
    if (this.role !== "host") return;
    for (const [id, l] of this.links) if (id !== except) l.sendFast(b);
  }
  linkedIds(): number[] {
    return [...this.links.keys()];
  }

  pushRoster() {
    if (this.role === "host") {
      this.broadcast({ t: "roster", members: this.members, mode: this.mode, phase: this.phase, map: this.mapId });
      this.lastRoster = performance.now();
    }
    this.emit();
  }

  private startTimer() {
    this.stopTimer();
    this.timer = window.setInterval(() => this.tick(), 500);
  }
  private stopTimer() {
    clearInterval(this.timer);
    this.timer = 0;
  }

  private tick() {
    const now = performance.now();
    if (this.role === "host") {
      if (now - this.lastPingT > 2000) {
        this.lastPingT = now;
        this.broadcast({ t: "ping", ts: now });
      }
      for (const m of [...this.members]) {
        if (m.id === 0) continue;
        const seen = this.lastSeen.get(m.id) ?? now;
        const silent = now - seen;
        if (silent > GRACE_MS) this.dropMember(m.id, "timed out");
        else if (silent > 6000 && m.conn === "connected") this.setConn(m, "reconnecting");
        else if (silent < 3000 && m.conn === "reconnecting" && this.links.get(m.id)?.state === "connected") this.setConn(m, "connected");
      }
      for (const [cid, r] of this.reserved) if (r.until < now) this.reserved.delete(cid);
      if (now - this.lastRoster > 4000) this.pushRoster();
    } else if (this.role === "guest" && this.join.state === "connected") {
      const seen = this.lastSeen.get(0) ?? now;
      if (now - seen > GRACE_MS) this.guestClosed("Lost connection to the host (timed out).");
      else if (now - seen > 6000) {
        const h = this.member(0);
        if (h && h.conn === "connected") {
          h.conn = "reconnecting";
          this.emit();
        }
      } else {
        const h = this.member(0);
        if (h && h.conn === "reconnecting") {
          h.conn = "connected";
          this.emit();
        }
      }
    }
  }

  leave() {
    if (this.role === "host") this.broadcast({ t: "bye" });
    else if (this.role === "guest") this.guestLink?.sendRel({ t: "leave" });
    window.setTimeout(() => this.reset(), 60);
    this.role = "none";
    this.members = [];
    this.phase = "lobby";
    this.emit();
  }

  /** wipe everything */
  reset() {
    this.stopTimer();
    clearTimeout(this.joinTimer);
    for (const l of this.links.values()) l.close();
    this.links.clear();
    for (const s of this.slots) s.link.close();
    this.slots = [];
    this.guestLink?.close();
    this.guestLink = null;
    this.reserved.clear();
    this.lastSeen.clear();
    this.members = [];
    this.role = "none";
    this.phase = "lobby";
    this.join = { state: "idle", answer: "" };
    this.closedReason = "";
  }
}
