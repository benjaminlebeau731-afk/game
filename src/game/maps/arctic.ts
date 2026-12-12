import * as THREE from "three";
import type { MapDef } from "./types";
import { building, glowMat, ground, instanced, lamp, pad, perimeter, pineGeometry, pointLight, rng, rock, sprite } from "./kit";

/** SNOWY MILITARY BASE – "Glacier Station" */
export const arctic: MapDef = {
  id: "arctic",
  name: "Glacier Station",
  tag: "Snowy military base",
  desc: "A frozen research-and-defence station in a blizzard. Low visibility, snow berms, a frozen pond, frosted bunkers, a big hangar and a pine forest ring.",
  half: 80,
  size: "160 × 160 m",
  features: ["Blizzard visibility", "Frozen pond", "Hangar & bunker", "Pine forest ring"],
  palette: ["#c5d7ea", "#e9f0f7", "#7fc3ff"],
  spawn: { x: 0, z: 72, yaw: 0 },
  duel: [
    { x: 0, z: 72, yaw: 0 },
    { x: 0, z: -72, yaw: Math.PI },
  ],
  atmo: {
    sky: { kind: "preetham", turbidity: 2.6, rayleigh: 3.2, mie: 0.003, mieG: 0.7, elevation: 11, azimuth: 40 },
    sunColor: 0xffe2c4,
    sunIntensity: 2.7,
    hemiSky: 0xd2e4ff,
    hemiGround: 0xa6b9d4,
    hemiIntensity: 1.0,
    fog: 0xc9d8e8,
    fogNear: 20,
    fogFar: 280,
    fogDensity: 0.0052,
    fogFall: 0.05,
    god: 0.8,
    exposure: 0.6,
    envIntensity: 0.9,
    tintLo: [0.95, 1.0, 1.09],
    tintHi: [1.04, 1.0, 0.95],
    sat: 0.96,
    contrast: 1.05,
    vig: 0.26,
    weather: "snow",
    weatherAmount: 1,
    wet: 0.15,
  },
  build(w) {
    const T = w.T;
    const r = rng(21);
    ground(w, T.snow, 6, 1500, 0xf4f8ff, 0.88, 1.6);
    const snowM = w.mat("a_snow", T.snow, 0xf4f8ff, 0.85, 0, 1.4);
    const frost = w.mat("a_frost", T.plaster.white, 0xdce8f2, 0.8, 0, 0.8);
    const darkP = w.mat("a_dark", T.concrete, 0x8b95a0, 0.9, 0, 1);
    const hangarM = w.mat("a_hangar", T.corr.blue, 0xc8d4e0, 0.5, 0.5, 0.8);
    const metal = w.mat("a_metal", T.corr.grey, 0xdfe6ee, 0.5, 0.5, 0.8);
    const steel = w.mat("steel", null, 0x4a5058, 0.6, 0.7);
    const floorM = w.mat("a_floor", T.paving, 0x9aa2aa, 0.7);
    const roofSnow = w.mat("a_roof", T.snow, 0xeef4fb, 0.9, 0, 1);
    perimeter(w, 80, snowM, 3.2, 3.5);
    // frozen pond – glossy ice
    pad(w, 32, 16, 34, 26, 0.04, T.ice, 5, "a_ice", 0xcfe8f8, 0.06, 2);
    for (let i = 0; i < 12; i++) rock(w, 32 + (r() - 0.5) * 34, 16 + (r() > 0.5 ? 14 : -14) + (r() - 0.5) * 3, 1 + r() * 1.5, 1 + r(), snowM, i + 3, false);
    // plowed road
    pad(w, 0, 0, 12, 170, 0.03, T.asphalt, 6, "a_road", 0x777c82, 0.8, 1);
    pad(w, 0, 0, 170, 10, 0.031, T.asphalt, 6, "a_road", 0x777c82, 0.8, 1);

    // command bunker (2 floors) – warm interior light
    building(w, { x0: -24, x1: 2, z0: -40, z1: -16, floors: 2, fh: 3.6, wall: frost, roof: roofSnow, floor: floorM, doors: [{ side: "S", c: -10 }, { side: "E", c: -28 }], partition: { axis: "x", at: -11, door: 2.6 }, light: 20, lightColor: 0xffc890, seed: 1 });
    // barracks
    building(w, { x0: 20, x1: 58, z0: -46, z1: -28, floors: 1, wall: metal, roof: roofSnow, floor: floorM, doors: [{ side: "S", c: 30 }, { side: "S", c: 48 }, { side: "W", c: -37 }], partition: { axis: "x", at: 39, door: 2.4 }, windows: 6, light: 14, lightColor: 0xffd8a8, seed: 2 });
    // hangar
    building(w, { x0: -66, x1: -34, z0: 6, z1: 38, floors: 1, fh: 8, wall: hangarM, roof: roofSnow, floor: darkP, doors: [{ side: "E", c: 22, w: 7 }, { side: "N", c: -50, w: 6 }, { side: "S", c: -58, w: 3 }], windows: 9, light: 24, lightColor: 0xcfe0ff, seed: 3 });
    // vehicles & kit in hangar
    for (const [x, z] of [[-60, 14], [-56, 30], [-44, 32]] as [number, number][]) {
      w.box(x, 0, z, 2.6, 1.0, 1.1, w.mat("a_sled", null, 0xd04a1e, 0.45, 0.4), { kind: "metal", tile: 1.5 });
      w.box(x, 1.0, z, 1.3, 0.5, 1.0, glowMat(w, 0x111820, 0.2), { collide: false });
    }
    w.crate(-62, 22, 1.4);
    w.crate(-60.6, 22.4, 1.1);
    w.barrel(-38, 12, true, "barrelBlue");
    w.barrel(-37.2, 12.6, true, "barrelBlue");
    w.container(-50, 24, true, "blue", 0, 6.1);
    // comms mast + radome
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.4, 26, 8), steel);
    mast.position.set(36, 13, -8);
    mast.castShadow = true;
    w.group.add(mast);
    w.colliderOnly(35.5, 36.5, 0, 26, -8.5, -7.5, "metal");
    const blink = sprite(w, 36, 26.3, -8, 0xff2020, 2.4, 1);
    w.blink = blink;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(4.2, 28, 18, 0, Math.PI * 2, 0, Math.PI / 2), w.mat("a_dome", null, 0xf2f6fa, 0.3, 0.1));
    dome.position.set(54, 3, 40);
    dome.castShadow = true;
    w.group.add(dome);
    w.box(54, 0, 40, 6.4, 3, 6.4, frost, { kind: "concrete", tile: 3 });
    // fuel depot
    w.tank(-14, 52, 3.4, 5);
    w.tank(-6, 58, 3, 4.5);
    w.barrel(-22, 54, true, "barrelBlue");
    w.barrel(-22.8, 54.6, true, "barrelBlue");
    // snow berms / trench cover lines
    const berm = (x: number, z: number, len: number, alongX: boolean, h = 1.4) => {
      w.box(x, 0, z, alongX ? len : 1.8, h, alongX ? 1.8 : len, snowM, { kind: "sand", tile: 3 });
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, len, 10, 1), snowM);
      cap.rotation.set(alongX ? 0 : Math.PI / 2, 0, alongX ? Math.PI / 2 : 0);
      cap.position.set(x, h, z);
      cap.scale.set(1, 1, 0.9);
      w.group.add(cap);
    };
    berm(-14, 20, 10, true);
    berm(10, 28, 12, true);
    berm(-6, -4, 8, false);
    berm(14, -10, 8, true);
    berm(46, -12, 10, false);
    berm(-30, -4, 10, true);
    berm(24, 46, 10, false);
    berm(0, 48, 8, true);
    berm(-44, -50, 12, true);
    for (const [x, z, al, l] of [[-20, 8, false, 4], [20, -4, true, 4], [8, -50, true, 5], [-8, 36, true, 5]] as [number, number, boolean, number][]) w.jersey(x, z, al, l);
    w.truck(22, 58, false, 0x4a5a40);
    w.truck(-30, -50, true, 0x5a6a50);
    w.container(60, 10, false, "grey");
    w.container(60, 24, false, "green", 0, 6.1);
    for (const [x, z] of [[-6, 62], [6, 62], [-6, 30], [6, 30], [-6, -2], [6, -2], [-6, -56], [6, -56]]) lamp(w, x, z, { color: 0xffe9c8, h: 6.5, cone: true, light: 0 });
    pointLight(w, 0, 6, 28, 0xfff0d8, 16, 24);
    // pine forest (instanced) – dense ring outside, scattered inside with collision on the nearer trees
    const pineG = pineGeometry(true);
    const pineM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
    const trees: { x: number; z: number; s: number; ry: number }[] = [];
    for (let i = 0; i < 360; i++) {
      const a = r() * Math.PI * 2,
        d = 84 + r() * 90;
      trees.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, s: 1.4 + r() * 1.6, ry: r() * 6 });
    }
    for (let i = 0; i < 46; i++) {
      const x = (r() - 0.5) * 150,
        z = (r() - 0.5) * 150;
      if (Math.abs(x) < 14 || Math.abs(z) < 12) continue;
      if ((x > -70 && x < -30 && z > 2 && z < 42) || (x > -28 && x < 6 && z > -44 && z < -12) || (x > 16 && x < 62 && z > -50 && z < -24) || (x > 14 && x < 52 && z > 0 && z < 32) || (x > 46 && x < 64 && z > 34 && z < 48)) continue;
      const s = 1.2 + r() * 1.3;
      trees.push({ x, z, s, ry: r() * 6 });
      w.colliderOnly(x - 0.35, x + 0.35, 0, 7 * s, z - 0.35, z + 0.35, "wood");
    }
    instanced(w, pineG, pineM, trees);
    // distant snowy ridges
    instanced(w, new THREE.ConeGeometry(1, 1, 7), w.mat("a_ridge", T.snow, 0xdfe9f5, 1), Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2;
      return { x: Math.cos(a) * 330, z: Math.sin(a) * 330, y: -10, s: 90 + r() * 60, sy: 0.9 + r() * 0.5, ry: r() * 3 };
    }), false);
    w.spawnPoints = [
      { x: -74, z: -74 }, { x: 74, z: -74 }, { x: -74, z: 0 }, { x: 74, z: 0 }, { x: -74, z: 70 }, { x: 74, z: 70 },
      { x: 0, z: -72 }, { x: -40, z: -70 }, { x: 40, z: -66 }, { x: -72, z: 50 }, { x: 72, z: -40 }, { x: 40, z: 66 },
    ];
  },
};
