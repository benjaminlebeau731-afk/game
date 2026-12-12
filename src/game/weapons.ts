import * as THREE from "three";
import { cloneModel, prepGun, type ModelName } from "./assets";
import type { Textures } from "./textures";
import type { GunSound } from "./audio";

export interface WeaponDef {
  id: "rifle" | "smg" | "pistol" | "shotgun" | "sniper";
  name: string;
  caliber: string;
  model: ModelName;
  auto: boolean;
  interval: number;
  damage: number;
  pellets: number;
  hipSpread: number; // degrees
  adsSpread: number;
  recoil: number; // deg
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
  falloff: number;
  speedMul: number;
  scope?: boolean;
  sound: GunSound;
  shellPerReload?: boolean;
  anchor: [number, number, number]; // model-space anchor
  muzzle: [number, number, number];
  eject: [number, number, number];
  gripR: [number, number, number];
  gripL: [number, number, number];
  handRotX: number;
  cost: number;
  pen: number; // wall-penetration (unused flair) / pellet spread rating
}

export const WEAPONS: WeaponDef[] = [
  {
    id: "rifle",
    name: "M4A1 CARBINE",
    caliber: "5.56x45mm",
    model: "rifle",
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
    hipPos: [0.17, -0.1125, -0.46],
    adsPos: [0, 0, -0.3],
    headMult: 2.3,
    falloff: 60,
    speedMul: 1,
    sound: "rifle",
    anchor: [0, 0.304, -0.01],
    muzzle: [0, 0.2, 0.47],
    eject: [-0.02, 0.23, 0],
    gripR: [0, 0.115, -0.075],
    gripL: [0, 0.2, 0.26],
    handRotX: -0.3,
    cost: 0,
    pen: 1,
  },
  {
    id: "smg",
    name: "MP7 SMG",
    caliber: "4.6x30mm",
    model: "smg",
    auto: true,
    interval: 0.055,
    damage: 17,
    pellets: 1,
    hipSpread: 2.9,
    adsSpread: 0.45,
    recoil: 0.34,
    recoilH: 0.28,
    mag: 40,
    reserve: 160,
    maxReserve: 320,
    reload: 1.8,
    adsFov: 56,
    adsTime: 0.11,
    hipPos: [0.17, -0.1, -0.44],
    adsPos: [0, 0, -0.28],
    headMult: 2,
    falloff: 40,
    speedMul: 1.08,
    sound: "smg",
    anchor: [0, 0.225, -0.02],
    muzzle: [0, 0.14, 0.37],
    eject: [-0.02, 0.17, 0.02],
    gripR: [0, 0.075, -0.07],
    gripL: [0, 0.15, 0.2],
    handRotX: -0.3,
    cost: 0,
    pen: 1,
  },
  {
    id: "pistol",
    name: "M9 PISTOL",
    caliber: "9x19mm",
    model: "pistol",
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
    hipPos: [0.14, -0.085, -0.42],
    adsPos: [0, 0, -0.27],
    headMult: 2.5,
    falloff: 35,
    speedMul: 1.05,
    sound: "pistol",
    anchor: [0, 0.145, -0.08],
    muzzle: [0, 0.125, 0.098],
    eject: [-0.014, 0.125, 0],
    gripR: [0, 0.056, -0.065],
    gripL: [0, 0.0, -0.06],
    handRotX: -0.2,
    cost: 0,
    pen: 1,
  },
  {
    id: "shotgun",
    name: "M870 SHOTGUN",
    caliber: "12 gauge",
    model: "shotgun",
    auto: false,
    interval: 0.85,
    damage: 13,
    pellets: 9,
    hipSpread: 4.2,
    adsSpread: 3,
    recoil: 5,
    recoilH: 0.9,
    mag: 6,
    reserve: 36,
    maxReserve: 60,
    reload: 0.5,
    adsFov: 60,
    adsTime: 0.17,
    hipPos: [0.15, 0.008, -0.5],
    adsPos: [0, 0, -0.3],
    headMult: 1.6,
    falloff: 12,
    speedMul: 0.95,
    sound: "shotgun",
    shellPerReload: true,
    anchor: [0, 0.208, 0.12],
    muzzle: [0, 0.14, 0.52],
    eject: [-0.02, 0.13, -0.03],
    gripR: [0, 0.06, -0.12],
    gripL: [0, 0.09, 0.2],
    handRotX: -0.3,
    cost: 0,
    pen: 1,
  },
  {
    id: "sniper",
    name: "SR-25 DMR",
    caliber: "7.62x51mm",
    model: "sniper",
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
    hipPos: [0.17, -0.1215, -0.3],
    adsPos: [0, 0, -0.1],
    headMult: 3,
    falloff: 400,
    speedMul: 0.85,
    scope: true,
    sound: "sniper",
    anchor: [0, 0.248, -0.2],
    muzzle: [0, 0.19, 0.69],
    eject: [-0.02, 0.18, -0.05],
    gripR: [0, 0.05, -0.175],
    gripL: [0, 0.12, 0.17],
    handRotX: -0.3,
    cost: 0,
    pen: 1,
  },
];

export interface View {
  group: THREE.Group;
  inner: THREE.Object3D;
  muzzle: THREE.Object3D;
  eject: THREE.Object3D;
  flash: THREE.Group;
  mag?: THREE.Object3D;
  magBase?: THREE.Vector3;
  mover?: THREE.Object3D; // slide / pump / bolt
  moverBase?: THREE.Vector3;
  moverKind?: "slide" | "pump" | "bolt";
  lhand: THREE.Group;
  lhandBase: THREE.Vector3;
  rhand: THREE.Group;
  scopeParts: THREE.Object3D[];
}

export interface HandMats {
  glove: THREE.Material;
  pad: THREE.Material;
  sleeve: THREE.Material;
  flash: THREE.Material;
  core: THREE.Material;
}

export function makeHandMats(T: Textures): HandMats {
  return {
    glove: new THREE.MeshStandardMaterial({ color: 0x25252a, roughness: 0.74, metalness: 0.05, envMapIntensity: 0.8 }),
    pad: new THREE.MeshStandardMaterial({ color: 0x0f0f12, roughness: 0.6, metalness: 0.1 }),
    sleeve: new THREE.MeshStandardMaterial({ color: 0x4a5233, roughness: 1 }),
    flash: new THREE.MeshBasicMaterial({ map: T.flash, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    core: new THREE.MeshBasicMaterial({ map: T.soft, color: 0xffe6b0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
  };
}

function boxm(g: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  g.add(mesh);
}

function limb(g: THREE.Object3D, a: number[], b: number[], r: number, m: THREE.Material) {
  const va = new THREE.Vector3(...a),
    vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, len - r * 2), 4, 10), m);
  mesh.position.copy(va).add(vb).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  g.add(mesh);
}

function rightHand(mt: HandMats, rotX: number) {
  const j = new THREE.Group();
  j.rotation.x = rotX;
  boxm(j, 0.044, 0.07, 0.03, mt.glove, 0.004, 0, 0.027);
  boxm(j, 0.046, 0.02, 0.034, mt.pad, 0.004, 0.035, 0.022);
  for (let e = 0; e < 3; e++) {
    const s = 0.022 - e * 0.026;
    limb(j, [0.02, s, 0.03], [0.022, s, -0.03], 0.0125, mt.glove);
    limb(j, [0.022, s, -0.03], [-0.012, s, -0.042], 0.0115, mt.glove);
  }
  limb(j, [0.018, 0.047, 0.02], [0.012, 0.05, -0.04], 0.0105, mt.glove);
  limb(j, [0.012, 0.05, -0.04], [0.005, 0.034, -0.062], 0.0098, mt.glove);
  limb(j, [-0.016, 0.03, 0.03], [-0.026, 0.045, -0.02], 0.0125, mt.glove);
  limb(j, [-0.026, 0.045, -0.02], [-0.02, 0.06, -0.05], 0.011, mt.glove);
  limb(j, [0.006, -0.025, 0.04], [0.04, -0.12, 0.34], 0.036, mt.glove);
  limb(j, [0.036, -0.1, 0.17], [0.13, -0.2, 0.6], 0.045, mt.sleeve);
  return j;
}

function leftHand(mt: HandMats) {
  const v = new THREE.Group();
  boxm(v, 0.052, 0.034, 0.09, mt.glove, 0, -0.038, 0);
  boxm(v, 0.05, 0.012, 0.085, mt.pad, 0, -0.056, 0);
  for (let j = 0; j < 4; j++) {
    const e = 0.036 - j * 0.024;
    limb(v, [0.02, -0.04, e], [0.036, 0, e], 0.0112, mt.glove);
    limb(v, [0.036, 0, e], [0.012, 0.026, e], 0.0106, mt.glove);
  }
  limb(v, [-0.02, -0.03, 0.04], [-0.034, -0.002, 0.012], 0.0125, mt.glove);
  limb(v, [-0.034, -0.002, 0.012], [-0.022, 0.02, -0.012], 0.011, mt.glove);
  limb(v, [-0.004, -0.045, 0.05], [-0.07, -0.1, 0.2], 0.036, mt.glove);
  limb(v, [-0.06, -0.09, 0.15], [-0.24, -0.24, 0.62], 0.046, mt.sleeve);
  return v;
}

function flashGroup(mt: HandMats, scale: number) {
  const g = new THREE.Group();
  const p = new THREE.PlaneGeometry(0.22, 0.22);
  g.add(new THREE.Mesh(p, mt.flash));
  const q = new THREE.PlaneGeometry(0.34, 0.1);
  const a = new THREE.Mesh(q, mt.flash);
  a.rotation.y = Math.PI / 2;
  a.position.z = -0.12;
  g.add(a);
  const b = new THREE.Mesh(q, mt.flash);
  b.rotation.set(Math.PI / 2, Math.PI / 2, 0);
  b.position.z = -0.12;
  g.add(b);
  // hot core + soft bloom halo + forward streak: reads as a real multi-layer muzzle blast
  const core = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.13), mt.core);
  core.position.z = 0.01;
  g.add(core);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), mt.core);
  halo.position.z = -0.01;
  g.add(halo);
  const streak = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.5), mt.flash);
  streak.rotation.set(Math.PI / 2, 0, 0);
  streak.position.z = -0.25;
  g.add(streak);
  g.scale.setScalar(scale);
  g.visible = false;
  return g;
}

export function buildView(def: WeaponDef, mt: HandMats): View {
  const A = def.anchor;
  const P = (x: number, y: number, z: number) => new THREE.Vector3(A[0] - x, y - A[1], A[2] - z);
  const group = new THREE.Group();
  const inner = cloneModel(def.model);
  prepGun(inner);
  inner.rotation.y = Math.PI;
  const o = P(0, 0, 0);
  inner.position.set(o.x, o.y, o.z);
  group.add(inner);

  const view: View = {
    group,
    inner,
    muzzle: new THREE.Object3D(),
    eject: new THREE.Object3D(),
    flash: flashGroup(mt, def.id === "pistol" ? 0.65 : def.id === "smg" ? 0.8 : 1.2),
    lhand: new THREE.Group(),
    lhandBase: new THREE.Vector3(),
    rhand: new THREE.Group(),
    scopeParts: [],
  };

  // movable parts
  const find = (n: string) => inner.getObjectByName(n) ?? undefined;
  const mag = find("Magazine");
  if (mag) {
    view.mag = mag;
    view.magBase = mag.position.clone();
  }
  const mv = def.id === "pistol" ? find("Slide") : def.id === "shotgun" ? find("Pump") : def.id === "sniper" ? find("Bolt") : find("Charging_Handle");
  if (mv) {
    view.mover = mv;
    view.moverBase = mv.position.clone();
    view.moverKind = def.id === "pistol" ? "slide" : def.id === "shotgun" ? "pump" : "bolt";
  }
  if (def.id === "sniper") {
    const sc = find("Scope");
    if (sc) view.scopeParts.push(sc);
  }

  // right hand at grip
  const gr = P(...def.gripR);
  view.rhand = rightHand(mt, def.handRotX);
  view.rhand.position.copy(gr);
  group.add(view.rhand);

  // left hand
  const gl = P(...def.gripL);
  let lh: THREE.Group;
  if (def.id === "pistol") {
    lh = leftHand(mt);
    lh.rotation.set(0, 0.3, 0.5);
    gl.set(gr.x - 0.03, gr.y - 0.05, gr.z + 0.01);
  } else lh = leftHand(mt);
  lh.position.copy(gl);
  view.lhand = lh;
  view.lhandBase = gl.clone();
  group.add(lh);

  view.muzzle.position.copy(P(...def.muzzle));
  view.eject.position.copy(P(...def.eject));
  group.add(view.muzzle, view.eject);
  view.muzzle.add(view.flash);
  return view;
}

export function buildGrenadeView(mt: HandMats): THREE.Group {
  const g = new THREE.Group();
  const m = cloneModel("grenade");
  prepGun(m);
  m.scale.setScalar(1.1);
  g.add(m);
  const hand = leftHand(mt);
  hand.position.set(0.0, -0.045, 0.0);
  hand.rotation.set(0.3, 0, 0);
  g.add(hand);
  return g;
}
