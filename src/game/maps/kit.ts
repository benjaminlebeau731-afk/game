import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { World } from "../world";
import type { FacadeSet, TexSet } from "../textures";

/** deterministic rng so every peer builds the identical map */
export function rng(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const MAX_LIGHTS = 6;

/* ------------------------------------------------------------------ materials */
export function glassMat(w: World, tint = 0x9fc4d8, opacity = 0.28) {
  const key = "glass" + tint + opacity;
  let m = w.mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.03, metalness: 0.9, transparent: true, opacity, envMapIntensity: 2.2, depthWrite: false });
    w.mats.set(key, m);
  }
  return m;
}

export function glowMat(w: World, color: number, intensity = 2, flicker = false) {
  const key = "glow" + color + intensity + flicker;
  let m = w.mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: intensity, roughness: 0.5 });
    w.mats.set(key, m);
    if (flicker) w.flicker.push({ mat: m, base: intensity, seed: Math.random() * 100 });
  }
  return m;
}

export function facadeMat(w: World, key: string, set: FacadeSet, emissive = 0, rough = 0.85) {
  let m = w.mats.get(key);
  if (!m) {
    m = w.mat(key, set, 0xffffff, rough, 0, 0.5);
    if (emissive > 0) {
      m.emissiveMap = set.emit;
      m.emissive = new THREE.Color(0xffffff);
      m.emissiveIntensity = emissive;
    }
  }
  return m;
}

/** big textured ground plane (UVs scaled so one texture tile = tileM metres) */
export function ground(w: World, ts: TexSet, tileM: number, size = 1400, color = 0xffffff, rough = 1, bump = 1.2, y = 0) {
  const m = w.mat("ground_" + color + tileM, ts, color, rough, 0, bump);
  const g = new THREE.PlaneGeometry(size, size);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * size) / tileM, (uv.getY(i) * size) / tileM);
  const mesh = new THREE.Mesh(g, m);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  mesh.receiveShadow = true;
  w.group.add(mesh);
  return mesh;
}

/** flat textured decal / pad on the ground */
export function pad(w: World, cx: number, cz: number, sx: number, sz: number, y: number, ts: TexSet | THREE.Texture, tileM: number, key: string, color = 0xffffff, rough = 0.9, order = 1, rot = 0) {
  const m = w.mat(key, ts, color, rough, 0, 1);
  if (!m.polygonOffset) {
    m.polygonOffset = true;
    m.polygonOffsetFactor = -order;
    m.polygonOffsetUnits = -order;
  }
  const g = new THREE.PlaneGeometry(sx, sz);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * sx) / tileM, (uv.getY(i) * sz) / tileM);
  const mesh = new THREE.Mesh(g, m);
  mesh.rotation.x = -Math.PI / 2;
  mesh.rotation.z = rot;
  mesh.position.set(cx, y, cz);
  mesh.receiveShadow = true;
  w.group.add(mesh);
  return mesh;
}

/** dashed / solid paint line (all segments merged into a single draw call) */
export function paint(w: World, cx: number, cz: number, len: number, wd: number, alongX: boolean, color = 0xe8e0c0, dash = 0, y = 0.035) {
  const key = "paint" + color;
  let m = w.mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    w.mats.set(key, m);
  }
  const geos: THREE.BufferGeometry[] = [];
  const seg = (x: number, z: number, l: number) => {
    const g = new THREE.PlaneGeometry(alongX ? l : wd, alongX ? wd : l);
    g.rotateX(-Math.PI / 2);
    g.translate(x, y, z);
    geos.push(g);
  };
  if (!dash) seg(cx, cz, len);
  else for (let t = -len / 2 + dash / 2; t < len / 2; t += dash * 2) seg(alongX ? cx + t : cx, alongX ? cz : cz + t, dash);
  const merged = mergeGeometries(geos)!;
  geos.forEach((g) => g.dispose());
  const mesh = new THREE.Mesh(merged, m);
  mesh.receiveShadow = true;
  w.group.add(mesh);
}

/* ------------------------------------------------------------------ structures */
type Rect = { x0: number; x1: number; z0: number; z1: number };

/** stacked treads, each <0.5m above the previous so the player walks straight up them */
export function stairs(w: World, x: number, z: number, dir: 0 | 1 | 2 | 3, width: number, base: number, rise: number, count: number, tread: number, mat: THREE.Material): Rect {
  const sx = dir === 0 ? 1 : dir === 1 ? -1 : 0,
    sz = dir === 2 ? 1 : dir === 3 ? -1 : 0;
  for (let i = 0; i < count; i++) {
    const d = (i + 0.5) * tread;
    const cx = x + sx * d,
      cz = z + sz * d;
    const alongX = sx !== 0;
    w.box(cx, base, cz, alongX ? tread : width, (i + 1) * rise, alongX ? width : tread, mat, { kind: "concrete", tile: 2, shadow: false });
  }
  const L = count * tread;
  const ex = x + sx * L,
    ez = z + sz * L;
  const hw = width / 2 + 0.25;
  return { x0: Math.min(x, ex) - (sz !== 0 ? hw : 0), x1: Math.max(x, ex) + (sz !== 0 ? hw : 0), z0: Math.min(z, ez) - (sx !== 0 ? hw : 0), z1: Math.max(z, ez) + (sx !== 0 ? hw : 0) };
}

export function slab(w: World, x0: number, x1: number, z0: number, z1: number, yTop: number, thick: number, mat: THREE.Material, hole?: Rect, tile = 4) {
  const b = (a0: number, a1: number, b0: number, b1: number) => {
    if (a1 - a0 < 0.05 || b1 - b0 < 0.05) return;
    w.box((a0 + a1) / 2, yTop - thick, (b0 + b1) / 2, a1 - a0, thick, b1 - b0, mat, { kind: "concrete", tile });
  };
  if (!hole) return b(x0, x1, z0, z1);
  b(x0, hole.x0, z0, z1);
  b(hole.x1, x1, z0, z1);
  b(hole.x0, hole.x1, z0, hole.z0);
  b(hole.x0, hole.x1, hole.z1, z1);
}

export interface Door {
  side: "N" | "S" | "E" | "W";
  c: number;
  w?: number;
}
export interface BuildingOpts {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  floors?: number;
  fh?: number;
  wall: THREE.Material;
  roof?: THREE.Material;
  floor?: THREE.Material;
  doors: Door[];
  /** window spacing (m); 0 = none */
  windows?: number;
  parapet?: boolean;
  partition?: { axis: "x" | "z"; at: number; door: number };
  light?: number;
  lightColor?: number;
  /** emissive ceiling fixtures colour */
  fixture?: number;
  thick?: number;
  roofProps?: boolean;
  /** false = no stair flights (roof not reachable) */
  stairs?: boolean;
  seed?: number;
}

/** A fully enterable building: wall openings, glass, floors, stair flights, roof access, parapet cover. */
export function building(w: World, o: BuildingOpts) {
  const F = o.floors ?? 1,
    fh = o.fh ?? 3.4,
    t = o.thick ?? 0.5,
    r = rng(o.seed ?? 7);
  const roofM = o.roof ?? w.mat("roofAsphalt", w.T.asphalt, 0xb0b0b0, 0.9);
  const floorM = o.floor ?? w.mat("floorConc", w.T.concrete, 0xb0aaa0, 0.9);
  const spacing = o.windows ?? 4.5;
  const gm = glassMat(w);
  const frame = w.mat("winframe", null, 0x2a2c2e, 0.6, 0.3);
  const opsFor = (side: "N" | "S" | "E" | "W", a0: number, a1: number, floor: number) => {
    const ops: { a: number; b: number; bottom: number; top: number }[] = [];
    const doors = floor === 0 ? o.doors.filter((d) => d.side === side) : [];
    for (const d of doors) ops.push({ a: d.c - (d.w ?? 2) / 2, b: d.c + (d.w ?? 2) / 2, bottom: 0, top: 2.55 });
    if (spacing > 0)
      for (let p = a0 + 2.4; p < a1 - 2.0; p += spacing) {
        if (doors.some((d) => Math.abs(d.c - p) < (d.w ?? 2) / 2 + 1.5)) continue;
        const pt = o.partition;
        if (pt && ((pt.axis === "x" && (side === "N" || side === "S") && Math.abs(pt.at - p) < 1.2) || (pt.axis === "z" && (side === "E" || side === "W") && Math.abs(pt.at - p) < 1.2))) continue;
        ops.push({ a: p - 0.8, b: p + 0.8, bottom: 1.0, top: 2.35 });
        const alongX = side === "N" || side === "S";
        const fixed = side === "N" ? o.z0 : side === "S" ? o.z1 : side === "W" ? o.x0 : o.x1;
        const pane = new THREE.Mesh(new THREE.BoxGeometry(alongX ? 1.6 : 0.05, 1.35, alongX ? 0.05 : 1.6), gm);
        pane.position.set(alongX ? p : fixed, floor * fh + 1.67, alongX ? fixed : p);
        pane.renderOrder = 2;
        w.group.add(pane);
        // sill + mullion so windows read as real frames
        const stoneTrim = w.mat("wintrim", w.T.concrete, 0xcfcac0, 0.9, 0, 1);
        const lt = new THREE.Mesh(new THREE.BoxGeometry(alongX ? 2.0 : 0.22, 0.22, alongX ? 0.22 : 2.0), stoneTrim);
        lt.position.set(pane.position.x, floor * fh + 2.46, pane.position.z);
        lt.castShadow = true;
        w.group.add(lt);
        for (const sd of [-1, 1]) {
          const jb = new THREE.Mesh(new THREE.BoxGeometry(alongX ? 0.14 : 0.16, 1.4, alongX ? 0.16 : 0.14), stoneTrim);
          jb.position.set(pane.position.x + (alongX ? sd * 0.87 : 0), floor * fh + 1.67, pane.position.z + (alongX ? 0 : sd * 0.87));
          w.group.add(jb);
        }
        const fm = new THREE.Mesh(new THREE.BoxGeometry(alongX ? 1.95 : 0.3, 0.1, alongX ? 0.3 : 1.95), stoneTrim);
        fm.position.set(pane.position.x, floor * fh + 1.0, pane.position.z);
        w.group.add(fm);
        const mm = new THREE.Mesh(new THREE.BoxGeometry(alongX ? 0.05 : 0.1, 1.35, alongX ? 0.1 : 0.05), frame);
        mm.position.copy(pane.position);
        w.group.add(mm);
      }
    return ops;
  };
  for (let f = 0; f < F; f++) {
    const y0 = f * fh;
    w.wallX(o.x0, o.x1, o.z0, t, fh, o.wall, opsFor("N", o.x0, o.x1, f), "concrete", y0);
    w.wallX(o.x0, o.x1, o.z1, t, fh, o.wall, opsFor("S", o.x0, o.x1, f), "concrete", y0);
    w.wallZ(o.z0, o.z1, o.x0, t, fh, o.wall, opsFor("W", o.z0, o.z1, f), "concrete", y0);
    w.wallZ(o.z0, o.z1, o.x1, t, fh, o.wall, opsFor("E", o.z0, o.z1, f), "concrete", y0);
    if (o.partition && f === 0) {
      const p = o.partition;
      if (p.axis === "x") w.wallZ(o.z0, o.z1, p.at, 0.3, fh, o.wall, [{ a: (o.z0 + o.z1) / 2 - p.door / 2, b: (o.z0 + o.z1) / 2 + p.door / 2, bottom: 0, top: 2.5 }], "concrete", y0);
      else w.wallX(o.x0, o.x1, p.at, 0.3, fh, o.wall, [{ a: (o.x0 + o.x1) / 2 - p.door / 2, b: (o.x0 + o.x1) / 2 + p.door / 2, bottom: 0, top: 2.5 }], "concrete", y0);
    }
  }
  // stairs + slabs
  const L = Math.ceil(fh / 0.36),
    rise = fh / L,
    tread = 0.5,
    sw = 1.5;
  const holes: Rect[] = [];
  const hasStairs = o.stairs !== false;
  for (let f = 0; hasStairs && f < F; f++) {
    const even = f % 2 === 0;
    const sx0 = even ? o.x0 + t + 0.8 : o.x1 - t - 0.8;
    const sz = even ? o.z1 - t - 1.1 : o.z0 + t + 1.1;
    holes.push(stairs(w, sx0, sz, even ? 0 : 1, sw, f * fh, rise, L, tread, floorM));
  }
  for (let f = 1; f <= F; f++) {
    const top = f === F;
    const e = top ? 0.2 : 0;
    slab(w, o.x0 - e, o.x1 + e, o.z0 - e, o.z1 + e, f * fh, 0.3, top ? roofM : floorM, hasStairs ? holes[f - 1] : undefined);
  }
  if (o.parapet !== false) {
    const y = F * fh,
      h = 1.1,
      pt = 0.3;
    w.wallX(o.x0, o.x1, o.z0 - 0.1, pt, h, o.wall, [], "concrete", y);
    w.wallX(o.x0, o.x1, o.z1 + 0.1, pt, h, o.wall, [], "concrete", y);
    w.wallZ(o.z0, o.z1, o.x0 - 0.1, pt, h, o.wall, [], "concrete", y);
    w.wallZ(o.z0, o.z1, o.x1 + 0.1, pt, h, o.wall, [], "concrete", y);
  }
  if (o.roofProps !== false && hasStairs) {
    const ac = w.mat("acunit", null, 0x8e9498, 0.55, 0.6);
    const cx = (o.x0 + o.x1) / 2,
      cz = (o.z0 + o.z1) / 2;
    for (let i = 0; i < 2; i++) w.box(cx + (r() - 0.5) * (o.x1 - o.x0) * 0.4, F * fh, cz + (r() - 0.5) * (o.z1 - o.z0) * 0.3, 1.6, 1.1, 1.2, ac, { kind: "metal", tile: 1.5 });
  }
  // interior lighting: emissive fixtures per floor + (optionally) one real light
  const fx = glowMat(w, o.fixture ?? 0xfff0d0, 1.6);
  for (let f = 0; f < F; f++) {
    const cx = (o.x0 + o.x1) / 2,
      cz = (o.z0 + o.z1) / 2;
    for (const k of [-0.25, 0.25]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.07, 0.25), fx);
      m.position.set(cx + k * (o.x1 - o.x0), f * fh + fh - 0.1, cz);
      w.group.add(m);
    }
  }
  if (o.light && w.lights.length < MAX_LIGHTS) {
    const pl = new THREE.PointLight(o.lightColor ?? 0xffe2b0, o.light, Math.max(o.x1 - o.x0, o.z1 - o.z0) * 1.3, 1.7);
    pl.position.set((o.x0 + o.x1) / 2, fh - 0.5, (o.z0 + o.z1) / 2);
    w.group.add(pl);
    w.lights.push(pl);
  }
  return { holes };
}

/** solid (non-enterable) building with a window-grid facade */
export function block(w: World, cx: number, cz: number, sx: number, sz: number, h: number, mat: THREE.Material, collide = true) {
  w.box(cx, 0, cz, sx, h, sz, mat, { kind: "concrete", tile: 12.8, collide });
  const cap = w.mat("roofcap", w.T.concrete, 0x8a8a86, 0.95);
  w.box(cx, h, cz, sx + 0.3, 0.4, sz + 0.3, cap, { collide: false, tile: 4 });
}

/* ------------------------------------------------------------------ props */
export function car(w: World, x: number, z: number, rot: number, color: number, kind: "sedan" | "van" | "wreck" = "sedan") {
  const g = new THREE.Group();
  const L = kind === "van" ? 5.2 : 4.5,
    H = kind === "van" ? 1.7 : 0.75;
  const body = w.mat("carbody" + color + kind, null, color, kind === "wreck" ? 0.75 : 0.32, kind === "wreck" ? 0.4 : 0.6);
  const dark = w.mat("cardark", null, 0x151515, 0.6, 0.3);
  const gm = glassMat(w, 0x1c2a36, 0.7);
  const silver = w.mat("carrim", null, 0xbfc4c8, 0.25, 0.95);
  if (kind === "van") {
    const b = new THREE.Mesh(new THREE.BoxGeometry(L, H, 1.9), body);
    b.position.y = 0.35 + H / 2;
    g.add(b);
    for (const sz of [-0.96, 0.96]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(L * 0.5, 0.5, 0.02), gm);
      win.position.set(L * 0.12, 0.35 + H * 0.72, sz);
      g.add(win);
    }
    const ws = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.6, 1.6), gm);
    ws.position.set(L / 2 + 0.005, 0.35 + H * 0.72, 0);
    g.add(ws);
  } else {
    // swept side profile extruded across the width, with soft bevels = proper sedan silhouette
    const prof = (pts: [number, number][]) => {
      const sh = new THREE.Shape();
      pts.forEach(([x, y], i) => (i ? sh.lineTo(x, y) : sh.moveTo(x, y)));
      sh.closePath();
      return sh;
    };
    const s = L / 4.5;
    const lower = prof([[-2.25, 0.32], [2.25, 0.32], [2.27, 0.62], [2.1, 0.8], [1.2, 0.86], [0.75, 0.92], [-1.3, 0.92], [-2.05, 0.88], [-2.27, 0.7]].map(([x, y]) => [x * s, y] as [number, number]));
    const gl = new THREE.ExtrudeGeometry(lower, { depth: 1.62, bevelEnabled: true, bevelSize: 0.09, bevelThickness: 0.09, bevelSegments: 3 });
    gl.translate(0, 0, -0.81);
    const lowerM = new THREE.Mesh(gl, body);
    g.add(lowerM);
    const cab = prof([[-1.25, 0.9], [0.8, 0.9], [0.3, 1.38], [-0.85, 1.38]].map(([x, y]) => [x * s, y] as [number, number]));
    const gc = new THREE.ExtrudeGeometry(cab, { depth: 1.46, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 });
    gc.translate(0, 0, -0.73);
    g.add(new THREE.Mesh(gc, gm));
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.2 * s, 0.05, 1.5), body);
    roof.position.set(-0.28 * s, 1.4, 0);
    g.add(roof);
    for (const sz of [-1, 1]) {
      const mir = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.16), body);
      mir.position.set(0.55 * s, 0.98, sz * 0.98);
      g.add(mir);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(L * 0.9, 0.035, 0.02), silver);
      strip.position.set(0, 0.6, sz * 0.96);
      g.add(strip);
    }
    for (const sx of [-1, 1]) {
      const bump = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 1.7), dark);
      bump.position.set(sx * (L / 2 + 0.05), 0.42, 0);
      g.add(bump);
    }
  }
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 20), dark);
      wh.rotation.x = Math.PI / 2;
      wh.position.set(sx * L * 0.32, 0.36, sz * 0.9);
      g.add(wh);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.27, 12), silver);
      rim.rotation.x = Math.PI / 2;
      rim.position.copy(wh.position);
      rim.position.z += sz * 0.015;
      g.add(rim);
    }
  const head = glowMat(w, 0xfff2cc, 1.4);
  for (const sz of [-0.65, 0.65]) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.34), head);
    l.position.set(L / 2 + 0.01, 0.75, sz);
    g.add(l);
  }
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) m.castShadow = m.receiveShadow = true;
  });
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  w.group.add(g);
  const ex = Math.abs(Math.cos(rot)) * L + Math.abs(Math.sin(rot)) * 1.9,
    ez = Math.abs(Math.sin(rot)) * L + Math.abs(Math.cos(rot)) * 1.9;
  w.colliderOnly(x - ex / 2, x + ex / 2, 0, 0.35 + H + (kind === "van" ? 0 : 0.55), z - ez / 2, z + ez / 2, "metal");
}

export function dumpster(w: World, x: number, z: number, alongX = true, color = 0x2f5a3a) {
  const m = w.mat("dump" + color, null, color, 0.55, 0.6);
  w.box(x, 0.15, z, alongX ? 2.6 : 1.4, 1.2, alongX ? 1.4 : 2.6, m, { kind: "metal", tile: 1.5 });
}

export function lamp(w: World, x: number, z: number, o: { light?: number; color?: number; h?: number; cone?: boolean; arm?: number; rot?: number } = {}) {
  const h = o.h ?? 7;
  const steel = w.mat("steel", null, 0x44484c, 0.6, 0.7);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, h, 8), steel);
  pole.position.set(x, h / 2, z);
  pole.castShadow = true;
  w.group.add(pole);
  const arm = o.arm ?? 1.2,
    rot = o.rot ?? 0;
  const ax = x + Math.cos(rot) * arm,
    az = z + Math.sin(rot) * arm;
  const a = new THREE.Mesh(new THREE.BoxGeometry(arm, 0.08, 0.08), steel);
  a.position.set((x + ax) / 2, h, (z + az) / 2);
  a.rotation.y = -rot;
  w.group.add(a);
  const col = o.color ?? 0xffe0a0;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 0.32), glowMat(w, col, 3));
  head.position.set(ax, h - 0.1, az);
  head.rotation.y = -rot;
  w.group.add(head);
  sprite(w, ax, h - 0.2, az, col, 3.2, 0.7);
  if (o.cone) {
    const key = "cone" + col;
    let cm = w.mats.get(key) as unknown as THREE.MeshBasicMaterial | undefined;
    if (!cm) {
      cm = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.045, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      w.mats.set(key, cm as unknown as THREE.MeshStandardMaterial);
    }
    const cone = new THREE.Mesh(new THREE.ConeGeometry(3.4, h - 0.3, 20, 1, true), cm);
    cone.position.set(ax, (h - 0.3) / 2, az);
    w.group.add(cone);
  }
  if (o.light && w.lights.length < MAX_LIGHTS) {
    const pl = new THREE.PointLight(col, o.light, 26, 1.6);
    pl.position.set(ax, h - 0.6, az);
    w.group.add(pl);
    w.lights.push(pl);
  }
  w.colliderOnly(x - 0.12, x + 0.12, 0, h, z - 0.12, z + 0.12, "metal");
}

export function pointLight(w: World, x: number, y: number, z: number, color: number, intensity: number, dist: number, flicker = false) {
  if (w.lights.length >= MAX_LIGHTS) return null;
  const pl = new THREE.PointLight(color, intensity, dist, 1.7);
  pl.position.set(x, y, z);
  w.group.add(pl);
  w.lights.push(pl);
  if (flicker) w.flickerLights.push({ l: pl, base: intensity, seed: Math.random() * 100 });
  return pl;
}

export function sprite(w: World, x: number, y: number, z: number, color: number, size: number, opacity = 0.8) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: w.T.glow, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity, fog: false }));
  sp.scale.set(size, size, 1);
  sp.position.set(x, y, z);
  w.group.add(sp);
  return sp;
}

export function rock(w: World, x: number, z: number, rx: number, h: number, mat: THREE.Material, seed = 1, collide = true) {
  const r = rng(seed);
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const k = 0.78 + r() * 0.4;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.scale.set(rx, h / 1.6, rx * (0.8 + r() * 0.4));
  m.position.set(x, h * 0.3, z);
  m.rotation.y = r() * 6;
  m.castShadow = m.receiveShadow = true;
  w.group.add(m);
  if (collide) w.colliderOnly(x - rx * 0.62, x + rx * 0.62, 0, h * 0.75, z - rx * 0.62, z + rx * 0.62, "concrete");
}

/** instanced mesh: one draw call for hundreds of props, frustum culled as a whole */
export function instanced(w: World, geo: THREE.BufferGeometry, mat: THREE.Material, items: { x: number; y?: number; z: number; s?: number; ry?: number; sy?: number }[], shadow = true) {
  if (!items.length) return;
  const im = new THREE.InstancedMesh(geo, mat, items.length);
  const m4 = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    e = new THREE.Euler(),
    v = new THREE.Vector3(),
    s = new THREE.Vector3();
  items.forEach((it, i) => {
    e.set(0, it.ry ?? 0, 0);
    q.setFromEuler(e);
    const k = it.s ?? 1;
    m4.compose(v.set(it.x, it.y ?? 0, it.z), q, s.set(k, k * (it.sy ?? 1), k));
    im.setMatrixAt(i, m4);
  });
  im.castShadow = shadow;
  im.receiveShadow = true;
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  w.group.add(im);
  return im;
}

/** pine tree geometry with baked vertex colours (trunk + 4 foliage tiers, optional snow caps) */
export function pineGeometry(snow: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  const col = (g: THREE.BufferGeometry, c: THREE.Color) => {
    const n = g.attributes.position.count;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      a[i * 3] = c.r;
      a[i * 3 + 1] = c.g;
      a[i * 3 + 2] = c.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(a, 3));
    return g.index ? g.toNonIndexed() : g;
  };
  const trunk = new THREE.CylinderGeometry(0.16, 0.26, 2.2, 7);
  trunk.translate(0, 1.1, 0);
  parts.push(col(trunk, new THREE.Color(0x4a3524)));
  for (let i = 0; i < 4; i++) {
    const r = 1.9 - i * 0.36,
      h = 2.2 - i * 0.22;
    const c = new THREE.ConeGeometry(r, h, 9);
    c.translate(0, 2.0 + i * 1.15 + h / 2, 0);
    parts.push(col(c, new THREE.Color(snow ? 0x2d4a3a : 0x1f4430).lerp(new THREE.Color(0x2b5c3c), i * 0.12)));
    if (snow) {
      const s = new THREE.ConeGeometry(r * 0.96, h * 0.55, 9);
      s.translate(0, 2.0 + i * 1.15 + h * 0.74, 0);
      parts.push(col(s, new THREE.Color(0xf2f7fb)));
    }
  }
  const g = mergeGeometries(parts)!;
  g.computeVertexNormals();
  return g;
}

export function catwalk(w: World, x0: number, x1: number, z0: number, z1: number, y: number, mat: THREE.Material, rail = true, supports = true) {
  w.box((x0 + x1) / 2, y - 0.15, (z0 + z1) / 2, x1 - x0, 0.15, z1 - z0, mat, { kind: "metal", tile: 2 });
  const rm = w.mat("rail", null, 0xd9a21b, 0.5, 0.5);
  const r = (ax: number, az: number, bx: number, bz: number) => {
    const len = Math.hypot(bx - ax, bz - az);
    const top = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(bx - ax) || 0.06, 0.06, Math.abs(bz - az) || 0.06), rm);
    top.position.set((ax + bx) / 2, y + 1.05, (az + bz) / 2);
    w.group.add(top);
    const mid = top.clone();
    mid.position.y = y + 0.55;
    w.group.add(mid);
    const n = Math.max(2, Math.round(len / 2) + 1);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.05, 0.06), rm);
      p.position.set(ax + (bx - ax) * t, y + 0.52, az + (bz - az) * t);
      w.group.add(p);
    }
  };
  if (rail) {
    r(x0, z0, x1, z0);
    r(x0, z1, x1, z1);
    r(x0, z0, x0, z1);
    r(x1, z0, x1, z1);
  }
  if (supports) {
    const st = w.mat("steel", null, 0x44484c, 0.6, 0.7);
    const step = Math.max(3, (x1 - x0) / Math.max(1, Math.round((x1 - x0) / 5)));
    for (let sx = x0 + 0.4; sx <= x1 - 0.3; sx += step) for (const sz of [z0 + 0.3, z1 - 0.3]) w.box(sx, 0, sz, 0.3, y - 0.15, 0.3, st, { kind: "metal", tile: 1.5 });
  }
}

export function pipe(w: World, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, mat: THREE.Material) {
  const a = new THREE.Vector3(ax, ay, az),
    b = new THREE.Vector3(bx, by, bz);
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  m.castShadow = true;
  w.group.add(m);
  return m;
}

export function shelf(w: World, x: number, z: number, len: number, alongX: boolean, h = 3.0) {
  const st = w.mat("shelfsteel", null, 0x3d5f8a, 0.5, 0.5);
  const cr = w.mat("crate", w.T.wood, 0xffffff, 0.8, 0, 0.9);
  w.box(x, 0, z, alongX ? len : 0.9, h, alongX ? 0.9 : len, st, { kind: "metal", tile: 2 });
  for (let i = 0; i < Math.floor(len / 1.3); i++)
    for (const y of [0.4, 1.4, 2.4]) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(alongX ? 0.9 : 1.0, 0.7, alongX ? 1.0 : 0.9), cr);
      c.position.set(alongX ? x - len / 2 + 0.9 + i * 1.3 : x, y + 0.35, alongX ? z : z - len / 2 + 0.9 + i * 1.3);
      c.castShadow = true;
      w.group.add(c);
    }
}

export function skyline(w: World, ring: number, count: number, mats: THREE.Material[], seed: number, hMin = 18, hMax = 60) {
  const r = rng(seed);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + r() * 0.1;
    const d = ring + r() * 50;
    const sx = 14 + r() * 22,
      sz = 14 + r() * 22,
      h = hMin + r() * (hMax - hMin);
    w.box(Math.cos(a) * d, 0, Math.sin(a) * d, sx, h, sz, mats[Math.floor(r() * mats.length)], { collide: false, tile: 12.8 });
  }
}

/** perimeter wall around the playable square */
export function perimeter(w: World, half: number, mat: THREE.Material, h = 4.6, th = 1.2) {
  w.wallX(-half - th / 2, half + th / 2, -half, th, h, mat);
  w.wallX(-half - th / 2, half + th / 2, half, th, h, mat);
  w.wallZ(-half, half, -half, th, h, mat);
  w.wallZ(-half, half, half, th, h, mat);
}

export function ventStack(w: World, x: number, z: number, h: number, r: number, mat: THREE.Material, smoke = true) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.8, r, h, 16), mat);
  m.position.set(x, h / 2, z);
  m.castShadow = true;
  w.group.add(m);
  w.colliderOnly(x - r, x + r, 0, h, z - r, z + r, "concrete");
  if (smoke) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: w.T.smoke, color: 0x777777, transparent: true, opacity: 0.35, depthWrite: false }));
    sp.scale.set(r * 6, r * 6, 1);
    sp.position.set(x, h + r * 2.4, z);
    w.group.add(sp);
    w.anim.push((t) => {
      sp.position.y = h + r * 2.4 + Math.sin(t * 0.4 + x) * 0.8;
      sp.scale.setScalar(r * 6 + Math.sin(t * 0.3 + z) * r * 0.6);
      (sp.material as THREE.SpriteMaterial).opacity = 0.3 + Math.sin(t * 0.5 + x) * 0.06;
    });
  }
}
