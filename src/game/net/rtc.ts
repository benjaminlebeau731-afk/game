/**
 * Direct WebRTC peer link. No signalling server, no STUN, no TURN:
 * connection info is exchanged manually as a compact invitation / response code.
 */
import type { Msg } from "./protocol";

const PREFIX = "IDP1.";

export const RTC_CONFIG: RTCConfiguration = { iceServers: [], iceCandidatePoolSize: 0 };

const b64 = {
  enc(s: string) {
    const bytes = new TextEncoder().encode(s);
    let bin = "";
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  },
  dec(s: string) {
    const p = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
    const bin = atob(p);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  },
};

interface Packed {
  u: string;
  p: string;
  f: string;
  s: string;
  m: string;
  c: string[];
}

export function packSdp(sdp: string): string {
  const g = (re: RegExp) => re.exec(sdp)?.[1] ?? "";
  const fp = /a=fingerprint:sha-256 ([0-9A-Fa-f:]+)/.exec(sdp)?.[1] ?? "";
  const cands = [...sdp.matchAll(/a=candidate:(.+)/g)]
    .map((m) => m[1].trim())
    .filter((c) => / udp /i.test(c))
    // drop trailing metadata (generation/ufrag/network-cost) – not needed to connect
    .map((c) => c.replace(/ generation \d+.*$/, "").replace(/ ufrag \S+.*$/, ""));
  const pk: Packed = { u: g(/a=ice-ufrag:(\S+)/), p: g(/a=ice-pwd:(\S+)/), f: fp.replace(/:/g, ""), s: g(/a=setup:(\S+)/), m: g(/a=mid:(\S+)/) || "0", c: cands };
  return PREFIX + b64.enc(JSON.stringify(pk));
}

export function extractCode(text: string): string | null {
  const m = /IDP1\.[A-Za-z0-9_-]+/.exec(text.replace(/\s+/g, ""));
  return m ? m[0] : null;
}

export function unpackSdp(code: string, type: RTCSdpType): RTCSessionDescriptionInit {
  const c = extractCode(code);
  if (!c) throw new Error("That doesn't look like an IRON DUST code.");
  let pk: Packed;
  try {
    pk = JSON.parse(b64.dec(c.slice(PREFIX.length)));
  } catch {
    throw new Error("The code is damaged – copy it again in full.");
  }
  const fp = pk.f.match(/.{2}/g)?.join(":") ?? "";
  const lines = [
    "v=0",
    "o=- 4611731400430051336 2 IN IP4 127.0.0.1",
    "s=-",
    "t=0 0",
    `a=group:BUNDLE ${pk.m}`,
    "a=msid-semantic: WMS",
    "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
    "c=IN IP4 0.0.0.0",
    `a=ice-ufrag:${pk.u}`,
    `a=ice-pwd:${pk.p}`,
    `a=fingerprint:sha-256 ${fp}`,
    `a=setup:${pk.s}`,
    `a=mid:${pk.m}`,
    "a=sctp-port:5000",
    "a=max-message-size:262144",
    ...pk.c.map((x) => `a=candidate:${x}`),
    "a=end-of-candidates",
  ];
  return { type, sdp: lines.join("\r\n") + "\r\n" };
}

export type LinkState = "new" | "connecting" | "connected" | "disconnected" | "failed" | "closed";

export class Link {
  pc: RTCPeerConnection;
  rel: RTCDataChannel | null = null;
  fast: RTCDataChannel | null = null;
  state: LinkState = "new";
  opened = false;
  lastRx = performance.now();
  onRel?: (m: Msg) => void;
  onFast?: (b: ArrayBuffer) => void;
  onOpen?: () => void;
  onState?: (s: LinkState) => void;
  private closed = false;

  constructor() {
    this.pc = new RTCPeerConnection(RTC_CONFIG);
    this.pc.onconnectionstatechange = () => {
      const s = this.pc.connectionState as LinkState;
      this.state = s;
      this.onState?.(s);
    };
    this.pc.ondatachannel = (e) => this.wire(e.channel);
  }

  private wire(ch: RTCDataChannel) {
    ch.binaryType = "arraybuffer";
    if (ch.label === "rel") {
      this.rel = ch;
      ch.onmessage = (e) => {
        this.lastRx = performance.now();
        try {
          this.onRel?.(JSON.parse(e.data as string));
        } catch {
          /* ignore malformed */
        }
      };
      ch.onopen = () => {
        if (!this.opened) {
          this.opened = true;
          this.onOpen?.();
        }
      };
      if (ch.readyState === "open" && !this.opened) {
        this.opened = true;
        this.onOpen?.();
      }
    } else if (ch.label === "fast") {
      this.fast = ch;
      ch.onmessage = (e) => {
        this.lastRx = performance.now();
        if (e.data instanceof ArrayBuffer) this.onFast?.(e.data);
      };
    }
  }

  private waitIce(): Promise<void> {
    return new Promise((res) => {
      if (this.pc.iceGatheringState === "complete") return res();
      const t = setTimeout(done, 4500);
      const h = () => {
        if (this.pc.iceGatheringState === "complete") done();
      };
      function done() {
        clearTimeout(t);
        res();
      }
      this.pc.addEventListener("icegatheringstatechange", h);
    });
  }

  /** host side: make an invitation */
  async createInvite(): Promise<string> {
    this.wire(this.pc.createDataChannel("rel", { ordered: true }));
    this.wire(this.pc.createDataChannel("fast", { ordered: false, maxRetransmits: 0 }));
    await this.pc.setLocalDescription(await this.pc.createOffer());
    await this.waitIce();
    return packSdp(this.pc.localDescription!.sdp);
  }

  /** guest side: take an invitation, produce a response */
  async acceptInvite(code: string): Promise<string> {
    await this.pc.setRemoteDescription(unpackSdp(code, "offer"));
    await this.pc.setLocalDescription(await this.pc.createAnswer());
    await this.waitIce();
    return packSdp(this.pc.localDescription!.sdp);
  }

  /** host side: finish with the guest's response */
  async acceptAnswer(code: string) {
    await this.pc.setRemoteDescription(unpackSdp(code, "answer"));
  }

  sendRel(m: Msg): boolean {
    if (this.rel?.readyState !== "open") return false;
    try {
      this.rel.send(JSON.stringify(m));
      return true;
    } catch {
      return false;
    }
  }
  sendFast(b: ArrayBuffer): boolean {
    const ch = this.fast;
    if (!ch || ch.readyState !== "open" || ch.bufferedAmount > 64 * 1024) return false;
    try {
      ch.send(b);
      return true;
    } catch {
      return false;
    }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.state = "closed";
    try {
      this.rel?.close();
      this.fast?.close();
      this.pc.close();
    } catch {
      /* ignore */
    }
  }
}
