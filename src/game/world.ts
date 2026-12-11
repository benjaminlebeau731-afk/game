import * as THREE from "three";
import { TextureSet, rand, Tex } from "./textures";

export interface Collider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  dead?: boolean;
  pass?: boolean; // bullets & sight pass through (fences)
  barrel?: Barrel;
  kind: string;
}

export interface Barrel {
  mesh: THREE.Object3D;
  collider: Collider;
  hp: number;
  pos: THREE.Vector3;
  exploded: boolean;
}

export interface RayHit {
  t: number;
  nx: number;
  ny: number;
  nz: number;
  collider: Collider | null;
}

// ---------------------------------------------------------------------------
// geometry helpers
// ---------------------------------------------------------------------------
const geoCache = new Map<string, THREE.BoxGeometry>();
export function boxGeo(w: number, h: number, d: number, tile: number) {
  const key = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}|${tile}`;
  let g = geoCache.get(key);
  if (g) return g;
  g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const dims = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / tile, (uv.getY(i) * dims[f][1]) / tile);
    }
  }
  geoCache.set(key, g);
  return g;
}

export const HALF = 60; // arena half size

// ---------------------------------------------------------------------------
// Navigation grid (flow field towards the player)
// ---------------------------------------------------------------------------
export class Nav {
  size = HALF * 2;
  cell = 1;
  blocked = new Uint8Array(this.size * this.size);
  dist = new Int16Array(this.size * this.size);
  private queue = new Int32Array(this.size * this.size);
  private lastCell = -2;
  private static DX = [1, -1, 0, 0, 1, 1, -1, -1];
  private static DZ = [0, 0, 1, -1, 1, -1, 1, -1];

  build(colliders: Collider[]) {
    const pad = 0.5;
    for (const c of colliders) {
      if (c.dead) continue;
      if (c.maxY <= 0.45 || c.minY >= 1.8) continue;
      const x0 = Math.max(0, Math.floor(c.minX - pad + HALF));
      const x1 = Math.min(this.size - 1, Math.floor(c.maxX + pad + HALF));
      const z0 = Math.max(0, Math.floor(c.minZ - pad + HALF));
      const z1 = Math.min(this.size - 1, Math.floor(c.maxZ + pad + HALF));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.blocked[z * this.size + x] = 1;
    }
    this.dist.fill(-1);
  }

  idx(x: number, z: number) {
    const cx = Math.floor(x + HALF);
    const cz = Math.floor(z + HALF);
    if (cx < 0 || cz < 0 || cx >= this.size || cz >= this.size) return -1;
    return cz * this.size + cx;
  }

  compute(px: number, pz: number) {
    let start = this.idx(px, pz);
    if (start < 0) return;
    if (start === this.lastCell) return;
    this.lastCell = start;
    if (this.blocked[start]) {
      // search outward for nearest free cell
      const sx = start % this.size;
      const sz = Math.floor(start / this.size);
      let found = -1;
      for (let r = 1; r < 10 && found < 0; r++) {
        for (let dz = -r; dz <= r && found < 0; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            const x = sx + dx;
            const z = sz + dz;
            if (x < 0 || z < 0 || x >= this.size || z >= this.size) continue;
            if (!this.blocked[z * this.size + x]) {
              found = z * this.size + x;
              break;
            }
          }
        }
      }
      if (found < 0) return;
      start = found;
    }
    this.dist.fill(-1);
    let head = 0;
    let tail = 0;
    this.queue[tail++] = start;
    this.dist[start] = 0;
    const S = this.size;
    while (head < tail) {
      const c = this.queue[head++];
      const cx = c % S;
      const cz = (c / S) | 0;
      const d = this.dist[c];
      for (let k = 0; k < 8; k++) {
        const nx = cx + Nav.DX[k];
        const nz = cz + Nav.DZ[k];
        if (nx < 0 || nz < 0 || nx >= S || nz >= S) continue;
        const ni = nz * S + nx;
        if (this.dist[ni] >= 0 || this.blocked[ni]) continue;
        if (k >= 4) {
          if (this.blocked[cz * S + nx] || this.blocked[nz * S + cx]) continue;
        }
        this.dist[ni] = d + 1;
        this.queue[tail++] = ni;
      }
    }
  }

  /** direction (x,z) the enemy should walk to approach the target */
  dir(x: number, z: number, out: { x: number; z: number }): boolean {
    const c = this.idx(x, z);
    if (c < 0) return false;
    const S = this.size;
    const cx = c % S;
    const cz = (c / S) | 0;
    let best = this.dist[c] < 0 ? 32000 : this.dist[c];
    let bx = -1;
    let bz = -1;
    for (let k = 0; k < 8; k++) {
      const nx = cx + Nav.DX[k];
      const nz = cz + Nav.DZ[k];
      if (nx < 0 || nz < 0 || nx >= S || nz >= S) continue;
      const ni = nz * S + nx;
      const d = this.dist[ni];
      if (d < 0) continue;
      if (k >= 4 && (this.blocked[cz * S + nx] || this.blocked[nz * S + cx])) continue;
      if (d < best) {
        best = d;
        bx = nx;
        bz = nz;
      }
    }
    if (bx < 0) return false;
    const tx = bx + 0.5 - HALF;
    const tz = bz + 0.5 - HALF;
    const dx = tx - x;
    const dz = tz - z;
    const l = Math.hypot(dx, dz) || 1;
    out.x = dx / l;
    out.z = dz / l;
    return true;
  }
}

// ---------------------------------------------------------------------------
// World
// ---------------------------------------------------------------------------
export class World {
  scene: THREE.Scene;
  T: TextureSet;
  colliders: Collider[] = [];
  barrels: Barrel[] = [];
  nav = new Nav();
  spawnPoints: THREE.Vector3[] = [];
  mats: Record<string, THREE.MeshStandardMaterial> = {};
  private tintCache = new Map<string, THREE.MeshStandardMaterial>();

  constructor(scene: THREE.Scene, T: TextureSet) {
    this.scene = scene;
    this.T = T;
    this.makeMaterials();
    this.build();
    this.nav.build(this.colliders);
  }

  // ----- materials ---------------------------------------------------------
  private std(tex: Tex | undefined, o: THREE.MeshStandardMaterialParameters & { bump?: number } = {}) {
    const { bump, ...rest } = o;
    const m = new THREE.MeshStandardMaterial({
      map: tex?.map,
      bumpMap: tex?.bump,
      bumpScale: bump ?? 1.2,
      roughness: 0.9,
      metalness: 0,
      ...rest,
    });
    return m;
  }

  private makeMaterials() {
    const T = this.T;
    const m = this.mats;
    m.concrete = this.std(T.concrete, { color: 0xd8d4cc });
    m.concreteDark = this.std(T.concrete, { color: 0x8c8a85 });
    m.plaster = this.std(T.concrete, { color: 0xe6d3a8 });
    m.plasterWhite = this.std(T.concrete, { color: 0xe9e6de });
    m.brick = this.std(T.brick, { color: 0xffffff, bump: 2 });
    m.wood = this.std(T.wood, { color: 0xffffff });
    m.sandbag = this.std(T.sandbag, { color: 0xffffff, bump: 2 });
    m.asphalt = this.std(T.asphalt, { color: 0xffffff, roughness: 0.85 });
    m.metal = new THREE.MeshStandardMaterial({ color: 0x4a4e52, metalness: 0.8, roughness: 0.45 });
    m.metalDark = new THREE.MeshStandardMaterial({ color: 0x1f2124, metalness: 0.7, roughness: 0.5 });
    m.rust = new THREE.MeshStandardMaterial({ color: 0x6b3f2a, metalness: 0.6, roughness: 0.8 });
    m.rubber = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.95 });
    m.glass = new THREE.MeshStandardMaterial({ color: 0x1a2a33, metalness: 0.9, roughness: 0.08 });
    m.olive = new THREE.MeshStandardMaterial({ color: 0x4b5233, roughness: 0.75, metalness: 0.2 });
    m.canvas = new THREE.MeshStandardMaterial({ color: 0x5a5f3c, roughness: 0.95, side: THREE.DoubleSide });
    m.bark = new THREE.MeshStandardMaterial({ color: 0x4a3d2e, roughness: 1 });
    m.rock = this.std(T.concrete, { color: 0x9a8d78, bump: 3 });
    m.hazard = new THREE.MeshStandardMaterial({ map: T.hazard, roughness: 0.7 });
    m.lamp = new THREE.MeshBasicMaterial({ color: 0xfff2d0 }) as any;
    m.fence = new THREE.MeshStandardMaterial({
      map: T.fence,
      transparent: true,
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      metalness: 0.6,
      roughness: 0.5,
    });
  }

  tint(key: string, hex: number, rough = 0.5, metal = 0.7) {
    let m = this.tintCache.get(key + hex);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal });
      this.tintCache.set(key + hex, m);
    }
    return m;
  }

  // ----- primitive builders ------------------------------------------------
  bx(
    cx: number,
    y0: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    o: { collide?: boolean; cast?: boolean; receive?: boolean; tile?: number; pass?: boolean; kind?: string; parent?: THREE.Object3D } = {}
  ) {
    const mesh = new THREE.Mesh(boxGeo(w, h, d, o.tile ?? 3), mat);
    mesh.position.set(cx, y0 + h / 2, cz);
    mesh.castShadow = o.cast ?? true;
    mesh.receiveShadow = o.receive ?? true;
    (o.parent ?? this.scene).add(mesh);
    if (o.collide ?? true) {
      this.colliders.push({
        minX: cx - w / 2,
        maxX: cx + w / 2,
        minY: y0,
        maxY: y0 + h,
        minZ: cz - d / 2,
        maxZ: cz + d / 2,
        pass: o.pass,
        kind: o.kind ?? "wall",
      });
    }
    return mesh;
  }

  addCollider(minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number, kind = "prop", pass = false) {
    const c: Collider = { minX, maxX, minY, maxY, minZ, maxZ, kind, pass };
    this.colliders.push(c);
    return c;
  }

  wall(
    axis: "x" | "z",
    a0: number,
    a1: number,
    fixed: number,
    thick: number,
    H: number,
    mat: THREE.Material,
    openings: { a: number; b: number; bottom: number; top: number }[] = [],
    y0 = 0,
    tile = 3
  ) {
    const seg = (s0: number, s1: number, ya: number, yb: number) => {
      if (s1 - s0 < 0.01 || yb - ya < 0.01) return;
      const mid = (s0 + s1) / 2;
      const len = s1 - s0;
      if (axis === "x") this.bx(mid, ya, fixed, len, yb - ya, thick, mat, { tile });
      else this.bx(fixed, ya, mid, thick, yb - ya, len, mat, { tile });
    };
    const ops = [...openings].sort((p, q) => p.a - q.a);
    let cur = a0;
    for (const o of ops) {
      seg(cur, o.a, y0, y0 + H);
      if (o.bottom > 0) seg(o.a, o.b, y0, y0 + o.bottom);
      if (o.top < H) seg(o.a, o.b, y0 + o.top, y0 + H);
      cur = o.b;
    }
    seg(cur, a1, y0, y0 + H);
  }

  building(cfg: {
    cx: number;
    cz: number;
    w: number;
    d: number;
    H: number;
    mat: THREE.Material;
    n?: { a: number; b: number; bottom: number; top: number }[];
    s?: { a: number; b: number; bottom: number; top: number }[];
    e?: { a: number; b: number; bottom: number; top: number }[];
    w_?: { a: number; b: number; bottom: number; top: number }[];
    parapet?: { gapSide?: "e" | "w" | "n" | "s"; gapA?: number; gapB?: number };
    tile?: number;
  }) {
    const { cx, cz, w, d, H, mat } = cfg;
    const t = 0.4;
    const x0 = cx - w / 2;
    const x1 = cx + w / 2;
    const z0 = cz - d / 2;
    const z1 = cz + d / 2;
    const rel = (arr: any[] | undefined, c: number) => (arr ?? []).map((o) => ({ ...o, a: o.a + c, b: o.b + c }));
    const tile = cfg.tile ?? 3;
    this.wall("x", x0 - t / 2, x1 + t / 2, z0, t, H, mat, rel(cfg.n, cx), 0, tile);
    this.wall("x", x0 - t / 2, x1 + t / 2, z1, t, H, mat, rel(cfg.s, cx), 0, tile);
    this.wall("z", z0 + t / 2, z1 - t / 2, x1, t, H, mat, rel(cfg.e, cz), 0, tile);
    this.wall("z", z0 + t / 2, z1 - t / 2, x0, t, H, mat, rel(cfg.w_, cz), 0, tile);
    // roof slab
    this.bx(cx, H, cz, w + t, 0.35, d + t, this.mats.concreteDark, { tile: 4 });
    // interior floor
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), this.mats.concreteDark);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(cx, 0.03, cz);
    floor.receiveShadow = true;
    this.scene.add(floor);
    // parapet
    if (cfg.parapet) {
      const p = cfg.parapet;
      const top = H + 0.35;
      const gapS = p.gapSide;
      const pm = this.mats.concrete;
      const par = (axis: "x" | "z", a0: number, a1: number, fixed: number, side: string) => {
        const ops = gapS === side ? [{ a: p.gapA!, b: p.gapB!, bottom: 0, top: 0 }] : [];
        // gap = no wall: emulate by using opening with bottom 0, top 0 => full removal
        this.wall(axis, a0, a1, fixed, 0.3, 1.0, pm, ops.map((o) => ({ a: o.a, b: o.b, bottom: 0, top: 1.0 })), top, 2);
      };
      par("x", x0 - t / 2, x1 + t / 2, z0 - 0.0, "n");
      par("x", x0 - t / 2, x1 + t / 2, z1 + 0.0, "s");
      par("z", z0, z1, x1, "e");
      par("z", z0, z1, x0, "w");
    }
  }

  stairs(x: number, z: number, dir: "+x" | "-x" | "+z" | "-z", width: number, top: number, run = 0.55, mat?: THREE.Material) {
    const m = mat ?? this.mats.concrete;
    const n = Math.ceil(top / 0.4);
    const rise = top / n;
    for (let i = 0; i < n; i++) {
      // (x,z) is the TOP of the flight (attached to the wall / platform); dir = direction of descent
      const h = top - rise * i;
      const mid = (i + 0.5) * run;
      if (dir === "+x") this.bx(x + mid, 0, z, run, h, width, m, { tile: 2 });
      else if (dir === "-x") this.bx(x - mid, 0, z, run, h, width, m, { tile: 2 });
      else if (dir === "+z") this.bx(x, 0, z + mid, width, h, run, m, { tile: 2 });
      else this.bx(x, 0, z - mid, width, h, run, m, { tile: 2 });
    }
  }

  // ----- props -------------------------------------------------------------
  crate(x: number, z: number, s = 1, y = 0, rotY = 0) {
    const mesh = new THREE.Mesh(boxGeo(s, s, s, s), this.mats.wood);
    mesh.position.set(x, y + s / 2, z);
    mesh.rotation.y = rotY;
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
    if (Math.abs(rotY) < 0.01) this.addCollider(x - s / 2, x + s / 2, y, y + s, z - s / 2, z + s / 2, "crate");
    else {
      const r = (s / 2) * (Math.abs(Math.cos(rotY)) + Math.abs(Math.sin(rotY)));
      this.addCollider(x - r, x + r, y, y + s, z - r, z + r, "crate");
    }
  }

  container(x: number, z: number, color: string, alongX = true, level = 0) {
    const L = 12.2;
    const W = 2.44;
    const H = 2.6;
    const tex = this.T.containers[color];
    const mat = this.std(tex, { color: 0xcfcfcf, metalness: 0.2, roughness: 0.8, bump: 1 });
    const w = alongX ? L : W;
    const d = alongX ? W : L;
    const y0 = level * H;
    this.bx(x, y0, z, w, H, d, mat, { tile: 6, kind: "container" });
    // corner castings and door end details
    const cm = this.mats.metalDark;
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        for (const yy of [0, H - 0.16]) {
          this.bx(x + sx * (w / 2 - 0.09), y0 + yy, z + sz * (d / 2 - 0.09), 0.2, 0.18, 0.2, cm, { collide: false, cast: false });
        }
    // door rods at one end
    const endSign = 1;
    for (const off of [-0.7, -0.25, 0.25, 0.7]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, H - 0.3, 6), this.mats.metal);
      if (alongX) rod.position.set(x + endSign * (w / 2 + 0.03), y0 + H / 2, z + off);
      else rod.position.set(x + off, y0 + H / 2, z + endSign * (d / 2 + 0.03));
      this.scene.add(rod);
    }
  }

  barrel(x: number, z: number, kind: "red" | "blue" | "green", y = 0) {
    const T = this.T;
    const tex = kind === "red" ? T.barrelRed : kind === "blue" ? T.barrelBlue : T.barrelGreen;
    const side = new THREE.MeshStandardMaterial({ map: tex, metalness: 0.6, roughness: 0.5 });
    const cap = new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.8, roughness: 0.5 });
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.95, 20), [side, cap, cap]);
    body.rotation.y = rand() * 6.28;
    body.position.y = 0.475;
    body.castShadow = body.receiveShadow = true;
    g.add(body);
    const ringMat = new THREE.MeshStandardMaterial({
      color: kind === "red" ? 0x8d1f16 : kind === "blue" ? 0x203c5b : 0x2f4a2e,
      metalness: 0.6,
      roughness: 0.5,
    });
    for (const yy of [0.22, 0.72]) {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.305, 0.305, 0.045, 20), ringMat);
      r.position.y = yy;
      g.add(r);
    }
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.03, 16), cap);
    lid.position.y = 0.955;
    g.add(lid);
    const bung = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.04, 8), this.mats.metal);
    bung.position.set(0.12, 0.98, 0.05);
    g.add(bung);
    g.position.set(x, y, z);
    this.scene.add(g);
    const c = this.addCollider(x - 0.3, x + 0.3, y, y + 0.95, z - 0.3, z + 0.3, "barrel");
    if (kind === "red") {
      const b: Barrel = { mesh: g, collider: c, hp: 30, pos: new THREE.Vector3(x, y + 0.5, z), exploded: false };
      c.barrel = b;
      this.barrels.push(b);
    }
  }

  sandbags(x: number, z: number, len: number, alongX: boolean, layers = 4) {
    const bagL = 0.62;
    const bagH = 0.22;
    const bagW = 0.4;
    const count = Math.ceil(len / bagL);
    const total = count * layers;
    const geo = new THREE.SphereGeometry(0.5, 10, 8);
    const inst = new THREE.InstancedMesh(geo, this.mats.sandbag, total * 2);
    inst.castShadow = inst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    let n = 0;
    for (let l = 0; l < layers; l++) {
      for (let i = 0; i < count; i++) {
        for (const row of [-1, 1]) {
          const along = (i - count / 2 + 0.5) * bagL + (l % 2 ? bagL / 2 : 0) + (rand() - 0.5) * 0.03;
          const across = row * (bagW / 2 - 0.02) + (rand() - 0.5) * 0.02;
          dummy.position.set(alongX ? x + along : x + across, bagH / 2 + l * (bagH * 0.92), alongX ? z + across : z + along);
          dummy.rotation.set((rand() - 0.5) * 0.1, alongX ? 0 : Math.PI / 2, (rand() - 0.5) * 0.08);
          dummy.rotation.y += (rand() - 0.5) * 0.1;
          dummy.scale.set(bagL * 1.05, bagH * 1.15, bagW * 1.05);
          dummy.updateMatrix();
          inst.setMatrixAt(n++, dummy.matrix);
        }
      }
    }
    inst.count = n;
    this.scene.add(inst);
    const h = layers * bagH * 0.92 + 0.05;
    const hw = bagW;
    if (alongX) this.addCollider(x - len / 2, x + len / 2, 0, h, z - hw, z + hw, "sandbag");
    else this.addCollider(x - hw, x + hw, 0, h, z - len / 2, z + len / 2, "sandbag");
  }

  jersey(x: number, z: number, alongX: boolean) {
    const shape = new THREE.Shape();
    shape.moveTo(-0.3, 0);
    shape.lineTo(0.3, 0);
    shape.lineTo(0.3, 0.2);
    shape.lineTo(0.12, 0.8);
    shape.lineTo(-0.12, 0.8);
    shape.lineTo(-0.3, 0.2);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 3, bevelEnabled: false });
    geo.translate(0, 0, -1.5);
    // uv fix: planar-ish
    const mesh = new THREE.Mesh(geo, this.mats.concrete);
    mesh.position.set(x, 0, z);
    if (alongX) mesh.rotation.y = Math.PI / 2;
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
    if (alongX) this.addCollider(x - 1.5, x + 1.5, 0, 0.8, z - 0.3, z + 0.3, "barrier");
    else this.addCollider(x - 0.3, x + 0.3, 0, 0.8, z - 1.5, z + 1.5, "barrier");
  }

  wheel(g: THREE.Object3D, x: number, y: number, z: number, r: number, wdt: number) {
    const w = new THREE.Group();
    const tyre = new THREE.Mesh(new THREE.CylinderGeometry(r, r, wdt, 20), this.mats.rubber);
    tyre.rotation.x = Math.PI / 2;
    tyre.castShadow = true;
    w.add(tyre);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, wdt + 0.02, 12), this.mats.metal);
    hub.rotation.x = Math.PI / 2;
    w.add(hub);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.2, r * 0.2, wdt + 0.05, 8), this.mats.metalDark);
    cap.rotation.x = Math.PI / 2;
    w.add(cap);
    w.position.set(x, y, z);
    g.add(w);
  }

  truck(x: number, z: number, alongX: boolean, body = 0x4b5233, rot = 0) {
    const g = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial({ color: body, roughness: 0.7, metalness: 0.35 });
    const add = (w: number, h: number, d: number, px: number, py: number, pz: number, m: THREE.Material = paint) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(px, py, pz);
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
      return mesh;
    };
    add(7.0, 0.35, 1.8, 0, 0.75, 0, this.mats.metalDark); // chassis
    add(2.1, 1.7, 2.4, 2.45, 1.85, 0); // cab
    add(1.4, 1.0, 2.3, 3.85, 1.4, 0); // hood
    add(0.15, 0.6, 2.5, 4.62, 0.95, 0, this.mats.metalDark); // bumper
    add(0.1, 0.55, 1.6, 4.58, 1.45, 0, this.mats.metalDark); // grille
    add(0.05, 0.75, 2.0, 3.52, 2.3, 0, this.mats.glass).rotation.z = 0.0;
    add(0.06, 0.8, 2.2, 3.5, 2.35, 0, this.mats.glass); // windshield
    add(1.4, 0.7, 2.42, 2.4, 2.4, 0, this.mats.glass).scale.set(0.9, 1, 1);
    // headlights
    for (const s of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 12), this.mats.glass);
      hl.rotation.z = Math.PI / 2;
      hl.position.set(4.58, 1.55, s * 0.9);
      g.add(hl);
      add(1.3, 0.12, 0.2, 3.8, 0.9, s * 1.25, this.mats.metalDark); // fenders
    }
    // cargo bed
    add(4.3, 0.2, 2.5, -1.3, 1.0, 0, this.mats.metalDark);
    // canvas tilt: half cylinder with its axis along x, bulging upwards
    const archGeo = new THREE.CylinderGeometry(1.25, 1.25, 4.3, 20, 1, true, -Math.PI / 2, Math.PI);
    archGeo.rotateZ(Math.PI / 2);
    archGeo.rotateX(-Math.PI / 2);
    const arch2 = new THREE.Mesh(archGeo, this.mats.canvas);
    arch2.position.set(-1.3, 1.1, 0);
    arch2.castShadow = true;
    g.add(arch2);
    for (const ex of [-1, 1]) {
      const capG = new THREE.CircleGeometry(1.25, 20, 0, Math.PI);
      capG.rotateY(Math.PI / 2);
      const cap = new THREE.Mesh(capG, this.mats.canvas);
      cap.position.set(-1.3 + ex * 2.15, 1.1, 0);
      g.add(cap);
    }
    for (const px of [-3.4, -2.3, -1.3, -0.3, 0.8]) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.04, 6, 20, Math.PI), this.mats.metalDark);
      rib.rotation.y = Math.PI / 2;
      rib.position.set(px, 1.1, 0);
      g.add(rib);
    }
    // wheels
    for (const wx of [3.4, -0.1, -1.6, -3.0]) {
      for (const s of [-1, 1]) this.wheel(g, wx, 0.55, s * 1.12, 0.55, 0.38);
    }
    g.children.forEach((c) => (c.position.x -= 0.6));
    g.position.set(x, 0, z);
    g.rotation.y = alongX ? rot : Math.PI / 2 + rot;
    this.scene.add(g);
    const hl = 4.25;
    const hw = 1.35;
    this.addCollider(x - (alongX ? hl : hw), x + (alongX ? hl : hw), 0, 3.0, z - (alongX ? hw : hl), z + (alongX ? hw : hl), "vehicle");
  }

  car(x: number, z: number, alongX: boolean, color: number) {
    const g = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.7 });
    const add = (w: number, h: number, d: number, px: number, py: number, pz: number, m: THREE.Material = paint) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(px, py, pz);
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
      return mesh;
    };
    add(4.4, 0.65, 1.8, 0, 0.62, 0);
    add(2.3, 0.62, 1.64, -0.2, 1.2, 0);
    add(2.1, 0.5, 1.68, -0.2, 1.22, 0, this.mats.glass);
    add(0.1, 0.25, 1.7, 2.2, 0.55, 0, this.mats.metalDark);
    add(0.1, 0.25, 1.7, -2.2, 0.55, 0, this.mats.metalDark);
    for (const wx of [1.4, -1.4]) for (const s of [-1, 1]) this.wheel(g, wx, 0.34, s * 0.85, 0.34, 0.25);
    g.position.set(x, 0, z);
    g.rotation.y = alongX ? 0 : Math.PI / 2;
    this.scene.add(g);
    this.addCollider(x - (alongX ? 2.2 : 0.9), x + (alongX ? 2.2 : 0.9), 0, 1.5, z - (alongX ? 0.9 : 2.2), z + (alongX ? 0.9 : 2.2), "vehicle");
  }

  lightPole(x: number, z: number) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 8, 8), this.mats.metal);
    pole.position.y = 4;
    pole.castShadow = true;
    g.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.1), this.mats.metal);
    arm.position.set(0.8, 7.9, 0);
    g.add(arm);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.1, 0.3), this.mats.lamp);
    lamp.position.set(1.4, 7.82, 0);
    g.add(lamp);
    g.position.set(x, 0, z);
    this.scene.add(g);
    this.addCollider(x - 0.12, x + 0.12, 0, 8, z - 0.12, z + 0.12, "pole");
  }

  tower(x: number, z: number) {
    const m = this.mats.metalDark;
    const wood = this.mats.concreteDark;
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        this.bx(x + sx * 2, 0, z + sz * 2, 0.35, 7, 0.35, m);
      }
    // braces
    for (const s of [-1, 1]) {
      for (const [ax, az] of [
        [1, 0],
        [0, 1],
      ]) {
        const len = 4.6;
        const br = new THREE.Mesh(new THREE.BoxGeometry(ax ? len : 0.1, 0.12, az ? len : 0.1), m);
        br.position.set(x + (az ? s * 2 : 0), 3.5, z + (ax ? s * 2 : 0));
        this.scene.add(br);
      }
    }
    this.bx(x, 7, z, 5, 0.3, 5, wood, { tile: 4 });
    for (const [px, pz, w, d] of [
      [0, -2.4, 5, 0.12],
      [0, 2.4, 5, 0.12],
      [-2.4, 0, 0.12, 5],
      [2.4, 0, 0.12, 5],
    ]) {
      this.bx(x + px, 7.3, z + pz, w, 1.0, d, this.mats.metal, { collide: false });
    }
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) this.bx(x + sx * 2.35, 7.3, z + sz * 2.35, 0.12, 2.6, 0.12, m, { collide: false });
    this.bx(x, 9.9, z, 5.6, 0.25, 5.6, this.mats.rust, { collide: false });
    // searchlight
    const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 0.6, 12), m);
    sl.rotation.z = Math.PI / 2;
    sl.position.set(x, 8.3, z + 2.3);
    this.scene.add(sl);
  }

  fence(x0: number, z0: number, x1: number, z1: number) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const h = 2.4;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(len, h), this.mats.fence.clone());
    const tex = this.T.fence.clone();
    tex.needsUpdate = true;
    tex.repeat.set(len / 1.2, h / 1.2);
    (plane.material as THREE.MeshStandardMaterial).map = tex;
    plane.position.set((x0 + x1) / 2, h / 2, (z0 + z1) / 2);
    plane.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    plane.castShadow = true;
    this.scene.add(plane);
    const posts = Math.ceil(len / 3) + 1;
    for (let i = 0; i < posts; i++) {
      const t = i / (posts - 1);
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, h + 0.2, 6), this.mats.metal);
      p.position.set(x0 + (x1 - x0) * t, (h + 0.2) / 2, z0 + (z1 - z0) * t);
      this.scene.add(p);
    }
    // top rail
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, len, 6), this.mats.metal);
    rail.rotation.z = Math.PI / 2;
    rail.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    rail.rotation.order = "YXZ";
    rail.position.set((x0 + x1) / 2, h, (z0 + z1) / 2);
    this.scene.add(rail);
    const th = 0.2;
    this.addCollider(Math.min(x0, x1) - th, Math.max(x0, x1) + th, 0, h, Math.min(z0, z1) - th, Math.max(z0, z1) + th, "fence", true);
  }

  rock(x: number, z: number, s: number, collide = false) {
    const geo = new THREE.DodecahedronGeometry(1, 1);
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      p.setXYZ(i, p.getX(i) * (0.85 + rand() * 0.3), p.getY(i) * (0.85 + rand() * 0.3), p.getZ(i) * (0.85 + rand() * 0.3));
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, this.mats.rock);
    mesh.scale.set(s * (1 + rand() * 0.6), s * (0.5 + rand() * 0.3), s * (1 + rand() * 0.5));
    mesh.position.set(x, s * 0.25, z);
    mesh.rotation.y = rand() * 6;
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
    if (collide) this.addCollider(x - s * 0.8, x + s * 0.8, 0, s * 0.7, z - s * 0.8, z + s * 0.8, "rock");
  }

  deadTree(x: number, z: number, s = 1) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * s, 0.28 * s, 4.5 * s, 7), this.mats.bark);
    trunk.position.y = 2.25 * s;
    trunk.castShadow = true;
    g.add(trunk);
    for (let i = 0; i < 6; i++) {
      const len = (1.2 + rand() * 1.6) * s;
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.015 * s, 0.07 * s, len, 5), this.mats.bark);
      const a = rand() * 6.28;
      const y = (2 + rand() * 2.3) * s;
      br.position.set(Math.cos(a) * len * 0.3, y + len * 0.3, Math.sin(a) * len * 0.3);
      br.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
      br.castShadow = true;
      g.add(br);
    }
    g.position.set(x, 0, z);
    this.scene.add(g);
    this.addCollider(x - 0.25 * s, x + 0.25 * s, 0, 4, z - 0.25 * s, z + 0.25 * s, "tree");
  }

  rubble(x: number, z: number, r = 2, n = 14) {
    for (let i = 0; i < n; i++) {
      const s = 0.15 + rand() * 0.5;
      const m = new THREE.Mesh(boxGeo(s, s * (0.5 + rand() * 0.6), s * (0.6 + rand()), 1), rand() > 0.5 ? this.mats.concrete : this.mats.brick);
      const a = rand() * 6.28;
      const d = Math.sqrt(rand()) * r;
      m.position.set(x + Math.cos(a) * d, s * 0.2, z + Math.sin(a) * d);
      m.rotation.set(rand() * 0.8, rand() * 6, rand() * 0.8);
      m.castShadow = m.receiveShadow = true;
      this.scene.add(m);
    }
  }

  acUnit(x: number, y: number, z: number) {
    this.bx(x, y, z, 1.6, 1.0, 1.2, this.mats.metal, { collide: true, tile: 1 });
    const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.05, 16), this.mats.metalDark);
    fan.position.set(x, y + 1.02, z);
    this.scene.add(fan);
  }

  pallet(x: number, z: number) {
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(boxGeo(1.2, 0.04, 0.1, 1), this.mats.wood);
      b.position.set(0, 0.14, -0.4 + i * 0.4);
      g.add(b);
      const f = new THREE.Mesh(boxGeo(0.1, 0.1, 1.0, 1), this.mats.wood);
      f.position.set(-0.5 + i * 0.5, 0.07, 0);
      g.add(f);
    }
    for (let i = 0; i < 6; i++) {
      const b = new THREE.Mesh(boxGeo(0.1, 0.02, 1.0, 1), this.mats.wood);
      b.position.set(-0.55 + i * 0.22, 0.17, 0);
      g.add(b);
    }
    g.position.set(x, 0, z);
    g.rotation.y = rand() * 3;
    g.traverse((o) => (o.castShadow = o.receiveShadow = true));
    this.scene.add(g);
  }

  tires(x: number, z: number, n = 3) {
    for (let i = 0; i < n; i++) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.14, 8, 18), this.mats.rubber);
      t.rotation.x = Math.PI / 2;
      t.position.set(x + (rand() - 0.5) * 0.15, 0.14 + i * 0.28, z + (rand() - 0.5) * 0.15);
      t.castShadow = true;
      this.scene.add(t);
    }
    this.addCollider(x - 0.45, x + 0.45, 0, n * 0.28, z - 0.45, z + 0.45, "tires");
  }

  shelf(x: number, z: number, alongX: boolean, len = 4) {
    const w = alongX ? len : 0.9;
    const d = alongX ? 0.9 : len;
    const post = this.tint("shelfblue", 0x2d4d7a, 0.6, 0.5);
    const shelf = this.tint("shelforange", 0xc2641e, 0.6, 0.5);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        this.bx(x + sx * (w / 2 - 0.04), 0, z + sz * (d / 2 - 0.04), 0.08, 2.8, 0.08, post, { collide: false, cast: false });
      }
    for (const y of [0.3, 1.1, 1.9, 2.7]) this.bx(x, y, z, w, 0.06, d, shelf, { collide: false, cast: false });
    // boxes on shelves
    for (const y of [0.36, 1.16, 1.96]) {
      const n = Math.floor(len / 0.8);
      for (let i = 0; i < n; i++) {
        if (rand() < 0.25) continue;
        const bw = 0.5 + rand() * 0.2;
        const bh = 0.3 + rand() * 0.3;
        const off = (i - n / 2 + 0.5) * 0.8;
        this.bx(alongX ? x + off : x, y, alongX ? z : z + off, alongX ? bw : 0.6, bh, alongX ? 0.6 : bw, this.mats.wood, { collide: false, cast: false, tile: 0.8 });
      }
    }
    this.addCollider(x - w / 2, x + w / 2, 0, 2.8, z - d / 2, z + d / 2, "shelf");
  }

  // ----- the level ---------------------------------------------------------
  private build() {
    const T = this.T;
    const m = this.mats;

    // terrain -------------------------------------------------------------
    const SZ = 1800;
    const SEG = 180;
    const geo = new THREE.PlaneGeometry(SZ, SZ, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const hf = (x: number, z: number) => {
      const r = Math.hypot(x, z);
      const f = THREE.MathUtils.smoothstep(r, 95, 300);
      const n =
        Math.sin(x * 0.011 + 1.3) * Math.cos(z * 0.009 - 0.4) * 0.5 +
        Math.sin(x * 0.027 + z * 0.019) * 0.25 +
        Math.sin(x * 0.061 - z * 0.05 + 2) * 0.12 +
        0.6;
      return f * (18 + 70 * Math.max(0, n)) * (0.5 + f * 0.8);
    };
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = hf(x, z);
      pos.setY(i, h - 0.05);
      const nz = Math.sin(x * 0.05) * Math.sin(z * 0.043) * 0.5 + Math.sin(x * 0.13 + z * 0.11) * 0.25;
      const v = 0.85 + nz * 0.25 - Math.min(0.2, h / 400);
      c.setRGB(v, v * (0.96 + nz * 0.05), v * (0.9 + nz * 0.06));
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    T.ground.map.repeat.set(SZ / 6, SZ / 6);
    T.ground.bump!.repeat.set(SZ / 6, SZ / 6);
    const gmat = new THREE.MeshStandardMaterial({
      map: T.ground.map,
      bumpMap: T.ground.bump,
      bumpScale: 0.25,
      vertexColors: true,
      roughness: 1,
    });
    const terrain = new THREE.Mesh(geo, gmat);
    terrain.receiveShadow = true;
    this.scene.add(terrain);

    // distant ruined skyline ---------------------------------------------
    for (let i = 0; i < 46; i++) {
      const a = rand() * Math.PI * 2;
      const r = 330 + rand() * 260;
      const w = 12 + rand() * 30;
      const h = 15 + rand() * 60;
      const d = 12 + rand() * 30;
      const bx = Math.cos(a) * r;
      const bz = Math.sin(a) * r;
      const gh = hf(bx, bz);
      const mesh = new THREE.Mesh(boxGeo(w, h, d, 12), i % 3 === 0 ? m.brick : m.concrete);
      mesh.position.set(bx, gh + h / 2 - 2, bz);
      mesh.rotation.y = rand() * 3;
      this.scene.add(mesh);
    }
    for (let i = 0; i < 50; i++) {
      const a = rand() * Math.PI * 2;
      const r = 70 + rand() * 90;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      this.rock(x, z, 0.8 + rand() * 3);
      if (rand() < 0.35) this.deadTree(Math.cos(a + 0.2) * (r + 8), Math.sin(a + 0.2) * (r + 8), 0.8 + rand() * 0.6);
    }

    // perimeter ----------------------------------------------------------
    const WH = 4.6;
    this.bx(0, 0, -HALF, HALF * 2 + 1, WH, 1, m.concrete, { tile: 4 });
    this.bx(0, 0, HALF, HALF * 2 + 1, WH, 1, m.concrete, { tile: 4 });
    this.bx(-HALF, 0, 0, 1, WH, HALF * 2, m.concrete, { tile: 4 });
    this.bx(HALF, 0, 0, 1, WH, HALF * 2, m.concrete, { tile: 4 });
    for (let i = -HALF; i <= HALF; i += 10) {
      for (const [px, pz] of [
        [i, -HALF + 0.55],
        [i, HALF - 0.55],
        [-HALF + 0.55, i],
        [HALF - 0.55, i],
      ]) {
        this.bx(px, 0, pz, 0.9, WH + 0.5, 0.9, m.concreteDark, { collide: false, tile: 2 });
      }
    }
    // barbed wire coils on top of the wall
    const wireMat = new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 0.9, roughness: 0.4 });
    for (const [x0, z0, x1, z1] of [
      [-HALF, -HALF, HALF, -HALF],
      [-HALF, HALF, HALF, HALF],
      [-HALF, -HALF, -HALF, HALF],
      [HALF, -HALF, HALF, HALF],
    ]) {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, len, 8, 1, true), wireMat);
      coil.material = new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 0.9, roughness: 0.4, wireframe: true });
      coil.rotation.set(0, 0, Math.PI / 2);
      if (z0 === z1) coil.rotation.set(0, 0, Math.PI / 2);
      else coil.rotation.set(Math.PI / 2, 0, 0);
      coil.position.set((x0 + x1) / 2, WH + 0.3, (z0 + z1) / 2);
      this.scene.add(coil);
    }
    for (const [tx, tz] of [
      [-54, -54],
      [54, -54],
      [-54, 54],
      [54, 54],
    ])
      this.tower(tx, tz);

    // roads --------------------------------------------------------------
    const road = (cx: number, cz: number, w: number, d: number) => {
      const mat = m.asphalt.clone();
      mat.map = T.asphalt.map.clone();
      mat.map.needsUpdate = true;
      mat.map.repeat.set(w / 5, d / 5);
      mat.bumpMap = T.asphalt.bump!.clone();
      mat.bumpMap.needsUpdate = true;
      mat.bumpMap.repeat.set(w / 5, d / 5);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
      p.rotation.x = -Math.PI / 2;
      p.position.set(cx, 0.02, cz);
      p.receiveShadow = true;
      this.scene.add(p);
    };
    road(0, 38, HALF * 2, 9);
    road(0, 0, 9, 80);
    const line = new THREE.MeshStandardMaterial({ color: 0xd8c040, roughness: 0.8 });
    for (let x = -57; x < 57; x += 6) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.18), line);
      l.rotation.x = -Math.PI / 2;
      l.position.set(x, 0.035, 38);
      this.scene.add(l);
    }
    for (let z = -38; z < 33; z += 6) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 3), line);
      l.rotation.x = -Math.PI / 2;
      l.position.set(0, 0.035, z);
      this.scene.add(l);
    }

    // ---- WAREHOUSE (west-north) ------------------------------------------
    const wx = -30;
    const wz = -24;
    const bigWin = (a: number, b: number) => ({ a, b, bottom: 3.6, top: 5.2 });
    this.building({
      cx: wx,
      cz: wz,
      w: 30,
      d: 18,
      H: 6.5,
      mat: m.plaster,
      s: [
        { a: -3, b: 3, bottom: 0, top: 4.2 },
        bigWin(-12, -9),
        bigWin(-7, -5),
        bigWin(6, 8.5),
        bigWin(10.5, 13),
      ],
      n: [{ a: 3, b: 7, bottom: 0, top: 3.6 }, bigWin(-13, -10), bigWin(-8, -5), bigWin(-2, 1), bigWin(10, 13)],
      e: [
        { a: -2, b: 2, bottom: 0, top: 2.6 },
        { a: -7, b: -5, bottom: 1.2, top: 2.4 },
        { a: 4.5, b: 6.5, bottom: 1.2, top: 2.4 },
      ],
      w_: [
        { a: -3, b: 0.5, bottom: 0, top: 3.2 },
        { a: 4, b: 6, bottom: 1.2, top: 2.4 },
      ],
      parapet: { gapSide: "e", gapA: wz + 1.5, gapB: wz + 4.5 },
      tile: 3,
    });
    // exterior stairs up the east side to roof (rises to the east -> west)
    this.stairs(wx + 15.2, wz + 3, "+x", 2.4, 6.85, 0.55, m.concrete);
    // roof clutter
    this.acUnit(wx - 8, 6.85, wz + 3);
    this.acUnit(wx - 5, 6.85, wz + 3);
    this.acUnit(wx + 6, 6.85, wz - 4);
    // interior lighting strips + trusses
    for (let i = -12; i <= 12; i += 6) {
      this.bx(wx + i, 6.0, wz - 4, 0.3, 0.1, 10, m.lamp as any, { collide: false, cast: false });
      this.bx(wx + i, 6.0, wz + 4, 0.3, 0.1, 10, m.lamp as any, { collide: false, cast: false });
      this.bx(wx + i + 3, 5.7, wz, 0.25, 0.3, 17.4, m.metalDark, { collide: false, cast: false });
    }
    // mezzanine
    this.bx(wx - 8, 3.0, wz - 6, 14, 0.25, 5, m.metal, { tile: 2, kind: "platform" });
    for (const px of [-14.5, -8, -1.5]) {
      for (const pz of [-8.2, -3.8]) this.bx(wx + px + 0.5, 0, wz + pz, 0.25, 3.0, 0.25, m.metalDark);
    }
    this.bx(wx - 8, 3.25, wz - 3.55, 14, 0.9, 0.06, m.hazard, { collide: false, cast: false, tile: 1 });
    this.stairs(wx - 12, wz - 3.5, "+z", 1.6, 3.25, 0.55, m.metal);
    // shelving rows
    this.shelf(wx + 4, wz - 5, true, 8);
    this.shelf(wx + 4, wz + 5.5, true, 8);
    this.shelf(wx + 11, wz + 1, false, 6);
    // crates in warehouse
    this.crate(wx - 6, wz + 5, 1.2);
    this.crate(wx - 4.7, wz + 5, 1.0);
    this.crate(wx - 5.5, wz + 5.1, 0.9, 1.2);
    this.crate(wx - 10, wz + 3, 1.0);
    this.crate(wx - 12, wz + 6, 1.4);
    this.pallet(wx + 2, wz + 1);
    this.barrel(wx - 13, wz + 7, "green");
    this.barrel(wx - 12.2, wz + 7.4, "red");
    this.barrel(wx + 12.5, wz - 7, "red");
    this.barrel(wx + 12.5, wz - 6.2, "blue");

    // ---- OFFICE (north-east) ----------------------------------------------
    const ox = 30;
    const oz = -30;
    this.building({
      cx: ox,
      cz: oz,
      w: 18,
      d: 14,
      H: 3.8,
      mat: m.brick,
      s: [
        { a: -6, b: -3.5, bottom: 0, top: 2.8 },
        { a: -1.5, b: 1.5, bottom: 1.0, top: 2.5 },
        { a: 3.5, b: 6.5, bottom: 1.0, top: 2.5 },
      ],
      n: [
        { a: -5, b: -2, bottom: 1.0, top: 2.5 },
        { a: 2, b: 5, bottom: 1.0, top: 2.5 },
      ],
      e: [
        { a: -3, b: 0, bottom: 1.0, top: 2.5 },
        { a: 2.5, b: 5, bottom: 1.0, top: 2.5 },
      ],
      w_: [
        { a: -1, b: 1.5, bottom: 0, top: 2.8 },
        { a: 3.5, b: 5.5, bottom: 1.0, top: 2.5 },
      ],
      parapet: { gapSide: "w", gapA: oz + 2, gapB: oz + 5 },
      tile: 2.2,
    });
    this.stairs(ox - 9.2, oz + 3.5, "-x", 2.2, 4.2, 0.55, m.concrete);
    this.wall("x", ox - 3, ox + 3, oz + 0.5, 0.3, 3.8, m.plasterWhite, [{ a: ox - 0.5, b: ox + 1.2, bottom: 0, top: 2.7 }]);
    this.wall("z", oz + 0.5, oz + 6, ox + 3, 0.3, 3.8, m.plasterWhite, [{ a: oz + 3, b: oz + 4.3, bottom: 0, top: 2.7 }]);
    // desks
    for (const [dx, dz] of [
      [-6, 3],
      [-6, -3],
      [6, -3],
      [6, 2.5],
    ]) {
      this.bx(ox + dx, 0, oz + dz, 1.6, 0.75, 0.8, m.wood, { tile: 1 });
      this.bx(ox + dx, 0.75, oz + dz - 0.1, 0.5, 0.35, 0.05, m.metalDark, { collide: false, tile: 1 });
    }
    this.acUnit(ox + 4, 4.15, oz - 3);
    this.rubble(ox + 9.5, oz + 7.5, 2.5, 18);

    // ---- GUARD HOUSE ----------------------------------------------------
    const gx = 30;
    const gz = 20;
    this.building({
      cx: gx,
      cz: gz,
      w: 8,
      d: 6,
      H: 3.1,
      mat: m.plasterWhite,
      n: [{ a: -1, b: 1, bottom: 0, top: 2.6 }, { a: 2, b: 3.2, bottom: 1.0, top: 2.3 }],
      s: [{ a: -3, b: -1.5, bottom: 1.0, top: 2.3 }, { a: 1.5, b: 3, bottom: 1.0, top: 2.3 }],
      e: [{ a: -1.2, b: 1.2, bottom: 1.0, top: 2.3 }],
      w_: [{ a: -1.2, b: 1.2, bottom: 1.0, top: 2.3 }],
      tile: 2.5,
    });
    this.bx(gx, 0, gz, 2.5, 0.8, 0.9, m.wood, { tile: 1 });
    this.crate(gx + 2.8, gz + 1.8, 0.8);
    this.sandbags(gx - 7, gz, 5, false, 4);

    // ---- central area ---------------------------------------------------
    // monument ring (broken concrete circle with hazard)
    this.bx(0, 0, -6, 6, 0.5, 6, m.concreteDark, { tile: 2 });
    this.bx(0, 0.5, -6, 3.4, 0.5, 3.4, m.concrete, { tile: 2 });
    this.bx(0, 1.0, -6, 1.4, 3.2, 1.4, m.concrete, { tile: 2 });
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(1.8, 1.1),
      new THREE.MeshStandardMaterial({ color: 0x7a2b25, side: THREE.DoubleSide, roughness: 1 })
    );
    flag.position.set(1.0, 3.7, -6);
    flag.rotation.y = 0.2;
    this.scene.add(flag);
    this.sandbags(-6, -1, 7, true, 4);
    this.sandbags(6, -12, 7, true, 4);
    this.sandbags(-11, -8, 5, false, 3);
    this.sandbags(11, -4, 5, false, 3);

    // trucks / cars
    this.truck(-17, 20, true, 0x4b5233);
    this.truck(22, 29, true, 0x6b5b3b, 0);
    this.truck(-47, 8, false, 0x3d4328);
    this.car(7, 33, true, 0x6a1f1b);
    this.car(-30, 41, true, 0x2b3d55);
    this.car(46, 41.5, true, 0x7b7b78);
    this.car(-6, 14, false, 0x544933);

    // containers
    this.container(14, 10, "red", true);
    this.container(14, 12.7, "blue", true);
    this.container(14, 10, "green", true, 1);
    this.container(-40, 34, "yellow", true);
    this.container(-40, 31.2, "grey", true);
    this.container(-47, 18, "blue", false);
    this.container(44, -4, "green", false);
    this.container(41.5, -4, "red", false);
    this.container(47, -12, "grey", true);
    this.container(47, -12, "yellow", true, 1);
    this.container(-5, 52, "red", true);
    this.container(18, 52, "green", true);
    this.container(18, 52, "blue", true, 1);
    // crate stairs to climb up container stack at (14,10)
    this.crate(7.0, 8.0, 1.0);
    this.crate(7.0, 9.0, 1.0);
    this.crate(7.0, 9.0, 1.0, 1.0);
    this.crate(7.0, 11.0, 1.0);
    this.crate(7.0, 12.0, 1.0);
    this.crate(7.0, 12.0, 1.0, 1.0);
    this.crate(7.0, 12.0, 1.0, 2.0);
    this.crate(6.2, 10.5, 0.8, 0, 0.4);

    // crates scattered
    for (const [x, z, s] of [
      [-20, 6, 1.1],
      [-18.7, 6.3, 0.9],
      [-19.4, 6.1, 0.8],
      [4, 22, 1],
      [5.1, 22.4, 1],
      [26, 8, 1.2],
      [-30, 10, 1.0],
      [-31.1, 10.6, 1.0],
      [-48, -2, 1.2],
      [34, 44, 1.0],
      [-12, 44, 1.2],
      [10, -40, 1.0],
      [11, -41.2, 1.0],
      [-10, -48, 1.4],
      [52, 18, 1.1],
      [0, -26, 1.0],
      [38, -18, 1.0],
    ] as [number, number, number][]) {
      this.crate(x, z, s);
    }
    this.crate(-19.4, 6.1, 0.8, 0.8, 0.6);

    // barrels
    const red: [number, number][] = [
      [-21, 9],
      [-20.2, 9.5],
      [18, -18],
      [19, -18.5],
      [4, -14],
      [-3, 28],
      [24, 12],
      [-38, 20],
      [32, 38],
      [-22, -6],
      [8, 40],
      [-26, 46],
      [50, 30],
    ];
    for (const [x, z] of red) this.barrel(x, z, "red");
    const other: [number, number, "blue" | "green"][] = [
      [-21.8, 8.6, "blue"],
      [17.5, -19.4, "green"],
      [3.3, -14.6, "blue"],
      [-37.4, 20.8, "green"],
      [51.2, 29.4, "blue"],
      [33, 37.4, "green"],
    ];
    for (const [x, z, k] of other) this.barrel(x, z, k);

    // barriers
    for (const [x, z, ax] of [
      [-10, 33.5, true],
      [-6.5, 33.5, true],
      [10, 42.5, true],
      [13.5, 42.5, true],
      [-3.5, -18, false],
      [3.5, -22, false],
      [-3.5, -30, false],
      [3.5, -34, false],
      [26, -6, true],
      [-14, 28, true],
      [40, 8, false],
    ] as [number, number, boolean][]) {
      this.jersey(x, z, ax);
    }

    // fences
    this.fence(48, 0, 48, 24);
    this.fence(48, 24, 38, 24);
    this.fence(-24, 52, -24, 38);
    this.fence(-55, 42, -55, 56);

    // light poles
    for (const [x, z] of [
      [-12, 14],
      [12, -12],
      [-8, -38],
      [8, 28],
      [30, -8],
      [-30, 6],
      [40, 30],
      [-45, 44],
    ])
      this.lightPole(x, z);

    // misc
    this.tires(0, 18, 3);
    this.tires(34, 26, 4);
    this.tires(-33, -8, 2);
    this.pallet(18, 20);
    this.pallet(-10, 38);
    this.rubble(-5, -34, 3, 22);
    this.rubble(-10, 20, 2, 14);
    this.rubble(22, -4, 2.5, 18);
    this.rubble(-52, -30, 3, 20);
    for (const [x, z, s] of [
      [-52, 48, 1.3],
      [52, -50, 1.1],
      [-25, 56, 0.9],
      [24, -54, 1.2],
      [-52, -10, 1.0],
      [56, 34, 1.1],
    ] as [number, number, number][]) {
      this.rock(x, z, s * 1.5, true);
      this.deadTree(x + 3, z - 2, s);
    }

    // point lights in the buildings
    const mkLight = (x: number, y: number, z: number, i: number, dist: number, col = 0xffe2b0) => {
      const l = new THREE.PointLight(col, i, dist, 1.6);
      l.position.set(x, y, z);
      this.scene.add(l);
    };
    mkLight(wx - 6, 5.2, wz, 90, 26);
    mkLight(wx + 8, 5.2, wz, 80, 24);
    mkLight(ox, 3.0, oz, 40, 16);
    mkLight(gx, 2.6, gz, 24, 10);

    // spawn points (inside the compound, near perimeter)
    const sp: [number, number][] = [
      [-46, -56],
      [0, -56],
      [46, -56],
      [56, -20],
      [56, 22],
      [-56, 20],
      [-56, -20],
      [-46, 56],
      [46, 56],
      [0, 56],
      [-28, -56],
      [28, -56],
      [-30, 56],
      [30, 56],
    ];
    for (const [x, z] of sp) this.spawnPoints.push(new THREE.Vector3(x, 0, z));
  }

  // ----- queries -----------------------------------------------------------
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number, ignorePass = false): RayHit {
    let best = maxT;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    let hit: Collider | null = null;
    const cols = this.colliders;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.dead) continue;
      if (c.pass && !ignorePass) continue;
      let tmin = 0;
      let tmax = best;
      let n0 = 0;
      let n1 = 0;
      let n2 = 0;
      let ok = true;
      // X
      if (Math.abs(dx) < 1e-9) {
        if (ox < c.minX || ox > c.maxX) ok = false;
      } else {
        const t1 = (c.minX - ox) / dx;
        const t2 = (c.maxX - ox) / dx;
        const near = Math.min(t1, t2);
        const far = Math.max(t1, t2);
        if (near > tmin) {
          tmin = near;
          n0 = t1 < t2 ? -1 : 1;
          n1 = n2 = 0;
        }
        if (far < tmax) tmax = far;
      }
      if (!ok) continue;
      if (Math.abs(dy) < 1e-9) {
        if (oy < c.minY || oy > c.maxY) continue;
      } else {
        const t1 = (c.minY - oy) / dy;
        const t2 = (c.maxY - oy) / dy;
        const near = Math.min(t1, t2);
        const far = Math.max(t1, t2);
        if (near > tmin) {
          tmin = near;
          n1 = t1 < t2 ? -1 : 1;
          n0 = n2 = 0;
        }
        if (far < tmax) tmax = far;
      }
      if (tmin > tmax) continue;
      if (Math.abs(dz) < 1e-9) {
        if (oz < c.minZ || oz > c.maxZ) continue;
      } else {
        const t1 = (c.minZ - oz) / dz;
        const t2 = (c.maxZ - oz) / dz;
        const near = Math.min(t1, t2);
        const far = Math.max(t1, t2);
        if (near > tmin) {
          tmin = near;
          n2 = t1 < t2 ? -1 : 1;
          n0 = n1 = 0;
        }
        if (far < tmax) tmax = far;
      }
      if (tmin > tmax || tmin <= 0 || tmin >= best) continue;
      best = tmin;
      nx = n0;
      ny = n1;
      nz = n2;
      hit = c;
    }
    if (dy < 0) {
      const t = -oy / dy;
      if (t > 0 && t < best) {
        best = t;
        nx = 0;
        ny = 1;
        nz = 0;
        hit = null;
      }
    }
    return { t: best, nx, ny, nz, collider: hit };
  }

  /** true if nothing blocks the straight line between a and b */
  visible(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.01) return true;
    const r = this.raycast(ax, ay, az, dx / len, dy / len, dz / len, len - 0.05);
    return r.t >= len - 0.06 && !(r.collider === null && r.ny === 1 && r.t < len - 0.06);
  }

  /** axis-separated circle-ish movement with sliding. pos is feet position. */
  move(pos: THREE.Vector3, dx: number, dz: number, h: number, r: number, step = 0.45) {
    const y = pos.y;
    pos.x += dx;
    this.resolve(pos, y, h, r, step, 0, dx);
    pos.z += dz;
    this.resolve(pos, y, h, r, step, 1, dz);
    const lim = HALF - 0.5 - r;
    pos.x = THREE.MathUtils.clamp(pos.x, -lim, lim);
    pos.z = THREE.MathUtils.clamp(pos.z, -lim, lim);
  }

  private resolve(pos: THREE.Vector3, y: number, h: number, r: number, step: number, axis: 0 | 1, d: number) {
    const cols = this.colliders;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.dead) continue;
      if (y + step >= c.maxY || y + h <= c.minY) continue;
      if (pos.x + r > c.minX && pos.x - r < c.maxX && pos.z + r > c.minZ && pos.z - r < c.maxZ) {
        if (axis === 0) {
          if (d > 0) pos.x = c.minX - r;
          else if (d < 0) pos.x = c.maxX + r;
          else pos.x = pos.x < (c.minX + c.maxX) / 2 ? c.minX - r : c.maxX + r;
        } else {
          if (d > 0) pos.z = c.minZ - r;
          else if (d < 0) pos.z = c.maxZ + r;
          else pos.z = pos.z < (c.minZ + c.maxZ) / 2 ? c.minZ - r : c.maxZ + r;
        }
      }
    }
  }

  groundAt(x: number, z: number, y: number, r: number, step = 0.45) {
    let g = 0;
    const rr = r * 0.85;
    for (const c of this.colliders) {
      if (c.dead) continue;
      if (x + rr > c.minX && x - rr < c.maxX && z + rr > c.minZ && z - rr < c.maxZ) {
        if (c.maxY <= y + step + 0.001 && c.maxY > g) g = c.maxY;
      }
    }
    return g;
  }

  ceilingAt(x: number, z: number, y: number, h: number, r: number) {
    let best = Infinity;
    for (const c of this.colliders) {
      if (c.dead) continue;
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
        if (c.minY >= y + 0.3 && c.minY < y + h + 0.08 && c.minY < best) best = c.minY;
      }
    }
    return best;
  }
}
