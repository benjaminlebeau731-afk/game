import * as THREE from "three";
import { derivePBR } from "./materials";
import type { Textures, TexSet } from "./textures";
import type { MapDef } from "./maps/types";

export const HALF = 60; // compound half-extent

export type SurfaceKind = "metal" | "concrete" | "wood" | "sand";

export interface Box {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  solid: boolean; // blocks movement
  bullets: boolean; // blocks bullets / sight
  kind: SurfaceKind;
  dead?: boolean;
  barrel?: Barrel;
}

export interface Barrel {
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  hp: number;
  exploded: boolean;
  collider: Box;
  explosive: boolean;
}

export interface RayHit {
  t: number;
  nx: number;
  ny: number;
  nz: number;
  box: Box | null;
}

interface Opening {
  a: number;
  b: number;
  bottom: number;
  top: number;
}

const CELL = 1;

export class World {
  group = new THREE.Group();
  colliders: Box[] = [];
  barrels: Barrel[] = [];
  spawnPoints: { x: number; z: number }[] = [];
  lights: THREE.PointLight[] = [];
  blink: THREE.Sprite | null = null;
  T: Textures;
  mats = new Map<string, THREE.MeshStandardMaterial>();
  /** half extent of the playable square (metres) – differs per map */
  half = HALF;
  gn = HALF * 2;
  blocked: Uint8Array;
  flows: Float32Array[];
  flowQueue: Int32Array;
  private flowTargets = [-1, -1, -1, -1];
  map: MapDef;
  /** glowing emissive materials animated per-frame (flicker) */
  flicker: { mat: THREE.MeshStandardMaterial; base: number; seed: number }[] = [];
  /** point lights that flicker */
  flickerLights: { l: THREE.PointLight; base: number; seed: number }[] = [];
  /** extra per-frame animation hooks (rotating radar, steam, ...) */
  anim: ((t: number, dt: number) => void)[] = [];

  constructor(scene: THREE.Scene | null, T: Textures, map: MapDef, nav = true) {
    this.T = T;
    this.map = map;
    this.half = map.half;
    this.gn = map.half * 2;
    this.blocked = new Uint8Array(this.gn * this.gn);
    this.flows = [0, 1, 2, 3].map(() => new Float32Array(nav ? this.gn * this.gn : 1));
    this.flowQueue = new Int32Array(nav ? this.gn * this.gn : 1);
    scene?.add(this.group);
    map.build(this);
    if (nav) this.buildNav();
  }

  /* ---------- material helpers ---------- */
  mat(key: string, ts: TexSet | THREE.Texture | null, color = 0xffffff, rough = 0.9, metal = 0, bump = 0.6): THREE.MeshStandardMaterial {
    let m = this.mats.get(key);
    if (m) return m;
    const opts: THREE.MeshStandardMaterialParameters = { color, roughness: rough, metalness: metal };
    if (ts) {
      if ("map" in ts && "bump" in ts) {
        const d = derivePBR(ts, 1.5 + bump * 1.5, 0.62);
        opts.map = d.map;
        opts.normalMap = d.normal;
        opts.roughnessMap = d.rough;
      } else opts.map = ts as THREE.Texture;
    }
    m = new THREE.MeshStandardMaterial(opts);
    this.mats.set(key, m);
    return m;
  }

  tiledBox(w: number, h: number, d: number, tile: number) {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const dims: [number, number][] = [
      [d, h],
      [d, h],
      [w, d],
      [w, d],
      [w, h],
      [w, h],
    ];
    for (let f = 0; f < 6; f++)
      for (let i = 0; i < 4; i++) {
        const k = f * 4 + i;
        uv.setXY(k, (uv.getX(k) * dims[f][0]) / tile, (uv.getY(k) * dims[f][1]) / tile);
      }
    return g;
  }

  /** visual + collider box. (cx,cz) centre, y0 = base elevation */
  box(
    cx: number,
    y0: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    o: { kind?: SurfaceKind; solid?: boolean; bullets?: boolean; tile?: number; collide?: boolean; shadow?: boolean } = {}
  ) {
    const mesh = new THREE.Mesh(this.tiledBox(w, h, d, o.tile ?? 4), mat);
    mesh.position.set(cx, y0 + h / 2, cz);
    mesh.castShadow = o.shadow ?? true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    let b: Box | null = null;
    if (o.collide !== false) {
      b = {
        minX: cx - w / 2,
        maxX: cx + w / 2,
        minY: y0,
        maxY: y0 + h,
        minZ: cz - d / 2,
        maxZ: cz + d / 2,
        solid: o.solid ?? true,
        bullets: o.bullets ?? true,
        kind: o.kind ?? "concrete",
      };
      this.colliders.push(b);
    }
    return { mesh, box: b };
  }

  /** wall running along X at z, from x0..x1, with openings */
  wallX(x0: number, x1: number, z: number, thick: number, h: number, mat: THREE.Material, ops: Opening[] = [], kind: SurfaceKind = "concrete", y0 = 0) {
    this.segments(x0, x1, h, ops, (a, b, bot, top) => this.box((a + b) / 2, y0 + bot, z, b - a, top - bot, thick, mat, { kind }));
  }
  wallZ(z0: number, z1: number, x: number, thick: number, h: number, mat: THREE.Material, ops: Opening[] = [], kind: SurfaceKind = "concrete", y0 = 0) {
    this.segments(z0, z1, h, ops, (a, b, bot, top) => this.box(x, y0 + bot, (a + b) / 2, thick, top - bot, b - a, mat, { kind }));
  }
  segments(s: number, e: number, h: number, ops: Opening[], emit: (a: number, b: number, bot: number, top: number) => void) {
    const sorted = [...ops].sort((p, q) => p.a - q.a);
    let cur = s;
    for (const o of sorted) {
      if (o.a > cur) emit(cur, o.a, 0, h);
      if (o.bottom > 0) emit(o.a, o.b, 0, o.bottom);
      if (o.top < h) emit(o.a, o.b, o.top, h);
      cur = o.b;
    }
    if (cur < e) emit(cur, e, 0, h);
  }

  /* ---------- props ---------- */
  container(x: number, z: number, alongX: boolean, color: keyof Textures["container"], y = 0, len = 12.2) {
    const m = this.mat("cont_" + color, this.T.container[color], 0xffffff, 0.55, 0.45, 0.5);
    const w = alongX ? len : 2.44,
      d = alongX ? 2.44 : len;
    this.box(x, y, z, w, 2.59, d, m, { kind: "metal", tile: 2.59 });
    // door end frame detail
    const dm = this.mat("contdark", null, 0x222222, 0.6, 0.6);
    const ex = alongX ? len / 2 + 0.02 : 0,
      ez = alongX ? 0 : len / 2 + 0.02;
    const dd = new THREE.Mesh(new THREE.BoxGeometry(alongX ? 0.04 : 2.0, 2.2, alongX ? 2.0 : 0.04), dm);
    dd.position.set(x + ex, y + 1.3, z + ez);
    this.group.add(dd);
  }

  crate(x: number, z: number, s = 1.1, y = 0, tall = s) {
    const m = this.mat("crate", this.T.wood, 0xffffff, 0.8, 0, 0.9);
    this.box(x, y, z, s, tall, s, m, { kind: "wood", tile: 1.2 });
  }

  pallet(x: number, z: number) {
    const m = this.mat("pallet", this.T.wood, 0xb09070, 0.9, 0, 0.5);
    this.box(x, 0, z, 1.4, 0.15, 1.2, m, { kind: "wood", tile: 0.8 });
  }

  jersey(x: number, z: number, alongX: boolean, len = 3) {
    const m = this.mat("concrete", this.T.concrete, 0xffffff, 0.95);
    const hz = this.mat("hazard", this.T.hazard, 0xffffff, 0.8);
    const w = alongX ? len : 0.6,
      d = alongX ? 0.6 : len;
    this.box(x, 0, z, w, 1.05, d, m, { kind: "concrete", tile: 2 });
    const st = new THREE.Mesh(new THREE.BoxGeometry(alongX ? len * 0.98 : 0.62, 0.18, alongX ? 0.62 : len * 0.98), hz);
    (st.material as THREE.Material).side = THREE.FrontSide;
    st.position.set(x, 0.85, z);
    this.group.add(st);
  }

  sandbags(x: number, z: number, alongX: boolean, len = 4) {
    const m = this.mat("sandbag", this.T.sand, 0xc8b080, 1, 0, 1.2);
    const rows = 3;
    for (let r = 0; r < rows; r++) {
      const w = alongX ? len - r * 0.4 : 0.7,
        d = alongX ? 0.7 : len - r * 0.4;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d, 1, 1, 1), m);
      mesh.position.set(x, 0.15 + r * 0.3, z);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    this.colliderOnly(x - (alongX ? len / 2 : 0.4), x + (alongX ? len / 2 : 0.4), 0, 0.9, z - (alongX ? 0.4 : len / 2), z + (alongX ? 0.4 : len / 2), "sand");
  }

  colliderOnly(minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number, kind: SurfaceKind, solid = true, bullets = true) {
    const b: Box = { minX, maxX, minY, maxY, minZ, maxZ, solid, bullets, kind };
    this.colliders.push(b);
    return b;
  }

  barrel(x: number, z: number, explosive: boolean, colorKey: "barrelRed" | "barrelBlue" | "barrelGreen" = "barrelRed") {
    const key = explosive ? "barrelRed" : colorKey === "barrelRed" ? "barrelBlue" : colorKey;
    const m = this.mat("b_" + key, this.T[key], 0xffffff, 0.5, 0.55);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.92, 16), m);
    mesh.position.set(x, 0.46, z);
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
    const collider = this.colliderOnly(x - 0.3, x + 0.3, 0, 0.92, z - 0.3, z + 0.3, "metal");
    const bar: Barrel = { mesh, pos: new THREE.Vector3(x, 0.4, z), hp: explosive ? 30 : 9999, exploded: false, collider, explosive };
    collider.barrel = bar;
    this.barrels.push(bar);
  }

  tank(x: number, z: number, r = 3.2, h = 4.6) {
    const m = this.mat("tank", null, 0x9a9a92, 0.45, 0.7);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 28), m);
    mesh.position.set(x, h / 2 + 0.4, z);
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), m);
    cap.position.set(x, h + 0.4, z);
    cap.scale.y = 0.35;
    cap.castShadow = true;
    this.group.add(cap);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.02, r + 0.02, 0.5, 28), this.mat("tankband", this.T.hazard, 0xffffff, 0.7, 0.2));
    band.position.set(x, 1.6, z);
    this.group.add(band);
    this.box(x, 0, z, r * 1.7, h + 0.4, r * 1.7, m, { kind: "metal", shadow: false }).mesh.visible = false;
  }

  truck(x: number, z: number, alongX: boolean, color = 0x5d6b48) {
    const body = this.mat("truckbody_" + color, null, color, 0.7, 0.4);
    const dark = this.mat("truckdark", null, 0x1a1a1a, 0.8, 0.3);
    const f = alongX ? 1 : 0;
    const sx = (a: number, b: number) => (alongX ? a : b);
    // cargo bed
    this.box(x - (alongX ? 1.2 : 0), 0.9, z - (alongX ? 0 : 1.2), sx(5, 2.5), 2.3, sx(2.5, 5), body, { kind: "metal", tile: 3 });
    // cab
    this.box(x + (alongX ? 2.7 : 0), 0.7, z + (alongX ? 0 : 2.7), sx(1.9, 2.5), 1.9, sx(2.5, 1.9), body, { kind: "metal", tile: 3 });
    // wheels
    for (const a of [-2.8, -0.4, 2.4])
      for (const s of [-1, 1]) {
        const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.4, 14), dark);
        wh.rotation.x = f ? Math.PI / 2 : 0;
        wh.rotation.z = f ? 0 : Math.PI / 2;
        wh.position.set(x + (alongX ? a : s * 1.2), 0.55, z + (alongX ? s * 1.2 : a));
        wh.castShadow = true;
        this.group.add(wh);
      }
  }

  lamp(x: number, z: number) {
    const m = this.mat("steel", null, 0x44484c, 0.6, 0.7);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 7, 8), m);
    pole.position.set(x, 3.5, z);
    pole.castShadow = true;
    this.group.add(pole);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 0.4), this.mat("lamp", null, 0xfff1c0, 0.4, 0));
    (head.material as THREE.MeshStandardMaterial).emissive = new THREE.Color(0xffe0a0);
    (head.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.8;
    head.position.set(x, 7.05, z);
    this.group.add(head);
    this.colliderOnly(x - 0.12, x + 0.12, 0, 7, z - 0.12, z + 0.12, "metal");
  }

  fence(x0: number, z0: number, x1: number, z1: number, h = 2.6) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const m = new THREE.MeshBasicMaterial({ map: this.T.fence.clone(), transparent: true, side: THREE.DoubleSide, alphaTest: 0.2, depthWrite: false });
    m.map!.repeat.set(len / 1.2, h / 1.2);
    m.map!.wrapS = m.map!.wrapT = THREE.RepeatWrapping;
    m.map!.needsUpdate = true;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(len, h), m);
    p.position.set((x0 + x1) / 2, h / 2, (z0 + z1) / 2);
    p.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    this.group.add(p);
    const post = this.mat("steel", null, 0x44484c, 0.6, 0.7);
    const n = Math.max(2, Math.round(len / 4) + 1);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const pm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, h + 0.2, 6), post);
      pm.position.set(x0 + (x1 - x0) * t, h / 2, z0 + (z1 - z0) * t);
      this.group.add(pm);
    }
    const minX = Math.min(x0, x1) - 0.1,
      maxX = Math.max(x0, x1) + 0.1,
      minZ = Math.min(z0, z1) - 0.1,
      maxZ = Math.max(z0, z1) + 0.1;
    this.colliderOnly(minX, maxX, 0, h, minZ, maxZ, "metal", true, false);
  }

  tower(x: number, z: number) {
    const steel = this.mat("steel", null, 0x44484c, 0.6, 0.7);
    const conc = this.mat("concrete", this.T.concrete, 0xffffff, 0.95);
    for (const [ox, oz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.35, 8, 0.35), steel);
      leg.position.set(x + ox, 4, z + oz);
      leg.castShadow = true;
      this.group.add(leg);
      this.colliderOnly(x + ox - 0.18, x + ox + 0.18, 0, 8, z + oz - 0.18, z + oz + 0.18, "metal");
    }
    this.box(x, 8, z, 4.4, 0.4, 4.4, steel, { kind: "metal" });
    this.box(x, 8.4, z, 4, 1.1, 4, conc, { kind: "concrete", tile: 2 });
    this.box(x, 10.2, z, 4.6, 0.3, 4.6, steel, { kind: "metal" });
    const glass = new THREE.Mesh(new THREE.BoxGeometry(4.02, 0.7, 4.02), new THREE.MeshStandardMaterial({ color: 0x223344, roughness: 0.1, metalness: 0.9, transparent: true, opacity: 0.6 }));
    glass.position.set(x, 9.85, z);
    this.group.add(glass);
  }

  mast(x: number, z: number) {
    const steel = this.mat("steel", null, 0x44484c, 0.6, 0.7);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.3, 22, 8), steel);
    m.position.set(x, 11, z);
    m.castShadow = true;
    this.group.add(m);
    this.colliderOnly(x - 0.3, x + 0.3, 0, 22, z - 0.3, z + 0.3, "metal");
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.T.glow, color: 0xff2020, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    s.scale.set(2.2, 2.2, 1);
    s.position.set(x, 22.3, z);
    this.group.add(s);
    this.blink = s;
  }

  roof(x0: number, x1: number, z0: number, z1: number, y: number) {
    const m = this.mat("roof", this.T.asphalt, 0xb0b0b0, 0.9);
    this.box((x0 + x1) / 2, y, (z0 + z1) / 2, x1 - x0 + 0.8, 0.4, z1 - z0 + 0.8, m, { kind: "concrete", tile: 4 });
  }

  /* ---------- the compound ---------- */
  buildCompound() {
    const T = this.T;
    const gMap = T.sand.map.clone();
    gMap.repeat.set(90, 90);
    gMap.needsUpdate = true;
    const dS = derivePBR(T.sand, 2.6, 0.7);
    const gN = dS.normal.clone();
    gN.repeat.set(90, 90);
    gN.needsUpdate = true;
    const gR = dS.rough.clone();
    gR.repeat.set(90, 90);
    gR.needsUpdate = true;
    const sand = new THREE.MeshStandardMaterial({ map: gMap, normalMap: gN, roughnessMap: gR, roughness: 1 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), sand);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.group.add(ground);

    // compound concrete pad & roads
    const padTex = T.concrete.map.clone();
    padTex.repeat.set(24, 24);
    padTex.wrapS = padTex.wrapT = THREE.RepeatWrapping;
    padTex.needsUpdate = true;
    const dC = derivePBR(T.concrete, 2.2, 0.5);
    const padN = dC.normal.clone();
    padN.repeat.set(24, 24);
    padN.needsUpdate = true;
    const padR = dC.rough.clone();
    padR.repeat.set(24, 24);
    padR.needsUpdate = true;
    const pad = new THREE.Mesh(
      new THREE.PlaneGeometry(HALF * 2, HALF * 2),
      new THREE.MeshStandardMaterial({ map: padTex, normalMap: padN, roughnessMap: padR, roughness: 0.85, color: 0xb8b0a0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.01;
    pad.receiveShadow = true;
    this.group.add(pad);

    const roadTex = T.asphalt.map.clone();
    roadTex.wrapS = roadTex.wrapT = THREE.RepeatWrapping;
    roadTex.repeat.set(2, 24);
    roadTex.needsUpdate = true;
    const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const road1 = new THREE.Mesh(new THREE.PlaneGeometry(9, HALF * 2), roadMat);
    road1.rotation.x = -Math.PI / 2;
    road1.position.set(0, 0.02, 0);
    road1.receiveShadow = true;
    this.group.add(road1);
    const road2 = new THREE.Mesh(new THREE.PlaneGeometry(9, HALF * 2), roadMat);
    road2.rotation.x = -Math.PI / 2;
    road2.rotation.z = Math.PI / 2;
    road2.position.set(0, 0.021, 4);
    road2.receiveShadow = true;
    this.group.add(road2);
    // dashed centre line
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xd8c060, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    for (let z = -HALF + 3; z < HALF - 2; z += 6) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 3), lineMat);
      l.rotation.x = -Math.PI / 2;
      l.position.set(0, 0.03, z);
      this.group.add(l);
    }

    // perimeter walls
    const conc = this.mat("concrete", T.concrete, 0xffffff, 0.95);
    const brick = this.mat("brick", T.brick, 0xffffff, 0.9);
    const tan = this.mat("plasterTan", T.plaster.tan, 0xffffff, 0.95);
    const white = this.mat("plasterWhite", T.plaster.white, 0xffffff, 0.95);
    const green = this.mat("plasterGreen", T.plaster.green, 0xffffff, 0.95);
    const H = HALF;
    this.wallX(-H - 0.6, H + 0.6, -H, 1.2, 4.6, conc);
    this.wallX(-H - 0.6, H + 0.6, H, 1.2, 4.6, conc);
    this.wallZ(-H, H, -H, 1.2, 4.6, conc);
    this.wallZ(-H, H, H, 1.2, 4.6, conc);
    // wall cap & wire
    const hz = this.mat("hazard", T.hazard, 0xffffff, 0.8);
    for (const s of [-1, 1]) {
      const a = new THREE.Mesh(new THREE.BoxGeometry(H * 2 + 2.6, 0.3, 1.5), hz);
      a.position.set(0, 4.75, s * H);
      this.group.add(a);
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.3, H * 2 + 2.6), hz);
      b.position.set(s * H, 4.75, 0);
      this.group.add(b);
    }

    // ----- Warehouse (centre north) -----
    const wx0 = -16,
      wx1 = 16,
      wz0 = -38,
      wz1 = -16,
      wh = 6;
    this.wallX(wx0, wx1, wz1, 0.6, wh, brick, [{ a: -3, b: 3, bottom: 0, top: 3.4 }, { a: -13, b: -10, bottom: 1.5, top: 3 }, { a: 10, b: 13, bottom: 1.5, top: 3 }], "concrete");
    this.wallX(wx0, wx1, wz0, 0.6, wh, brick, [{ a: 8, b: 11, bottom: 0, top: 3 }, { a: -11, b: -8, bottom: 1.5, top: 3 }], "concrete");
    this.wallZ(wz0, wz1, wx0, 0.6, wh, brick, [{ a: -28, b: -25, bottom: 0, top: 3 }, { a: -34, b: -30, bottom: 1.5, top: 3 }], "concrete");
    this.wallZ(wz0, wz1, wx1, 0.6, wh, brick, [{ a: -24, b: -21, bottom: 0, top: 3 }, { a: -34, b: -30, bottom: 1.5, top: 3 }], "concrete");
    this.roof(wx0, wx1, wz0, wz1, wh);
    // interior
    const steel = this.mat("steel", null, 0x44484c, 0.6, 0.7);
    for (const sx of [-9, 9]) {
      for (let k = 0; k < 2; k++) {
        const z = -32 + k * 8;
        this.box(sx, 0, z, 0.9, 3.2, 5, steel, { kind: "metal" });
        this.box(sx, 0, z + 0.0, 1.0, 0.1, 5.4, hz, { collide: false });
        this.crate(sx, z - 1.2, 0.9, 3.2, 0.8);
      }
    }
    this.crate(0, -30, 1.3);
    this.crate(1.4, -30.2, 1.1);
    this.crate(0.4, -30, 1.0, 1.3, 1.0);
    this.crate(-4, -20.5, 1.2);
    this.crate(4.5, -33.5, 1.2);
    this.barrel(-2, -34, true);
    this.barrel(-1.3, -34.6, true);
    this.barrel(13.2, -19, false, "barrelGreen");
    this.pallet(-13, -34);
    this.pallet(-13, -32.6);
    for (const [lx, lz] of [[-8, -27], [8, -27]]) {
      const pl = new THREE.PointLight(0xffd9a0, 28, 20, 1.6);
      pl.position.set(lx, 5.2, lz);
      this.group.add(pl);
      this.lights.push(pl);
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.3), new THREE.MeshBasicMaterial({ color: 0xffefc0 }));
      bulb.position.set(lx, 5.8, lz);
      this.group.add(bulb);
    }

    // ----- West bunker -----
    {
      const x0 = -50,
        x1 = -34,
        z0 = -10,
        z1 = 4,
        h = 4;
      this.wallX(x0, x1, z0, 0.6, h, tan, [{ a: -44, b: -41, bottom: 1.1, top: 2.5 }]);
      this.wallX(x0, x1, z1, 0.6, h, tan, [{ a: -46, b: -43, bottom: 0, top: 2.8 }, { a: -39, b: -36, bottom: 1.1, top: 2.5 }]);
      this.wallZ(z0, z1, x0, 0.6, h, tan, [{ a: -6, b: -3, bottom: 1.1, top: 2.5 }]);
      this.wallZ(z0, z1, x1, 0.6, h, tan, [{ a: -4, b: -1, bottom: 0, top: 2.8 }, { a: 1.5, b: 3.2, bottom: 1.1, top: 2.5 }]);
      this.roof(x0, x1, z0, z1, h);
      this.box(-42, 0, -6, 4, 0.9, 1, this.mat("crate", T.wood), { kind: "wood", tile: 1.2 });
      this.crate(-47, 1, 1.2);
      this.barrel(-47.4, -7.5, false, "barrelBlue");
      const pl = new THREE.PointLight(0xffd9a0, 14, 14, 1.6);
      pl.position.set(-42, 3.2, -3);
      this.group.add(pl);
      this.lights.push(pl);
    }

    // ----- East office (two rooms) -----
    {
      const x0 = 30,
        x1 = 48,
        z0 = -10,
        z1 = 8,
        h = 4;
      this.wallX(x0, x1, z0, 0.6, h, white, [{ a: 34, b: 37, bottom: 1.1, top: 2.5 }, { a: 41, b: 44, bottom: 1.1, top: 2.5 }]);
      this.wallX(x0, x1, z1, 0.6, h, white, [{ a: 36, b: 39, bottom: 0, top: 2.8 }, { a: 43, b: 46, bottom: 1.1, top: 2.5 }]);
      this.wallZ(z0, z1, x0, 0.6, h, white, [{ a: -5, b: -2, bottom: 0, top: 2.8 }, { a: 3, b: 6, bottom: 1.1, top: 2.5 }]);
      this.wallZ(z0, z1, x1, 0.6, h, white, [{ a: -6, b: -3, bottom: 1.1, top: 2.5 }]);
      this.wallZ(z0, z1, 39, 0.4, h, white, [{ a: -2, b: 1, bottom: 0, top: 2.7 }]);
      this.roof(x0, x1, z0, z1, h);
      this.box(34, 0, -6, 2.6, 0.95, 1, this.mat("crate", T.wood), { kind: "wood", tile: 1.2 });
      this.box(44, 0, 4, 1, 0.95, 2.6, this.mat("crate", T.wood), { kind: "wood", tile: 1.2 });
      this.crate(46.5, -7.5, 1);
      const pl = new THREE.PointLight(0xffe6b0, 14, 16, 1.6);
      pl.position.set(39, 3.2, -1);
      this.group.add(pl);
      this.lights.push(pl);
    }

    // ----- Guard house near start -----
    {
      const x0 = -28,
        x1 = -20,
        z0 = 36,
        z1 = 43,
        h = 3.4;
      this.wallX(x0, x1, z0, 0.5, h, green, [{ a: -26.5, b: -24.5, bottom: 1.1, top: 2.4 }]);
      this.wallX(x0, x1, z1, 0.5, h, green, [{ a: -26, b: -23, bottom: 1.1, top: 2.4 }]);
      this.wallZ(z0, z1, x0, 0.5, h, green);
      this.wallZ(z0, z1, x1, 0.5, h, green, [{ a: 38, b: 41, bottom: 0, top: 2.6 }]);
      this.roof(x0, x1, z0, z1, h);
    }

    // ----- Containers: SW yard -----
    this.container(-46, 22, true, "red");
    this.container(-46, 24.6, true, "blue");
    this.container(-46, 22, true, "grey", 2.59, 12.2);
    this.container(-38, 33, false, "green");
    this.container(-35.4, 33, false, "yellow");
    this.container(-48, 40, true, "orange");
    this.container(-52, 33, false, "red", 0, 9);
    this.container(-30, 22, true, "blue", 0, 6.1);
    this.container(-14, 28, false, "grey");
    this.container(-14, 28, false, "red", 2.59);
    // ----- Containers: SE yard -----
    this.container(44, 24, true, "blue");
    this.container(44, 26.6, true, "orange");
    this.container(44, 26.6, true, "green", 2.59);
    this.container(36, 38, false, "red");
    this.container(52, 38, false, "grey", 0, 9);
    this.container(24, 28, true, "yellow", 0, 6.1);
    this.container(14, 22, false, "green");
    // ----- north yards -----
    this.container(-40, -26, true, "orange");
    this.container(-40, -23.4, true, "red");
    this.container(-28, -48, true, "blue");
    this.container(-28, -45.4, true, "grey", 0);
    this.container(28, -30, false, "red");
    this.container(30.6, -30, false, "blue");
    this.container(46, -22, true, "green");
    this.container(8, -50, true, "yellow");
    this.container(-48, -44, false, "grey");

    // crates & pallets
    const cr: [number, number, number, number?, number?][] = [
      [-8, 40, 1.2],
      [-8, 41.2, 1.2],
      [-8, 40.3, 1.0, 1.2, 1.0],
      [10, 38, 1.4],
      [11.5, 38, 1.1],
      [-20, 12, 1.2],
      [-21.3, 12.5, 1.2],
      [-20.5, 12.2, 1.0, 1.2, 1.0],
      [22, 14, 1.2],
      [23.3, 14.5, 1.2],
      [22.5, 14.2, 1.1, 1.2, 1.1],
      [-24, -8, 1.3],
      [24, -10, 1.3],
      [25.4, -10, 1.1],
      [4, 20, 1.2],
      [-4, 18, 1.2],
      [18, -46, 1.3],
      [-18, -44, 1.3],
    ];
    for (const c of cr) this.crate(c[0], c[1], c[2], c[3] ?? 0, c[4] ?? c[2]);
    this.pallet(14, 40);
    this.pallet(15.5, 40);
    this.pallet(-14, 40);

    // jersey barriers / sandbags
    this.jersey(-6, 33, true, 4);
    this.jersey(6, 33, true, 4);
    this.jersey(-16, 14, false, 4);
    this.jersey(16, 12, false, 4);
    this.jersey(-30, -14, true, 5);
    this.jersey(30, -18, true, 5);
    this.jersey(0, -46, true, 6);
    this.jersey(-8, 4, true, 3);
    this.jersey(8, 8, true, 3);
    this.sandbags(-12, 46, true, 5);
    this.sandbags(12, 46, true, 5);
    this.sandbags(-2.5, 8, true, 4);
    this.sandbags(2.5, 0, true, 4);
    this.sandbags(0, -4, false, 4);
    this.sandbags(-24, 0, true, 5);
    this.sandbags(24, 2, true, 5);

    // barrels
    const bs: [number, number, boolean][] = [
      [-10, 12, true],
      [-9.2, 12.4, true],
      [10, 16, true],
      [10.8, 15.4, true],
      [-30, 10, true],
      [-31, 9.3, true],
      [34, 14, true],
      [21, -26, true],
      [-22, -30, true],
      [-22.8, -29.4, true],
      [2, 24, true],
      [-40, -12, true],
      [52, -8, true],
      [18, 6, false],
      [18.9, 6.6, false],
      [-18, 8, false],
      [0, -12, true],
    ];
    for (const [x, z, e] of bs) this.barrel(x, z, e, "barrelGreen");

    // vehicles
    this.truck(-20, 24, true, 0x5d6b48);
    this.truck(26, 40, false, 0x8a7a55);
    this.truck(18, -12, true, 0x4a5636);

    // fuel tanks NE
    this.tank(44, -44);
    this.tank(52, -36, 2.8, 4);
    // towers
    this.tower(-54, -54);
    this.tower(54, -54);
    this.tower(-54, 54);
    this.tower(54, 54);
    this.mast(-2, -2);
    // lamps
    for (const [x, z] of [[-8, 52], [8, 52], [-8, 20], [8, 20], [-8, -8], [8, -8], [-20, -40], [20, -40], [-36, 12], [36, 14], [-8, -54], [8, -54]]) this.lamp(x, z);
    // fences
    this.fence(-60 + 2, -58, -34, -58);
    this.fence(34, -58, 58, -58);
    this.fence(-58, 8, -58, 16);
    this.fence(58, 10, 58, 18);
    this.fence(-24, -10, -24, -4);

    this.environment();

    // spawn points (ground level inside compound)
    this.spawnPoints = [
      { x: -50, z: -54 },
      { x: -25, z: -54 },
      { x: 0, z: -56 },
      { x: 25, z: -54 },
      { x: 52, z: -54 },
      { x: -56, z: -20 },
      { x: 56, z: -20 },
      { x: -56, z: 14 },
      { x: 56, z: 14 },
      { x: -56, z: 46 },
      { x: 56, z: 46 },
      { x: 0, z: -28 },
    ];
  }

  /** distant dunes, mesas */
  environment() {
    const T = this.T;
    const duneMat = new THREE.MeshBasicMaterial({ map: T.dune, color: 0xc8a878, transparent: true, fog: true, depthWrite: false });
    const n = 28;
    for (let ring = 0; ring < 2; ring++) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const r = 280 + ring * 160;
        const p = new THREE.Mesh(new THREE.PlaneGeometry(260 + ring * 80, 50 + ring * 30), duneMat.clone());
        (p.material as THREE.MeshBasicMaterial).color.setHex(ring ? 0xb59a74 : 0xc8ac80);
        p.position.set(Math.cos(a) * r, 18 + ring * 8, Math.sin(a) * r);
        p.lookAt(0, 18, 0);
        this.group.add(p);
      }
    }
    const rock = this.mat("rock", T.sand, 0x9a7a55, 1, 0, 2);
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2,
        r = 120 + Math.random() * 180;
      const h = 14 + Math.random() * 40;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(6 + Math.random() * 10, 14 + Math.random() * 22, h, 7 + Math.floor(Math.random() * 3)), rock);
      m.position.set(Math.cos(a) * r, h / 2 - 1, Math.sin(a) * r);
      m.rotation.y = Math.random() * 6;
      m.castShadow = true;
      this.group.add(m);
    }
    // small rocks / scrub outside
    const scrub = this.mat("scrub", null, 0x6f6a40, 1);
    for (let i = 0; i < 90; i++) {
      const x = (Math.random() - 0.5) * 300,
        z = (Math.random() - 0.5) * 300;
      if (Math.abs(x) < HALF + 3 && Math.abs(z) < HALF + 3) continue;
      const s = 0.4 + Math.random() * 1.2;
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), Math.random() > 0.5 ? rock : scrub);
      m.position.set(x, s * 0.4, z);
      m.scale.y = 0.6;
      m.castShadow = true;
      this.group.add(m);
    }
  }

  /* ---------- physics queries ---------- */

  /** highest standable surface under the circle */
  groundAt(x: number, z: number, y: number, r: number, step = 0.55): number {
    let g = 0;
    for (const b of this.colliders) {
      if (b.dead || !b.solid) continue;
      if (b.maxY > y + step) continue;
      if (b.maxY <= g) continue;
      if (x + r < b.minX || x - r > b.maxX || z + r < b.minZ || z - r > b.maxZ) continue;
      g = b.maxY;
    }
    return g;
  }

  /** push a circle (at feet y, height h) out of solid boxes. returns true if touched */
  resolve(p: THREE.Vector3, r: number, h: number): boolean {
    let hit = false;
    for (let it = 0; it < 2; it++) {
      for (const b of this.colliders) {
        if (b.dead || !b.solid) continue;
        if (b.maxY <= p.y + 0.5 || b.minY >= p.y + h) continue;
        if (p.x + r < b.minX || p.x - r > b.maxX || p.z + r < b.minZ || p.z - r > b.maxZ) continue;
        const cx = Math.max(b.minX, Math.min(p.x, b.maxX));
        const cz = Math.max(b.minZ, Math.min(p.z, b.maxZ));
        let dx = p.x - cx,
          dz = p.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        hit = true;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          p.x += (dx / d) * (r - d);
          p.z += (dz / d) * (r - d);
        } else {
          // centre inside box: shortest exit
          dx = Math.min(p.x - b.minX, b.maxX - p.x);
          dz = Math.min(p.z - b.minZ, b.maxZ - p.z);
          if (dx < dz) p.x += (p.x - b.minX < b.maxX - p.x ? -1 : 1) * (dx + r);
          else p.z += (p.z - b.minZ < b.maxZ - p.z ? -1 : 1) * (dz + r);
        }
      }
    }
    return hit;
  }

  /** ceiling check: returns lowest ceiling above head within column, or Infinity */
  ceilingAbove(x: number, z: number, y: number, r: number): number {
    let c = Infinity;
    for (const b of this.colliders) {
      if (b.dead || !b.solid) continue;
      if (b.minY < y + 0.5) continue;
      if (x + r < b.minX || x - r > b.maxX || z + r < b.minZ || z - r > b.maxZ) continue;
      if (b.minY < c) c = b.minY;
    }
    return c;
  }

  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number, bulletsOnly = true): RayHit | null {
    let best = maxT;
    let hitBox: Box | null = null;
    let nx = 0,
      ny = 0,
      nz = 0;
    // ground
    if (dy < -1e-6) {
      const t = -oy / dy;
      if (t > 0 && t < best) {
        best = t;
        nx = 0;
        ny = 1;
        nz = 0;
        hitBox = null;
      }
    }
    for (const b of this.colliders) {
      if (b.dead) continue;
      if (bulletsOnly && !b.bullets) continue;
      let t0 = 0,
        t1 = best;
      let axis = -1,
        sign = 0;
      // x slab
      if (Math.abs(dx) < 1e-9) {
        if (ox < b.minX || ox > b.maxX) continue;
      } else {
        let a = (b.minX - ox) / dx,
          c = (b.maxX - ox) / dx,
          s = -1;
        if (a > c) {
          const t = a;
          a = c;
          c = t;
          s = 1;
        }
        if (a > t0) {
          t0 = a;
          axis = 0;
          sign = s;
        }
        if (c < t1) t1 = c;
        if (t0 > t1) continue;
      }
      if (Math.abs(dy) < 1e-9) {
        if (oy < b.minY || oy > b.maxY) continue;
      } else {
        let a = (b.minY - oy) / dy,
          c = (b.maxY - oy) / dy,
          s = -1;
        if (a > c) {
          const t = a;
          a = c;
          c = t;
          s = 1;
        }
        if (a > t0) {
          t0 = a;
          axis = 1;
          sign = s;
        }
        if (c < t1) t1 = c;
        if (t0 > t1) continue;
      }
      if (Math.abs(dz) < 1e-9) {
        if (oz < b.minZ || oz > b.maxZ) continue;
      } else {
        let a = (b.minZ - oz) / dz,
          c = (b.maxZ - oz) / dz,
          s = -1;
        if (a > c) {
          const t = a;
          a = c;
          c = t;
          s = 1;
        }
        if (a > t0) {
          t0 = a;
          axis = 2;
          sign = s;
        }
        if (c < t1) t1 = c;
        if (t0 > t1) continue;
      }
      if (axis >= 0 && t0 > 0.0001 && t0 < best) {
        best = t0;
        hitBox = b;
        nx = axis === 0 ? sign : 0;
        ny = axis === 1 ? sign : 0;
        nz = axis === 2 ? sign : 0;
      }
    }
    if (best >= maxT) return null;
    return { t: best, nx, ny, nz, box: hitBox };
  }

  /** clear line of sight between two points */
  visible(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const dx = bx - ax,
      dy = by - ay,
      dz = bz - az;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 0.01) return true;
    const h = this.raycast(ax, ay, az, dx / d, dy / d, dz / d, d - 0.05);
    return !h;
  }

  /* ---------- navigation ---------- */
  buildNav() {
    const r = 0.55;
    for (let gz = 0; gz < this.gn; gz++)
      for (let gx = 0; gx < this.gn; gx++) {
        const cx = (gx + 0.5) * CELL - this.half,
          cz = (gz + 0.5) * CELL - this.half;
        let blocked = 0;
        for (const b of this.colliders) {
          if (!b.solid || b.minY > 1.2 || b.maxY < 0.8) continue;
          const px = Math.max(b.minX, Math.min(cx, b.maxX)),
            pz = Math.max(b.minZ, Math.min(cz, b.maxZ));
          if ((cx - px) * (cx - px) + (cz - pz) * (cz - pz) < r * r) {
            blocked = 1;
            break;
          }
        }
        this.blocked[gz * this.gn + gx] = blocked;
      }
  }

  cellOf(x: number, z: number) {
    const gx = Math.max(0, Math.min(this.gn - 1, Math.floor(x + this.half)));
    const gz = Math.max(0, Math.min(this.gn - 1, Math.floor(z + this.half)));
    return gz * this.gn + gx;
  }

  /** barrels destroyed -> free their cells */
  refreshBarrelCell(b: Barrel) {
    const c = this.cellOf(b.pos.x, b.pos.z);
    this.blocked[c] = 0;
    this.flowTargets.fill(-1);
  }

  computeFlow(slot: number, tx: number, tz: number) {
    let start = this.cellOf(tx, tz);
    if (start === this.flowTargets[slot]) return;
    this.flowTargets[slot] = start;
    const f = this.flows[slot];
    f.fill(1e9);
    // nearest free cell
    if (this.blocked[start]) {
      const sx = start % this.gn,
        sz = (start / this.gn) | 0;
      let found = -1;
      for (let rad = 1; rad < 6 && found < 0; rad++)
        for (let oz = -rad; oz <= rad && found < 0; oz++)
          for (let ox = -rad; ox <= rad; ox++) {
            const nx = sx + ox,
              nz = sz + oz;
            if (nx < 0 || nz < 0 || nx >= this.gn || nz >= this.gn) continue;
            if (!this.blocked[nz * this.gn + nx]) {
              found = nz * this.gn + nx;
              break;
            }
          }
      if (found < 0) return;
      start = found;
    }
    const q = this.flowQueue;
    let head = 0,
      tail = 0;
    q[tail++] = start;
    f[start] = 0;
    const DX = [1, -1, 0, 0, 1, 1, -1, -1];
    const DZ = [0, 0, 1, -1, 1, -1, 1, -1];
    while (head < tail) {
      const c = q[head++];
      const cx = c % this.gn,
        cz = (c / this.gn) | 0;
      const cd = f[c];
      for (let k = 0; k < 8; k++) {
        const nx = cx + DX[k],
          nz = cz + DZ[k];
        if (nx < 0 || nz < 0 || nx >= this.gn || nz >= this.gn) continue;
        const n = nz * this.gn + nx;
        if (this.blocked[n]) continue;
        if (k >= 4 && (this.blocked[cz * this.gn + nx] || this.blocked[nz * this.gn + cx])) continue;
        const nd = cd + (k >= 4 ? 1.414 : 1);
        if (nd < f[n]) {
          f[n] = nd;
          q[tail++] = n;
        }
      }
    }
  }

  /** returns direction (x,z) to follow flow field from world pos */
  flowDir(slot: number, x: number, z: number, out: { x: number; z: number }): boolean {
    const fl = this.flows[slot];
    const c = this.cellOf(x, z);
    const cx = c % this.gn,
      cz = (c / this.gn) | 0;
    let best = fl[c],
      bx = 0,
      bz = 0;
    for (let oz = -1; oz <= 1; oz++)
      for (let ox = -1; ox <= 1; ox++) {
        if (!ox && !oz) continue;
        const nx = cx + ox,
          nz = cz + oz;
        if (nx < 0 || nz < 0 || nx >= this.gn || nz >= this.gn) continue;
        const v = fl[nz * this.gn + nx];
        if (v < best) {
          best = v;
          bx = ox;
          bz = oz;
        }
      }
    if (!bx && !bz) {
      out.x = 0;
      out.z = 0;
      return false;
    }
    const l = Math.hypot(bx, bz);
    out.x = bx / l;
    out.z = bz / l;
    return true;
  }
}
