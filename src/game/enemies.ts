import * as THREE from "three";
import { cloneModel, gltf, prepGun, type ModelName } from "./assets";

export type EnemyType = "grunt" | "runner" | "heavy" | "boss";

export interface EnemyDef {
  name: string;
  hp: number;
  speed: number;
  dmg: number;
  interval: number;
  burst: [number, number];
  cool: [number, number];
  acc: number;
  range: number;
  engageMax: number;
  prefMin: number;
  prefMax: number;
  reaction: number;
  score: number;
  sight: number;
  radius: number;
}

export const ENEMY_DEFS: Record<EnemyType, EnemyDef> = {
  grunt: { name: "GRUNT", hp: 100, speed: 3.4, dmg: 8, interval: 0.13, burst: [3, 6], cool: [0.7, 1.6], acc: 0.55, range: 60, engageMax: 50, prefMin: 14, prefMax: 30, reaction: 0.5, score: 100, sight: 95, radius: 0.4 },
  runner: { name: "RUNNER", hp: 55, speed: 5.4, dmg: 5, interval: 0.09, burst: [4, 8], cool: [0.4, 1], acc: 0.4, range: 30, engageMax: 30, prefMin: 5, prefMax: 12, reaction: 0.3, score: 120, sight: 70, radius: 0.4 },
  heavy: { name: "HEAVY", hp: 340, speed: 2.3, dmg: 11, interval: 0.085, burst: [8, 15], cool: [1, 1.8], acc: 0.42, range: 50, engageMax: 45, prefMin: 14, prefMax: 24, reaction: 0.7, score: 300, sight: 95, radius: 0.5 },
  boss: { name: "WARLORD", hp: 2400, speed: 2.1, dmg: 14, interval: 0.07, burst: [12, 22], cool: [0.8, 1.4], acc: 0.5, range: 75, engageMax: 65, prefMin: 16, prefMax: 32, reaction: 0.4, score: 2500, sight: 120, radius: 0.65 },
};

interface RigCfg {
  model: ModelName;
  gun: ModelName;
  upperR: string;
  lowerR: string;
  handR: string;
  upperL: string;
  lowerL: string;
  handL: string;
  gripR: [number, number, number];
  gripL: [number, number, number];
  /** skeleton faces -Z in its raw form and must be turned to face the gun */
  flip?: boolean;
  gunPos: [number, number, number];
  height: number;
  scale: number;
  tint?: number;
}

const SOLDIER = { model: "soldier" as ModelName, upperR: "UpperArm_R", lowerR: "LowerArm_R", handR: "Hand_R", upperL: "UpperArm_L", lowerL: "LowerArm_L", handL: "Hand_L" };
const VANGUARD = {
  model: "vanguard" as ModelName,
  flip: true,
  upperR: "mixamorigRightArm",
  lowerR: "mixamorigRightForeArm",
  handR: "mixamorigRightHand",
  upperL: "mixamorigLeftArm",
  lowerL: "mixamorigLeftForeArm",
  handL: "mixamorigLeftHand",
};

const RIGS: Record<EnemyType, RigCfg> = {
  grunt: { ...SOLDIER, gun: "rifle", gripR: [0, 0.115, -0.075], gripL: [0, 0.2, 0.25], gunPos: [-0.14, 1.19, 0.2], height: 1.84, scale: 1 },
  runner: { ...SOLDIER, gun: "smg", tint: 0x8d93a0, gripR: [0, 0.09, -0.02], gripL: [0, 0.14, 0.2], gunPos: [-0.14, 1.2, 0.26], height: 1.84, scale: 0.97 },
  heavy: { ...VANGUARD, gun: "rifle", gripR: [0, 0.115, -0.075], gripL: [0, 0.2, 0.25], gunPos: [-0.2, 1.2, 0.14], height: 2.02, scale: 1.1 },
  boss: { ...VANGUARD, gun: "rifle", tint: 0xff5a3c, gripR: [0, 0.115, -0.075], gripL: [0, 0.2, 0.25], gunPos: [-0.2, 1.2, 0.14], height: 2.02, scale: 1.32 },
};

export interface Rig {
  root: THREE.Group;
  body: THREE.Group;
  muzzle: THREE.Object3D;
  height: number;
  scale: number;
  animate(dt: number, speed: number, pitch: number, shooting: boolean): void;
  dispose(): void;
}

const tintCache = new Map<string, Map<THREE.Material, THREE.Material>>();

const V1 = new THREE.Vector3(),
  V2 = new THREE.Vector3(),
  V3 = new THREE.Vector3();
const Q1 = new THREE.Quaternion(),
  Q2 = new THREE.Quaternion(),
  Q3 = new THREE.Quaternion();

export function aimBone(bone: THREE.Object3D, child: THREE.Object3D, target: THREE.Vector3) {
  bone.updateWorldMatrix(true, false);
  child.updateWorldMatrix(true, false);
  const p = bone.getWorldPosition(V1);
  const cur = child.getWorldPosition(V2).sub(p).normalize();
  const want = V3.copy(target).sub(p).normalize();
  Q1.setFromUnitVectors(cur, want);
  bone.getWorldQuaternion(Q2);
  Q1.multiply(Q2);
  bone.parent!.getWorldQuaternion(Q3).invert();
  bone.quaternion.copy(Q3.multiply(Q1));
  bone.updateMatrixWorld(true);
}

const R = new THREE.Vector3(),
  M = new THREE.Vector3(),
  H = new THREE.Vector3(),
  C = new THREE.Vector3(),
  O = new THREE.Vector3(),
  EL = new THREE.Vector3(),
  EN = new THREE.Vector3();

export function twoBone(upper: THREE.Object3D, lower: THREE.Object3D, hand: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3) {
  upper.updateWorldMatrix(true, true);
  upper.getWorldPosition(R);
  lower.getWorldPosition(M);
  hand.getWorldPosition(H);
  const a = R.distanceTo(M),
    b = M.distanceTo(H);
  C.copy(target).sub(R);
  const e = THREE.MathUtils.clamp(C.length(), Math.abs(a - b) + 0.01, a + b - 0.005);
  C.normalize();
  const s = (e * e + a * a - b * b) / (2 * e);
  const o = Math.sqrt(Math.max(0, a * a - s * s));
  O.copy(pole).addScaledVector(C, -pole.dot(C)).normalize();
  EL.copy(R).addScaledVector(C, s).addScaledVector(O, o);
  EN.copy(R).addScaledVector(C, e);
  aimBone(upper, lower, EL);
  aimBone(lower, hand, EN);
}

export function buildRig(type: EnemyType): Rig {
  const cfg = RIGS[type];
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const s = new THREE.Group();
  s.rotation.y = Math.PI;
  body.add(s);

  const model = cloneModel(cfg.model);
  const src = gltf(cfg.model);
  src.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(src.scene);
  const sc = (cfg.height * cfg.scale) / (box.max.y - box.min.y);
  const holder = new THREE.Group();
  holder.scale.setScalar(sc);
  if (cfg.flip) holder.rotation.y = Math.PI;
  holder.add(model);
  holder.position.y = -box.min.y * sc;
  s.add(holder);

  if (cfg.tint !== undefined) {
    const key = type;
    let map = tintCache.get(key);
    if (!map) {
      map = new Map();
      tintCache.set(key, map);
    }
    const mm = map;
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const orig = m.material as THREE.Material;
      let c = mm.get(orig);
      if (!c) {
        c = orig.clone();
        const st = c as THREE.MeshStandardMaterial;
        if (type === "boss") {
          if (/Body/i.test(orig.name)) st.color.multiply(new THREE.Color(cfg.tint));
        } else if (/Camo|Olive|Helmet/.test(orig.name)) st.color.multiply(new THREE.Color(cfg.tint));
        mm.set(orig, c);
      }
      m.material = c;
    });
  }
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
    }
  });

  const gunHolder = new THREE.Group();
  gunHolder.position.set(...cfg.gunPos);
  const gun = cloneModel(cfg.gun);
  prepGun(gun, true);
  gunHolder.add(gun);
  s.add(gunHolder);
  const gbox = new THREE.Box3().setFromObject(gltf(cfg.gun).scene);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.2, gbox.max.z);
  gunHolder.add(muzzle);

  const mixer = new THREE.AnimationMixer(model);
  const anims = gltf(cfg.model).animations;
  const clip = (n: string) => anims.find((a) => a.name.toLowerCase() === n)!;
  const idle = mixer.clipAction(clip("idle"));
  const walk = mixer.clipAction(clip("walk"));
  const run = mixer.clipAction(clip("run"));
  [idle, walk, run].forEach((a) => a.play());
  mixer.update(Math.random() * 2);

  const bn = (n: string) => model.getObjectByName(n)!;
  const upR = bn(cfg.upperR),
    loR = bn(cfg.lowerR),
    haR = bn(cfg.handR),
    upL = bn(cfg.upperL),
    loL = bn(cfg.lowerL),
    haL = bn(cfg.handL);
  const gR = new THREE.Vector3(),
    gL = new THREE.Vector3(),
    poleR = new THREE.Vector3(),
    poleL = new THREE.Vector3();
  const qq = new THREE.Quaternion();
  const heavy = type === "heavy" || type === "boss";

  return {
    root,
    body,
    muzzle,
    height: cfg.height * cfg.scale,
    scale: cfg.scale,
    animate(dt, speed, pitch, shooting) {
      const w = THREE.MathUtils.clamp(speed / 1, 0, 1);
      const r = THREE.MathUtils.clamp((speed - (heavy ? 2.6 : 3.2)) / 1.2, 0, 1);
      idle.setEffectiveWeight(1 - w);
      walk.setEffectiveWeight(w * (1 - r));
      run.setEffectiveWeight(w * r);
      walk.setEffectiveTimeScale(THREE.MathUtils.clamp(speed / 1.7, 0.5, 1.6));
      run.setEffectiveTimeScale(THREE.MathUtils.clamp(speed / 4.6, 0.7, 1.4));
      mixer.update(dt);
      s.rotation.x = -pitch * 0.5;
      gunHolder.position.z = cfg.gunPos[2] + (shooting ? 0.025 * Math.random() : 0);
      s.updateMatrixWorld(true);
      gunHolder.updateMatrixWorld(true);
      gun.localToWorld(gR.set(...cfg.gripR));
      gun.localToWorld(gL.set(...cfg.gripL));
      s.getWorldQuaternion(qq);
      poleR.set(-0.6, -1, -0.3).applyQuaternion(qq);
      poleL.set(0.6, -1, 0.1).applyQuaternion(qq);
      twoBone(upR, loR, haR, gR, poleR);
      twoBone(upL, loL, haL, gL, poleL);
    },
    dispose() {
      mixer.stopAllAction();
    },
  };
}
