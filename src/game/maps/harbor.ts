import * as THREE from "three";
import type { MapDef } from "./types";
import { block, building, car, catwalk, dumpster, facadeMat, glowMat, ground, lamp, pad, paint, perimeter, pointLight, rng, skyline, sprite, stairs } from "./kit";

/** NIGHTTIME MAP – "Midnight Harbor": wet docks under a moon, lit by street lamps, neon and window glow. */
export const harbor: MapDef = {
  id: "harbor",
  name: "Midnight Harbor",
  tag: "Nighttime docks",
  desc: "A rain-slicked container port after dark. Moonlight on black water, sodium street lamps, glowing windows and neon. Contrast is high — but every lane stays readable.",
  half: 72,
  size: "144 × 144 m",
  features: ["Night lighting", "Wet reflective ground", "Moored cargo ship", "Container maze"],
  palette: ["#0b1630", "#243a66", "#ff4fa0"],
  spawn: { x: 0, z: 34, yaw: 0 },
  duel: [
    { x: 0, z: 34, yaw: 0 },
    { x: 0, z: -58, yaw: Math.PI },
  ],
  atmo: {
    sky: { kind: "night", turbidity: 2, rayleigh: 0.5, mie: 0.002, mieG: 0.7, elevation: 38, azimuth: 300 },
    sunColor: 0x88a8ff,
    sunIntensity: 1.5,
    hemiSky: 0x4a5e96,
    hemiGround: 0x1c1c2a,
    hemiIntensity: 0.62,
    fog: 0x0e1626,
    fogNear: 20,
    fogFar: 260,
    fogDensity: 0.0062,
    fogFall: 0.05,
    god: 0.7,
    exposure: 0.95,
    envIntensity: 0.42,
    tintLo: [0.9, 0.98, 1.16],
    tintHi: [1.1, 1.0, 0.86],
    sat: 1.1,
    contrast: 1.12,
    vig: 0.34,
    weather: "mist",
    weatherAmount: 0.6,
    wet: 2.2,
  },
  build(w) {
    const T = w.T;
    const r = rng(33);
    ground(w, T.asphalt, 5, 1500, 0x4c4c56, 0.5, 1.6);
    const conc = w.mat("concrete", T.concrete, 0x8a8a92, 0.9);
    const brick = w.mat("h_brick", T.brick, 0xb09088, 0.9);
    const corr = w.mat("h_corr", T.corr.grey, 0xb8c0cc, 0.5, 0.5, 0.8);
    const plank = w.mat("h_plank", T.wood, 0x6a5848, 0.85, 0, 0.8);
    const steel = w.mat("steel", null, 0x3c4048, 0.55, 0.7);
    const floorM = w.mat("h_floor", T.paving, 0x8a8a90, 0.7);
    // quay paving + lane markings
    pad(w, 0, 20, 144, 44, 0.025, T.pavingDark, 4, "h_quay", 0x9a9aa4, 0.45, 1);
    paint(w, 0, 6, 144, 0.2, true, 0xd8c060, 3.5);
    paint(w, 0, 0, 120, 0.2, false, 0xd8c060, 3.5);
    perimeter(w, 72, conc, 4.4);

    /* ---- water, quay edge & piers ---- */
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x07121f, roughness: 0.04, metalness: 0.85, envMapIntensity: 1.6 });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(400, 80), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, -0.6, 98);
    water.receiveShadow = true;
    w.group.add(water);
    w.box(0, 0, 44.5, 144, 0.5, 1.0, conc, { kind: "concrete", tile: 3 });
    const piers: [number, number][] = [[-46, -34], [-6, 6], [34, 46]];
    for (const [a, b] of piers) {
      w.box((a + b) / 2, 0, 56, b - a, 0.3, 24, plank, { kind: "wood", tile: 2 });
      for (let z = 46; z <= 66; z += 5) for (const x of [a + 0.4, b - 0.4]) w.box(x, 0, z, 0.3, 1.1, 0.3, steel, { collide: false });
    }
    // water is not walkable: invisible bullet-transparent blockers between the piers & past their ends
    const wall = (x0: number, x1: number, z0: number, z1: number) => w.colliderOnly(x0, x1, -2, 8, z0, z1, "metal", true, false);
    wall(-73, -46, 45, 73);
    wall(-34, -6, 45, 73);
    wall(6, 34, 45, 73);
    wall(46, 73, 45, 73);
    wall(-46, 46, 66.5, 73);
    // moored cargo ship (visual hull + deck) in the 6..34 berth
    const hull = w.mat("h_hull", T.corr.rust, 0x6a2a24, 0.5, 0.6, 0.8);
    w.box(20, -1, 57, 25, 8, 14, hull, { collide: false, tile: 3 });
    w.box(20, 7, 57, 23, 0.4, 12.6, steel, { collide: false });
    w.box(27, 7.4, 57, 7, 7, 9, w.mat("h_bridge", T.plaster.white, 0xd0d4d8, 0.7), { collide: false });
    w.box(27, 12, 57, 7.4, 0.6, 9.4, steel, { collide: false });
    for (const [dx, c] of [[-4, 0x2a5a8a], [-9, 0xb03a2a], [-1, 0x3a7a4a]] as [number, number][]) w.box(20 + dx, 7.4, 57, 4.6, 2.6, 2.4, w.mat("h_c" + c, T.container.grey, c, 0.55, 0.45, 0.5), { collide: false });
    sprite(w, 27, 13, 54, 0xffe0b0, 4, 0.8);
    sprite(w, 27, 8.6, 52.4, 0xff4040, 3, 0.8);
    sprite(w, 32.5, 9, 61, 0x40ff80, 3, 0.8);
    // harbor gantry cranes straddling piers
    const crane = w.mat("h_crane", null, 0xb8321e, 0.5, 0.5);
    for (const cx of [-40, 0]) {
      for (const dx of [-5, 5]) for (const dz of [48, 60]) w.box(cx + dx, 0.3, dz, 0.9, 18, 0.9, crane, { kind: "metal", tile: 2 });
      w.box(cx, 18.3, 54, 12, 1.4, 14, crane, { collide: false });
      w.box(cx, 17.8, 62, 4, 1.0, 22, crane, { collide: false });
      sprite(w, cx, 19.6, 54, 0xff3030, 2.6, 0.9);
    }
    // bollards, rope, crates on quay
    for (let x = -66; x <= 66; x += 8) w.box(x, 0, 43.2, 0.4, 0.55, 0.4, steel, { collide: false });
    for (const [x, z] of [[-40, 52], [40, 56], [0, 50]] as [number, number][]) {
      w.crate(x, z, 1.3);
      w.crate(x + 1.4, z + 0.2, 1.1);
    }

    /* ---- north city edge: lit facades (solid blocks), neon ---- */
    const fN = [facadeMat(w, "h_f1", T.facade.brickNight, 1.5), facadeMat(w, "h_f2", T.facade.stoneNight, 1.5), facadeMat(w, "h_f3", T.facade.modernNight, 1.8)];
    const blocks: [number, number, number, number, number, number][] = [[-53, -61, 26, 18, 26, 0], [-21, -61, 22, 18, 20, 1], [21, -61, 22, 18, 30, 2], [53, -61, 26, 18, 22, 0]];
    for (const [x, z, sx, sz, h, m] of blocks) block(w, x, z, sx, sz, h, fN[m]);
    const neon = [0xff3fa0, 0x30d8ff, 0xffb02a];
    [[-21, -51.6, 0], [21, -51.6, 1], [-53, -51.6, 2], [53, -51.6, 0]].forEach(([x, z, c], i) => {
      const n = new THREE.Mesh(new THREE.BoxGeometry(8, 1.3, 0.2), glowMat(w, neon[c], 4, i % 2 === 0));
      n.position.set(x, 5.2, z);
      w.group.add(n);
      sprite(w, x, 5.2, z + 0.6, neon[c], 12, 0.5);
    });
    pointLight(w, -21, 5, -49, 0xff3fa0, 22, 22, true);
    skyline(w, 115, 22, fN, 91, 26, 90);
    // alley dumpsters & wet clutter
    dumpster(w, -36, -49, false, 0x2a3a5a);
    dumpster(w, 36, -49, false, 0x5a2a2a);
    dumpster(w, 0, -50, true, 0x2a4a3a);
    for (const [x, z, rot, col, k] of [[-5.5, -24, Math.PI / 2, 0x20304a, "sedan"], [5.2, -8, Math.PI / 2 + 0.1, 0x4a1a1a, "van"], [-4.8, 14, Math.PI / 2, 0x303030, "sedan"], [-16, 36, 0.1, 0x5a5a5a, "wreck"], [24, 30, -0.1, 0x20304a, "sedan"]] as [number, number, number, number, "sedan" | "van" | "wreck"][]) car(w, x, z, rot, col, k);

    /* ---- customs office (2 floors, lit) & warehouse A ---- */
    building(w, { x0: 12, x1: 32, z0: -16, z1: 6, floors: 2, fh: 3.6, wall: brick, floor: floorM, doors: [{ side: "W", c: -5 }, { side: "S", c: 22 }], partition: { axis: "x", at: 22, door: 2.4 }, light: 26, lightColor: 0xffd49a, fixture: 0xffe2b0, seed: 1 });
    building(w, { x0: -62, x1: -30, z0: -12, z1: 24, floors: 1, fh: 7, wall: corr, floor: conc, doors: [{ side: "E", c: 8, w: 4 }, { side: "S", c: -46, w: 4 }, { side: "N", c: -54 }], windows: 8, light: 20, lightColor: 0x9fc4ff, fixture: 0xcfe0ff, seed: 2 });
    for (const [x, z] of [[-52, 4], [-44, 12], [-40, -4]] as [number, number][]) w.crate(x, z, 1.4);
    w.crate(-51, 4, 1.2, 1.4, 1.2);
    // container maze (east): 2-high stacks with lanes + crate stairs to a vantage
    const cols = ["red", "blue", "green", "orange", "grey", "yellow"] as const;
    const stacks: [number, number, boolean, number][] = [[40, -44, true, 2], [40, -41.4, true, 1], [58, -44, true, 1], [44, -32, false, 2], [52, -26, true, 2], [60, -22, false, 1], [40, -16, true, 1], [58, -10, true, 2], [46, -4, false, 1], [62, 8, true, 1]];
    stacks.forEach(([x, z, al, n], i) => {
      for (let k = 0; k < n; k++) w.container(x, z, al, cols[(i + k * 2) % 6], k * 2.59);
    });
    stairs(w, 53, -29, 2 as 0 | 1 | 2 | 3, 1.8, 0, 2.59 / 6, 6, 0.5, w.mat("crate", T.wood, 0xffffff, 0.8, 0, 0.9));
    catwalk(w, 50, 56, -26.4, -22, 2.6, steel, true, false);
    w.jersey(-14, -34, true, 5);
    w.jersey(14, -30, true, 5);
    w.jersey(0, 20, true, 6);
    w.sandbags(-10, 8, true, 4);
    w.sandbags(10, -22, true, 4);
    for (const [x, z, e] of [[-12, -12, true], [-11.2, -12.5, true], [26, 20, true], [-24, 30, false], [62, 24, true], [-36, 40, true]] as [number, number, boolean][]) w.barrel(x, z, e, "barrelBlue");
    // puddle reflections: glossy mirror patches
    const puddle = new THREE.MeshStandardMaterial({ color: 0x101820, roughness: 0.02, metalness: 0.7, envMapIntensity: 1.8, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    for (const [x, z, sx, sz] of [[-10, 26, 9, 5], [14, 14, 7, 4], [-28, -30, 10, 5], [30, -40, 8, 4], [0, -12, 6, 4], [-4, 38, 5, 3]] as number[][]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), puddle);
      p.rotation.x = -Math.PI / 2;
      p.position.set(x, 0.05, z);
      w.group.add(p);
    }
    // street lamps (3 real lights; the rest are emissive + glow + volumetric cones)
    const lampPos: [number, number, number][] = [[-8, 30, 1], [8, 30, 0], [-8, 4, 0], [8, -4, 1], [-8, -26, 0], [8, -34, 1], [-30, 34, 0], [30, 36, 0], [-30, -20, 0], [60, 36, 0]];
    lampPos.forEach(([x, z, real]) => lamp(w, x, z, { color: 0xffc070, h: 7.5, cone: true, light: real && w.lights.length < 5 ? 34 : 0, rot: x < 0 ? 0 : Math.PI }));
    // red/green nav lights
    for (const [x, z, c] of [[-44, 44.6, 0xff2020], [44, 44.6, 0x30ff60]] as [number, number, number][]) sprite(w, x, 1.2, z, c, 3, 0.9);
    void r;
    w.spawnPoints = [
      { x: -68, z: -20 }, { x: 68, z: 20 }, { x: -68, z: 30 }, { x: 68, z: -30 }, { x: 0, z: -66 }, { x: -36, z: -66 },
      { x: 36, z: -66 }, { x: -20, z: 0 }, { x: 0, z: -34 }, { x: -68, z: 4 }, { x: 68, z: -4 }, { x: 36, z: 30 },
    ];
  },
};
