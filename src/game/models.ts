import * as THREE from "three";
import { TextureSet } from "./textures";

// ---------------------------------------------------------------------------
// Weapon definitions
// ---------------------------------------------------------------------------
export type WeaponId = "rifle" | "pistol" | "shotgun" | "sniper";

export interface WeaponDef {
  id: WeaponId;
  name: string;
  caliber: string;
  auto: boolean;
  interval: number;
  damage: number;
  pellets: number;
  hipSpread: number; // degrees
  adsSpread: number;
  recoil: number; // degrees per shot (vertical)
  recoilH: number;
  mag: number;
  reserve: number;
  maxReserve: number;
  reload: number;
  adsFov: number;
  adsTime: number;
  hipPos: [number, number, number];
  adsPos: [number, number, number];
  headMult: number;
  falloff: number; // metres where damage starts dropping
  speedMul: number;
  scope?: boolean;
  sound: "rifle" | "pistol" | "shotgun" | "sniper";
  shell: boolean;
}

export const WEAPONS: WeaponDef[] = [
  {
    id: "rifle",
    name: "M4A1 CARBINE",
    caliber: "5.56x45mm",
    auto: true,
    interval: 0.075,
    damage: 26,
    pellets: 1,
    hipSpread: 2.4,
    adsSpread: 0.25,
    recoil: 0.5,
    recoilH: 0.22,
    mag: 30,
    reserve: 120,
    maxReserve: 240,
    reload: 2.1,
    adsFov: 52,
    adsTime: 0.14,
    hipPos: [0.17, -0.19, -0.44],
    adsPos: [0, -0.0775, -0.28],
    headMult: 2.3,
    falloff: 60,
    speedMul: 1,
    sound: "rifle",
    shell: true,
  },
  {
    id: "pistol",
    name: "M9 PISTOL",
    caliber: "9x19mm",
    auto: false,
    interval: 0.13,
    damage: 30,
    pellets: 1,
    hipSpread: 1.8,
    adsSpread: 0.3,
    recoil: 1.2,
    recoilH: 0.3,
    mag: 15,
    reserve: 75,
    maxReserve: 150,
    reload: 1.5,
    adsFov: 62,
    adsTime: 0.1,
    hipPos: [0.14, -0.15, -0.38],
    adsPos: [0, -0.0345, -0.19],
    headMult: 2.5,
    falloff: 35,
    speedMul: 1.05,
    sound: "pistol",
    shell: true,
  },
  {
    id: "shotgun",
    name: "M870 SHOTGUN",
    caliber: "12 gauge",
    auto: false,
    interval: 0.85,
    damage: 13,
    pellets: 9,
    hipSpread: 4.2,
    adsSpread: 3.0,
    recoil: 5,
    recoilH: 0.9,
    mag: 6,
    reserve: 36,
    maxReserve: 60,
    reload: 0.5,
    adsFov: 60,
    adsTime: 0.17,
    hipPos: [0.17, -0.19, -0.4],
    adsPos: [0, -0.0475, -0.26],
    headMult: 1.6,
    falloff: 12,
    speedMul: 0.95,
    sound: "shotgun",
    shell: true,
  },
  {
    id: "sniper",
    name: "SR-25 DMR",
    caliber: "7.62x51mm",
    auto: false,
    interval: 1.15,
    damage: 125,
    pellets: 1,
    hipSpread: 5,
    adsSpread: 0.02,
    recoil: 3.5,
    recoilH: 0.4,
    mag: 5,
    reserve: 25,
    maxReserve: 40,
    reload: 2.9,
    adsFov: 11,
    adsTime: 0.22,
    hipPos: [0.17, -0.2, -0.4],
    adsPos: [0, -0.0785, -0.2],
    headMult: 3,
    falloff: 400,
    speedMul: 0.85,
    scope: true,
    sound: "sniper",
    shell: true,
  },
];

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
type V3 = [number, number, number];

function B(parent: THREE.Object3D, w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function C(parent: THREE.Object3D, rt: number, rb: number, len: number, mat: THREE.Material, x = 0, y = 0, z = 0, axis: "x" | "y" | "z" = "z", seg = 14, open = false) {
  const g = new THREE.CylinderGeometry(rt, rb, len, seg, 1, open);
  if (axis === "z") g.rotateX(Math.PI / 2);
  else if (axis === "x") g.rotateZ(Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function S(parent: THREE.Object3D, r: number, mat: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
}

function limb(parent: THREE.Object3D, a: V3, b: V3, r: number, mat: THREE.Material) {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const len = dir.length();
  const geo = new THREE.CapsuleGeometry(r, Math.max(0.001, len - r * 2), 4, 10);
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(va).add(vb).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  parent.add(m);
  return m;
}

interface GunMats {
  metal: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  poly: THREE.MeshStandardMaterial;
  tan: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  glove: THREE.MeshStandardMaterial;
  glovePad: THREE.MeshStandardMaterial;
  sleeve: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  dot: THREE.MeshBasicMaterial;
  brass: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  white: THREE.MeshBasicMaterial;
  red: THREE.MeshStandardMaterial;
  flash: THREE.MeshBasicMaterial;
}

let GM: GunMats | null = null;
function gunMats(T: TextureSet): GunMats {
  if (GM) return GM;
  GM = {
    metal: new THREE.MeshStandardMaterial({ color: 0x2c2e32, metalness: 0.9, roughness: 0.38 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x131416, metalness: 0.85, roughness: 0.5 }),
    poly: new THREE.MeshStandardMaterial({ color: 0x1b1b1d, metalness: 0.1, roughness: 0.62 }),
    tan: new THREE.MeshStandardMaterial({ color: 0x7d6f50, metalness: 0.1, roughness: 0.7 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 1 }),
    glove: new THREE.MeshStandardMaterial({ color: 0x24241f, roughness: 0.78, metalness: 0.05 }),
    glovePad: new THREE.MeshStandardMaterial({ color: 0x0f0f0f, roughness: 0.6, metalness: 0.1 }),
    sleeve: new THREE.MeshStandardMaterial({ color: 0x4a5133, roughness: 1 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x3a5f80, metalness: 0.9, roughness: 0.05, transparent: true, opacity: 0.35 }),
    dot: new THREE.MeshBasicMaterial({ color: 0xff2a1a }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc9a043, metalness: 1, roughness: 0.28 }),
    wood: new THREE.MeshStandardMaterial({ map: T.woodGun.map, bumpMap: T.woodGun.bump, bumpScale: 0.5, roughness: 0.5, metalness: 0.05 }),
    white: new THREE.MeshBasicMaterial({ color: 0xf0f0e0 }),
    red: new THREE.MeshStandardMaterial({ color: 0xa8231a, roughness: 0.5 }),
    flash: new THREE.MeshBasicMaterial({ map: T.flash, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  };
  return GM;
}

export interface WeaponView {
  group: THREE.Group;
  muzzle: THREE.Object3D;
  eject: THREE.Object3D;
  flash: THREE.Group;
  mag?: THREE.Object3D;
  slide?: THREE.Object3D;
  pump?: THREE.Object3D;
  bolt?: THREE.Object3D;
  lhand?: THREE.Object3D;
  magBase?: THREE.Vector3;
  boltBase?: THREE.Vector3;
  slideBase?: THREE.Vector3;
  pumpBase?: THREE.Vector3;
  scopeParts?: THREE.Object3D[];
}

function makeFlash(M: GunMats) {
  const g = new THREE.Group();
  const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), M.flash);
  g.add(p1);
  const side = new THREE.PlaneGeometry(0.34, 0.1);
  const p2 = new THREE.Mesh(side, M.flash);
  p2.rotation.y = Math.PI / 2;
  p2.position.z = -0.12;
  g.add(p2);
  const p3 = new THREE.Mesh(side, M.flash);
  p3.rotation.set(Math.PI / 2, Math.PI / 2, 0);
  p3.position.z = -0.12;
  g.add(p3);
  g.visible = false;
  return g;
}

// Gloved hand gripping a pistol-grip (right hand)
function rightGrip(g: THREE.Object3D, M: GunMats, cx: number, cy: number, cz: number, rake = -0.3) {
  const h = new THREE.Group();
  h.position.set(cx, cy, cz);
  h.rotation.x = rake;
  g.add(h);
  // back-of-hand / palm behind grip
  B(h, 0.044, 0.07, 0.03, M.glove, 0.004, 0.0, 0.027);
  B(h, 0.046, 0.02, 0.034, M.glovePad, 0.004, 0.035, 0.022);
  // four fingers wrapped across the front
  for (let i = 0; i < 3; i++) {
    const y = 0.022 - i * 0.026;
    limb(h, [0.02, y, 0.03], [0.022, y, -0.03], 0.0125, M.glove);
    limb(h, [0.022, y, -0.03], [-0.012, y, -0.042], 0.0115, M.glove);
  }
  // index finger along the receiver towards trigger
  limb(h, [0.018, 0.047, 0.02], [0.012, 0.05, -0.04], 0.0105, M.glove);
  limb(h, [0.012, 0.05, -0.04], [0.005, 0.034, -0.062], 0.0098, M.glove);
  // thumb on the left side
  limb(h, [-0.016, 0.03, 0.03], [-0.026, 0.045, -0.02], 0.0125, M.glove);
  limb(h, [-0.026, 0.045, -0.02], [-0.02, 0.06, -0.05], 0.011, M.glove);
  // wrist & sleeve
  limb(h, [0.006, -0.025, 0.04], [0.04, -0.12, 0.34], 0.036, M.glove);
  limb(h, [0.036, -0.1, 0.17], [0.13, -0.2, 0.6], 0.045, M.sleeve);
}

// Left hand cupping under a handguard (axis z)
function leftUnder(g: THREE.Object3D, M: GunMats, cx: number, cy: number, cz: number) {
  const h = new THREE.Group();
  h.position.set(cx, cy, cz);
  g.add(h);
  B(h, 0.052, 0.034, 0.09, M.glove, 0, -0.038, 0);
  B(h, 0.05, 0.012, 0.085, M.glovePad, 0, -0.056, 0);
  for (let i = 0; i < 4; i++) {
    const z = 0.036 - i * 0.024;
    limb(h, [0.02, -0.04, z], [0.036, -0.0, z], 0.0112, M.glove);
    limb(h, [0.036, -0.0, z], [0.012, 0.026, z], 0.0106, M.glove);
  }
  // thumb on far side
  limb(h, [-0.02, -0.03, 0.04], [-0.034, -0.002, 0.012], 0.0125, M.glove);
  limb(h, [-0.034, -0.002, 0.012], [-0.022, 0.02, -0.012], 0.011, M.glove);
  // wrist & sleeve going back & down-left
  limb(h, [-0.004, -0.045, 0.05], [-0.07, -0.1, 0.2], 0.036, M.glove);
  limb(h, [-0.06, -0.09, 0.15], [-0.24, -0.24, 0.62], 0.046, M.sleeve);
  return h;
}

// ---------------------------------------------------------------------------
// RIFLE
// ---------------------------------------------------------------------------
function buildRifle(M: GunMats): WeaponView {
  const g = new THREE.Group();
  // receivers
  B(g, 0.043, 0.072, 0.25, M.metal, 0, 0.012, -0.095);
  B(g, 0.039, 0.062, 0.205, M.metal, 0, -0.05, -0.085);
  B(g, 0.0435, 0.02, 0.06, M.dark, 0, -0.012, -0.03); // upper/lower seam
  // ejection port cover and brass deflector
  B(g, 0.002, 0.024, 0.06, M.dark, 0.0222, 0.018, -0.09);
  B(g, 0.006, 0.014, 0.012, M.dark, 0.024, 0.0, -0.04);
  // forward assist, charging handle
  B(g, 0.014, 0.022, 0.022, M.metal, 0.028, 0.002, -0.03);
  B(g, 0.022, 0.012, 0.045, M.dark, 0, 0.0535, 0.005);
  B(g, 0.03, 0.008, 0.012, M.dark, 0, 0.053, 0.03);
  // top picatinny rail with teeth
  B(g, 0.021, 0.006, 0.56, M.dark, 0, 0.0505, -0.25);
  for (let i = 0; i < 22; i++) B(g, 0.023, 0.007, 0.008, M.dark, 0, 0.0535, 0.018 - i * 0.025);
  // handguard (round) with vents and rails
  C(g, 0.027, 0.027, 0.3, M.dark, 0, 0, -0.38, "z", 14);
  C(g, 0.0295, 0.0295, 0.018, M.metal, 0, 0, -0.245, "z", 14);
  C(g, 0.0295, 0.0295, 0.018, M.metal, 0, 0, -0.5, "z", 14);
  for (let i = 0; i < 5; i++) {
    B(g, 0.004, 0.014, 0.03, M.rubber, 0.0272, 0.0, -0.3 - i * 0.048);
    B(g, 0.004, 0.014, 0.03, M.rubber, -0.0272, 0.0, -0.3 - i * 0.048);
  }
  B(g, 0.014, 0.008, 0.26, M.dark, 0, -0.0295, -0.38);
  for (let i = 0; i < 9; i++) B(g, 0.016, 0.006, 0.008, M.dark, 0, -0.0345, -0.28 - i * 0.027);
  // barrel, gas block, flash hider
  C(g, 0.0085, 0.0085, 0.26, M.dark, 0, 0, -0.62);
  B(g, 0.026, 0.034, 0.032, M.metal, 0, 0.003, -0.525);
  B(g, 0.018, 0.012, 0.02, M.metal, 0, 0.026, -0.525);
  C(g, 0.0135, 0.0135, 0.06, M.dark, 0, 0, -0.74);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    B(g, 0.004, 0.004, 0.04, M.rubber, Math.cos(a) * 0.0135, Math.sin(a) * 0.0135, -0.742);
  }
  // pistol grip + trigger guard
  B(g, 0.033, 0.098, 0.043, M.poly, 0, -0.123, -0.01, -0.32);
  for (let i = 0; i < 5; i++) B(g, 0.035, 0.004, 0.036, M.rubber, 0, -0.1 - i * 0.017, -0.012 + i * 0.005, -0.32);
  B(g, 0.01, 0.006, 0.066, M.metal, 0, -0.095, -0.08);
  B(g, 0.01, 0.026, 0.007, M.metal, 0, -0.083, -0.113);
  B(g, 0.007, 0.024, 0.008, M.dark, 0, -0.07, -0.075, 0.25);
  // buffer tube + stock
  C(g, 0.0145, 0.0145, 0.2, M.dark, 0, -0.004, 0.12);
  B(g, 0.038, 0.072, 0.15, M.poly, 0, -0.022, 0.23);
  B(g, 0.03, 0.016, 0.13, M.poly, 0, 0.023, 0.23);
  B(g, 0.04, 0.095, 0.02, M.rubber, 0, -0.026, 0.31);
  B(g, 0.01, 0.03, 0.02, M.dark, 0, -0.075, 0.22);
  // magazine (separate group for reload)
  const mag = new THREE.Group();
  const magBase = new THREE.Vector3(0, -0.145, -0.118);
  mag.position.copy(magBase);
  B(mag, 0.031, 0.085, 0.046, M.dark, 0, 0.0, 0, 0.0);
  B(mag, 0.031, 0.085, 0.046, M.dark, 0, -0.078, -0.01, 0.16);
  B(mag, 0.033, 0.012, 0.05, M.rubber, 0, -0.125, -0.02, 0.16);
  for (let i = 0; i < 3; i++) B(mag, 0.033, 0.004, 0.04, M.metal, 0, 0.0 - i * 0.028, 0.0);
  g.add(mag);
  // red dot sight
  B(g, 0.034, 0.008, 0.075, M.dark, 0, 0.0535, -0.08);
  B(g, 0.012, 0.004, 0.03, M.dark, 0, 0.0575, -0.08);
  C(g, 0.0205, 0.0205, 0.075, M.dark, 0, 0.0775, -0.08, "z", 20, true).material = new THREE.MeshStandardMaterial({ color: 0x0f1012, metalness: 0.8, roughness: 0.45, side: THREE.DoubleSide });
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.0205, 0.0035, 8, 24), M.metal);
  ring1.position.set(0, 0.0775, -0.04);
  g.add(ring1);
  const ring2 = ring1.clone();
  ring2.position.z = -0.118;
  g.add(ring2);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.0188, 20), M.glass);
  lens.position.set(0, 0.0775, -0.112);
  g.add(lens);
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0009, 10), M.dot);
  dot.position.set(0, 0.0775, -0.11);
  g.add(dot);
  B(g, 0.012, 0.012, 0.016, M.metal, 0.024, 0.0775, -0.08); // turret
  // hands
  rightGrip(g, M, 0, -0.123, -0.012);
  const lh = leftUnder(g, M, 0, -0.005, -0.37);
  // anchors
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, -0.78);
  g.add(muzzle);
  const eject = new THREE.Object3D();
  eject.position.set(0.03, 0.02, -0.09);
  g.add(eject);
  const flash = makeFlash(M);
  muzzle.add(flash);
  return { group: g, muzzle, eject, flash, mag, lhand: lh, magBase };
}

// ---------------------------------------------------------------------------
// PISTOL
// ---------------------------------------------------------------------------
function buildPistol(M: GunMats): WeaponView {
  const g = new THREE.Group();
  const slide = new THREE.Group();
  const slideBase = new THREE.Vector3();
  g.add(slide);
  B(slide, 0.03, 0.035, 0.2, M.metal, 0, 0.006, -0.1);
  B(slide, 0.0305, 0.012, 0.2, M.dark, 0, 0.018, -0.1); // top flat
  for (let i = 0; i < 6; i++) B(slide, 0.0315, 0.026, 0.0035, M.dark, 0, 0.004, -0.015 - i * 0.008); // rear serrations
  for (let i = 0; i < 3; i++) B(slide, 0.0315, 0.026, 0.0035, M.dark, 0, 0.004, -0.14 - i * 0.008); // front serrations
  B(slide, 0.002, 0.014, 0.04, M.rubber, 0.0155, 0.01, -0.085); // ejection port
  // rear sight (two posts with notch)
  B(slide, 0.009, 0.008, 0.009, M.dark, -0.0075, 0.027, -0.01);
  B(slide, 0.009, 0.008, 0.009, M.dark, 0.0075, 0.027, -0.01);
  B(slide, 0.026, 0.004, 0.009, M.dark, 0, 0.0235, -0.01);
  B(slide, 0.007, 0.01, 0.01, M.dark, 0, 0.0285, -0.192);
  B(slide, 0.0028, 0.0028, 0.001, M.white, 0, 0.029, -0.1975);
  B(slide, 0.0028, 0.0028, 0.001, M.white, -0.0075, 0.0285, -0.0045);
  B(slide, 0.0028, 0.0028, 0.001, M.white, 0.0075, 0.0285, -0.0045);
  // frame
  B(g, 0.027, 0.03, 0.17, M.poly, 0, -0.026, -0.09);
  B(g, 0.022, 0.012, 0.055, M.poly, 0, -0.045, -0.14); // dust cover / rail
  for (let i = 0; i < 3; i++) B(g, 0.0235, 0.004, 0.008, M.rubber, 0, -0.052, -0.125 - i * 0.015);
  C(g, 0.0065, 0.0065, 0.02, M.dark, 0, 0.005, -0.205);
  // grip
  B(g, 0.031, 0.105, 0.048, M.poly, 0, -0.088, -0.005, -0.2);
  for (let i = 0; i < 6; i++) B(g, 0.033, 0.004, 0.04, M.rubber, 0, -0.06 - i * 0.013, -0.005 + i * 0.0025, -0.2);
  B(g, 0.034, 0.01, 0.052, M.dark, 0, -0.145, 0.0, -0.2);
  // trigger guard + trigger
  B(g, 0.011, 0.006, 0.06, M.poly, 0, -0.052, -0.068);
  B(g, 0.011, 0.025, 0.007, M.poly, 0, -0.04, -0.098);
  B(g, 0.006, 0.02, 0.007, M.metal, 0, -0.037, -0.062, 0.3);
  B(g, 0.008, 0.01, 0.014, M.dark, -0.016, -0.015, -0.03); // slide stop
  B(g, 0.004, 0.008, 0.014, M.dark, -0.015, -0.03, -0.012); // mag release
  // hands
  rightGrip(g, M, 0, -0.082, -0.005, -0.2);
  // left hand wraps right hand from the front/left
  const lh = new THREE.Group();
  g.add(lh);
  B(lh, 0.025, 0.07, 0.055, M.glove, -0.042, -0.078, 0.005);
  for (let i = 0; i < 4; i++) {
    const y = -0.052 - i * 0.022;
    limb(lh, [-0.035, y, 0.0], [-0.03, y, -0.04], 0.0115, M.glove);
    limb(lh, [-0.03, y, -0.04], [0.0, y, -0.046], 0.0108, M.glove);
  }
  limb(lh, [-0.035, -0.045, 0.03], [-0.02, -0.04, -0.07], 0.0125, M.glove);
  limb(lh, [-0.045, -0.095, 0.03], [-0.11, -0.2, 0.32], 0.036, M.glove);
  limb(lh, [-0.08, -0.15, 0.2], [-0.23, -0.28, 0.6], 0.046, M.sleeve);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.005, -0.215);
  g.add(muzzle);
  const eject = new THREE.Object3D();
  eject.position.set(0.02, 0.012, -0.07);
  g.add(eject);
  const flash = makeFlash(M);
  flash.scale.setScalar(0.65);
  muzzle.add(flash);
  // magazine (shown on reload)
  const mag = new THREE.Group();
  const magBase = new THREE.Vector3(0, -0.15, 0.0);
  mag.position.copy(magBase);
  B(mag, 0.026, 0.005, 0.046, M.metal, 0, 0, 0, -0.2);
  g.add(mag);
  mag.visible = false;
  return { group: g, muzzle, eject, flash, slide, slideBase, mag: undefined, magBase, lhand: undefined };
}

// ---------------------------------------------------------------------------
// SHOTGUN
// ---------------------------------------------------------------------------
function buildShotgun(M: GunMats): WeaponView {
  const g = new THREE.Group();
  // receiver
  B(g, 0.046, 0.072, 0.24, M.dark, 0, 0.0, -0.1);
  B(g, 0.0465, 0.04, 0.05, M.metal, 0, 0.0, -0.01);
  B(g, 0.002, 0.026, 0.07, M.rubber, 0.0235, 0.012, -0.1); // ejection port
  B(g, 0.01, 0.004, 0.02, M.metal, 0.0238, 0.012, -0.14);
  // barrel & magazine tube
  C(g, 0.0125, 0.0125, 0.66, M.metal, 0, 0.018, -0.55);
  C(g, 0.0112, 0.0112, 0.5, M.metal, 0, -0.034, -0.46);
  C(g, 0.0145, 0.0145, 0.025, M.dark, 0, -0.034, -0.715);
  C(g, 0.0145, 0.0145, 0.02, M.dark, 0, 0.018, -0.875);
  B(g, 0.01, 0.006, 0.52, M.dark, 0, 0.033, -0.58);
  S(g, 0.004, M.brass, 0, 0.0385, -0.86);
  for (let i = 0; i < 10; i++) B(g, 0.012, 0.0035, 0.004, M.rubber, 0, 0.0365, -0.35 - i * 0.04);
  // pump
  const pump = new THREE.Group();
  const pumpBase = new THREE.Vector3(0, -0.032, -0.4);
  pump.position.copy(pumpBase);
  const pm = C(pump, 0.027, 0.027, 0.19, M.wood, 0, 0, 0, "z", 14);
  pm.scale.y = 0.92;
  for (let i = 0; i < 9; i++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.0272, 0.0013, 5, 16), M.rubber);
    r.position.z = -0.08 + i * 0.02;
    r.scale.y = 0.92;
    pump.add(r);
  }
  g.add(pump);
  // trigger guard & trigger
  B(g, 0.012, 0.006, 0.08, M.dark, 0, -0.055, -0.045);
  B(g, 0.012, 0.03, 0.007, M.dark, 0, -0.04, -0.09);
  B(g, 0.007, 0.022, 0.008, M.metal, 0, -0.045, -0.04, 0.2);
  // stock (wood)
  B(g, 0.046, 0.085, 0.3, M.wood, 0, -0.02, 0.17, 0.12);
  B(g, 0.042, 0.09, 0.05, M.wood, 0, -0.085, 0.035, -0.3);
  B(g, 0.048, 0.125, 0.022, M.rubber, 0, -0.045, 0.33, 0.12);
  // shell carrier on side
  for (let i = 0; i < 4; i++) {
    C(g, 0.0095, 0.0095, 0.055, M.red, 0.026, -0.01 + (i % 2) * 0.02, 0.1 + i * 0.0, "x", 8).position.z = 0.07 + i * 0.022;
  }
  // hands
  rightGrip(g, M, 0, -0.092, 0.033, -0.3);
  const lh = leftUnder(g, M, 0, 0, 0);
  pump.add(lh);
  lh.position.set(0, -0.001, 0);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.018, -0.89);
  g.add(muzzle);
  const eject = new THREE.Object3D();
  eject.position.set(0.03, 0.015, -0.08);
  g.add(eject);
  const flash = makeFlash(M);
  flash.scale.setScalar(1.5);
  muzzle.add(flash);
  return { group: g, muzzle, eject, flash, pump, pumpBase, lhand: undefined };
}

// ---------------------------------------------------------------------------
// SNIPER
// ---------------------------------------------------------------------------
function buildSniper(M: GunMats): WeaponView {
  const g = new THREE.Group();
  const scopeParts: THREE.Object3D[] = [];
  // receiver
  B(g, 0.042, 0.066, 0.3, M.metal, 0, 0.006, -0.12);
  B(g, 0.038, 0.058, 0.22, M.metal, 0, -0.05, -0.09);
  B(g, 0.0022, 0.022, 0.07, M.dark, 0.0211, 0.012, -0.1);
  // long rail
  B(g, 0.022, 0.007, 0.34, M.dark, 0, 0.0425, -0.14);
  for (let i = 0; i < 14; i++) B(g, 0.024, 0.007, 0.008, M.dark, 0, 0.0455, 0.02 - i * 0.025);
  // handguard
  B(g, 0.05, 0.052, 0.34, M.dark, 0, 0.0, -0.46);
  for (let i = 0; i < 6; i++) B(g, 0.004, 0.016, 0.035, M.rubber, 0.0252, 0.0, -0.34 - i * 0.05);
  B(g, 0.014, 0.008, 0.3, M.dark, 0, -0.03, -0.46);
  // barrel (fluted look: thicker rear)
  C(g, 0.0145, 0.0115, 0.4, M.metal, 0, 0, -0.78);
  C(g, 0.0125, 0.0125, 0.05, M.dark, 0, 0, -1.02);
  for (let i = 0; i < 3; i++) B(g, 0.032, 0.006, 0.01, M.rubber, 0, 0, -1.0 - i * 0.015);
  // scope (open-ended main tube so ADS sees through)
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0x151618, metalness: 0.85, roughness: 0.35, side: THREE.DoubleSide });
  const tube = C(g, 0.0175, 0.0175, 0.3, tubeMat, 0, 0.078, -0.12, "z", 22, true);
  const obj = C(g, 0.0175, 0.034, 0.085, tubeMat, 0, 0.078, -0.3, "z", 22, true);
  const oc = C(g, 0.03, 0.0175, 0.065, tubeMat, 0, 0.078, 0.065, "z", 22, true);
  scopeParts.push(tube, obj, oc);
  const rg = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.003, 8, 26), M.metal);
  rg.position.set(0, 0.078, -0.343);
  g.add(rg);
  const rg2 = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.003, 8, 26), M.metal);
  rg2.position.set(0, 0.078, 0.098);
  g.add(rg2);
  const objLens = new THREE.Mesh(new THREE.CircleGeometry(0.032, 22), M.glass);
  objLens.position.set(0, 0.078, -0.338);
  g.add(objLens);
  for (const z of [-0.04, -0.2]) {
    C(g, 0.026, 0.026, 0.02, M.metal, 0, 0.078, z, "z", 20, true).material = tubeMat;
    B(g, 0.03, 0.026, 0.03, M.dark, 0, 0.0545, z);
  }
  C(g, 0.012, 0.012, 0.03, M.metal, 0, 0.102, -0.12, "y", 14);
  C(g, 0.012, 0.012, 0.03, M.metal, 0.025, 0.078, -0.12, "x", 14);
  C(g, 0.0125, 0.0125, 0.012, M.dark, 0, 0.12, -0.12, "y", 14);
  // bolt
  const bolt = new THREE.Group();
  const boltBase = new THREE.Vector3(0, 0, 0);
  g.add(bolt);
  C(bolt, 0.011, 0.011, 0.07, M.metal, 0, 0.005, 0.07);
  C(bolt, 0.006, 0.006, 0.07, M.metal, 0.04, 0.0, 0.05, "x", 8);
  S(bolt, 0.0145, M.dark, 0.08, 0.0, 0.05);
  // magazine
  B(g, 0.031, 0.075, 0.07, M.dark, 0, -0.1, -0.12);
  B(g, 0.033, 0.01, 0.074, M.metal, 0, -0.14, -0.12);
  // trigger area
  B(g, 0.01, 0.006, 0.07, M.dark, 0, -0.09, -0.01);
  B(g, 0.01, 0.026, 0.008, M.dark, 0, -0.076, -0.045);
  B(g, 0.006, 0.022, 0.008, M.metal, 0, -0.07, -0.0, 0.25);
  // stock (polymer)
  B(g, 0.044, 0.095, 0.34, M.tan, 0, -0.025, 0.27, 0.05);
  B(g, 0.036, 0.04, 0.17, M.tan, 0, 0.03, 0.29, 0.05);
  B(g, 0.048, 0.125, 0.025, M.rubber, 0, -0.035, 0.45, 0.05);
  B(g, 0.038, 0.1, 0.05, M.tan, 0, -0.095, 0.045, -0.3);
  // bipod (folded)
  for (const sx of [-1, 1]) {
    C(g, 0.004, 0.004, 0.19, M.metal, sx * 0.022, -0.04, -0.52);
    B(g, 0.01, 0.015, 0.03, M.dark, sx * 0.022, -0.035, -0.61);
  }
  B(g, 0.06, 0.012, 0.03, M.dark, 0, -0.03, -0.42);
  // hands
  rightGrip(g, M, 0, -0.095, 0.045, -0.3);
  const lh = leftUnder(g, M, 0, -0.003, -0.45);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, -1.06);
  g.add(muzzle);
  const eject = new THREE.Object3D();
  eject.position.set(0.03, 0.02, -0.1);
  g.add(eject);
  const flash = makeFlash(M);
  flash.scale.setScalar(1.3);
  muzzle.add(flash);
  return { group: g, muzzle, eject, flash, bolt, boltBase, lhand: lh, scopeParts };
}

export function buildWeaponView(id: WeaponId, T: TextureSet): WeaponView {
  const M = gunMats(T);
  switch (id) {
    case "rifle":
      return buildRifle(M);
    case "pistol":
      return buildPistol(M);
    case "shotgun":
      return buildShotgun(M);
    default:
      return buildSniper(M);
  }
}

// ---------------------------------------------------------------------------
// SOLDIERS
// ---------------------------------------------------------------------------
export type EnemyType = "grunt" | "heavy" | "runner";

export interface SoldierRig {
  root: THREE.Group;
  body: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  hipL: THREE.Group;
  hipR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  shL: THREE.Group;
  shR: THREE.Group;
  elL: THREE.Group;
  elR: THREE.Group;
  muzzle: THREE.Object3D;
  scale: number;
}

interface SoldierMats {
  fabric: THREE.MeshStandardMaterial;
  vest: THREE.MeshStandardMaterial;
  plate: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  helmet: THREE.MeshStandardMaterial;
  boot: THREE.MeshStandardMaterial;
  glove: THREE.MeshStandardMaterial;
  gun: THREE.MeshStandardMaterial;
  gear: THREE.MeshStandardMaterial;
  lens: THREE.MeshStandardMaterial;
  cloth: THREE.MeshStandardMaterial;
}
const sm = new Map<EnemyType, SoldierMats>();

function soldierMats(type: EnemyType, T: TextureSet): SoldierMats {
  let m = sm.get(type);
  if (m) return m;
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.05, ...o });
  if (type === "grunt") {
    m = {
      fabric: std({ map: T.camoGrunt }),
      vest: std({ color: 0x2f3426, roughness: 0.9 }),
      plate: std({ color: 0x1b1d19, roughness: 0.6, metalness: 0.3 }),
      skin: std({ color: 0xc19170, roughness: 0.65 }),
      helmet: std({ color: 0x41492f, roughness: 0.7, metalness: 0.15 }),
      boot: std({ color: 0x1d1a17, roughness: 0.8 }),
      glove: std({ color: 0x151515, roughness: 0.8 }),
      gun: std({ color: 0x18191b, metalness: 0.8, roughness: 0.45 }),
      gear: std({ color: 0x4d4a38, roughness: 0.9 }),
      lens: std({ color: 0x0a1510, metalness: 0.9, roughness: 0.1, emissive: 0x1a6030, emissiveIntensity: 0.6 }),
      cloth: std({ color: 0x1a1a1a, roughness: 1 }),
    };
  } else if (type === "heavy") {
    m = {
      fabric: std({ map: T.camoHeavy }),
      vest: std({ color: 0x1b1c1f, roughness: 0.8 }),
      plate: std({ color: 0x2c2f33, roughness: 0.5, metalness: 0.5 }),
      skin: std({ color: 0x111111, roughness: 0.9 }),
      helmet: std({ color: 0x25272b, roughness: 0.45, metalness: 0.5 }),
      boot: std({ color: 0x121212, roughness: 0.8 }),
      glove: std({ color: 0x0e0e0e, roughness: 0.8 }),
      gun: std({ color: 0x111214, metalness: 0.85, roughness: 0.45 }),
      gear: std({ color: 0x2a2c2e, roughness: 0.9 }),
      lens: std({ color: 0x300a05, metalness: 0.9, roughness: 0.1, emissive: 0xff3a10, emissiveIntensity: 1.4 }),
      cloth: std({ color: 0x0f0f10, roughness: 1 }),
    };
  } else {
    m = {
      fabric: std({ map: T.camoRunner }),
      vest: std({ color: 0x6a5d43, roughness: 0.95 }),
      plate: std({ color: 0x3a342a, roughness: 0.8 }),
      skin: std({ color: 0x9c6c4b, roughness: 0.65 }),
      helmet: std({ color: 0x2c2a26, roughness: 0.9 }),
      boot: std({ color: 0x3b2d20, roughness: 0.85 }),
      glove: std({ color: 0x3b2d20, roughness: 0.85 }),
      gun: std({ color: 0x1e1f21, metalness: 0.8, roughness: 0.45 }),
      gear: std({ color: 0x5a4a30, roughness: 0.95 }),
      lens: std({ color: 0x050505, metalness: 0.9, roughness: 0.05 }),
      cloth: std({ color: 0x8d1f1a, roughness: 1 }),
    };
  }
  sm.set(type, m);
  return m;
}

const gcache = new Map<string, THREE.BufferGeometry>();
function capGeo(r: number, l: number) {
  const k = `c${r}|${l}`;
  let g = gcache.get(k);
  if (!g) {
    g = new THREE.CapsuleGeometry(r, l, 4, 10);
    gcache.set(k, g);
  }
  return g;
}
function boxG(w: number, h: number, d: number) {
  const k = `b${w}|${h}|${d}`;
  let g = gcache.get(k);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    gcache.set(k, g);
  }
  return g;
}

function mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  parent.add(m);
  return m;
}
const mb = (p: THREE.Object3D, w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0, shadow = true) => mesh(p, boxG(w, h, d), mat, x, y, z, shadow);

export function buildSoldier(type: EnemyType, T: TextureSet): SoldierRig {
  const M = soldierMats(type, T);
  const heavy = type === "heavy";
  const runner = type === "runner";
  const scale = heavy ? 1.12 : runner ? 0.97 : 1;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  body.scale.setScalar(scale);

  const hips = new THREE.Group();
  hips.position.y = 0.95;
  body.add(hips);
  // pelvis + belt
  mb(hips, 0.34, 0.17, 0.2, M.fabric, 0, 0.0, 0);
  mb(hips, 0.36, 0.045, 0.22, M.gear, 0, 0.09, 0);
  mb(hips, 0.05, 0.04, 0.02, M.plate, 0, 0.09, -0.115);
  mb(hips, 0.07, 0.1, 0.05, M.gear, 0.19, -0.01, 0.0); // holster / pouch
  mb(hips, 0.07, 0.08, 0.05, M.gear, -0.19, 0.0, 0.03);

  // legs
  const legs: THREE.Group[][] = [];
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.1, 0, 0);
    hips.add(hip);
    mesh(hip, capGeo(heavy ? 0.092 : 0.082, 0.3), M.fabric, 0, -0.21, 0);
    if (heavy) mb(hip, 0.14, 0.2, 0.05, M.plate, 0, -0.18, -0.085);
    const knee = new THREE.Group();
    knee.position.y = -0.43;
    hip.add(knee);
    mesh(knee, capGeo(0.065, 0.3), M.fabric, 0, -0.21, 0);
    mb(knee, 0.11, 0.09, 0.05, M.plate, 0, 0.0, -0.065);
    // boot
    mb(knee, 0.105, 0.2, 0.125, M.boot, 0, -0.4, 0.0);
    mb(knee, 0.1, 0.07, 0.17, M.boot, 0, -0.455, -0.055);
    mb(knee, 0.098, 0.02, 0.18, M.cloth, 0, -0.495, -0.05);
    legs.push([hip, knee]);
  }

  // torso
  const torso = new THREE.Group();
  torso.position.y = 0.1;
  hips.add(torso);
  const chestW = heavy ? 0.42 : 0.37;
  mb(torso, chestW, 0.5, 0.21, M.fabric, 0, 0.27, 0);
  // plate carrier vest
  if (!runner) {
    mb(torso, chestW + 0.03, 0.4, 0.25, M.vest, 0, 0.32, 0);
    mb(torso, chestW - 0.1, 0.3, 0.035, M.plate, 0, 0.34, -0.135); // front plate
    mb(torso, chestW - 0.1, 0.3, 0.035, M.plate, 0, 0.34, 0.135); // back plate
    for (let i = 0; i < 3; i++) mb(torso, 0.075, 0.1, 0.05, M.gear, -0.1 + i * 0.1, 0.12, -0.14); // mag pouches
    mb(torso, 0.1, 0.07, 0.04, M.gear, 0.12, 0.28, -0.15);
    mb(torso, 0.04, 0.05, 0.03, M.plate, -0.12, 0.45, -0.14);
    // shoulder straps
    mb(torso, 0.08, 0.04, 0.26, M.vest, 0.12, 0.5, 0);
    mb(torso, 0.08, 0.04, 0.26, M.vest, -0.12, 0.5, 0);
  } else {
    mb(torso, 0.38, 0.14, 0.24, M.vest, 0, 0.18, 0);
    mb(torso, 0.04, 0.5, 0.23, M.cloth, 0.09, 0.27, 0.0);
    mb(torso, 0.1, 0.12, 0.06, M.gear, 0.0, 0.12, -0.13);
  }
  // backpack / radio
  if (heavy) {
    mb(torso, 0.32, 0.4, 0.16, M.gear, 0, 0.3, 0.2);
    mb(torso, 0.03, 0.3, 0.03, M.plate, 0.12, 0.62, 0.22);
  } else if (!runner) {
    mb(torso, 0.26, 0.26, 0.1, M.gear, 0, 0.32, 0.18);
    mb(torso, 0.015, 0.25, 0.015, M.plate, 0.08, 0.57, 0.2);
  } else {
    mb(torso, 0.28, 0.3, 0.12, M.gear, 0, 0.3, 0.17);
  }
  // neck
  mesh(torso, capGeo(0.05, 0.04), M.skin, 0, 0.57, 0, false);
  // head
  const head = new THREE.Group();
  head.position.y = 0.67;
  torso.add(head);
  const headMesh = mesh(head, new THREE.SphereGeometry(0.098, 16, 12), M.skin, 0, 0, 0);
  headMesh.scale.set(0.92, 1.08, 1.0);
  if (type === "grunt") {
    // helmet with net, strap and NVG mount
    const hel = mesh(head, new THREE.SphereGeometry(0.128, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), M.helmet, 0, 0.02, 0.004);
    hel.scale.set(1.0, 0.95, 1.12);
    mb(head, 0.26, 0.015, 0.1, M.helmet, 0, 0.0, -0.11);
    mb(head, 0.04, 0.04, 0.03, M.plate, 0, 0.06, -0.135);
    mb(head, 0.09, 0.03, 0.05, M.glove, 0, -0.04, -0.07); // goggles
    mb(head, 0.1, 0.05, 0.015, M.lens, 0, -0.01, -0.093);
    mb(head, 0.008, 0.07, 0.008, M.glove, 0.085, -0.06, -0.02);
    mb(head, 0.008, 0.07, 0.008, M.glove, -0.085, -0.06, -0.02);
    mb(head, 0.19, 0.05, 0.14, M.cloth, 0, -0.075, -0.01); // face mask lower
  } else if (heavy) {
    const hel = mesh(head, new THREE.SphereGeometry(0.14, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.72), M.helmet, 0, 0.0, 0.01);
    hel.scale.set(1.02, 1.0, 1.1);
    mb(head, 0.2, 0.09, 0.05, M.lens, 0, -0.005, -0.12); // glowing visor
    mb(head, 0.22, 0.012, 0.06, M.plate, 0, 0.05, -0.115);
    mb(head, 0.17, 0.09, 0.1, M.plate, 0, -0.085, -0.075); // jaw guard
    mb(head, 0.025, 0.08, 0.14, M.plate, 0, 0.1, 0.0); // crest
    mb(head, 0.28, 0.14, 0.03, M.helmet, 0, -0.03, 0.14); // neck guard
  } else {
    // bandana/hood & sunglasses
    const cap = mesh(head, new THREE.SphereGeometry(0.108, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), M.cloth, 0, 0.02, 0.0);
    cap.scale.set(1.0, 1.0, 1.1);
    mb(head, 0.15, 0.022, 0.08, M.cloth, 0, 0.0, -0.1);
    mb(head, 0.14, 0.03, 0.02, M.lens, 0, -0.005, -0.098);
    mb(head, 0.17, 0.07, 0.12, M.cloth, 0, -0.065, -0.03);
  }
  // arms
  const arms: THREE.Group[][] = [];
  for (const side of [-1, 1]) {
    const sh = new THREE.Group();
    sh.position.set(side * (chestW / 2 + 0.045), 0.48, 0);
    torso.add(sh);
    mesh(sh, capGeo(heavy ? 0.062 : 0.052, 0.2), M.fabric, 0, -0.16, 0);
    if (!runner) mb(sh, 0.1, 0.09, 0.14, heavy ? M.plate : M.vest, 0, 0.0, 0); // shoulder pad
    const el = new THREE.Group();
    el.position.y = -0.31;
    sh.add(el);
    mesh(el, capGeo(0.047, 0.2), M.fabric, 0, -0.14, 0);
    mb(el, 0.07, 0.1, 0.08, M.glove, 0, -0.3, 0); // hand
    mb(el, 0.06, 0.04, 0.05, M.plate, 0, -0.03, -0.05); // elbow pad
    arms.push([sh, el]);
  }
  // rifle
  const gun = new THREE.Group();
  gun.position.set(0.04, 0.34, -0.2);
  torso.add(gun);
  const gm = M.gun;
  if (heavy) {
    mb(gun, 0.07, 0.12, 0.5, gm, 0, 0, -0.1);
    mesh(gun, new THREE.CylinderGeometry(0.018, 0.018, 0.5, 8).rotateX(Math.PI / 2), gm, 0, 0.02, -0.55);
    mb(gun, 0.05, 0.16, 0.14, M.gear, 0, -0.14, -0.05); // ammo drum
    mb(gun, 0.05, 0.1, 0.2, gm, 0, -0.01, 0.35);
  } else {
    mb(gun, 0.05, 0.085, 0.38, gm, 0, 0, -0.05);
    mesh(gun, new THREE.CylinderGeometry(0.014, 0.014, 0.34, 8).rotateX(Math.PI / 2), gm, 0, 0.0, -0.4);
    mb(gun, 0.04, 0.045, 0.22, gm, 0, 0, -0.3);
    mb(gun, 0.03, 0.13, 0.045, gm, 0, -0.1, -0.08);
    mb(gun, 0.03, 0.09, 0.04, gm, 0, -0.07, 0.04);
    mb(gun, 0.04, 0.07, 0.18, M.gear, 0, -0.005, 0.25);
    mb(gun, 0.025, 0.03, 0.06, M.plate, 0, 0.06, -0.05);
  }
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.02, heavy ? -0.82 : -0.58);
  gun.add(muzzle);

  // default aiming pose
  const [shL, elL] = arms[0];
  const [shR, elR] = arms[1];
  shR.rotation.set(1.05, 0, -0.1);
  elR.rotation.set(0.95, 0, 0);
  shL.rotation.set(1.25, 0, 0.35);
  elL.rotation.set(0.35, 0, 0);

  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).receiveShadow = false;
  });

  return {
    root,
    body,
    hips,
    torso,
    head,
    hipL: legs[0][0],
    kneeL: legs[0][1],
    hipR: legs[1][0],
    kneeR: legs[1][1],
    shL,
    shR,
    elL,
    elR,
    muzzle,
    scale,
  };
}
