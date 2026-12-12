import * as THREE from "three";
import type { MapDef } from "./types";
import { building, catwalk, car, ground, instanced, pad, perimeter, rng, rock, stairs, glowMat } from "./kit";

/** DESERT OUTPOST – "Dust Basin": long sightlines along a dry wadi, mesa overwatch, ruins and an abandoned radar post. */
export const outpost: MapDef = {
  id: "outpost",
  name: "Dust Basin Outpost",
  tag: "Desert outpost",
  desc: "Open desert under a hard noon sun. A dry riverbed runs the length of the basin, flanked by a mesa overwatch, adobe ruins, a radar post and oil rigs.",
  half: 85,
  size: "170 × 170 m",
  features: ["Long sightlines", "Mesa overwatch", "Adobe ruins", "Radar post & oil rigs"],
  palette: ["#7fb7e6", "#e6c58f", "#ffd24a"],
  spawn: { x: 0, z: 77, yaw: 0 },
  duel: [
    { x: 0, z: 77, yaw: 0 },
    { x: 0, z: -77, yaw: Math.PI },
  ],
  atmo: {
    sky: { kind: "preetham", turbidity: 4.2, rayleigh: 1.1, mie: 0.004, mieG: 0.8, elevation: 54, azimuth: 150 },
    sunColor: 0xfff1d2,
    sunIntensity: 4.0,
    hemiSky: 0xb8d2f4,
    hemiGround: 0xb5955f,
    hemiIntensity: 0.72,
    fog: 0xe2d2ae,
    fogNear: 90,
    fogFar: 700,
    fogDensity: 0.0016,
    fogFall: 0.035,
    god: 0.55,
    exposure: 0.58,
    envIntensity: 0.85,
    tintLo: [0.97, 0.99, 1.04],
    tintHi: [1.06, 1.0, 0.9],
    sat: 1.14,
    contrast: 1.06,
    vig: 0.2,
    weather: "dust",
    weatherAmount: 0.55,
    wet: 0,
  },
  build(w) {
    const T = w.T;
    const r = rng(5);
    ground(w, T.sand, 7, 1500, 0xe0c898, 1, 2.2);
    pad(w, 0, 0, 18, 172, 0.02, T.sand, 6, "o_wadi", 0xc7a878, 1, 1);
    const rockM = w.mat("o_rock", T.sand, 0xa87f58, 1, 0, 2.6);
    const adobe = w.mat("o_adobe", T.plaster.tan, 0xf0dcb8, 1, 0, 1);
    const steel = w.mat("steel", null, 0x44484c, 0.6, 0.7);
    const wood = w.mat("o_wood", T.wood, 0x8a6a48, 0.9, 0, 0.8);
    const conc = w.mat("concrete", T.concrete, 0xd0c4a8, 0.95);
    // cliff-wall perimeter (sandstone) with rock scree in front
    perimeter(w, 85, rockM, 14, 5);
    for (let i = -84; i <= 84; i += 12) for (const [x, z] of [[i, -80], [i, 80], [-80, i], [80, i]]) rock(w, x + r() * 4, z + r() * 4, 3.5 + r() * 3, 3 + r() * 4, rockM, i * 7 + x, false);

    /* ---- HQ (2 floors, adobe) ---- */
    building(w, { x0: -34, x1: -10, z0: -44, z1: -20, floors: 2, fh: 3.6, wall: adobe, floor: conc, doors: [{ side: "S", c: -22 }, { side: "E", c: -32 }], partition: { axis: "x", at: -22, door: 2.6 }, windows: 5.5, light: 0, seed: 2 });
    /* ---- barracks ---- */
    building(w, { x0: 14, x1: 50, z0: -36, z1: -22, floors: 1, wall: adobe, floor: conc, doors: [{ side: "S", c: 24 }, { side: "S", c: 42 }, { side: "W", c: -29 }], partition: { axis: "x", at: 32, door: 2.4 }, windows: 6, seed: 3 });
    /* ---- garage with wrecks ---- */
    building(w, { x0: -62, x1: -38, z0: 10, z1: 30, floors: 1, fh: 4.8, wall: w.mat("o_corr", T.corr.rust, 0xe8d8c8, 0.6, 0.4, 0.8), floor: conc, doors: [{ side: "E", c: 20, w: 5 }, { side: "N", c: -50, w: 4 }], windows: 0, seed: 4 });
    w.truck(-50, 22, true, 0x7a6a48);
    car(w, -44, 16, 0.5, 0x6a5a3a, "wreck");
    /* ---- ruined compound (broken adobe walls) ---- */
    const bro = (x0: number, x1: number, z: number, h: number, alongX: boolean) => (alongX ? w.wallX(x0, x1, z, 0.6, h, adobe, [{ a: (x0 + x1) / 2 - 1, b: (x0 + x1) / 2 + 1, bottom: 0, top: h > 2.5 ? 2.4 : h }]) : w.wallZ(x0, x1, z, 0.6, h, adobe, [{ a: (x0 + x1) / 2 - 1, b: (x0 + x1) / 2 + 1, bottom: 0, top: h > 2.5 ? 2.4 : h }]));
    bro(24, 48, 30, 3, true);
    bro(24, 48, 52, 1.8, true);
    bro(30, 52, 24, 2.6, false);
    bro(30, 52, 48, 1.3, false);
    w.wallX(24, 36, 41, 0.5, 2.2, adobe);
    w.crate(28, 36, 1.2);
    w.crate(29.3, 36.4, 1.0, 0, 1.0);
    w.barrel(44, 44, true, "barrelGreen");
    /* ---- mesa overwatch with ramp ---- */
    w.box(-64, 0, -52, 26, 6.5, 22, rockM, { kind: "concrete", tile: 8 });
    w.box(-64, 6.5, -52, 27, 0.4, 23, rockM, { collide: false, tile: 8 });
    stairs(w, -50.5, -44, 1, 3, 0, 6.5 / 16, 16, 0.5, rockM);
    w.sandbags(-70, -52, false, 8);
    w.sandbags(-58, -60.4, true, 6);
    w.crate(-62, -48, 1.2, 6.5);
    /* ---- watch platforms ---- */
    for (const [px, pz, dir] of [[52, 60, 1], [-26, 52, 0]] as [number, number, 0 | 1][]) {
      catwalk(w, px - 4, px + 4, pz - 3, pz + 3, 6, wood, true, false);
      for (const sx of [-3.6, 3.6]) for (const sz of [-2.6, 2.6]) w.box(px + sx, 0, pz + sz, 0.4, 5.85, 0.4, wood, { kind: "wood", tile: 1.5 });
      stairs(w, dir === 1 ? px - 4 : px + 4, pz, dir, 1.6, 0, 6 / 14, 14, 0.5, wood);
      w.sandbags(px, pz - 3.2, true, 3.5);
    }
    // stairs to the platforms start outside platform footprint (start at platform edge, rising away) → shift handled by platform extent
    /* ---- radar post (rotating dish) ---- */
    const dishBase = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2, 5, 12), w.mat("o_radar", null, 0xcfc8b8, 0.6, 0.3));
    dishBase.position.set(52, 2.5, 6);
    dishBase.castShadow = true;
    w.group.add(dishBase);
    w.colliderOnly(50, 54, 0, 5, 4, 8, "metal");
    const dishPivot = new THREE.Group();
    dishPivot.position.set(52, 6, 6);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(5, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.32), w.mat("o_dish", null, 0xd8d2c4, 0.45, 0.5));
    (dish.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    dish.rotation.x = -Math.PI / 2 + 0.5;
    dish.position.y = 1.2;
    dish.castShadow = true;
    dishPivot.add(dish);
    w.group.add(dishPivot);
    w.anim.push((t) => (dishPivot.rotation.y = t * 0.22));
    w.box(52, 0, 6, 6, 0.4, 6, conc, { kind: "concrete", tile: 3 });
    /* ---- oil derrick + pump jack ---- */
    const derrick = new THREE.Group();
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.22, 20, 6), steel);
      leg.position.set(sx * 1.6, 10, sz * 1.6);
      leg.rotation.set(-sz * 0.085, 0, sx * 0.085);
      derrick.add(leg);
    }
    for (let y = 2; y < 19; y += 3) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(3.2 - y * 0.12, 0.1, 0.1), steel);
      b.position.set(0, y, 1.5 - y * 0.05);
      derrick.add(b);
    }
    derrick.position.set(-48, 0, 58);
    derrick.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    w.group.add(derrick);
    w.colliderOnly(-50.2, -45.8, 0, 20, 55.8, 60.2, "metal");
    const pump = new THREE.Group();
    const beam = new THREE.Mesh(new THREE.BoxGeometry(5, 0.35, 0.4), w.mat("o_pump", null, 0x9a3a20, 0.6, 0.4));
    beam.position.y = 3.4;
    pump.add(beam);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.2, 0.4), steel);
    head.position.set(2.4, 3.0, 0);
    pump.add(head);
    pump.position.set(-18, 0, 64);
    pump.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    w.group.add(pump);
    w.box(-18, 0, 64, 1, 3.3, 0.8, steel, { kind: "metal" });
    w.box(-21, 0, 64, 2.5, 1, 2, conc, { kind: "concrete", tile: 2 });
    w.anim.push((t) => (pump.rotation.z = Math.sin(t * 0.9) * 0.2));
    /* ---- wreck field & cover in the wadi ---- */
    car(w, 4, 30, 0.6, 0x7a6a40, "wreck");
    car(w, -5, -18, -0.4, 0x6a4a30, "wreck");
    w.truck(-3, 8, false, 0x8a7a55);
    w.truck(7, -42, false, 0x5a6a48);
    for (const [x, z, s] of [[-7, 52, 2], [7, 18, 1.6], [-6, -4, 2.2], [8, -28, 1.8], [-8, -60, 2.4], [6, 60, 1.8]] as [number, number, number][]) rock(w, x, z, s, s * 1.2, rockM, x * 31 + z);
    // big rock formations
    for (const [x, z, s, h] of [[60, -50, 9, 12], [-20, 6, 5, 6], [30, -8, 6, 7], [66, 30, 8, 9], [-70, 30, 9, 10], [-30, -70, 8, 9], [20, 74, 5, 5], [-60, 70, 7, 8]] as [number, number, number, number][]) rock(w, x, z, s, h, rockM, x * 13 + z * 7);
    for (const [x, z, al, l] of [[-14, 36, true, 5], [14, 6, true, 5], [0, -62, true, 6], [-18, -6, false, 4], [20, -4, false, 4]] as [number, number, boolean, number][]) w.sandbags(x, z, al, l);
    w.container(30, 70, true, "grey");
    w.container(-34, 66, true, "orange", 0, 6.1);
    for (const [x, z, e] of [[24, -8, true], [24.8, -8.6, true], [-30, 34, true], [40, 70, false], [-46, -30, true]] as [number, number, boolean][]) w.barrel(x, z, e, "barrelGreen");
    // tumbleweeds / scrub as one instanced draw
    const scrubG = new THREE.IcosahedronGeometry(0.5, 0);
    instanced(w, scrubG, w.mat("o_scrub", null, 0x7a6a38, 1), Array.from({ length: 70 }, () => ({ x: (r() - 0.5) * 150, z: (r() - 0.5) * 150, y: 0.25, s: 0.5 + r() * 0.8, ry: r() * 6 })), false);
    // distant dunes (instanced ellipsoids) – real silhouettes, no billboard cards
    const duneG = new THREE.SphereGeometry(1, 20, 10);
    instanced(w, duneG, w.mat("o_dune", T.sand, 0xd2b27a, 1, 0, 1), Array.from({ length: 22 }, (_, i) => {
      const a = (i / 22) * Math.PI * 2;
      const d = 180 + r() * 90;
      return { x: Math.cos(a) * d, z: Math.sin(a) * d, y: -4, s: 55 + r() * 45, sy: 0.18 + r() * 0.12, ry: r() * 3 };
    }), false);
    // glowing beacon on the HQ roof
    w.box(-22, 7.2, -32, 0.3, 4, 0.3, steel, { collide: false });
    w.box(-22, 11.2, -32, 0.7, 0.4, 0.7, glowMat(w, 0xff2a1a, 3), { collide: false });
    w.spawnPoints = [
      { x: -76, z: -76 }, { x: 76, z: -76 }, { x: -76, z: 0 }, { x: 76, z: -6 }, { x: -76, z: 76 }, { x: 76, z: 76 },
      { x: 0, z: -76 }, { x: -36, z: -76 }, { x: 40, z: -74 }, { x: -76, z: 44 }, { x: 76, z: -40 }, { x: 70, z: 44 },
    ];
  },
};
