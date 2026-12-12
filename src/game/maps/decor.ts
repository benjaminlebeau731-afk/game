import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { World, SurfaceKind } from "../world";
import { propInstance, type PropName } from "../assets";
import { glowMat, glassMat, instanced, pointLight, rng, sprite } from "./kit";

/** the direction an object *faces* (away from the wall it stands against) */
export type Face = "N" | "S" | "E" | "W";
export const ROT: Record<Face, number> = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 };
const NRM: Record<Face, [number, number]> = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
export const OPP: Record<Face, Face> = { N: "S", S: "N", E: "W", W: "E" };

/** footprint (sx,sz) of an object that is `along` metres along its wall and `depth` metres out from it */
const foot = (f: Face, along: number, depth: number): [number, number] => (f === "N" || f === "S" ? [along, depth] : [depth, along]);

/* ------------------------------------------------------------------ materials */
export function woodMat(w: World, key: string, color: number, rough = 0.55) {
  return w.mat("wd_" + key, w.T.wood, color, rough, 0, 0.5);
}
export function plain(w: World, key: string, color: number, rough = 0.7, metal = 0) {
  return w.mat("pl_" + key, null, color, rough, metal);
}
export function brass(w: World) {
  return w.mat("brass", null, 0xc49a3c, 0.28, 0.95);
}
function fabric(w: World, color: number, rough = 0.95) {
  return plain(w, "fab" + color, color, rough);
}

/* ------------------------------------------------------------------ glTF decor */
export interface ModelOpts {
  h: number;
  y?: number;
  face?: Face;
  rot?: number;
  /** collision height (false = none) */
  coll?: number | false;
}
/** place a photoreal glTF model (scaled to height h) with an AABB collider */
export function model(w: World, name: PropName, x: number, z: number, o: ModelOpts) {
  const rot = o.rot ?? ROT[o.face ?? "S"];
  const p = propInstance(name, o.h, rot);
  if (!p) return null;
  const y = o.y ?? 0;
  p.object.position.set(x, y, z);
  w.group.add(p.object);
  if (o.coll !== false) w.colliderOnly(x - p.hx, x + p.hx, y, y + (o.coll ?? Math.min(o.h, 1)), z - p.hz, z + p.hz, "wood" as SurfaceKind);
  return p;
}

/* ------------------------------------------------------------------ local-frame group helper */
export class Part {
  g = new THREE.Group();
  constructor(
    w: World,
    x: number,
    y: number,
    z: number,
    face: Face | number = "S"
  ) {
    this.g.userData.flat = true;
    this.g.position.set(x, y, z);
    this.g.rotation.y = typeof face === "number" ? face : ROT[face];
    w.group.add(this.g);
  }
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, m: THREE.Material, shadow = true) {
    const me = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m);
    me.position.set(cx, cy, cz);
    me.castShadow = shadow;
    me.receiveShadow = true;
    this.g.add(me);
    return me;
  }
  cyl(cx: number, cy: number, cz: number, rt: number, rb: number, h: number, m: THREE.Material, seg = 14) {
    const me = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
    me.position.set(cx, cy, cz);
    me.castShadow = me.receiveShadow = true;
    this.g.add(me);
    return me;
  }
  sph(cx: number, cy: number, cz: number, r: number, m: THREE.Material, sy = 1) {
    const me = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), m);
    me.position.set(cx, cy, cz);
    me.scale.y = sy;
    me.castShadow = me.receiveShadow = true;
    this.g.add(me);
    return me;
  }
}

/* ------------------------------------------------------------------ textiles & wall art */
export function rugAt(w: World, cx: number, cz: number, sx: number, sz: number, idx: number, y = 0, rot = 0) {
  const key = "rug" + (idx % w.T.rugs.length);
  let m = w.mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ map: w.T.rugs[idx % w.T.rugs.length], roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    w.mats.set(key, m);
  }
  const me = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), m);
  me.rotation.x = -Math.PI / 2;
  me.rotation.z = rot;
  me.position.set(cx, y + 0.02, cz);
  me.receiveShadow = true;
  w.group.add(me);
}

/** framed picture hung on a wall; (x,y,z) is the centre on the wall surface, `face` the direction the room lies in */
export function painting(w: World, x: number, y: number, z: number, face: Face, wd: number, ht: number, idx: number, frameColor = 0xb08a3c) {
  const p = new Part(w, x, y, z, face);
  const fm = plain(w, "frame" + frameColor, frameColor, 0.35, 0.8);
  p.box(0, 0, 0.04, wd + 0.18, ht + 0.18, 0.08, fm);
  const key = "art" + (idx % w.T.art.length);
  let m = w.mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ map: w.T.art[idx % w.T.art.length], roughness: 0.55 });
    w.mats.set(key, m);
  }
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(wd, ht), m);
  pl.position.set(0, 0, 0.083);
  p.g.add(pl);
}

export function curtains(w: World, x: number, z: number, face: Face, wd: number, h: number, y: number, color = 0x7a2a34) {
  const p = new Part(w, x, y, z, face);
  const m = fabric(w, color, 1);
  const folds = 2;
  for (const sgn of [-1, 1])
    for (let i = 0; i < folds; i++) {
      const fx = sgn * (wd / 2 - ((i + 0.5) * (wd * 0.22)) / folds);
      p.box(fx, h / 2, 0.1 + (i % 2) * 0.04, ((wd * 0.22) / folds) * 0.95, h, 0.07, m, false);
    }
  p.cyl(0, h + 0.02, 0.08, 0.025, 0.025, wd + 0.5, brass(w), 8).rotation.z = Math.PI / 2;
}

/* ------------------------------------------------------------------ lighting */
export function chandelier(w: World, x: number, y: number, z: number, r = 0.9, light?: { intensity: number; dist: number; color?: number }) {
  const g = new THREE.Group();
  g.userData.flat = true;
  g.position.set(x, y, z);
  const br = brass(w);
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.4, 6), br);
  chain.position.y = 0.95;
  g.add(chain);
  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), br);
  g.add(hub);
  const flame = glowMat(w, 0xffd89a, 3.2);
  const crystal = glassMat(w, 0xdff2ff, 0.55);
  for (const k of [1, 0.6]) {
    const cy = k === 1 ? -0.1 : 0.12;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * k, 0.025, 8, 36), br);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = cy;
    g.add(ring);
    const n = k === 1 ? 10 : 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const cx = Math.cos(a) * r * k,
        cz = Math.sin(a) * r * k;
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, r * k, 4), br);
      arm.position.set(cx / 2, cy, cz / 2);
      arm.rotation.order = "YZX";
      arm.rotation.y = -a;
      arm.rotation.z = Math.PI / 2;
      g.add(arm);
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.14, 8), plain(w, "candlewax", 0xf2ead2, 0.6));
      can.position.set(cx, cy + 0.09, cz);
      g.add(can);
      const fl = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), flame);
      fl.position.set(cx, cy + 0.2, cz);
      fl.scale.y = 1.5;
      g.add(fl);
    }
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.2;
      const cr = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), crystal);
      cr.position.set(Math.cos(a) * r * k, cy - 0.15 - (i % 3) * 0.06, Math.sin(a) * r * k);
      cr.scale.y = 2.2;
      g.add(cr);
    }
  }
  w.group.add(g);
  sprite(w, x, y, z, 0xffd8a0, r * 3.6, 0.55);
  if (light) pointLight(w, x, y - 0.4, z, light.color ?? 0xffe2b8, light.intensity, light.dist);
}

/** pendant / ceiling lamp for rooms (emissive shade + glow) */
export function pendant(w: World, x: number, y: number, z: number, color = 0xffe8c0) {
  const g = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), glowMat(w, color, 2.4));
  g.position.set(x, y, z);
  g.rotation.x = Math.PI;
  w.group.add(g);
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.9, 4), plain(w, "cord", 0x222222));
  cord.position.set(x, y + 0.5, z);
  w.group.add(cord);
  sprite(w, x, y - 0.1, z, color, 1.6, 0.5);
}

/* ------------------------------------------------------------------ furniture */
export function dining(w: World, cx: number, cz: number, len: number, wid: number, alongX = true, y = 0, seatsPerSide = 4) {
  const top = woodMat(w, "walnut", 0x4a2c18, 0.35);
  const base = woodMat(w, "walnut2", 0x38200f, 0.5);
  const [sx, sz] = alongX ? [len, wid] : [wid, len];
  w.box(cx, y + 0.72, cz, sx, 0.09, sz, top, { kind: "wood", tile: 2 });
  w.box(cx, y + 0.0, cz, alongX ? len - 1.4 : 0.5, 0.72, alongX ? 0.5 : len - 1.4, base, { kind: "wood", tile: 2 });
  w.box(cx, y + 0.0, cz, alongX ? len - 0.6 : 1.2, 0.08, alongX ? 1.2 : len - 0.6, base, { kind: "wood", tile: 2, collide: false });
  // table runner + place settings
  w.box(cx, y + 0.81, cz, alongX ? len * 0.9 : 0.45, 0.012, alongX ? 0.45 : len * 0.9, fabric(w, 0x8a2f3a, 0.9), { collide: false, shadow: false });
  const plate = plain(w, "plate", 0xf4f0e6, 0.2);
  for (let i = 0; i < seatsPerSide; i++) {
    const t = (i + 0.5) / seatsPerSide - 0.5;
    for (const side of [-1, 1]) {
      const px = alongX ? cx + t * (len - 1.4) : cx + side * (wid / 2 - 0.35);
      const pz = alongX ? cz + side * (wid / 2 - 0.35) : cz + t * (len - 1.4);
      const d = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.02, 20), plate);
      d.position.set(px, y + 0.83, pz);
      d.castShadow = true;
      w.group.add(d);
      const cface: Face = alongX ? (side < 0 ? "S" : "N") : side < 0 ? "E" : "W";
      const off = wid / 2 + 0.38;
      model(w, "damask", alongX ? cx + t * (len - 1.4) : cx + side * off, alongX ? cz + side * off : cz + t * (len - 1.4), { h: 1.12, y, face: cface, coll: 0.5 });
    }
  }
  for (const side of [-1, 1]) {
    const hx = alongX ? cx + side * (len / 2 + 0.4) : cx;
    const hz = alongX ? cz : cz + side * (len / 2 + 0.4);
    model(w, "damask", hx, hz, { h: 1.2, y, face: alongX ? (side < 0 ? "E" : "W") : side < 0 ? "S" : "N", coll: 0.5 });
  }
  model(w, "vase", cx, cz, { h: 0.62, y: y + 0.82, coll: false });
}

export function bed(w: World, x: number, z: number, face: Face, y = 0, color = 0x8a3040, wide = 1.9) {
  const p = new Part(w, x, y, z, face);
  const wood = woodMat(w, "bed", 0x3a2314, 0.4);
  const sheet = fabric(w, 0xece6d8, 0.95);
  const blanket = fabric(w, color, 0.9);
  const pill = fabric(w, 0xf6f2e8, 0.9);
  p.box(0, 0.22, 0.02, wide, 0.34, 2.15, wood);
  p.box(0, 0.5, 0.06, wide - 0.1, 0.24, 2.02, sheet);
  p.box(0, 0.64, 0.5, wide - 0.06, 0.07, 1.15, blanket);
  p.box(0, 0.54, 1.06, wide - 0.02, 0.2, 0.1, blanket);
  for (const s of [-1, 1]) {
    p.box(s * wide * 0.25, 0.65, -0.78, wide * 0.42, 0.16, 0.42, pill);
    p.box(s * wide * 0.25, 0.77, -0.82, wide * 0.36, 0.1, 0.32, fabric(w, 0xd8cdb8, 0.9));
  }
  p.box(0, 0.78, -1.14, wide + 0.15, 1.3, 0.12, wood);
  p.box(0, 1.46, -1.14, wide + 0.25, 0.1, 0.16, wood);
  for (const s of [-1, 1]) p.box(s * (wide / 2 + 0.34), 0.3, -0.92, 0.45, 0.6, 0.4, wood); // bedside tables
  const [sx, sz] = foot(face, wide + 1.2, 2.4);
  w.colliderOnly(x - sx / 2, x + sx / 2, y, y + 0.7, z - sz / 2, z + sz / 2, "wood");
  const c = Math.cos(ROT[face]),
    s = Math.sin(ROT[face]);
  for (const sg of [-1, 1]) {
    const lx = sg * (wide / 2 + 0.34),
      lz = -0.92;
    model(w, "lamp", x + c * lx + s * lz, z - s * lx + c * lz, { h: 0.42, y: y + 0.6, coll: false });
  }
}

export function wardrobe(w: World, x: number, z: number, face: Face, along = 2.2, h = 2.5, y = 0) {
  const p = new Part(w, x, y, z, face);
  const wood = woodMat(w, "ward", 0x5a3a22, 0.45);
  const dark = woodMat(w, "ward2", 0x2f1d10, 0.5);
  p.box(0, h / 2, 0, along, h, 0.65, wood);
  p.box(0, h + 0.05, 0.02, along + 0.1, 0.1, 0.72, dark);
  const n = Math.max(2, Math.round(along / 0.55));
  for (let i = 0; i < n; i++) {
    const cx = -along / 2 + (i + 0.5) * (along / n);
    p.box(cx, h / 2 - 0.1, 0.335, along / n - 0.06, h - 0.3, 0.02, dark);
    p.box(cx + (i % 2 ? -0.07 : 0.07), h / 2 - 0.1, 0.36, 0.03, 0.22, 0.03, brass(w));
  }
  const [sx, sz] = foot(face, along, 0.65);
  w.colliderOnly(x - sx / 2, x + sx / 2, y, y + h, z - sz / 2, z + sz / 2, "wood");
}

/** a wall of books */
export function bookcase(w: World, x: number, z: number, face: Face, along: number, h = 3.3, y = 0, seed = 1) {
  const r = rng(seed * 97 + 3);
  const p = new Part(w, x, y, z, face);
  const wood = woodMat(w, "shelf", 0x4a2e1a, 0.5);
  const depth = 0.42;
  p.box(0, h / 2, -depth / 2 + 0.03, along, h, 0.06, wood);
  for (const s of [-1, 1]) p.box(s * (along / 2 - 0.03), h / 2, 0, 0.06, h, depth, wood);
  p.box(0, h + 0.03, 0.02, along + 0.1, 0.1, depth + 0.1, wood);
  const rows = Math.floor((h - 0.1) / 0.4);
  const geos: THREE.BufferGeometry[] = [];
  const palette = [0x7a2a2a, 0x2a4a6a, 0x3a5a3a, 0x8a6a2a, 0x4a2a4a, 0x2a2a2a, 0x6a4a2a, 0x9a8a6a, 0x1f3a4a, 0x5a1f1f];
  const col = new THREE.Color();
  for (let row = 0; row < rows; row++) {
    const sy = 0.08 + row * 0.4;
    p.box(0, sy, 0.0, along - 0.1, 0.04, depth - 0.02, wood, false);
    let cx = -along / 2 + 0.1;
    while (cx < along / 2 - 0.12) {
      const bw = 0.025 + r() * 0.04,
        bh = 0.22 + r() * 0.12,
        bd = 0.18 + r() * 0.1;
      if (r() < 0.07) {
        cx += 0.1 + r() * 0.2;
        continue;
      }
      const g = new THREE.BoxGeometry(bw, bh, bd);
      g.translate(cx + bw / 2, sy + 0.02 + bh / 2, 0.04 + (0.2 - bd) * 0.4);
      col.setHex(palette[Math.floor(r() * palette.length)]).multiplyScalar(0.8 + r() * 0.4);
      const n = g.attributes.position.count;
      const ca = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.toArray(ca, i * 3);
      g.setAttribute("color", new THREE.BufferAttribute(ca, 3));
      geos.push(g);
      cx += bw + 0.004;
    }
  }
  const m = mergeGeometries(geos)!;
  geos.forEach((g) => g.dispose());
  const books = new THREE.Mesh(m, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }));
  books.castShadow = books.receiveShadow = true;
  p.g.add(books);
  const [sx, sz] = foot(face, along, depth);
  w.colliderOnly(x - sx / 2, x + sx / 2, y, y + h, z - sz / 2, z + sz / 2, "wood");
}

export function fireplace(w: World, x: number, z: number, face: Face, y = 0, along = 3.0, h = 3.0) {
  const p = new Part(w, x, y, z, face);
  const stone = w.mat("fp_stone", w.T.concrete, 0xd8d0c0, 0.8, 0, 1.5);
  const dark = plain(w, "fp_dark", 0x0c0a09, 1);
  const wood = woodMat(w, "mantle", 0x3a2314, 0.4);
  const d = 0.6;
  p.box(-along / 2 + 0.3, h / 2, 0, 0.6, h, d, stone);
  p.box(along / 2 - 0.3, h / 2, 0, 0.6, h, d, stone);
  p.box(0, h - 0.4, 0, along, 0.8, d, stone);
  p.box(0, 1.35, -0.05, along - 1.2, 1.4, d - 0.1, dark);
  p.box(0, 1.3, 0.02, along + 0.3, 0.1, d + 0.25, wood);
  p.box(0, 0.08, 0.1, along - 1.0, 0.16, d + 0.35, stone);
  const log = woodMat(w, "log", 0x2a1a10, 0.9);
  for (let i = 0; i < 3; i++) {
    const l = p.cyl(-0.3 + i * 0.3, 0.3, 0.0, 0.07, 0.07, 0.7, log, 8);
    l.rotation.z = Math.PI / 2;
    l.rotation.y = (i - 1) * 0.3;
  }
  const fire = glowMat(w, 0xff8a2a, 4, true);
  for (let i = 0; i < 4; i++) {
    const f = p.cyl(-0.4 + i * 0.27, 0.5, 0.05, 0.0, 0.11, 0.4 + (i % 2) * 0.15, fire, 7);
    f.castShadow = false;
  }
  const wx = x + NRM[face][0] * 0.6,
    wz = z + NRM[face][1] * 0.6;
  sprite(w, wx, y + 0.8, wz, 0xff9a40, 1.8, 0.8);
  pointLight(w, wx, y + 1.0, wz, 0xff8a3a, 12, 14, true);
  const [sx, sz] = foot(face, along, d);
  w.colliderOnly(x - sx / 2, x + sx / 2, y, y + h, z - sz / 2, z + sz / 2, "concrete");
}

export function grandPiano(w: World, x: number, z: number, face: Face, y = 0) {
  const p = new Part(w, x, y, z, face);
  const black = w.mat("piano", null, 0x0a0a0c, 0.14, 0.35);
  const white = plain(w, "keys", 0xf3efe6, 0.3);
  p.box(0, 0.62, -0.2, 1.5, 0.28, 2.0, black);
  const lid = p.box(0.4, 0.95, -0.2, 0.7, 0.04, 1.9, black);
  lid.rotation.z = 0.5;
  p.box(0, 0.78, 0.9, 1.4, 0.06, 0.4, black);
  p.box(0, 0.82, 0.82, 1.2, 0.02, 0.26, white);
  for (const [lx, lz] of [[-0.65, 0.8], [0.65, 0.8], [0, -1.05]]) p.cyl(lx, 0.25, lz, 0.05, 0.04, 0.5, black, 10);
  p.box(0, 0.45, 1.5, 0.9, 0.08, 0.38, fabric(w, 0x1a1a1e));
  for (const s of [-1, 1]) p.cyl(s * 0.35, 0.22, 1.5, 0.03, 0.03, 0.44, black, 8);
  const [sx, sz] = foot(face, 1.6, 3.4);
  const o = NRM[face];
  w.colliderOnly(x - sx / 2 + o[0] * 0.5, x + sx / 2 + o[0] * 0.5, y, y + 1.0, z - sz / 2 + o[1] * 0.5, z + sz / 2 + o[1] * 0.5, "wood");
}

export function billiards(w: World, x: number, z: number, alongX = true, y = 0) {
  const p = new Part(w, x, y, z, alongX ? 0 : Math.PI / 2);
  const wood = woodMat(w, "billiard", 0x3a2012, 0.35);
  const felt = plain(w, "felt", 0x1f6a3c, 1);
  p.box(0, 0.8, 0, 2.7, 0.2, 1.5, wood);
  p.box(0, 0.915, 0, 2.3, 0.03, 1.1, felt, false);
  for (const [lx, lz] of [[-1.1, -0.6], [1.1, -0.6], [-1.1, 0.6], [1.1, 0.6]]) p.box(lx, 0.35, lz, 0.28, 0.7, 0.28, wood);
  p.box(0, 0.5, 0, 2.0, 0.3, 0.7, wood);
  const pk = plain(w, "pocket", 0x050505, 1);
  for (const [lx, lz] of [[-1.17, -0.57], [1.17, -0.57], [-1.17, 0.57], [1.17, 0.57], [0, -0.6], [0, 0.6]]) p.cyl(lx, 0.935, lz, 0.065, 0.065, 0.01, pk, 12);
  const cols = [0xf2f2e8, 0xf0c030, 0x2a58c0, 0xc02a2a, 0x6a2a8a, 0xe07020, 0x1f7a3a, 0x7a1f1f, 0x111111, 0xf0c030, 0x2a58c0, 0xc02a2a];
  let i = 0;
  for (let c = 0; c < 4; c++)
    for (let r = 0; r <= c; r++) {
      const col = cols[(i + 1) % cols.length];
      const b = p.sph(0.5 + c * 0.095, 0.95, (r - c / 2) * 0.11, 0.0285, plain(w, "ball" + col, col, 0.15, 0.1));
      b.castShadow = false;
      i++;
    }
  p.sph(-0.6, 0.95, 0, 0.0285, plain(w, "ball" + cols[0], cols[0], 0.15, 0.1));
  p.box(0, 2.4, 0, 2.0, 0.16, 0.3, glowMat(w, 0xfff0d0, 1.4));
  for (const s of [-1, 1]) p.cyl(s * 0.8, 2.9, 0, 0.01, 0.01, 1.0, brass(w), 4);
  const sx = alongX ? 2.9 : 1.7,
    sz = alongX ? 1.7 : 2.9;
  w.colliderOnly(x - sx / 2, x + sx / 2, y, y + 0.95, z - sz / 2, z + sz / 2, "wood");
}

/** a run of kitchen cabinets along a wall (face = direction the front looks) */
export function counterRun(w: World, x: number, z: number, face: Face, along: number, y = 0, uppers = true, top = 0x24242a) {
  const p = new Part(w, x, y, z, face);
  const cab = woodMat(w, "cab", 0xe6e0d2, 0.5);
  const door = woodMat(w, "cab2", 0xcfc8b8, 0.5);
  const topM = w.mat("granite", null, top, 0.22, 0.2);
  const steel = w.mat("steelk", null, 0xb4bac0, 0.28, 0.9);
  p.box(0, 0.45, 0, along, 0.9, 0.62, cab);
  p.box(0, 0.93, 0.02, along + 0.04, 0.06, 0.7, topM);
  const n = Math.max(1, Math.round(along / 0.7));
  for (let i = 0; i < n; i++) {
    const cx = -along / 2 + (i + 0.5) * (along / n);
    p.box(cx, 0.45, 0.32, along / n - 0.04, 0.8, 0.02, door);
    p.box(cx, 0.78, 0.35, 0.18, 0.025, 0.03, steel);
  }
  if (uppers) {
    p.box(0, 1.95, -0.12, along, 0.95, 0.36, cab);
    for (let i = 0; i < n; i++) {
      const cx = -along / 2 + (i + 0.5) * (along / n);
      p.box(cx, 1.95, 0.07, along / n - 0.04, 0.85, 0.02, door);
      p.box(cx, 1.62, 0.1, 0.18, 0.025, 0.03, steel);
    }
  }
  const [sx, sz] = foot(face, along, 0.65);
  w.colliderOnly(x - sx / 2, x + sx / 2, y, y + 0.95, z - sz / 2, z + sz / 2, "wood");
}

export function kitchenIsland(w: World, x: number, z: number, alongX: boolean, len = 3.6, y = 0) {
  const f: Face = alongX ? "S" : "E";
  counterRun(w, x, z, f, len, y, false, 0xe8e6e0);
  const st = plain(w, "stool", 0x2a2a2e, 0.4, 0.5);
  const seat = fabric(w, 0x8a5a3a, 0.8);
  for (let i = 0; i < 3; i++) {
    const t = (i - 1) * (len / 3.2);
    const sx = alongX ? x + t : x - 0.75,
      sz = alongX ? z - 0.75 : z + t;
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 8), st);
    c.position.set(sx, y + 0.35, sz);
    w.group.add(c);
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.18, 0.08, 16), seat);
    s.position.set(sx, y + 0.72, sz);
    s.castShadow = true;
    w.group.add(s);
  }
}

export function fridge(w: World, x: number, z: number, face: Face, y = 0) {
  const p = new Part(w, x, y, z, face);
  const steel = w.mat("steelk", null, 0xb4bac0, 0.28, 0.9);
  const hd = plain(w, "hdl", 0x888888, 0.3, 0.9);
  p.box(0, 1.0, 0, 0.95, 2.0, 0.75, steel);
  p.box(0, 1.45, 0.385, 0.9, 0.01, 0.01, plain(w, "seam", 0x222222));
  p.box(-0.35, 1.5, 0.42, 0.03, 0.7, 0.04, hd);
  p.box(-0.35, 0.9, 0.42, 0.03, 0.5, 0.04, hd);
  const [sx, sz] = foot(face, 0.95, 0.75);
  w.colliderOnly(x - sx / 2, x + sx / 2, y, y + 2, z - sz / 2, z + sz / 2, "metal");
}

export function rangeHood(w: World, x: number, z: number, face: Face, y = 2.1) {
  const p = new Part(w, x, y, z, face);
  const steel = w.mat("steelk", null, 0xb4bac0, 0.28, 0.9);
  const t = p.cyl(0, 0.3, 0.1, 0.3, 0.7, 0.6, steel, 4);
  t.rotation.y = Math.PI / 4;
  p.box(0, 0.95, -0.15, 0.4, 1.3, 0.3, steel);
}

export function desk(w: World, x: number, z: number, face: Face, y = 0, along = 1.8) {
  const p = new Part(w, x, y, z, face);
  const wood = woodMat(w, "desk", 0x4a2c18, 0.35);
  p.box(0, 0.74, 0, along, 0.07, 0.85, wood);
  for (const s of [-1, 1]) p.box(s * (along / 2 - 0.25), 0.36, 0, 0.45, 0.72, 0.8, wood);
  p.box(0, 0.8, -0.1, 0.5, 0.01, 0.35, fabric(w, 0x2a3a2a, 1));
  p.box(0.5, 0.86, -0.15, 0.3, 0.1, 0.2, brass(w));
  const [sx, sz] = foot(face, along, 0.9);
  w.colliderOnly(x - sx / 2, x + sx / 2, y, y + 0.8, z - sz / 2, z + sz / 2, "wood");
  model(w, "chair", x + NRM[face][0] * 0.95, z + NRM[face][1] * 0.95, { h: 1.0, y, face: OPP[face], coll: 0.5 });
}

export function sideTable(w: World, x: number, z: number, y = 0, r = 0.35, h = 0.65) {
  const wood = woodMat(w, "side", 0x4a2c18, 0.35);
  const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.05, 20), wood);
  t.position.set(x, y + h, z);
  t.castShadow = t.receiveShadow = true;
  w.group.add(t);
  const l = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, h, 8), brass(w));
  l.position.set(x, y + h / 2, z);
  w.group.add(l);
  w.colliderOnly(x - r, x + r, y, y + h, z - r, z + r, "wood");
}

export function balustrade(w: World, x0: number, z0: number, x1: number, z1: number, y: number, h = 1.05, color = 0xece6d6) {
  const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  const len = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  const m = plain(w, "bal" + color, color, 0.5);
  const rail = woodMat(w, "balrail", 0x3a2314, 0.35);
  const cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2;
  w.box(cx, y + h - 0.06, cz, alongX ? len : 0.14, 0.07, alongX ? 0.14 : len, rail, { collide: false, shadow: false });
  w.box(cx, y + 0.03, cz, alongX ? len : 0.1, 0.06, alongX ? 0.1 : len, m, { collide: false, shadow: false });
  const n = Math.max(2, Math.floor(len / 0.16));
  const items: { x: number; y: number; z: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    items.push({ x: alongX ? x0 + (x1 - x0) * t : x0, y: y + 0.06, z: alongX ? z0 : z0 + (z1 - z0) * t });
  }
  const bg = new THREE.BoxGeometry(0.035, h - 0.2, 0.035);
  bg.translate(0, (h - 0.2) / 2, 0);
  instanced(w, bg, m, items, false);
  const bx = new THREE.CylinderGeometry(0.07, 0.08, h, 8);
  bx.translate(0, h / 2, 0);
  instanced(w, bx, rail, [{ x: x0, y, z: z0 }, { x: x1, y, z: z1 }], false);
  w.colliderOnly(Math.min(x0, x1) - 0.06, Math.max(x0, x1) + 0.06, y, y + h, Math.min(z0, z1) - 0.06, Math.max(z0, z1) + 0.06, "wood", true, false);
}

/* ------------------------------------------------------------------ garden */
export function hedge(w: World, cx: number, cz: number, sx: number, sz: number, h = 2.2) {
  const m = w.mat("hedge", w.T.grass, 0x3a6a2a, 1, 0, 2.5);
  return w.box(cx, 0, cz, sx, h, sz, m, { kind: "wood", tile: 1.5 });
}

export function urn(w: World, x: number, z: number, y = 0, s = 1) {
  const pts: THREE.Vector2[] = [];
  const prof: [number, number][] = [[0.0, 0], [0.32, 0], [0.34, 0.05], [0.24, 0.12], [0.2, 0.3], [0.3, 0.5], [0.42, 0.7], [0.44, 0.85], [0.38, 0.95], [0.4, 1.0], [0.0, 1.0]];
  for (const [rx, ry] of prof) pts.push(new THREE.Vector2(rx * s, ry * s));
  const stone = w.mat("urn", w.T.concrete, 0xe2dccc, 0.65, 0, 1);
  const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), stone);
  m.position.set(x, y + 0.9 * s, z);
  m.castShadow = m.receiveShadow = true;
  w.group.add(m);
  w.box(x, y, z, 0.8 * s, 0.9 * s, 0.8 * s, stone, { kind: "concrete", tile: 1.5 });
  const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42 * s, 2), w.mat("hedge", w.T.grass, 0x3a6a2a, 1, 0, 2.5));
  bush.position.set(x, y + 1.95 * s, z);
  bush.scale.y = 0.7;
  bush.castShadow = true;
  w.group.add(bush);
}

export function fountain(w: World, x: number, z: number, r = 4.2) {
  const stone = w.mat("fnt", w.T.concrete, 0xe4ddcf, 0.55, 0, 1);
  const water = new THREE.MeshStandardMaterial({ color: 0x4a9ab8, roughness: 0.03, metalness: 0.3, transparent: true, opacity: 0.82, envMapIntensity: 2.4 });
  const add = (m: THREE.Mesh, y: number) => {
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    w.group.add(m);
  };
  add(new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.2, 0.7, 40), stone), 0.35);
  const wm = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.35, r - 0.35, 0.05, 40), water);
  wm.castShadow = false;
  add(wm, 0.72);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 1.5, 20), stone), 1.2);
  add(new THREE.Mesh(new THREE.CylinderGeometry(1.5, 0.5, 0.35, 28), stone), 1.8);
  const bw = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.04, 28), water);
  add(bw, 1.99);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 1.2, 14), stone), 2.5);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.25, 0.25, 22), stone), 3.05);
  const jetMat = new THREE.MeshBasicMaterial({ color: 0xcfeaf6, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending });
  const jet = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.5, 12, 1, true), jetMat);
  add(jet, 3.9);
  w.anim.push((t) => {
    jet.scale.set(1 + Math.sin(t * 5) * 0.08, 1 + Math.sin(t * 3.1) * 0.1, 1 + Math.sin(t * 5) * 0.08);
    jetMat.opacity = 0.38 + Math.sin(t * 4) * 0.08;
    wm.position.y = 0.72 + Math.sin(t * 1.7) * 0.01;
  });
  w.colliderOnly(x - r, x + r, 0, 0.75, z - r, z + r, "concrete");
  w.colliderOnly(x - 0.5, x + 0.5, 0, 3.2, z - 0.5, z + 0.5, "concrete");
}

/** crowns: merged displaced spheres = a believable broadleaf canopy */
export function crownGeometry(kind: "oak" | "round" | "cypress", seed = 1) {
  const r = rng(seed);
  const geos: THREE.BufferGeometry[] = [];
  const lumps = kind === "cypress" ? 4 : 6;
  for (let i = 0; i < lumps; i++) {
    const rad = kind === "cypress" ? 1.4 - i * 0.18 : 1.5 + r() * 0.9;
    let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(rad, 3);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < p.count; k++) {
      const n = 0.86 + r() * 0.28;
      p.setXYZ(k, p.getX(k) * n, p.getY(k) * n * (kind === "cypress" ? 1.9 : 0.85), p.getZ(k) * n);
    }
    if (kind === "cypress") g.translate(0, i * 1.6, 0);
    else g.translate((r() - 0.5) * 2.6, (r() - 0.2) * 1.5, (r() - 0.5) * 2.6);
    g = g.index ? g.toNonIndexed() : g;
    g.deleteAttribute("uv");
    geos.push(g);
  }
  const merged = mergeGeometries(geos)!;
  geos.forEach((g) => g.dispose());
  merged.deleteAttribute("normal");
  const m = mergeVertices(merged, 0.02);
  m.computeVertexNormals();
  const pos = m.attributes.position as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getX(i) * 0.35 + pos.getZ(i) * 0.1;
    uv[i * 2 + 1] = pos.getY(i) * 0.35 + pos.getZ(i) * 0.25;
  }
  m.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return m;
}

/** many trees as a handful of instanced draw calls (crowns + trunks) with trunk colliders */
export function forest(w: World, pts: { x: number; z: number; s?: number; kind?: "oak" | "round" | "cypress" }[], collide = true) {
  const bark = w.mat("bark", w.T.wood, 0x5a4634, 1, 0, 2);
  const leaf = w.mat("leafy", w.T.grass, 0x4f8a38, 0.85, 0, 2.2);
  const leaf2 = w.mat("leafy2", w.T.grass, 0x6a8a30, 0.85, 0, 2.2);
  const dark = w.mat("leafy3", w.T.grass, 0x2c5a30, 0.85, 0, 2.2);
  const r = rng(404);
  const trunkG = new THREE.CylinderGeometry(0.18, 0.34, 1, 9);
  trunkG.translate(0, 0.5, 0);
  const groups: Record<string, typeof pts> = { oak: [], round: [], cypress: [] };
  for (const p of pts) groups[p.kind ?? (r() < 0.2 ? "cypress" : r() < 0.5 ? "round" : "oak")].push(p);
  const trunks: { x: number; z: number; s: number; sy: number; ry: number }[] = [];
  for (const [kind, list] of Object.entries(groups)) {
    if (!list.length) continue;
    const mat = kind === "cypress" ? dark : kind === "round" ? leaf2 : leaf;
    const geo = crownGeometry(kind as "oak", kind.length * 13);
    const items = list.map((p) => {
      const s = p.s ?? 0.85 + r() * 0.5;
      const th = kind === "cypress" ? 1.2 : 3.2;
      trunks.push({ x: p.x, z: p.z, s, sy: th, ry: r() * 6 });
      if (collide) w.colliderOnly(p.x - 0.35 * s, p.x + 0.35 * s, 0, 4 * s, p.z - 0.35 * s, p.z + 0.35 * s, "wood");
      return { x: p.x, y: kind === "cypress" ? 1.8 * s : (th + 0.6) * s, z: p.z, s: s * (kind === "cypress" ? 1 : 1.1), ry: r() * 6 };
    });
    instanced(w, geo, mat, items, true);
  }
  instanced(w, trunkG, bark, trunks.map((t) => ({ x: t.x, z: t.z, s: t.s, sy: t.sy, ry: t.ry })), true);
}

/** a water surface with a gently moving highlight */
export function waterPlane(w: World, cx: number, cz: number, sx: number, sz: number, y: number, color = 0x2f9ab8) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.04, metalness: 0.25, transparent: true, opacity: 0.8, envMapIntensity: 2.6 });
  const me = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), m);
  me.rotation.x = -Math.PI / 2;
  me.position.set(cx, y, cz);
  me.receiveShadow = true;
  w.group.add(me);
  w.anim.push((t) => {
    m.envMapIntensity = 2.4 + Math.sin(t * 1.3 + cx) * 0.4;
    m.roughness = 0.04 + (Math.sin(t * 0.9 + cz) * 0.5 + 0.5) * 0.04;
  });
  return me;
}

/** bake the transforms of procedural furniture groups into direct children of the world group so batchWorld can merge them */
export function flatten(w: World) {
  const groups = w.group.children.filter((c) => c.userData.flat) as THREE.Group[];
  for (const g of groups) {
    g.updateMatrix();
    for (const c of [...g.children]) {
      c.updateMatrix();
      c.matrix.premultiply(g.matrix);
      c.matrix.decompose(c.position, c.quaternion, c.scale);
      g.remove(c);
      w.group.add(c);
    }
    w.group.remove(g);
  }
}
