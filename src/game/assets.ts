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

export type ModelName =
  | "rifle"
  | "grenade"
  | "pistol"
  | "shotgun"
  | "sniper"
  | "soldier"
  | "smg"
  | "vanguard";

const URLS: Record<ModelName, string> = { rifle, grenade, pistol, shotgun, sniper, soldier, smg, vanguard };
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
