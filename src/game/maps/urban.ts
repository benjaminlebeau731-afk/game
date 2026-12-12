import * as THREE from "three";
import type { MapDef } from "./types";
import { building, car, dumpster, facadeMat, ground, lamp, paint, pad, perimeter, rng, skyline, stairs, glowMat, ventStack } from "./kit";

/** URBAN COMBAT – "Ashford Street": a four-block downtown crossing with enterable buildings, rooftops and alleys. */
export const urban: MapDef = {
  id: "urban",
  name: "Ashford Street",
  tag: "Urban combat",
  desc: "A downtown crossroads. Enter bank, hotel, offices and a police station, fight up the stairwells to the rooftops, or flank through the alleys.",
  half: 70,
  size: "140 × 140 m",
  features: ["8 enterable buildings", "Rooftop access", "Alleys & plazas", "Parked-car cover"],
  palette: ["#8aa0b8", "#c9a47a", "#ff9a4a"],
  spawn: { x: 0, z: 62, yaw: 0 },
  duel: [
    { x: 0, z: 62, yaw: 0 },
    { x: 0, z: -62, yaw: Math.PI },
  ],
  atmo: {
    sky: { kind: "preetham", turbidity: 9, rayleigh: 2.0, mie: 0.009, mieG: 0.82, elevation: 26, azimuth: 215 },
    sunColor: 0xffd9a8,
    sunIntensity: 3.1,
    hemiSky: 0xa9bddb,
    hemiGround: 0x6c6358,
    hemiIntensity: 0.7,
    fog: 0xaab2bc,
    fogNear: 50,
    fogFar: 420,
    fogDensity: 0.0034,
    fogFall: 0.05,
    god: 0.9,
    exposure: 0.6,
    envIntensity: 0.8,
    tintLo: [0.94, 0.99, 1.06],
    tintHi: [1.08, 1.0, 0.88],
    sat: 1.06,
    contrast: 1.08,
    vig: 0.26,
    weather: "dust",
    weatherAmount: 0.18,
    wet: 1.1,
  },
  build(w) {
    const T = w.T;
    const r = rng(11);
    ground(w, T.asphalt, 5, 1500, 0x98989a, 0.88, 1.4);
    // sidewalks / lots under each city block
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) pad(w, sx * 39.5, sz * 39.5, 63, 63, 0.03, T.paving, 3, "u_pave", 0xb8b4ac, 0.85, 1);
    // street markings
    paint(w, 0, 0, 140, 0.2, false, 0xe0c050, 3);
    paint(w, 0, 0, 140, 0.2, true, 0xe0c050, 3);
    for (const d of [-9, 9]) {
      for (let i = -6; i <= 6; i++) {
        paint(w, i * 1.1, d, 2.6, 0.5, false, 0xe8e8e8);
        paint(w, d, i * 1.1, 2.6, 0.5, true, 0xe8e8e8);
      }
    }
    const brick = w.mat("u_brick", T.brick, 0xdccfc6, 0.9);
    const plaster = w.mat("u_plaster", T.plaster.white, 0xe8e2d6, 0.95);
    const tan = w.mat("u_tan", T.plaster.tan, 0xffffff, 0.95);
    const stone = w.mat("u_stone", T.concrete, 0xd8d0c2, 0.95);
    const tile = w.mat("u_tile", T.paving, 0xd0ccc4, 0.7);
    const concrete = w.mat("concrete", T.concrete, 0xffffff, 0.95);
    perimeter(w, 70, concrete, 5);

    // ---- NE: bank (3 floors), apartments (3 floors), warehouse (roof reachable)
    building(w, { x0: 12, x1: 34, z0: -34, z1: -12, floors: 3, wall: stone, floor: tile, doors: [{ side: "S", c: 24 }, { side: "W", c: -23 }], light: 22, seed: 1 });
    building(w, { x0: 40, x1: 64, z0: -42, z1: -16, floors: 3, wall: brick, floor: tile, doors: [{ side: "S", c: 52 }, { side: "W", c: -29 }, { side: "N", c: 56 }], partition: { axis: "z", at: -29, door: 2.4 }, light: 20, seed: 2 });
    building(w, { x0: 12, x1: 42, z0: -64, z1: -48, floors: 1, fh: 5, wall: tan, floor: stone, doors: [{ side: "S", c: 27, w: 3.4 }, { side: "E", c: -56 }], windows: 6, seed: 3 });
    // ---- NW: hotel, corner shop, parking lot with guard booth
    building(w, { x0: -36, x1: -12, z0: -42, z1: -14, floors: 3, wall: plaster, floor: tile, doors: [{ side: "E", c: -28 }, { side: "S", c: -24 }, { side: "W", c: -30 }], partition: { axis: "x", at: -24, door: 2.6 }, light: 22, seed: 4 });
    building(w, { x0: -64, x1: -42, z0: -30, z1: -14, floors: 1, wall: brick, floor: tile, doors: [{ side: "E", c: -22 }, { side: "S", c: -50 }], partition: { axis: "x", at: -53, door: 2.2 }, light: 14, seed: 5 });
    building(w, { x0: -49, x1: -44, z0: -54, z1: -49, floors: 1, wall: stone, doors: [{ side: "E", c: -51.5, w: 1.4 }], windows: 0, stairs: false, seed: 6 });
    // ---- SE: cafe, offices, plaza
    building(w, { x0: 12, x1: 30, z0: 12, z1: 28, floors: 1, fh: 3.6, wall: tan, floor: tile, doors: [{ side: "N", c: 20 }, { side: "W", c: 20 }], light: 14, seed: 7 });
    building(w, { x0: 36, x1: 64, z0: 14, z1: 42, floors: 2, wall: stone, floor: tile, doors: [{ side: "N", c: 48 }, { side: "W", c: 28 }, { side: "S", c: 56 }], partition: { axis: "x", at: 50, door: 2.6 }, light: 22, seed: 8 });
    // ---- SW: police station, shop row, construction site
    building(w, { x0: -40, x1: -14, z0: 14, z1: 40, floors: 2, wall: brick, floor: tile, doors: [{ side: "N", c: -27 }, { side: "E", c: 30 }], partition: { axis: "z", at: 27, door: 2.4 }, light: 22, seed: 9 });
    for (let i = 0; i < 3; i++) building(w, { x0: -64, x1: -46, z0: 12 + i * 10.5, z1: 21.5 + i * 10.5, floors: 1, wall: i % 2 ? plaster : tan, floor: tile, doors: [{ side: "E", c: 17 + i * 10.5 }], windows: 5, stairs: false, light: i === 1 ? 10 : 0, seed: 20 + i });
    // construction site with scaffold deck reached by a ramp
    const steel = w.mat("steel", null, 0x44484c, 0.6, 0.7);
    const deck = w.mat("u_deck", T.wood, 0xb09468, 0.85, 0, 0.6);
    w.box(-44, 4.2, 56, 22, 0.25, 8, deck, { kind: "wood", tile: 2 });
    for (const x of [-54, -44, -34]) for (const z of [52.4, 59.6]) w.box(x, 0, z, 0.3, 4.2, 0.3, steel, { kind: "metal" });
    stairs(w, -33, 56, 1 as 0 | 1 | 2 | 3, 1.6, 0, 4.45 / 12, 12, 0.5, deck);
    w.container(-58, 48, true, "orange", 0, 6.1);
    w.container(-40, 66, true, "blue", 0, 6.1);
    w.crate(-50, 62, 1.3);
    w.crate(-48.6, 62, 1.1);
    // ---- plaza
    const fm = w.mat("u_fountain", T.concrete, 0xbdb5a8, 0.8);
    w.box(22, 0, 50, 8, 0.7, 8, fm, { kind: "concrete", tile: 3 });
    const water = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.05, 7.2), new THREE.MeshStandardMaterial({ color: 0x3b6e86, roughness: 0.02, metalness: 0.2, transparent: true, opacity: 0.8, envMapIntensity: 2 }));
    water.position.set(22, 0.68, 50);
    w.group.add(water);
    const trunk = w.mat("u_trunk", null, 0x4a3a2a, 1);
    const leaf = w.mat("u_leaf", null, 0x4f7a3a, 0.9);
    for (const [x, z] of [[14, 38], [30, 38], [14, 62], [30, 62], [8, 24], [-8, 24], [8, -24], [-8, -24], [8, 44], [-8, 44]]) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 3, 8), trunk);
      t.position.set(x, 1.5, z);
      t.castShadow = true;
      w.group.add(t);
      const c = new THREE.Mesh(new THREE.IcosahedronGeometry(2.2, 1), leaf);
      c.position.set(x, 4.3, z);
      c.scale.y = 0.85;
      c.castShadow = true;
      w.group.add(c);
      w.colliderOnly(x - 0.25, x + 0.25, 0, 3, z - 0.25, z + 0.25, "wood");
    }
    // ---- street furniture & cover
    const cars: [number, number, number, number, "sedan" | "van" | "wreck"][] = [
      [3.6, -24, Math.PI / 2, 0x7a1f1f, "sedan"], [-3.4, -46, Math.PI / 2 + 0.15, 0x1f3a5a, "van"], [3.4, 20, Math.PI / 2 - 0.1, 0x303030, "wreck"],
      [-3.5, 38, Math.PI / 2, 0xb0b0a8, "sedan"], [-30, 3.4, 0, 0x2f5a3a, "sedan"], [26, -3.5, 0.08, 0x8a6a1e, "van"], [48, 3.4, Math.PI, 0x303030, "wreck"],
      [-56, -52, 0.3, 0x7a1f1f, "sedan"], [-60, -58, -0.2, 0xb0b0a8, "sedan"], [-54, -60, 0.1, 0x1f3a5a, "van"], [-12, 56, 0.9, 0x5a5a5a, "wreck"], [24, -46, 0, 0x6a3a1a, "sedan"],
    ];
    for (const [x, z, rot, col, k] of cars) car(w, x, z, rot, col, k);
    dumpster(w, 37, -20);
    dumpster(w, 37, -40, false);
    dumpster(w, -38, -38, false, 0x3a4a6a);
    dumpster(w, 8.2, 52, false, 0x6a2a22);
    for (const [x, z, al, l] of [[0, 66, true, 6], [-12, 8.6, true, 4], [14, -8.6, true, 4], [5.4, -10, false, 3], [-5.4, 12, false, 3], [-24, -2, false, 3.5]] as [number, number, boolean, number][]) w.jersey(x, z, al, l);
    w.sandbags(-18, 4, true, 4);
    w.sandbags(18, -4, true, 4);
    w.sandbags(2.5, -58, true, 4);
    for (const [x, z, e] of [[-10, 22, true], [10, -20, true], [30, -8, false], [-28, -8, true], [34, 46, false], [-24, 46, true]] as [number, number, boolean][]) w.barrel(x, z, e, "barrelGreen");
    for (const [x, z] of [[-4, -4], [-4, 4], [4, -4], [4, 4], [-4, -40], [4, -40], [-4, 30], [4, 30], [-30, 8], [30, -8], [-30, -8], [30, 8]]) lamp(w, x * 1.9, z, { rot: x < 0 ? 0 : Math.PI });
    // bus shelter + newsstand kiosk
    const glass = new THREE.MeshStandardMaterial({ color: 0x9fc4d8, roughness: 0.04, metalness: 0.9, transparent: true, opacity: 0.25, envMapIntensity: 2.2, depthWrite: false });
    const bs = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.2, 0.06), glass);
    bs.position.set(8.4, 1.3, -16);
    bs.rotation.y = Math.PI / 2;
    w.group.add(bs);
    w.box(8.4, 2.4, -16, 1.6, 0.1, 3.8, w.mat("steel", null, 0x44484c, 0.6, 0.7), { kind: "metal" });
    w.box(-9, 0, -8.6, 2.4, 2.3, 1.8, w.mat("u_kiosk", null, 0x2f5a8a, 0.4, 0.4), { kind: "metal", tile: 1.5 });
    w.box(-9, 2.3, -8.6, 2.6, 0.2, 2.0, glowMat(w, 0xffc060, 1.2), { collide: false });
    for (const [x, z] of [[-66, -66], [66, -66], [-66, 66], [66, 66]]) ventStack(w, x, z, 14, 1.4, concrete, true);
    // distant skyline (visual only)
    skyline(w, 120, 26, [facadeMat(w, "u_fac1", T.facade.stone), facadeMat(w, "u_fac2", T.facade.modern), facadeMat(w, "u_fac3", T.facade.brickDay)], 77, 24, 80);
    // alley clutter
    for (let i = 0; i < 10; i++) w.crate(36.5 + r() * 2.5, -50 + r() * 28, 0.8 + r() * 0.5);
    w.spawnPoints = [
      { x: -4, z: -64 }, { x: 4, z: -64 }, { x: -64, z: -4 }, { x: 64, z: 4 }, { x: -30, z: -5 }, { x: 30, z: 5 },
      { x: 0, z: -34 }, { x: -62, z: 4 }, { x: 62, z: -4 }, { x: 0, z: 36 }, { x: -22, z: -62 }, { x: 22, z: 62 },
    ];
  },
};
