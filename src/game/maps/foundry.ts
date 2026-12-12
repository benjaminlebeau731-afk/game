import * as THREE from "three";
import type { MapDef } from "./types";
import { building, catwalk, glowMat, ground, instanced, lamp, pad, perimeter, pipe, pointLight, shelf, stairs, ventStack, sprite } from "./kit";

/** ABANDONED INDUSTRIAL FACILITY – "Rust Yard Foundry" */
export const foundry: MapDef = {
  id: "foundry",
  name: "Rust Yard Foundry",
  tag: "Abandoned industrial facility",
  desc: "A dead steel works in permanent haze. Fight through the furnace hall with its overhead crane and mezzanine, the shelved warehouse, boiler house and the rail yard.",
  half: 75,
  size: "150 × 150 m",
  features: ["Furnace hall + mezzanine", "Overhead crane", "Rail yard & gantry", "Roof access"],
  palette: ["#8b8f84", "#5b4a3a", "#ff7a2a"],
  spawn: { x: 0, z: 66, yaw: 0 },
  duel: [
    { x: 0, z: 66, yaw: 0 },
    { x: 0, z: -68, yaw: Math.PI },
  ],
  atmo: {
    sky: { kind: "preetham", turbidity: 16, rayleigh: 0.9, mie: 0.022, mieG: 0.75, elevation: 19, azimuth: 78 },
    sunColor: 0xffc890,
    sunIntensity: 2.3,
    hemiSky: 0x8fa0a6,
    hemiGround: 0x4a3c2e,
    hemiIntensity: 0.62,
    fog: 0x8d897b,
    fogNear: 30,
    fogFar: 300,
    fogDensity: 0.0058,
    fogFall: 0.04,
    god: 1.2,
    exposure: 0.66,
    envIntensity: 0.65,
    tintLo: [0.92, 1.0, 1.03],
    tintHi: [1.09, 0.98, 0.84],
    sat: 1.0,
    contrast: 1.1,
    vig: 0.3,
    weather: "ash",
    weatherAmount: 0.7,
    wet: 1.3,
  },
  build(w) {
    const T = w.T;
    ground(w, T.concrete, 6, 1500, 0x5e5b55, 0.92, 1.8);
    pad(w, 0, 48, 150, 34, 0.02, T.asphalt, 6, "f_tar", 0x707070, 0.85, 1);
    for (const [x, z, sx, sz] of [[-30, 12, 26, 18], [30, 16, 22, 14], [0, -2, 30, 8]]) pad(w, x, z, sx, sz, 0.025, T.rust, 5, "f_plate", 0x8a7a70, 0.55, 2);
    const conc = w.mat("concrete", T.concrete, 0xb0aaa0, 0.95);
    const rustC = w.mat("f_corr_rust", T.corr.rust, 0xffffff, 0.6, 0.5, 0.8);
    const greyC = w.mat("f_corr_grey", T.corr.grey, 0xffffff, 0.55, 0.5, 0.8);
    const whiteC = w.mat("f_corr_white", T.corr.white, 0xe0dcd2, 0.6, 0.4, 0.8);
    const steel = w.mat("steel", null, 0x44484c, 0.6, 0.7);
    const yellow = w.mat("f_yellow", null, 0xc99a14, 0.5, 0.5);
    const plate = w.mat("f_plate", T.rust, 0x9a8a7a, 0.55, 0.6, 0.9);
    perimeter(w, 75, conc, 5.4);

    /* ---------------- furnace hall (60 x 40, 10 m high) ---------------- */
    const X0 = -30, X1 = 30, Z0 = -50, Z1 = -10, HH = 10;
    w.wallX(X0, X1, Z1, 0.8, HH, rustC, [{ a: -4, b: 4, bottom: 0, top: 5 }, { a: -22, b: -18, bottom: 0, top: 3 }, { a: 14, b: 18, bottom: 0, top: 3 }, { a: -12, b: -7, bottom: 6, top: 8.5 }, { a: 7, b: 12, bottom: 6, top: 8.5 }], "metal");
    w.wallX(X0, X1, Z0, 0.8, HH, rustC, [{ a: -2, b: 2, bottom: 0, top: 4 }, { a: -20, b: -14, bottom: 6, top: 8.5 }, { a: 14, b: 20, bottom: 6, top: 8.5 }], "metal");
    w.wallZ(Z0, Z1, X0, 0.8, HH, greyC, [{ a: -34, b: -28, bottom: 0, top: 4.5 }, { a: -46, b: -40, bottom: 6, top: 8.5 }, { a: -22, b: -17, bottom: 6, top: 8.5 }], "metal");
    w.wallZ(Z0, Z1, X1, 0.8, HH, greyC, [{ a: -34, b: -28, bottom: 0, top: 4.5 }, { a: -46, b: -40, bottom: 6, top: 8.5 }, { a: -22, b: -17, bottom: 6, top: 8.5 }], "metal");
    w.box(0, HH - 0.3, -30, 61, 0.5, 41, rustC, { kind: "metal", tile: 3 });
    // roof trusses (visual)
    for (let x = -28; x <= 28; x += 8) w.box(x, HH - 1.4, -30, 0.35, 1.0, 40, steel, { collide: false, shadow: false });
    // overhead crane
    for (const x of [-27, 27]) w.box(x, 8.0, -30, 0.7, 0.8, 40, yellow, { collide: false });
    w.box(0, 8.3, -26, 54, 0.9, 1.1, yellow, { collide: false });
    const trolley = new THREE.Group();
    const tb = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.7, 2.0), yellow);
    trolley.add(tb);
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 4.5, 6), steel);
    chain.position.y = -2.5;
    trolley.add(chain);
    const hook = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.6, 0.5), steel);
    hook.position.y = -4.9;
    trolley.add(hook);
    trolley.position.set(-6, 7.6, -26);
    trolley.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    w.group.add(trolley);
    w.anim.push((t) => {
      trolley.position.x = Math.sin(t * 0.18) * 20 - 4;
      chain.rotation.z = Math.sin(t * 0.9) * 0.03;
    });
    // mezzanine catwalk + stairs
    catwalk(w, -29.4, 9, -49.4, -45.4, 4.6, plate);
    catwalk(w, -20, -16.6, -45.4, -15, 4.6, plate);
    stairs(w, 15.5, -47.4, 1, 1.7, 0, 4.6 / 13, 13, 0.5, plate);
    // furnace
    const furn = w.mat("f_furnace", T.rust, 0x6a5a50, 0.7, 0.5, 1);
    const f1 = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 4.2, 9, 20), furn);
    f1.position.set(-9, 4.5, -36);
    f1.castShadow = true;
    w.group.add(f1);
    w.colliderOnly(-13, -5, 0, 9, -40, -32, "metal");
    w.box(-9, 0, -31.4, 5.6, 3.6, 2.6, furn, { kind: "metal", tile: 3 });
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.8, 0.2), glowMat(w, 0xff6a1a, 4, true));
    mouth.position.set(-9, 1.6, -30.05);
    w.group.add(mouth);
    const pool = new THREE.Mesh(new THREE.BoxGeometry(5, 0.08, 3.5), glowMat(w, 0xff5a10, 3, true));
    pool.position.set(-9, 0.08, -27.5);
    w.group.add(pool);
    sprite(w, -9, 1.7, -29.6, 0xff8a30, 7, 0.55);
    pointLight(w, -9, 2.6, -27, 0xff7a2a, 34, 26, true);
    // press with moving ram
    w.box(14, 0, -34, 6, 1.2, 6, steel, { kind: "metal", tile: 2 });
    for (const sx of [-2.4, 2.4]) w.box(14 + sx, 1.2, -34, 0.8, 5.6, 5, yellow, { kind: "metal", tile: 2 });
    w.box(14, 6.4, -34, 6, 1.2, 5, yellow, { kind: "metal", tile: 2 });
    const ram = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.6, 3.4), steel);
    ram.position.set(14, 4.2, -34);
    ram.castShadow = true;
    w.group.add(ram);
    w.anim.push((t) => (ram.position.y = 3.6 + Math.max(0, Math.sin(t * 1.3)) * 1.1));
    // conveyors, bins and scrap
    w.box(4, 0, -20, 22, 0.9, 1.6, steel, { kind: "metal", tile: 2 });
    w.box(4, 0.9, -20, 22, 0.12, 1.2, w.mat("f_belt", null, 0x1a1a1a, 0.9), { collide: false });
    w.box(-18, 0, -22, 5, 1.6, 3, w.mat("f_bin", T.rust, 0x806050, 0.7, 0.4, 1), { kind: "metal", tile: 2 });
    w.box(22, 0, -22, 5, 1.6, 3, w.mat("f_bin", T.rust, 0x806050, 0.7, 0.4, 1), { kind: "metal", tile: 2 });
    for (const [x, z] of [[-24, -26], [-22.6, -26.4], [24, -40], [23, -39], [0, -44], [1.2, -44.5]] as [number, number][]) w.crate(x, z, 1.2);
    for (const [x, z, e] of [[-3, -17, true], [-2.2, -17.6, true], [20, -46, true], [-26, -45, false]] as [number, number, boolean][]) w.barrel(x, z, e, "barrelGreen");
    pointLight(w, 14, 8.4, -26, 0xbfd8ff, 24, 30);
    pointLight(w, -20, 8.4, -40, 0xbfd8ff, 18, 28, true);
    // pipes along hall ceiling
    for (const z of [-46, -44.5]) pipe(w, -29, 7.4, z, 29, 7.4, z, 0.32, steel);
    pipe(w, 24, 0.4, -49, 24, 7.4, -49, 0.35, steel);

    /* ---------------- warehouse (shelving lanes) ---------------- */
    building(w, { x0: -68, x1: -40, z0: -14, z1: 24, floors: 1, fh: 6, wall: whiteC, floor: conc, doors: [{ side: "E", c: 5, w: 4 }, { side: "N", c: -54, w: 3.4 }, { side: "S", c: -48, w: 3 }], windows: 7, light: 18, lightColor: 0xdfe8ff, seed: 3 });
    for (const x of [-63, -57, -51]) shelf(w, x, 2, 18, false, 3.4);
    w.pallet(-46, -6);
    w.crate(-44, -8, 1.3);
    w.crate(-44, 6, 1.2);
    /* ---------------- boiler house ---------------- */
    building(w, { x0: 42, x1: 66, z0: -44, z1: -10, floors: 2, fh: 4.4, wall: greyC, floor: conc, doors: [{ side: "W", c: -26 }, { side: "S", c: 54 }], windows: 0, light: 16, lightColor: 0xffc890, partition: { axis: "z", at: -27, door: 2.8 }, seed: 4 });
    const boil = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 4.6, 14), furn);
    boil.rotation.z = Math.PI / 2;
    boil.position.set(54, 1.6, -36);
    w.group.add(boil);
    w.colliderOnly(51.2, 56.8, 0, 3.1, -37.6, -34.4, "metal");
    /* ---------------- tanks, pipe rack, stacks ---------------- */
    w.tank(54, -62, 3.6, 7);
    w.tank(62, -58, 3, 6);
    w.tank(-50, -62, 3.4, 6);
    pipe(w, 54, 5.2, -58, 54, 5.2, -46, 0.3, steel);
    pipe(w, 36, 5.0, -52, 36, 5.0, 28, 0.38, steel);
    pipe(w, 36.9, 5.0, -52, 36.9, 5.0, 28, 0.3, steel);
    for (let z = -50; z <= 26; z += 12) {
      w.box(36.4, 0, z, 0.35, 5, 0.35, steel, { kind: "metal", tile: 1.5 });
      w.box(36.4, 5.0, z, 2, 0.25, 0.3, steel, { collide: false });
    }
    ventStack(w, 68, -68, 42, 3, w.mat("f_stack", T.brick, 0xb09a90, 0.9), true);
    ventStack(w, -68, -66, 32, 2.4, w.mat("f_stack", T.brick, 0xb09a90, 0.9), true);

    /* ---------------- rail yard ---------------- */
    const rail = w.mat("f_rail", null, 0x5a4a40, 0.5, 0.8);
    for (const z of [30, 34]) {
      w.box(0, 0.12, z - 0.72, 150, 0.16, 0.1, rail, { collide: false, shadow: false });
      w.box(0, 0.12, z + 0.72, 150, 0.16, 0.1, rail, { collide: false, shadow: false });
    }
    const sl: { x: number; z: number }[] = [];
    for (let x = -72; x < 72; x += 0.9) for (const z of [30, 34]) sl.push({ x, z });
    instanced(w, new THREE.BoxGeometry(0.28, 0.1, 2.2), w.mat("f_sleeper", T.wood, 0x6a5a48, 1), sl, false);
    const colors = ["red", "blue", "green", "orange", "grey", "yellow"] as const;
    const cars: [number, number, number][] = [[-52, 30, 0], [-38.5, 30, 1], [-8, 30, 2], [20, 30, 3], [34, 34, 4], [-30, 34, 5], [50, 34, 0]];
    for (const [x, z, c] of cars) {
      w.box(x, 0.5, z, 12.8, 0.45, 2.5, steel, { kind: "metal", tile: 2 });
      w.container(x, z, true, colors[c], 0.95, 12.2);
      for (const wx of [-4.6, 4.6]) w.box(x + wx, 0.1, z, 1.8, 0.4, 2.1, w.mat("f_bogie", null, 0x1e1e20, 0.6, 0.6), { collide: false });
    }
    // gantry crane over the yard
    for (const x of [-46, 46]) for (const z of [24, 40]) w.box(x, 0, z, 0.9, 11, 0.9, yellow, { kind: "metal", tile: 2 });
    w.box(-46, 11, 32, 1.2, 1.0, 17, yellow, { collide: false });
    w.box(46, 11, 32, 1.2, 1.0, 17, yellow, { collide: false });
    w.box(0, 11.5, 28, 94, 1.3, 1.6, yellow, { collide: false });
    w.box(0, 11.5, 36, 94, 1.3, 1.6, yellow, { collide: false });
    // yard cover
    for (const [x, z, al, l] of [[-12, 52, true, 5], [12, 52, true, 5], [-26, 6, false, 4], [26, 2, false, 4], [0, 14, true, 6], [-40, 44, true, 4], [40, 44, true, 4]] as [number, number, boolean, number][]) w.jersey(x, z, al, l);
    w.container(-30, 56, true, "grey");
    w.container(-30, 58.6, true, "red", 0, 12.2);
    w.container(30, 58, false, "blue");
    w.container(56, 46, true, "orange");
    w.container(-58, 44, false, "green", 0, 9);
    w.container(-58, 30, true, "yellow", 0, 6.1);
    w.truck(-14, 44, true, 0x5a5a48);
    w.truck(18, 8, false, 0x6a5a40);
    for (const [x, z, e] of [[8, 42, true], [8.8, 42.5, true], [-34, 10, true], [40, 8, false], [-22, 52, true], [50, 20, true]] as [number, number, boolean][]) w.barrel(x, z, e, "barrelBlue");
    for (const [x, z] of [[-6, 56], [6, 56], [-6, 20], [6, 20], [-6, -6], [6, -6], [-38, 20], [38, 20]]) lamp(w, x, z, { rot: 0, color: 0xffd9a0 });
    w.spawnPoints = [
      { x: -68, z: -68 }, { x: 68, z: -52 }, { x: -70, z: 60 }, { x: 70, z: 58 }, { x: -70, z: 36 }, { x: 70, z: 12 },
      { x: 0, z: -66 }, { x: -36, z: -66 }, { x: 28, z: -66 }, { x: -22, z: 2 }, { x: 22, z: -4 }, { x: 0, z: 22 },
    ];
  },
};
