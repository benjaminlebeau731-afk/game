import * as THREE from "three";
import type { MapDef } from "./types";
import { building, car, glassMat, glowMat, ground, instanced, lamp, paint, pad, rng, slab, sprite, stairs, shelf } from "./kit";
import {
  Part, balustrade, bed, billiards, bookcase, chandelier, counterRun, curtains, desk, dining, fireplace, flatten, forest, fountain, fridge, grandPiano,
  hedge, kitchenIsland, model, painting, pendant, plain, rangeHood, rugAt, sideTable, urn, wardrobe, waterPlane, woodMat, brass,
  type Face,
} from "./decor";

type Side = "N" | "S" | "E" | "W";
type Op = { a: number; b: number; bottom: number; top: number };

// ---- manor footprint (metres). Front (south) faces the gate.
const X0 = -30,
  X1 = 30,
  ZB = -32,
  ZF = 8,
  FH = 4.4,
  T = 0.5,
  GAL = -0.5;

/** HARTWELL MANOR – a sprawling 2-storey mansion with grounds, outbuildings, pool, maze and tennis court. */
export const estate: MapDef = {
  id: "estate",
  name: "Hartwell Manor",
  tag: "Luxury estate",
  desc: "A walled country estate built around a huge furnished mansion: grand double staircase, library, kitchen, dining hall, billiards room, bedrooms and a glass conservatory. Gardens, pool, hedge maze, garage and tennis court outside.",
  half: 90,
  size: "180 × 180 m",
  features: ["40-room-scale mansion", "Photoreal furniture", "Pool, maze & tennis court", "Garage · cottage · conservatory"],
  palette: ["#8fc0ee", "#cfd8a8", "#ffd27a"],
  spawn: { x: 0, z: 78, yaw: 0 },
  duel: [
    { x: 0, z: 78, yaw: 0 },
    { x: 0, z: -62, yaw: Math.PI },
  ],
  atmo: {
    sky: { kind: "preetham", turbidity: 3.4, rayleigh: 2.1, mie: 0.004, mieG: 0.8, elevation: 27, azimuth: 205 },
    sunColor: 0xffe6bd,
    sunIntensity: 3.7,
    hemiSky: 0xb4d0f4,
    hemiGround: 0x6f7f4a,
    hemiIntensity: 0.78,
    fog: 0xc4d6e8,
    fogNear: 70,
    fogFar: 520,
    fogDensity: 0.0017,
    fogFall: 0.05,
    god: 1,
    exposure: 0.62,
    envIntensity: 0.9,
    tintLo: [0.97, 0.99, 1.04],
    tintHi: [1.06, 1.0, 0.92],
    sat: 1.12,
    contrast: 1.07,
    vig: 0.22,
    weather: "none",
    weatherAmount: 0,
    wet: 0.4,
  },
  build(w) {
    const Tx = w.T;
    const r = rng(77);
    const brick = w.mat("e_brick", Tx.brick, 0xe6c6b4, 0.9);
    const plaster = plain(w, "e_plaster", 0xf1e9d9, 0.93);
    const cream = w.mat("e_cream", Tx.plaster.tan, 0xf6e8c8, 0.95);
    const trim = w.mat("e_trim", Tx.concrete, 0xf2eee4, 0.8, 0, 1);
    const stone = w.mat("e_stone", Tx.concrete, 0xd2c9b6, 0.9, 0, 1.2);
    const roofM = w.mat("e_roof", Tx.roofTile, 0xffffff, 0.75, 0, 1.2);
    roofM.side = THREE.DoubleSide;
    const wood = w.mat("e_stairwood", Tx.wood, 0x6a4a30, 0.5, 0, 0.6);
    const shutter = w.mat("e_shutter", null, 0x2d4a3a, 0.7);
    const conc = w.mat("concrete", Tx.concrete, 0xffffff, 0.95);
    const gm = glassMat(w, 0xbfe0f0, 0.22);
    const white = plain(w, "mull", 0xf4f1ea, 0.5);

    /* ================================================================ ground + drives */
    ground(w, Tx.grass, 6, 1500, 0xffffff, 1, 1.6);
    const disc = (x: number, z: number, rad: number, ts: typeof Tx.gravel, tile: number, key: string, color: number, y: number, order: number) => {
      const m = w.mat(key, ts, color, 0.95, 0, 1.2);
      m.polygonOffset = true;
      m.polygonOffsetFactor = -order;
      m.polygonOffsetUnits = -order;
      const g = new THREE.CircleGeometry(rad, 64);
      const p = g.attributes.position as THREE.BufferAttribute,
        uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / tile, p.getY(i) / tile);
      const me = new THREE.Mesh(g, m);
      me.rotation.x = -Math.PI / 2;
      me.position.set(x, y, z);
      me.receiveShadow = true;
      w.group.add(me);
    };
    disc(0, 28, 17, Tx.gravel, 4, "e_gravel", 0xb4aa94, 0.02, 1);
    pad(w, 0, 66, 9, 50, 0.02, Tx.gravel, 4, "e_gravel", 0xb4aa94, 0.95, 1);
    pad(w, 32, 20, 34, 9, 0.02, Tx.gravel, 4, "e_gravel", 0xb4aa94, 0.95, 1);
    pad(w, 57, 22, 28, 12, 0.02, Tx.gravel, 4, "e_gravel", 0xb4aa94, 0.95, 1);
    pad(w, -29, 14, 32, 5, 0.02, Tx.gravel, 4, "e_gravel", 0xb4aa94, 0.95, 1);
    disc(0, 28, 7.2, Tx.grass, 6, "e_lawnring", 0xffffff, 0.04, 2);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(7.3, 0.28, 8, 64), stone);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0.1, 28);
    ring.receiveShadow = true;
    w.group.add(ring);
    fountain(w, 0, 28, 4.2);
    // front walk, terrace and paths
    pad(w, 0, 10.5, 16, 5, 0.04, Tx.paving, 3, "e_porchpave", 0xd9d0bc, 0.8, 2);
    pad(w, 0, -46, 72, 28, 0.03, Tx.paving, 3, "e_terrace", 0xd9d0bc, 0.8, 1);

    /* ================================================================ perimeter, gate */
    w.wallX(-90.4, -6.2, 90, 0.8, 3.4, stone);
    w.wallX(6.2, 90.4, 90, 0.8, 3.4, stone);
    w.wallX(-90.4, 90.4, -90, 0.8, 3.4, stone);
    w.wallZ(-90, 90, -90, 0.8, 3.4, stone);
    w.wallZ(-90, 90, 90, 0.8, 3.4, stone);
    for (const s of [-1, 1]) {
      w.box(s * 6.9, 0, 90, 1.5, 4.0, 1.5, stone, { kind: "concrete", tile: 2 });
      w.box(s * 6.9, 4.0, 90, 1.9, 0.3, 1.9, trim, { collide: false });
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), trim);
      ball.position.set(s * 6.9, 4.8, 90);
      ball.castShadow = true;
      w.group.add(ball);
    }
    const iron = w.mat("e_iron", null, 0x151719, 0.45, 0.8);
    for (let x = -6.0; x <= 6.0; x += 0.4) w.box(x, 0, 90, 0.05, x < -1 || x > 1 ? 2.8 : 3.2, 0.05, iron, { collide: false, shadow: false });
    w.box(0, 0.4, 90, 12, 0.07, 0.07, iron, { collide: false });
    w.box(0, 2.4, 90, 12, 0.07, 0.07, iron, { collide: false });
    w.colliderOnly(-6, 6, 0, 3.2, 89.9, 90.1, "metal", true, false);
    for (let i = -80; i <= 80; i += 16) {
      for (const [x, z, h] of [[i, -89.4, 0], [-89.4, i, 1], [89.4, i, 1]] as [number, number, number][]) {
        w.box(x, 3.4, z, h ? 1.0 : 1.0, 0.5, 1.0, trim, { collide: false });
      }
    }

    /* ================================================================ MANOR SHELL */
    const DOORS: Record<Side, { c: number; w: number; top: number }[]> = {
      S: [{ c: 0, w: 3.6, top: 3.5 }],
      N: [{ c: -14, w: 2.6, top: 3.2 }, { c: 0, w: 3.4, top: 3.4 }, { c: 14, w: 2.6, top: 3.2 }],
      W: [{ c: -17, w: 2.2, top: 3.1 }],
      E: [{ c: -15, w: 3, top: 3.2 }],
    };
    const winList: { side: Side; p: number; f: number }[] = [];
    const nrm: Record<Side, [number, number]> = { N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0] };
    const fixedOf = (s: Side) => (s === "N" ? ZB : s === "S" ? ZF : s === "W" ? X0 : X1);

    const addWindow = (side: Side, p: number, f: number, big = false) => {
      const alongX = side === "N" || side === "S";
      const fx = fixedOf(side);
      const y0 = f * FH;
      const [nx, nz] = nrm[side];
      const wd = big ? 3.6 : 1.7,
        b = big ? 0.7 : 0.9,
        t = big ? 3.8 : 3.3;
      const hgt = t - b,
        cy = y0 + (b + t) / 2;
      const pane = new THREE.Mesh(new THREE.BoxGeometry(alongX ? wd - 0.06 : 0.04, hgt - 0.06, alongX ? 0.04 : wd - 0.06), gm);
      pane.position.set(alongX ? p : fx, cy, alongX ? fx : p);
      pane.renderOrder = 2;
      w.group.add(pane);
      const put = (along: number, off: number, y: number, sa: number, sy: number, so: number, m: THREE.Material = trim) =>
        w.box(alongX ? p + along : fx + nx * off, y, alongX ? fx + nz * off : p + along, alongX ? sa : so, sy, alongX ? so : sa, m, { collide: false });
      // frame, mullions
      put(0, 0, y0 + b, wd, 0.06, 0.1, white);
      put(0, 0, y0 + t - 0.06, wd, 0.06, 0.1, white);
      for (const s of [-1, 1]) put(s * (wd / 2 - 0.03), 0, y0 + b, 0.06, hgt, 0.1, white);
      put(0, 0, y0 + b, 0.05, hgt, 0.1, white);
      put(0, 0, y0 + (b + t) / 2 - 0.025, wd, 0.05, 0.1, white);
      // stone sill, lintel with keystone, side jambs
      put(0, T / 2 + 0.1, y0 + b - 0.12, wd + 0.5, 0.12, 0.4);
      put(0, T / 2 + 0.05, y0 + t, wd + 0.5, 0.3, 0.3);
      put(0, T / 2 + 0.1, y0 + t + 0.28, 0.4, 0.22, 0.34);
      for (const s of [-1, 1]) put(s * (wd / 2 + 0.12), T / 2 + 0.04, y0 + b, 0.24, hgt, 0.16);
      if (!big) for (const s of [-1, 1]) put(s * (wd / 2 + 0.62), T / 2 + 0.04, y0 + b, 0.7, hgt, 0.07, shutter);
      winList.push({ side, p, f });
    };
    const opsFor = (side: Side, f: number): Op[] => {
      const ops: Op[] = [];
      const horiz = side === "N" || side === "S";
      const ds = f === 0 ? DOORS[side] : [];
      for (const d of ds) ops.push({ a: d.c - d.w / 2, b: d.c + d.w / 2, bottom: 0, top: d.top });
      const cuts = horiz ? [-8, 8] : [-12];
      const list: number[] = [];
      if (horiz) for (let k = -5; k <= 5; k++) list.push(k * 5.5);
      else for (let k = -3; k <= 3; k++) list.push(-12 + k * 5);
      for (const p of list) {
        if (ds.some((d) => Math.abs(d.c - p) < d.w / 2 + 1.5)) continue;
        if (cuts.some((c) => Math.abs(c - p) < 1.4)) continue;
        if (side === "S" && f === 1 && Math.abs(p) < 4) continue;
        ops.push({ a: p - 0.85, b: p + 0.85, bottom: 0.9, top: 3.3 });
        addWindow(side, p, f);
      }
      if (side === "S" && f === 1) {
        ops.push({ a: -1.8, b: 1.8, bottom: 0.7, top: 3.8 });
        addWindow("S", 0, 1, true);
      }
      return ops;
    };
    // interior plaster lining (visual only) so rooms are bright and the exterior stays brick
    const lineX = (x0: number, x1: number, z: number, ops: Op[], y0: number) =>
      w.segments(x0, x1, FH, ops, (a, b, bot, top) => w.box((a + b) / 2, y0 + bot, z, b - a, top - bot, 0.06, plaster, { collide: false, shadow: false }));
    const lineZ = (z0: number, z1: number, x: number, ops: Op[], y0: number) =>
      w.segments(z0, z1, FH, ops, (a, b, bot, top) => w.box(x, y0 + bot, (a + b) / 2, 0.06, top - bot, b - a, plaster, { collide: false, shadow: false }));
    for (let f = 0; f < 2; f++) {
      const y0 = f * FH;
      const oN = opsFor("N", f),
        oS = opsFor("S", f),
        oW = opsFor("W", f),
        oE = opsFor("E", f);
      w.wallX(X0, X1, ZB, T, FH, brick, oN, "concrete", y0);
      w.wallX(X0, X1, ZF, T, FH, brick, oS, "concrete", y0);
      w.wallZ(ZB, ZF, X0, T, FH, brick, oW, "concrete", y0);
      w.wallZ(ZB, ZF, X1, T, FH, brick, oE, "concrete", y0);
      lineX(X0 + T / 2, X1 - T / 2, ZB + T / 2 + 0.03, oN, y0);
      lineX(X0 + T / 2, X1 - T / 2, ZF - T / 2 - 0.03, oS, y0);
      lineZ(ZB + T / 2, ZF - T / 2, X0 + T / 2 + 0.03, oW, y0);
      lineZ(ZB + T / 2, ZF - T / 2, X1 - T / 2 - 0.03, oE, y0);
      // interior partitions
      const arch = (c: number, wd = 3.2, top = 3.4): Op => ({ a: c - wd / 2, b: c + wd / 2, bottom: 0, top });
      if (f === 0) {
        w.wallZ(ZB, ZF, -8, 0.3, FH, plaster, [arch(-6, 3.4, 3.6), arch(-24, 2.6, 3.2)], "concrete", y0);
        w.wallZ(ZB, ZF, 8, 0.3, FH, plaster, [arch(-6, 3.4, 3.6), arch(-24, 2.6, 3.2)], "concrete", y0);
        w.wallX(-8, 8, -20, 0.3, FH, plaster, [arch(0, 4.2, 3.6)], "concrete", y0);
      } else {
        w.wallZ(ZB, ZF, -8, 0.3, FH, plaster, [arch(-8, 2.8), arch(-24, 2.6, 3.2)], "concrete", y0);
        w.wallZ(ZB, ZF, 8, 0.3, FH, plaster, [arch(-8, 2.8), arch(-24, 2.6, 3.2)], "concrete", y0);
      }
      w.wallX(X0 + T / 2, -8, -12, 0.3, FH, plaster, [arch(-14, 3.4)], "concrete", y0);
      w.wallX(8, X1 - T / 2, -12, 0.3, FH, plaster, [arch(14, 3.4)], "concrete", y0);
    }
    // floors / ceilings
    slab(w, X0, -8, ZB, ZF, FH, 0.3, plaster);
    slab(w, 8, X1, ZB, ZF, FH, 0.3, plaster);
    slab(w, -8, 8, ZB, GAL, FH, 0.3, plaster);
    slab(w, X0 - 0.3, X1 + 0.3, ZB - 0.3, ZF + 0.3, FH * 2, 0.3, plaster);

    // grand double staircase (both flights climb north to the gallery)
    const L = 13,
      rise = FH / L;
    for (const s of [-1, 1]) {
      stairs(w, s * 6.6, 6.0, 3, 2.2, 0, rise, L, 0.5, wood);
      w.box(s * 5.4, 0, 2.9, 0.18, 1.0, 6.5, trim, { collide: false });
    }
    balustrade(w, -5.5, GAL, 5.5, GAL, FH);
    balustrade(w, -5.5, GAL, -5.5, GAL + 0.1, FH);

    /* ---------------------------------------------------------------- exterior trim */
    for (const [x, z, sx, sz] of [[0, ZF + 0.32, 61.2, 0.3], [0, ZB - 0.32, 61.2, 0.3], [X0 - 0.32, -12, 0.3, 40.8], [X1 + 0.32, -12, 0.3, 40.8]] as number[][]) {
      w.box(x, 0, z, sx, 0.7, sz, stone, { collide: false });
      w.box(x, FH - 0.15, z, sx + (sx > 1 ? 0.2 : 0), 0.3, sz + (sz > 1 ? 0.2 : 0), trim, { collide: false });
    }
    for (const [x, z, sx, sz] of [[0, ZF + 0.38, 62.4, 1.1], [0, ZB - 0.38, 62.4, 1.1], [X0 - 0.38, -12, 1.1, 42], [X1 + 0.38, -12, 1.1, 42]] as number[][]) w.box(x, FH * 2 - 0.65, z, sx, 0.65, sz, trim, { collide: false });
    for (const [x, z] of [[X0, ZB], [X1, ZB], [X0, ZF], [X1, ZF]]) w.box(x, 0, z, 1.3, FH * 2 - 0.1, 1.3, trim, { collide: false });

    // roof: tiled truncated hip + chimneys
    const hipRoof = (x0: number, x1: number, z0: number, z1: number, y: number, inset: number, rs: number, over: number, tile = 5) => {
      const yb = y - 0.35,
        yt = y + rs;
      const bx0 = x0 - over,
        bx1 = x1 + over,
        bz0 = z0 - over,
        bz1 = z1 + over;
      const tx0 = x0 + inset,
        tx1 = x1 - inset,
        tz0 = z0 + inset,
        tz1 = z1 - inset;
      const slope = Math.hypot(inset + over, yt - yb);
      const pos: number[] = [],
        uvs: number[] = [];
      type P = [number, number, number];
      const quad = (p: P[], n: P, uvf: (q: P) => [number, number]) => {
        const e1 = new THREE.Vector3(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]);
        const e2 = new THREE.Vector3(p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]);
        const flip = e1.cross(e2).dot(new THREE.Vector3(...n)) < 0;
        const tris = flip ? [[0, 2, 1], [0, 3, 2]] : [[0, 1, 2], [0, 2, 3]];
        for (const t of tris) for (const i of t) {
          pos.push(...p[i]);
          uvs.push(...uvf(p[i]));
        }
      };
      const sv = (q: P) => ((q[1] - yb) / (yt - yb)) * (slope / tile);
      quad([[bx0, yb, bz0], [bx1, yb, bz0], [tx1, yt, tz0], [tx0, yt, tz0]], [0, 0.5, -1], (q) => [q[0] / tile, sv(q)]);
      quad([[bx1, yb, bz1], [bx0, yb, bz1], [tx0, yt, tz1], [tx1, yt, tz1]], [0, 0.5, 1], (q) => [q[0] / tile, sv(q)]);
      quad([[bx0, yb, bz1], [bx0, yb, bz0], [tx0, yt, tz0], [tx0, yt, tz1]], [-1, 0.5, 0], (q) => [q[2] / tile, sv(q)]);
      quad([[bx1, yb, bz0], [bx1, yb, bz1], [tx1, yt, tz1], [tx1, yt, tz0]], [1, 0.5, 0], (q) => [q[2] / tile, sv(q)]);
      quad([[tx0, yt, tz0], [tx1, yt, tz0], [tx1, yt, tz1], [tx0, yt, tz1]], [0, 1, 0], (q) => [q[0] / tile, q[2] / tile]);
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, roofM);
      m.castShadow = m.receiveShadow = true;
      w.group.add(m);
    };
    hipRoof(X0, X1, ZB, ZF, FH * 2 + 0.15, 9, 5.4, 1.1, 5);
    for (const [x, z] of [[-22, -24], [22, -24], [-22, 2], [22, 2], [0, -26]]) {
      w.box(x, FH * 2 - 0.5, z, 1.7, 7.4, 1.7, brick, { collide: false });
      w.box(x, FH * 2 + 6.9, z, 2.1, 0.3, 2.1, trim, { collide: false });
      for (const dx of [-0.45, 0.45]) w.box(x + dx, FH * 2 + 7.2, z, 0.5, 0.6, 0.5, brick, { collide: false });
    }

    // portico: deck, steps, two-storey columns, entablature, pediment
    w.box(0, 0, 10.5, 15.6, 0.3, 5.0, stone, { kind: "concrete", tile: 3 });
    stairs(w, 0, 13.0, 2, 9, 0, 0.15, 2, 0.5, stone);
    for (const x of [-6.8, -3.2, 3.2, 6.8]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.58, 8.1, 20), trim);
      col.position.set(x, 0.3 + 4.05, 12.0);
      col.castShadow = col.receiveShadow = true;
      w.group.add(col);
      w.box(x, 0.3, 12.0, 1.4, 0.35, 1.4, trim, { collide: false });
      w.box(x, 8.05, 12.0, 1.4, 0.35, 1.4, trim, { collide: false });
      w.colliderOnly(x - 0.55, x + 0.55, 0, 8.4, 11.45, 12.55, "concrete");
    }
    w.box(0, 8.4, 10.5, 16.2, 1.0, 5.2, trim, { collide: false });
    {
      const sh = new THREE.Shape();
      sh.moveTo(-8.4, 0);
      sh.lineTo(8.4, 0);
      sh.lineTo(0, 3.0);
      sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: 5.2, bevelEnabled: false });
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.22, uv.getY(i) * 0.22);
      const m = new THREE.Mesh(g, [trim, roofM]);
      m.position.set(0, 9.4, 7.9);
      m.castShadow = m.receiveShadow = true;
      w.group.add(m);
    }
    // front door surround (double doors, fanlight)
    w.box(0, 3.5, ZF + 0.3, 5.0, 0.35, 0.3, trim, { collide: false });
    for (const s of [-1, 1]) {
      w.box(s * 2.0, 0, ZF + 0.25, 0.4, 3.5, 0.3, trim, { collide: false });
      w.box(s * 0.9, 0.05, ZF - 0.1, 1.7, 3.2, 0.1, woodMat(w, "frontdoor", 0x2a3a2e, 0.35), { collide: false });
    }
    w.box(0, 3.15, ZF - 0.1, 3.6, 0.2, 0.1, gm, { collide: false, shadow: false });

    /* ================================================================ MANOR INTERIOR */
    const parquet = (cx: number, cz: number, sx: number, sz: number, y: number, key: string, color: number) => pad(w, cx, cz, sx, sz, y + 0.03, Tx.wood, 3, key, color, 0.4, 2);
    const U = FH; // upper floor level
    // --- ground floor surfaces
    pad(w, 0, -6, 15.7, 27.7, 0.03, Tx.marble, 3, "e_marble", 0xffffff, 0.2, 2);
    parquet(-19, -2, 21.6, 19.6, 0, "e_parq1", 0xc89a62);
    pad(w, -19, -22, 21.6, 19.6, 0.03, Tx.paving, 3, "e_ktile", 0xd8d0c0, 0.5, 2);
    parquet(0, -26, 15.7, 11.7, 0, "e_parq2", 0x8a5a32);
    parquet(19, -2, 21.6, 19.6, 0, "e_parq1", 0xc89a62);
    parquet(19, -22, 21.6, 19.6, 0, "e_parq3", 0x7a5030);
    // --- upper floor surfaces
    parquet(-19, -2, 21.6, 19.6, U, "e_parq1", 0xc89a62);
    parquet(-19, -22, 21.6, 19.6, U, "e_parq3", 0x7a5030);
    parquet(19, -2, 21.6, 19.6, U, "e_parq1", 0xc89a62);
    parquet(19, -22, 21.6, 19.6, U, "e_parq3", 0x7a5030);
    pad(w, 0, -16.2, 15.7, 31.2, U + 0.03, Tx.marble, 3, "e_marble", 0xffffff, 0.2, 2);

    // ---- grand hall
    chandelier(w, 0, 7.4, 2.5, 1.3, { intensity: 30, dist: 38 });
    chandelier(w, 0, 3.4, -11, 0.95);
    rugAt(w, 0, -10.5, 7.5, 10.5, 0, 0.03);
    model(w, "sofa", 0, -14.6, { h: 0.85, face: "S" });
    model(w, "sofa", 0, -6.4, { h: 0.85, face: "N" });
    model(w, "pouf", -2.6, -10.5, { h: 0.42, coll: 0.4 });
    model(w, "pouf", 2.6, -10.5, { h: 0.42, coll: 0.4 });
    sideTable(w, 0, -10.5, 0, 0.75, 0.42);
    model(w, "vase", 0, -10.5, { h: 0.5, y: 0.47, coll: false });
    grandPiano(w, -6.3, -15.2, "E");
    for (const x of [-3.4, 3.4]) model(w, "plant", x, 6.7, { h: 1.2 });
    for (const x of [-7.1, 7.1]) model(w, "plant", x, -18.8, { h: 1.3 });
    painting(w, -7.84, 2.6, -15.2, "E", 2.6, 1.7, 0);
    painting(w, 7.84, 2.6, -15.2, "W", 2.6, 1.7, 1);
    painting(w, -3.9, 2.6, ZF - T / 2 - 0.06, "N", 1.3, 1.8, 3);
    painting(w, 3.9, 2.6, ZF - T / 2 - 0.06, "N", 1.3, 1.8, 4);
    painting(w, 0, 3.1, -19.84, "S", 3.0, 1.5, 2);
    for (const s of [-1, 1]) urn(w, s * 4.6, 4.6, 0, 1.0);
    // ---- dining hall (west front)
    chandelier(w, -19, 3.5, -2, 1.1, { intensity: 22, dist: 28 });
    rugAt(w, -19, -2, 11, 5.6, 1, 0.03);
    dining(w, -19, -2, 6.6, 1.5, true, 0, 3);
    w.box(-29.2, 0, -2, 0.6, 0.95, 4.2, woodMat(w, "sideboard", 0x4a2c18, 0.35), { kind: "wood", tile: 2 });
    w.box(-29.2, 0.95, -2, 0.7, 0.05, 4.3, w.mat("granite", null, 0x24242a, 0.22, 0.2), { collide: false });
    painting(w, -29.69, 2.7, -2, "E", 3.0, 1.7, 2);
    model(w, "vase", -29.2, -3.5, { h: 0.6, y: 1.0, coll: false });
    model(w, "lamp", -29.2, 0.0, { h: 0.55, y: 1.0, coll: false });
    for (const z of [-9.5, 5.2]) model(w, "plant", -28.3, z, { h: 1.3 });
    painting(w, -19, 2.8, -11.84, "S", 2.2, 1.4, 0);
    // ---- kitchen (west back)
    counterRun(w, -29.36, -26.2, "E", 8.4, 0, false);
    counterRun(w, -23.5, -31.35, "S", 10.2, 0, false);
    rangeHood(w, -22, -31.2, "S", 2.15);
    kitchenIsland(w, -20, -23, true, 4.6);
    fridge(w, -29.3, -20.2, "E");
    counterRun(w, -9.0, -17.5, "W", 3.0, 0, false);
    pendant(w, -22, 3.3, -23);
    pendant(w, -18, 3.3, -23);
    model(w, "plant", -10.2, -30.4, { h: 1.2 });
    model(w, "vase", -20, -23, { h: 0.45, y: 0.95, coll: false });
    // ---- library (north centre)
    fireplace(w, -5.2, -20.45, "N", 0, 3.2);
    bookcase(w, -4.9, -31.44, "S", 5.2, 3.5, 0, 1);
    bookcase(w, 4.9, -31.44, "S", 5.2, 3.5, 0, 2);
    bookcase(w, -7.62, -28.2, "E", 5.6, 3.5, 0, 3);
    bookcase(w, 7.62, -28.2, "W", 5.6, 3.5, 0, 4);
    bookcase(w, 7.62, -21.9, "W", 2.2, 3.5, 0, 5);
    rugAt(w, 0, -26, 8, 5.8, 2, 0.03);
    model(w, "chair", -2.6, -25.6, { h: 1.0, face: "E", coll: 0.5 });
    model(w, "chair", 2.6, -25.6, { h: 1.0, face: "W", coll: 0.5 });
    sideTable(w, 0, -26, 0, 0.55, 0.5);
    model(w, "pouf", 0, -23.2, { h: 0.4, coll: 0.4 });
    model(w, "lamp", 0, -26, { h: 0.5, y: 0.55, coll: false });
    chandelier(w, 0, 3.4, -26, 0.8);
    desk(w, 5.6, -22.9, "W", 0, 1.8);
    // ---- living room (east front)
    fireplace(w, 29.34, -2, "W", 0, 3.4);
    chandelier(w, 19, 3.5, -2, 1.1);
    rugAt(w, 19.5, -2, 9.5, 6.6, 3, 0.03);
    model(w, "sofa", 15.2, -2, { h: 0.85, face: "E" });
    model(w, "chair", 21.5, -6, { h: 1.0, face: "S", coll: 0.5 });
    model(w, "chair", 21.5, 2.0, { h: 1.0, face: "N", coll: 0.5 });
    sideTable(w, 20, -2, 0, 0.8, 0.42);
    model(w, "vase", 20, -2, { h: 0.5, y: 0.47, coll: false });
    model(w, "pouf", 23.5, -2, { h: 0.4, coll: 0.4 });
    painting(w, 29.69, 3.3, -8, "W", 1.8, 1.2, 1);
    painting(w, 29.69, 3.3, 4, "W", 1.8, 1.2, 4);
    painting(w, 19, 2.8, -11.84, "S", 3.4, 1.7, 2);
    for (const z of [-9.5, 5.2]) model(w, "plant", 28.2, z, { h: 1.4 });
    model(w, "lamp", 10, 5.5, { h: 0.6, y: 0, coll: false });
    // ---- billiards / lounge (east back)
    billiards(w, 19, -22, true);
    rugAt(w, 19, -22, 7.2, 5.2, 3, 0.03);
    model(w, "sofa", 24.0, -31.2, { h: 0.85, face: "S" });
    model(w, "sofa", 14.0, -31.2, { h: 0.85, face: "S" });
    model(w, "chair", 28.5, -18, { h: 1.0, face: "W", coll: 0.5 });
    sideTable(w, 28.4, -20.2, 0, 0.4, 0.55);
    chandelier(w, 19, 3.6, -22, 0.9);
    painting(w, 19, 2.8, -31.66, "S", 2.8, 1.5, 0);
    bookcase(w, 29.4, -28, "W", 3.2, 3.2, 0, 6);

    // ---- upper floor: master suite (west front)
    chandelier(w, -19, 2 * FH - 0.9, -2, 1.0);
    bed(w, -22, -10.6, "S", U + 0.03, 0x7a2a3a, 2.0);
    rugAt(w, -22, -6.5, 5.5, 5.2, 0, U + 0.03);
    wardrobe(w, -29.36, -4, "E", 3.0, 3.1, U + 0.03);
    wardrobe(w, -29.36, 1.5, "E", 2.4, 3.1, U + 0.03);
    model(w, "sofa", -19, 6.0, { h: 0.85, y: U + 0.03, face: "N" });
    model(w, "pouf", -14.5, -2, { h: 0.4, y: U + 0.03, coll: 0.4 });
    sideTable(w, -14.5, -5, U + 0.03, 0.45, 0.55);
    painting(w, -19, U + 2.9, -11.84, "S", 2.2, 1.5, 1);
    model(w, "plant", -10, 5.8, { h: 1.3, y: U + 0.03 });
    // upper floor: study (west back)
    desk(w, -25, -29.0, "S", U + 0.03, 2.2);
    bookcase(w, -29.44, -22, "E", 6, 3.3, U + 0.03, 7);
    bookcase(w, -14, -31.4, "S", 4.6, 3.3, U + 0.03, 8);
    rugAt(w, -19, -22, 6, 4.5, 2, U + 0.03);
    model(w, "sofa", -19, -17.4, { h: 0.85, y: U + 0.03, face: "N" });
    model(w, "chair", -12, -20, { h: 1.0, y: U + 0.03, face: "W", coll: 0.5 });
    chandelier(w, -19, 2 * FH - 0.9, -22, 0.8);
    wardrobe(w, -10, -14, "S", 1.5, 2.6, U + 0.03);
    // upper floor: guest bedrooms (east)
    bed(w, 22, -10.6, "S", U + 0.03, 0x2a4a6a, 2.0);
    rugAt(w, 22, -6.5, 5.5, 5.2, 1, U + 0.03);
    wardrobe(w, 29.36, -4, "W", 3.0, 3.1, U + 0.03);
    model(w, "sofa", 19, 6.0, { h: 0.85, y: U + 0.03, face: "N" });
    model(w, "chair", 14, 0, { h: 1.0, y: U + 0.03, face: "E", coll: 0.5 });
    painting(w, 19, U + 2.9, -11.84, "S", 2.2, 1.5, 2);
    chandelier(w, 19, 2 * FH - 0.9, -2, 1.0);
    bed(w, 22, -30.45, "S", U + 0.03, 0x3a5a3a, 1.6);
    bed(w, 15, -30.45, "S", U + 0.03, 0x8a6a2a, 1.6);
    rugAt(w, 19, -25, 8, 4, 2, U + 0.03);
    wardrobe(w, 29.36, -22, "W", 3.0, 3.1, U + 0.03);
    sideTable(w, 26, -18, U + 0.03, 0.4, 0.55);
    model(w, "plant", 28.5, -14, { h: 1.2, y: U + 0.03 });
    // upper floor: gallery lounge (centre)
    chandelier(w, 0, 2 * FH - 1.0, -16, 1.2, { intensity: 22, dist: 36 });
    rugAt(w, 0, -17, 7, 18, 3, U + 0.03);
    model(w, "sofa", -5.2, -10, { h: 0.85, y: U + 0.03, face: "E" });
    model(w, "sofa", 5.2, -10, { h: 0.85, y: U + 0.03, face: "W" });
    model(w, "sofa", -5.2, -24, { h: 0.85, y: U + 0.03, face: "E" });
    model(w, "sofa", 5.2, -24, { h: 0.85, y: U + 0.03, face: "W" });
    sideTable(w, 0, -10, U + 0.03, 0.7, 0.42);
    sideTable(w, 0, -24, U + 0.03, 0.7, 0.42);
    model(w, "vase", 0, -24, { h: 0.5, y: U + 0.47, coll: false });
    model(w, "pouf", 0, -17, { h: 0.4, y: U + 0.03, coll: 0.4 });
    model(w, "plant", -6.8, -31, { h: 1.4, y: U + 0.03 });
    model(w, "plant", 6.8, -31, { h: 1.4, y: U + 0.03 });
    model(w, "plant", -6.9, -2.5, { h: 1.3, y: U + 0.03 });
    model(w, "plant", 6.9, -2.5, { h: 1.3, y: U + 0.03 });
    painting(w, 0, U + 2.7, -31.66, "S", 5.0, 2.4, 0);
    grandPiano(w, 0, -29.0, "S", U + 0.03);

    // interior curtains at every window
    const curt = [0x7a2a34, 0x2a4a6a, 0x3a5a3a];
    for (const wn of winList) {
      const alongX = wn.side === "N" || wn.side === "S";
      const face: Face = wn.side === "S" ? "N" : wn.side === "N" ? "S" : wn.side === "W" ? "E" : "W";
      const fx = wn.side === "S" ? ZF - T / 2 - 0.07 : wn.side === "N" ? ZB + T / 2 + 0.07 : wn.side === "W" ? X0 + T / 2 + 0.07 : X1 - T / 2 - 0.07;
      const col = curt[Math.abs(Math.round((alongX ? wn.p : wn.p + 20) / 20)) % 3];
      curtains(w, alongX ? wn.p : fx, alongX ? fx : wn.p, face, 2.4, 3.4, wn.f * FH, col);
    }

    /* ================================================================ conservatory (glass annex) */
    {
      const cx0 = 30.25,
        cx1 = 42,
        cz0 = -22,
        cz1 = -8;
      const frame = plain(w, "cons", 0xf0efe8, 0.4, 0.3);
      w.wallX(cx0, cx1, cz0, 0.12, 4.2, gm, [], "metal");
      w.wallX(cx0, cx1, cz1, 0.12, 4.2, gm, [], "metal");
      w.wallZ(cz0, cz1, cx1, 0.12, 4.2, gm, [{ a: -16.2, b: -13.8, bottom: 0, top: 3.0 }], "metal");
      const posts: { x: number; z: number }[] = [];
      for (let x = cx0; x <= cx1 + 0.01; x += 1.5) posts.push({ x, z: cz0 }, { x, z: cz1 });
      for (let z = cz0; z <= cz1 + 0.01; z += 1.75) posts.push({ x: cx1, z });
      const pg = new THREE.BoxGeometry(0.12, 4.3, 0.12);
      pg.translate(0, 2.15, 0);
      instanced(w, pg, frame, posts, true);
      w.box((cx0 + cx1) / 2, 4.2, cz0, cx1 - cx0, 0.14, 0.2, frame, { collide: false });
      w.box((cx0 + cx1) / 2, 4.2, cz1, cx1 - cx0, 0.14, 0.2, frame, { collide: false });
      w.box(cx1, 4.2, (cz0 + cz1) / 2, 0.2, 0.14, cz1 - cz0, frame, { collide: false });
      const roofG = new THREE.Mesh(new THREE.BoxGeometry(cx1 - cx0, 0.08, cz1 - cz0), gm);
      roofG.position.set((cx0 + cx1) / 2, 4.3, (cz0 + cz1) / 2);
      roofG.renderOrder = 2;
      w.group.add(roofG);
      w.colliderOnly(cx0, cx1, 4.1, 4.4, cz0, cz1, "metal");
      for (let x = cx0 + 1.5; x < cx1; x += 1.5) w.box(x, 4.3, (cz0 + cz1) / 2, 0.08, 0.1, cz1 - cz0, frame, { collide: false });
      pad(w, (cx0 + cx1) / 2, (cz0 + cz1) / 2, cx1 - cx0, cz1 - cz0, 0.03, Tx.paving, 2.5, "e_constile", 0xe4dccc, 0.35, 2);
      const spots: [number, number, number][] = [[32, -20.5, 1.5], [34.5, -20.5, 1.2], [37, -20.5, 1.7], [40, -20.5, 1.3], [40.5, -17, 1.5], [40.5, -10, 1.4], [38, -9.5, 1.2], [32.5, -9.5, 1.4], [35, -9.5, 1.6]];
      for (const [x, z, h] of spots) model(w, "plant", x, z, { h });
      model(w, "wicker", 37, -15, { h: 0.9, coll: 0.9 });
      model(w, "sofa", 34.5, -13, { h: 0.8, face: "E" });
      model(w, "chair", 38.5, -17, { h: 0.95, face: "W", coll: 0.5 });
      model(w, "pouf", 36.8, -13, { h: 0.4, coll: 0.4 });
      sideTable(w, 36.2, -15.2, 0, 0.5, 0.45);
      model(w, "vase", 36.2, -15.2, { h: 0.45, y: 0.5, coll: false });
    }

    /* ================================================================ outbuildings */
    const floorPad = (x0: number, x1: number, z0: number, z1: number, key: string, ts: typeof Tx.wood, color: number) => pad(w, (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 - 0.5, z1 - z0 - 0.5, 0.03, ts, 3, key, color, 0.5, 2);
    // garage / carriage house
    building(w, { x0: 44, x1: 70, z0: -4, z1: 16, floors: 1, fh: 4.4, wall: brick, floor: conc, doors: [{ side: "S", c: 50, w: 3.8 }, { side: "S", c: 57, w: 3.8 }, { side: "S", c: 64, w: 3.8 }, { side: "W", c: 5 }], windows: 6, stairs: false, roofProps: false, parapet: false, seed: 3 });
    hipRoof(44, 70, -4, 16, 4.6, 5, 3.6, 0.8, 4);
    pad(w, 57, 6, 25.5, 19.5, 0.03, Tx.concrete, 4, "e_garagefloor", 0xa8a49a, 0.8, 2);
    car(w, 50, 6, Math.PI / 2, 0x151a24, "sedan");
    car(w, 57, 4, Math.PI / 2 + 0.05, 0x7a1010, "sedan");
    car(w, 64, 7, Math.PI / 2 - 0.04, 0xd8d8d2, "van");
    shelf(w, 68.6, 8, 8, false, 2.4);
    w.crate(46.5, -1.5, 1.1);
    w.barrel(46, 14, false, "barrelBlue");
    car(w, 10.5, 41, 0.35, 0x17202e, "sedan");
    car(w, -12, 44, -0.3, 0xb8b8b0, "sedan");
    // guest cottage
    building(w, { x0: -66, x1: -46, z0: -4, z1: 14, floors: 1, fh: 3.8, wall: cream, floor: conc, doors: [{ side: "S", c: -56, w: 2.2 }, { side: "E", c: 5, w: 2.2 }], windows: 4.5, stairs: false, roofProps: false, parapet: false, partition: { axis: "x", at: -56, door: 2.4 }, seed: 5 });
    hipRoof(-66, -46, -4, 14, 3.95, 4.5, 3.2, 0.8, 4);
    floorPad(-66, -46, -4, 14, "e_cottagefloor", Tx.wood, 0xb88a58);
    bed(w, -62, -2.6, "S", 0.03, 0x4a6a4a, 1.6);
    wardrobe(w, -65.3, 4, "E", 2.4, 2.6);
    model(w, "sofa", -50.5, 10.5, { h: 0.85, face: "N" });
    model(w, "plant", -47.5, -2.4, { h: 1.2 });
    model(w, "pouf", -50.5, 6, { h: 0.4, coll: 0.4 });
    rugAt(w, -51, 5, 5, 4, 2, 0.03);
    sideTable(w, -52.5, 3, 0, 0.4, 0.5);
    counterRun(w, -53, -3.35, "S", 4, 0, true);
    // gatehouse
    building(w, { x0: -17, x1: -8, z0: 72, z1: 82, floors: 1, fh: 3.5, wall: brick, floor: conc, doors: [{ side: "E", c: 77, w: 2.0 }], windows: 3.6, stairs: false, roofProps: false, parapet: false, seed: 9 });
    hipRoof(-17, -8, 72, 82, 3.65, 3.2, 2.6, 0.7, 4);
    floorPad(-17, -8, 72, 82, "e_gatefloor", Tx.wood, 0xa07848);
    desk(w, -13, 73.4, "S", 0.03, 1.8);
    model(w, "plant", -9.2, 80.5, { h: 1.1 });
    // pool house
    building(w, { x0: -10, x1: 10, z0: -84, z1: -72, floors: 1, fh: 3.8, wall: plaster, floor: conc, doors: [{ side: "S", c: -4, w: 2.6 }, { side: "S", c: 4, w: 2.6 }], windows: 4, stairs: false, roofProps: false, parapet: false, seed: 12 });
    hipRoof(-10, 10, -84, -72, 3.95, 4.4, 3.0, 0.9, 4);
    floorPad(-10, 10, -84, -72, "e_poolhousefloor", Tx.paving, 0xd0c8b8);
    model(w, "sofa", -5, -82.6, { h: 0.85, face: "S" });
    model(w, "sofa", 5, -82.6, { h: 0.85, face: "S" });
    counterRun(w, 0, -83.3, "S", 4, 0, false);
    rugAt(w, 0, -78, 7, 4.5, 1, 0.03);

    /* ================================================================ pool terrace */
    {
      const poolY = 0.05;
      pad(w, 0, -47, 20.2, 10.2, poolY, Tx.paving, 2, "e_poolfloor", 0x62c4d8, 0.25, 3);
      waterPlane(w, 0, -47, 20, 10, 0.2, 0x2aa8c8);
      for (const [x, z, sx, sz] of [[0, -52.35, 21.2, 0.6], [0, -41.65, 21.2, 0.6], [-10.65, -47, 0.6, 11.2], [10.65, -47, 0.6, 11.2]] as number[][]) w.box(x, 0, z, sx, 0.26, sz, trim, { kind: "concrete", tile: 2 });
      for (const x of [-9.5, -8.6]) w.box(x, 0, -41.9, 0.05, 0.9, 0.05, w.mat("steelk", null, 0xb4bac0, 0.28, 0.9), { collide: false });
      const lounger = (x: number, z: number, rot: number) => {
        const p = new Part(w, x, 0, z, rot);
        const frame = plain(w, "lfr", 0xe8e4da, 0.5);
        const cush = plain(w, "lcu", 0x2f6a8a, 0.9);
        p.box(0, 0.3, 0.2, 0.7, 0.1, 1.2, frame);
        p.box(0, 0.37, 0.2, 0.64, 0.08, 1.14, cush);
        const back = p.box(0, 0.6, -0.55, 0.64, 0.08, 0.9, cush);
        back.rotation.x = -0.75;
        for (const sx of [-0.3, 0.3]) for (const sz of [-0.3, 0.7]) p.box(sx, 0.13, sz, 0.05, 0.26, 0.05, frame);
        w.colliderOnly(x - 0.4, x + 0.4, 0, 0.55, z - 0.9, z + 0.9, "wood");
      };
      for (let i = 0; i < 4; i++) {
        lounger(-24 + i * 2.2, -52.2 - 3.4, 0);
        lounger(14 + i * 2.2, -52.2 - 3.4, 0);
      }
      const umb = (x: number, z: number, col: number) => {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 8), plain(w, "upole", 0x888888, 0.4, 0.8));
        pole.position.set(x, 1.3, z);
        w.group.add(pole);
        const top = new THREE.Mesh(new THREE.ConeGeometry(1.9, 0.55, 16), plain(w, "umb" + col, col, 0.8));
        top.position.set(x, 2.75, z);
        top.castShadow = true;
        w.group.add(top);
      };
      umb(-21.9, -57.2, 0xf4efe0);
      umb(-17.5, -57.2, 0xd8503a);
      umb(16.1, -57.2, 0xf4efe0);
      umb(20.5, -57.2, 0x2a6a9a);
      // pergola with outdoor seating
      const beam = woodMat(w, "pergola", 0xe8e0d0, 0.6);
      for (const [x, z] of [[-33, -36], [-21, -36], [-33, -44], [-21, -44]]) w.box(x, 0, z, 0.35, 3.2, 0.35, beam, { kind: "wood" });
      for (let x = -33.4; x <= -20.6; x += 0.7) w.box(x, 3.2, -40, 0.12, 0.16, 8.6, beam, { collide: false });
      w.box(-33, 3.1, -40, 0.3, 0.2, 9, beam, { collide: false });
      w.box(-21, 3.1, -40, 0.3, 0.2, 9, beam, { collide: false });
      rugAt(w, -27, -40, 6, 5, 3, 0.04);
      model(w, "sofa", -27, -43.2, { h: 0.8, face: "S" });
      model(w, "sofa", -27, -36.8, { h: 0.8, face: "N" });
      model(w, "wicker", -27, -40, { h: 0.7, coll: 0.7 });
      model(w, "chair", -31.2, -40, { h: 0.95, face: "E", coll: 0.5 });
      model(w, "chair", -22.8, -40, { h: 0.95, face: "W", coll: 0.5 });
      for (const [x, z] of [[-34.5, -34], [34.5, -34], [-34.5, -58], [34.5, -58], [0, -35], [0, -58.5]]) model(w, "plant", x, z, { h: 1.4 });
      for (const [x, z] of [[-12.5, -36], [12.5, -36], [-12.5, -60], [12.5, -60]]) model(w, "lantern", x, z, { h: 3.4, coll: false, rot: x < 0 ? 0 : Math.PI });
      for (const x of [-30, -15, 15, 30]) model(w, "vase", x, -33.2, { h: 0.5, y: 0, coll: false });
      for (const s of [-1, 1]) {
        urn(w, s * 12.5, -32.8, 0, 1);
        urn(w, s * 17, -62, 0, 1);
      }
    }

    /* ================================================================ gardens: parterre, flowers, hedges */
    const flowerItems: Record<number, { x: number; y: number; z: number; s: number }[]> = { 0xff6f91: [], 0xffd24a: [], 0xf4f4f0: [], 0xb06af0: [] };
    const cols = Object.keys(flowerItems).map(Number);
    const bed2 = (x0: number, x1: number, z0: number, z1: number) => {
      w.box((x0 + x1) / 2, 0, (z0 + z1) / 2, x1 - x0, 0.28, z1 - z0, w.mat("e_soil", Tx.sand, 0x4a3a2a, 1, 0, 1), { collide: false });
      const n = Math.floor((x1 - x0) * (z1 - z0) * 2.6);
      for (let i = 0; i < n; i++) flowerItems[cols[Math.floor(r() * cols.length)]].push({ x: x0 + r() * (x1 - x0), y: 0.32 + r() * 0.2, z: z0 + r() * (z1 - z0), s: 0.8 + r() * 0.6 });
    };
    bed2(-29, -9, 9.4, 11.2);
    bed2(9, 29, 9.4, 11.2);
    bed2(-29, -17, 13, 14.4);
    bed2(17, 29, 13, 14.4);
    bed2(-6, 6, -90 + 2, -88 + 0.5);
    for (const [col, items] of Object.entries(flowerItems)) {
      const m = new THREE.MeshStandardMaterial({ color: Number(col), roughness: 0.7 });
      instanced(w, new THREE.IcosahedronGeometry(0.16, 1), m, items, false);
    }
    // boxwood parterre + drive hedges
    for (const sx of [-1, 1]) {
      hedge(w, sx * 19, 20, 12, 0.9, 1.0);
      hedge(w, sx * 19, 36, 12, 0.9, 1.0);
      hedge(w, sx * 25, 28, 0.9, 16.8, 1.0);
      hedge(w, sx * 13, 28, 0.9, 16.8, 1.0);
      for (let z = 50; z < 88; z += 9.5) hedge(w, sx * 6.2, z + 2, 0.9, 7.2, 1.3);
      urn(w, sx * 4.3, 48, 0, 1);
      urn(w, sx * 4.3, 34.3, 0, 1);
      w.box(sx * 19, 0, 28, 6, 0.3, 6, w.mat("e_lawnring", Tx.grass, 0xffffff, 1, 0, 1.6), { collide: false });
    }
    for (let z = 52; z < 86; z += 11) for (const sx of [-1, 1]) lamp(w, sx * 5.2, z, { h: 4.8, arm: 0.6, rot: sx < 0 ? 0 : Math.PI });
    for (const [x, z] of [[-12, 12.5], [12, 12.5], [-34, 12], [34, 12]]) lamp(w, x, z, { h: 4.6, arm: 0.7, rot: 0 });

    /* ================================================================ hedge maze (west garden) */
    {
      const MX0 = -86,
        MZ0 = -86,
        CS = 8,
        NX = 5,
        NZ = 4;
      const visited = new Set<string>();
      const open = new Set<string>(); // passages between cells: "x,z|x2,z2"
      const key = (a: number, b: number, c: number, d: number) => (a < c || (a === c && b < d) ? `${a},${b}|${c},${d}` : `${c},${d}|${a},${b}`);
      const stack: [number, number][] = [[0, 0]];
      visited.add("0,0");
      const rm = rng(2024);
      while (stack.length) {
        const [cx, cz] = stack[stack.length - 1];
        const nb = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]).map(([dx, dz]) => [cx + dx, cz + dz] as [number, number]).filter(([x, z]) => x >= 0 && z >= 0 && x < NX && z < NZ && !visited.has(`${x},${z}`));
        if (!nb.length) {
          stack.pop();
          continue;
        }
        const [nx, nz] = nb[Math.floor(rm() * nb.length)];
        open.add(key(cx, cz, nx, nz));
        visited.add(`${nx},${nz}`);
        stack.push([nx, nz]);
      }
      // extra loops so it plays well for combat
      for (let i = 0; i < 7; i++) {
        const cx = Math.floor(rm() * (NX - 1)),
          cz = Math.floor(rm() * NZ);
        open.add(key(cx, cz, cx + 1, cz));
        const cx2 = Math.floor(rm() * NX),
          cz2 = Math.floor(rm() * (NZ - 1));
        open.add(key(cx2, cz2, cx2, cz2 + 1));
      }
      const H = 2.6;
      for (let i = 0; i <= NX; i++)
        for (let j = 0; j < NZ; j++) {
          // vertical wall at x = MX0 + i*CS between cell (i-1,j) and (i,j)
          const boundary = i === 0 || i === NX;
          const gate = i === NX && (j === 1 || j === 3); // entrances from the east
          const passage = !boundary && open.has(key(i - 1, j, i, j));
          if ((boundary && !gate) || (!boundary && !passage)) hedge(w, MX0 + i * CS, MZ0 + j * CS + CS / 2, 1.1, CS + 1.1, H);
          else if (gate) {
            hedge(w, MX0 + i * CS, MZ0 + j * CS + 0.9, 1.1, 1.8, H);
            hedge(w, MX0 + i * CS, MZ0 + j * CS + CS - 0.9, 1.1, 1.8, H);
          }
        }
      for (let j = 0; j <= NZ; j++)
        for (let i = 0; i < NX; i++) {
          const boundary = j === 0 || j === NZ;
          const passage = !boundary && open.has(key(i, j - 1, i, j));
          if (boundary || !passage) hedge(w, MX0 + i * CS + CS / 2, MZ0 + j * CS, CS + 1.1, 1.1, H);
        }
      pad(w, MX0 + (NX * CS) / 2, MZ0 + (NZ * CS) / 2, NX * CS, NZ * CS, 0.025, Tx.gravel, 4, "e_gravel", 0xcfc6b0, 0.95, 1);
      for (const [x, z] of [[-70, -70], [-54, -54]]) {
        urn(w, x, z, 0, 1.2);
      }
    }

    /* ================================================================ tennis court */
    {
      const cxm = 52,
        czm = -64;
      pad(w, cxm, czm, 27, 14, 0.03, Tx.asphalt, 6, "e_court", 0x3d7a5c, 0.7, 2);
      pad(w, cxm, czm, 23.8, 11, 0.04, Tx.asphalt, 6, "e_court2", 0x4c8a68, 0.7, 3);
      const lc = 0xf4f4ee;
      paint(w, cxm, czm - 5.5, 23.8, 0.1, true, lc, 0, 0.06);
      paint(w, cxm, czm + 5.5, 23.8, 0.1, true, lc, 0, 0.06);
      paint(w, cxm, czm - 4.1, 23.8, 0.1, true, lc, 0, 0.06);
      paint(w, cxm, czm + 4.1, 23.8, 0.1, true, lc, 0, 0.06);
      paint(w, cxm - 11.9, czm, 11, 0.1, false, lc, 0, 0.06);
      paint(w, cxm + 11.9, czm, 11, 0.1, false, lc, 0, 0.06);
      paint(w, cxm - 6.4, czm, 8.2, 0.1, false, lc, 0, 0.06);
      paint(w, cxm + 6.4, czm, 8.2, 0.1, false, lc, 0, 0.06);
      paint(w, cxm, czm, 12.8, 0.1, true, lc, 0, 0.06);
      const net = new THREE.Mesh(new THREE.PlaneGeometry(12.8, 0.95), new THREE.MeshStandardMaterial({ color: 0xe8e8e8, transparent: true, opacity: 0.55, side: THREE.DoubleSide, roughness: 1 }));
      net.rotation.y = Math.PI / 2;
      net.position.set(cxm, 0.55, czm);
      w.group.add(net);
      w.box(cxm, 0.98, czm, 0.05, 0.06, 12.8, plain(w, "netband", 0xffffff, 0.6), { collide: false });
      w.colliderOnly(cxm - 0.1, cxm + 0.1, 0, 1.0, czm - 6.4, czm + 6.4, "metal", true, false);
      for (const s of [-1, 1]) w.box(cxm, 0, czm + s * 6.5, 0.12, 1.05, 0.12, iron, { collide: false });
      const x0 = cxm - 13.5,
        x1 = cxm + 13.5,
        z0 = czm - 7,
        z1 = czm + 7;
      w.fence(x0, z0, x1, z0, 3.4);
      w.fence(x0, z1, x1, z1, 3.4);
      w.fence(x0, z0, x0, z1, 3.4);
      w.fence(x1, z0, x1, z0 + 5, 3.4);
      w.fence(x1, z1 - 5, x1, z1, 3.4);
      // umpire chair
      w.box(cxm, 0, czm + 7.6, 0.8, 1.9, 0.8, plain(w, "ump", 0xdedad0, 0.6), { kind: "wood" });
    }

    /* ================================================================ trees & planting */
    const excl: [number, number, number, number][] = [
      [-36, 36, -38, 16], [-22, 22, 8, 48], [-9, 9, 40, 92], [38, 74, -10, 26], [-72, -40, -10, 22], [-40, 40, -64, -30], [26, 46, -26, -4],
      [-14, 14, -90, -66], [34, 70, -80, -48], [-90, -40, -90, -48], [-22, -4, 66, 90], [-24, 24, 62, 90],
    ];
    const free = (x: number, z: number) => !excl.some(([a, b, c, d]) => x > a && x < b && z > c && z < d) && Math.hypot(x - 0, z - 78) > 8;
    const trees: { x: number; z: number; s?: number; kind?: "oak" | "round" | "cypress" }[] = [];
    for (let z = 52; z < 88; z += 9) for (const sx of [-1, 1]) trees.push({ x: sx * (13 + r() * 3), z: z + r() * 3, s: 1.1 + r() * 0.4, kind: "oak" });
    for (let i = 0; i < 90; i++) {
      const x = (r() - 0.5) * 176,
        z = (r() - 0.5) * 176;
      if (free(x, z) && Math.abs(Math.abs(x) - 86) > 0) trees.push({ x, z, s: 0.9 + r() * 0.7 });
    }
    for (let i = -84; i <= 84; i += 8) for (const [x, z] of [[i, -86], [-86, i], [86, i]]) if (free(x, z) && r() < 0.8) trees.push({ x: x + (r() - 0.5) * 3, z: z + (r() - 0.5) * 2, s: 1 + r() * 0.5, kind: r() < 0.4 ? "cypress" : undefined });
    for (const [x, z] of [[-33, 6], [33, 6], [-33, -33], [33, -33]]) trees.push({ x, z, s: 1.3, kind: "oak" });
    forest(w, trees, true);
    // backdrop forest beyond the walls (visual only)
    const outer: { x: number; z: number; s?: number }[] = [];
    for (let i = 0; i < 360; i++) {
      const a = r() * Math.PI * 2,
        d = 96 + r() * 80;
      const x = Math.cos(a) * d * 1.02,
        z = Math.sin(a) * d * 1.02;
      if (Math.abs(x) < 94 && Math.abs(z) < 94) continue;
      outer.push({ x, z, s: 1.6 + r() * 1.6 });
    }
    forest(w, outer, false);

    w.spawnPoints = [
      { x: -82, z: -30 }, { x: 82, z: -30 }, { x: -82, z: 30 }, { x: 82, z: 30 }, { x: -30, z: -86 }, { x: 30, z: -84 },
      { x: 0, z: -86 }, { x: -70, z: 60 }, { x: 70, z: 60 }, { x: -40, z: 84 }, { x: 40, z: 84 }, { x: 80, z: -75 },
    ];
    void sprite;
    void glowMat;
    void brass;
    flatten(w);
  },
};
