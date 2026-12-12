import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { enhanceWeaponMaterial } from "./materials";
import { clone as skClone } from "three/examples/jsm/utils/SkeletonUtils.js";
import rifle from "../assets/models/rifle.glb?url";
import grenade from "../assets/models/grenade.glb?url";
import pistol from "../assets/models/pistol.glb?url";
import shotgun from "../assets/models/shotgun.glb?url";
import sniper from "../assets/models/sniper.glb?url";
import soldier from "../assets/models/soldier.glb?url";
import smg from "../assets/models/smg.glb?url";
import vanguard from "../assets/models/vanguard.glb?url";
import sofa from "../assets/props/glamvelvetsofa.glb?url";
import chair from "../assets/props/sheenchair.glb?url";
import damask from "../assets/props/chairdamaskpurplegold.glb?url";
import pouf from "../assets/props/specularsilkpouf.glb?url";
import plant from "../assets/props/diffusetransmissionplant.glb?url";
import vase from "../assets/props/glassvaseflowers.glb?url";
import lampModel from "../assets/props/iridescencelamp.glb?url";
import wicker from "../assets/props/clearcoatwicker.glb?url";
import lantern from "../assets/props/lantern.glb?url";

export type ModelName =
  | "rifle"
  | "grenade"
  | "pistol"
  | "shotgun"
  | "sniper"
  | "soldier"
  | "smg"
  | "vanguard"
  | PropName;

/** photoreal furniture & decor (Khronos glTF sample assets, CC-BY / CC0, texture-optimised) */
export type PropName = "sofa" | "chair" | "damask" | "pouf" | "plant" | "vase" | "lamp" | "wicker" | "lantern";
export const PROP_NAMES: PropName[] = ["sofa", "chair", "damask", "pouf", "plant", "vase", "lamp", "wicker", "lantern"];

const URLS: Record<ModelName, string> = { rifle, grenade, pistol, shotgun, sniper, soldier, smg, vanguard, sofa, chair, damask, pouf, plant, vase, lamp: lampModel, wicker, lantern };
const cache = new Map<ModelName, GLTF>();
let loading: Promise<void> | null = null;

export function loadAssets(onProgress?: (p: number) => void): Promise<void> {
  if (loading) return loading;
  const loader = new GLTFLoader();
  const names = Object.keys(URLS) as ModelName[];
  let done = 0;
  loading = Promise.all(
    names.map(async (n) => {
      const g = await loader.loadAsync(URLS[n]);
      if ((PROP_NAMES as string[]).includes(n)) preparePropScene(g.scene);
      cache.set(n, g);
      done++;
      onProgress?.(done / names.length);
    })
  ).then(() => undefined);
  return loading;
}

export function gltf(name: ModelName): GLTF {
  const g = cache.get(name);
  if (!g) throw new Error("model not loaded: " + name);
  return g;
}

/** Deep clone (skeleton aware) of a loaded model. */
export function cloneModel(name: ModelName): THREE.Object3D {
  return skClone(gltf(name).scene);
}

const seen = new Set<THREE.Material>();
/** Tweaks materials for gun-like models (lens glass, red dot glow, env intensity). */
export function prepGun(obj: THREE.Object3D, shadow = false) {
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = shadow;
    m.receiveShadow = false;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    mats.forEach((mat, i) => {
      if (seen.has(mat)) return;
      seen.add(mat);
      if (mat.name === "Lens") {
        mat.transparent = true;
        mat.opacity = 0.28;
        mat.depthWrite = false;
      } else if (mat.name === "Dot_Red") {
        const dot = new THREE.MeshBasicMaterial({ color: 0xff3a1a });
        seen.add(dot);
        if (Array.isArray(m.material)) m.material[i] = dot;
        else m.material = dot;
      } else if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        const sm = mat as THREE.MeshStandardMaterial;
        sm.envMapIntensity = 1.35;
        for (const t of [sm.map, sm.normalMap, sm.roughnessMap, sm.metalnessMap, sm.aoMap, sm.emissiveMap]) if (t) t.anisotropy = 16;
        enhanceWeaponMaterial(sm);
      }
    });
  });
}


/** make an imported decor model safe + cheap inside the custom pipeline */
function preparePropScene(root: THREE.Object3D) {
  const lights: THREE.Object3D[] = [];
  root.traverse((o) => {
    if ((o as THREE.Light).isLight || (o as THREE.Camera).isCamera || /firefly|pointlight|chase_/i.test(o.name)) lights.push(o);
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = true;
    m.receiveShadow = true;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      const p = mat as THREE.MeshPhysicalMaterial;
      if (p.transmission && p.transmission > 0) {
        // screen-space transmission needs an extra scene pass; use a glossy alpha glass instead
        p.transmission = 0;
        p.thickness = 0;
        p.transparent = true;
        p.opacity = 0.32;
        p.depthWrite = false;
        p.roughness = Math.min(p.roughness, 0.08);
        p.envMapIntensity = 2.4;
      }
      if ((p as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        p.envMapIntensity = Math.max(p.envMapIntensity ?? 1, 1.1);
        for (const t of [p.map, p.normalMap, p.roughnessMap, p.metalnessMap, p.aoMap, p.emissiveMap]) if (t) t.anisotropy = 16;
        if (p.alphaTest > 0 || (p.map && /plant|leaf|leaves/i.test(p.name))) p.side = THREE.DoubleSide;
      }
    }
  });
  for (const l of lights) l.parent?.remove(l);
  // some leaf cards are single-sided planes
  root.updateMatrixWorld(true);
}

export interface PropPlacement {
  object: THREE.Object3D;
  /** world-space footprint half extents after rotation */
  hx: number;
  hz: number;
  height: number;
}

const boxes = new Map<ModelName, THREE.Box3>();
/**
 * Clone a prop, scale it so its tallest side (or its `height`) matches, stand it on `y`
 * and rotate it around Y. Returns null when the model is not loaded (headless layout builds).
 */
export function propInstance(name: PropName, height: number, rotY = 0): PropPlacement | null {
  const g = cache.get(name);
  if (!g) return null;
  let bb = boxes.get(name);
  if (!bb) {
    bb = new THREE.Box3().setFromObject(g.scene);
    boxes.set(name, bb);
  }
  const size = bb.getSize(new THREE.Vector3());
  const k = height / Math.max(0.0001, size.y);
  const inner = skClone(g.scene);
  const wrap = new THREE.Group();
  inner.position.set(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
  const scaler = new THREE.Group();
  scaler.scale.setScalar(k);
  scaler.add(inner);
  wrap.add(scaler);
  wrap.rotation.y = rotY;
  const sx = size.x * k,
    sz = size.z * k;
  const c = Math.abs(Math.cos(rotY)),
    s = Math.abs(Math.sin(rotY));
  return { object: wrap, hx: (sx * c + sz * s) / 2, hz: (sx * s + sz * c) / 2, height };
}
