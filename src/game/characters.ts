import * as THREE from "three";
import { cloneModel, gltf, prepGun, type ModelName } from "./assets";
import { twoBone } from "./enemies";
import { patchPBR } from "./materials";
import { CHARACTERS, HAIR_COLORS, SKIN_TONES, type CharDef, type Profile } from "./profile";

export interface Avatar {
  root: THREE.Group;
  body: THREE.Group;
  height: number;
  muzzle: THREE.Object3D;
  armed: boolean;
  setArmed(a: boolean): void;
  setGun(kind: "rifle" | "smg"): void;
  setProfile(p: Profile): void;
  animate(dt: number, speed: number, pitch: number, shooting: boolean, crouch?: number): void;
  dispose(): void;
}

/**
 * `flip`: the raw glTF skeleton faces -Z (vanguard / Mixamo export) while the soldier faces +Z.
 * Every avatar is wrapped in a group turned by PI so that the gun (which points +Z) is in front,
 * so -Z models need an extra half turn, otherwise their arms reach backwards to the gun.
 */
const BONES = {
  soldier: { flip: false, head: "Head", chest: "Spine", chestY: 0.3, headY: 0.07, upR: "UpperArm_R", loR: "LowerArm_R", haR: "Hand_R", upL: "UpperArm_L", loL: "LowerArm_L", haL: "Hand_L", gunPos: [-0.14, 1.19, 0.2] as [number, number, number] },
  vanguard: { flip: true, head: "mixamorigHead", chest: "mixamorigSpine2", chestY: 0.06, headY: 0.09, upR: "mixamorigRightArm", loR: "mixamorigRightForeArm", haR: "mixamorigRightHand", upL: "mixamorigLeftArm", loL: "mixamorigLeftForeArm", haL: "mixamorigLeftHand", gunPos: [-0.2, 1.2, 0.14] as [number, number, number] },
};
const GRIPS = {
  rifle: { r: [0, 0.115, -0.075], l: [0, 0.2, 0.25] },
  smg: { r: [0, 0.09, -0.02], l: [0, 0.14, 0.2] },
} as const;

/* shared procedural fabric normal map */
let fabricTex: THREE.CanvasTexture | null = null;
function fabricNormal() {
  if (fabricTex) return fabricTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d")!;
  const img = x.createImageData(64, 64);
  for (let j = 0; j < 64; j++)
    for (let i = 0; i < 64; i++) {
      const a = Math.sin(i * Math.PI * 0.5) * 0.5,
        b = Math.sin(j * Math.PI * 0.5) * 0.5;
      const n = new THREE.Vector3(a * 0.35 + (Math.random() - 0.5) * 0.08, b * 0.35 + (Math.random() - 0.5) * 0.08, 1).normalize();
      const k = (j * 64 + i) * 4;
      img.data[k] = (n.x * 0.5 + 0.5) * 255;
      img.data[k + 1] = (n.y * 0.5 + 0.5) * 255;
      img.data[k + 2] = (n.z * 0.5 + 0.5) * 255;
      img.data[k + 3] = 255;
    }
  x.putImageData(img, 0, 0);
  fabricTex = new THREE.CanvasTexture(c);
  fabricTex.wrapS = fabricTex.wrapT = THREE.RepeatWrapping;
  fabricTex.repeat.set(3, 3);
  return fabricTex;
}

const tint = (hex: string, lift = 0) => {
  const c = new THREE.Color(hex);
  if (lift) c.lerp(new THREE.Color(1, 1, 1), lift);
  return c;
};

function applyBodyPatch(mat: THREE.MeshStandardMaterial, u: { prim: { value: THREE.Color }; sec: { value: THREE.Color }; gear: { value: THREE.Color }; yMin: { value: number }; yMax: { value: number } }) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    sh.uniforms.uPrim = u.prim;
    sh.uniforms.uSec = u.sec;
    sh.uniforms.uGear = u.gear;
    sh.uniforms.uYMin = u.yMin;
    sh.uniforms.uYMax = u.yMax;
    sh.vertexShader = sh.vertexShader.replace("void main() {", "varying float vBandY;\nvoid main() {").replace("#include <begin_vertex>", "#include <begin_vertex>\nvBandY = position.y;");
    sh.fragmentShader = sh.fragmentShader
      .replace("void main() {", "varying float vBandY;\nuniform vec3 uPrim; uniform vec3 uSec; uniform vec3 uGear; uniform float uYMin; uniform float uYMax;\nvoid main() {")
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        {
          float h = (vBandY - uYMin) / max(uYMax - uYMin, 1e-4);
          float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          vec3 zone = mix(uSec, uPrim, smoothstep(0.44, 0.5, h));
          float dark = 1.0 - smoothstep(0.05, 0.22, lum);
          vec3 tintc = mix(zone, uGear, dark);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * tintc * 1.9, 0.92);
        }`
      );
  };
  mat.customProgramCacheKey = () => "idbody";
  mat.needsUpdate = true;
}

export function buildAvatar(profile: Profile, armed = true): Avatar {
  const def: CharDef = CHARACTERS.find((c) => c.id === profile.character) ?? CHARACTERS[0];
  const B = BONES[def.model];
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const s = new THREE.Group();
  s.rotation.y = Math.PI;
  body.add(s);

  const model = cloneModel(def.model as ModelName);
  const src = gltf(def.model as ModelName);
  src.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(src.scene);
  const sc = (def.height * def.scale) / (box.max.y - box.min.y);
  const holder = new THREE.Group();
  holder.scale.setScalar(sc);
  if (B.flip) holder.rotation.y = Math.PI;
  holder.add(model);
  holder.position.y = -box.min.y * sc;
  s.add(holder);

  // per-avatar material clones
  const mats = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  const byName = new Map<string, THREE.MeshStandardMaterial>();
  const meshes: THREE.Mesh[] = [];
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    const orig = m.material as THREE.Material;
    let c = mats.get(orig);
    if (!c) {
      c = (orig as THREE.MeshStandardMaterial).clone();
      c.envMapIntensity = 1.2;
      patchPBR(c, { grime: 0.2, wet: false });
      mats.set(orig, c);
      byName.set(orig.name, c);
    }
    m.material = c;
    meshes.push(m);
  });

  const bodyU = { prim: { value: new THREE.Color() }, sec: { value: new THREE.Color() }, gear: { value: new THREE.Color() }, yMin: { value: 0 }, yMax: { value: 1 } };
  if (def.model === "vanguard") {
    const bm = byName.get("VanguardBodyMat");
    const bodyMesh = meshes.find((m) => m.material === bm) as THREE.SkinnedMesh | undefined;
    if (bm && bodyMesh) {
      bodyMesh.geometry.computeBoundingBox();
      bodyU.yMin.value = bodyMesh.geometry.boundingBox!.min.y;
      bodyU.yMax.value = bodyMesh.geometry.boundingBox!.max.y;
      applyBodyPatch(bm, bodyU);
    }
  }

  // gun
  const gunHolder = new THREE.Group();
  gunHolder.position.set(...B.gunPos);
  s.add(gunHolder);
  let gunKind: "rifle" | "smg" = "rifle";
  let gun: THREE.Object3D = new THREE.Object3D();
  const muzzle = new THREE.Object3D();
  gunHolder.add(muzzle);
  const setGun = (k: "rifle" | "smg") => {
    gunKind = k;
    gunHolder.remove(gun);
    gun = cloneModel(k);
    prepGun(gun, true);
    gunHolder.add(gun);
    const gb = new THREE.Box3().setFromObject(gltf(k).scene);
    muzzle.position.set(0, 0.2, gb.max.z);
  };
  setGun("rifle");
  gunHolder.visible = armed;

  // animation
  const mixer = new THREE.AnimationMixer(model);
  const anims = gltf(def.model as ModelName).animations;
  const clip = (n: string) => anims.find((a) => a.name.toLowerCase() === n)!;
  const idle = mixer.clipAction(clip("idle"));
  const walk = mixer.clipAction(clip("walk"));
  const run = mixer.clipAction(clip("run"));
  [idle, walk, run].forEach((a) => a.play());
  mixer.update(Math.random() * 2);
  const bn = (n: string) => model.getObjectByName(n)!;
  const upR = bn(B.upR),
    loR = bn(B.loR),
    haR = bn(B.haR),
    upL = bn(B.upL),
    loL = bn(B.loL),
    haL = bn(B.haL);
  const headBone = bn(B.head),
    chestBone = bn(B.chest);
  const gR = new THREE.Vector3(),
    gL = new THREE.Vector3(),
    poleR = new THREE.Vector3(),
    poleL = new THREE.Vector3(),
    qq = new THREE.Quaternion();
  const heavy = def.model === "vanguard";

  /* ---------------------------------------------------- cosmetics */
  root.updateMatrixWorld(true);
  const rootQ = new THREE.Quaternion();
  root.getWorldQuaternion(rootQ);
  const accessories: THREE.Group[] = [];
  const owned: { dispose(): void }[] = [];
  // accessories are authored in metres / root axes and follow their bone every frame
  // (robust against whatever scale or orientation the skinned rig uses internally)
  const accs: { g: THREE.Group; bone: THREE.Object3D; off: THREE.Vector3; rel: THREE.Quaternion }[] = [];
  const tp = new THREE.Vector3(),
    tq = new THREE.Quaternion(),
    tb = new THREE.Quaternion(),
    tinv = new THREE.Quaternion(),
    toff = new THREE.Vector3();
  const syncAcc = () => {
    if (!accs.length) return;
    root.updateMatrixWorld(true);
    body.getWorldQuaternion(tinv).invert();
    for (const a of accs) {
      a.bone.getWorldPosition(tp);
      body.worldToLocal(tp);
      a.bone.getWorldQuaternion(tb);
      tq.copy(tb).multiply(a.rel);
      a.g.quaternion.copy(tinv).multiply(tq);
      a.g.position.copy(tp).add(toff.copy(a.off).applyQuaternion(a.g.quaternion));
    }
  };
  const attach = (bone: THREE.Object3D, off: [number, number, number]): THREE.Group => {
    const g = new THREE.Group();
    const bq = new THREE.Quaternion();
    bone.getWorldQuaternion(bq);
    body.add(g);
    accessories.push(g);
    accs.push({ g, bone, off: new THREE.Vector3(...off), rel: bq.invert().multiply(rootQ) });
    syncAcc();
    return g;
  };
  const fab = (color: THREE.Color, rough = 0.95) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, normalMap: fabricNormal(), normalScale: new THREE.Vector2(0.9, 0.9) });
    owned.push(m);
    return m;
  };
  const glassMat = (color: number, mirror: boolean) => {
    const m = new THREE.MeshPhysicalMaterial({ color, roughness: mirror ? 0.02 : 0.08, metalness: mirror ? 1 : 0.6, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 2.4, transparent: !mirror, opacity: mirror ? 1 : 0.88 });
    owned.push(m);
    return m;
  };
  const metal = (color: number, rough = 0.4) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.85 });
    owned.push(m);
    return m;
  };
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, pos: [number, number, number] = [0, 0, 0], rot: [number, number, number] = [0, 0, 0]) => {
    owned.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    m.rotation.set(...rot);
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    return m;
  };
  let helmetMeshes = meshes.filter((m) => (m.material as THREE.Material).name === "Helmet_Olive");

  const clearAcc = () => {
    for (const g of accessories) g.parent?.remove(g);
    accessories.length = 0;
    accs.length = 0;
    owned.splice(0).forEach((o) => o.dispose());
  };

  const applyProfile = (p: Profile) => {
    // colours
    const col = p.colors;
    if (def.model === "soldier") {
      const set = (name: string, c: THREE.Color) => byName.get(name)?.color.copy(c);
      set("Camo", tint(col.primary, 0.3));
      set("Olive_Drab", tint(col.secondary, 0.25));
      set("Helmet_Olive", tint(col.helmet, 0.12));
      set("Leather_Black", tint(col.gear, 0.0).multiplyScalar(2.2));
      set("Strap_Black", tint(col.gear, 0.0).multiplyScalar(2.6));
      set("Skin_1", tint(SKIN_TONES[p.skin]));
      set("Face_Soldier", tint(SKIN_TONES[p.skin], 0.45));
      set("Hair_Brown", tint(HAIR_COLORS[p.hair]));
    } else {
      bodyU.prim.value.copy(tint(col.primary));
      bodyU.sec.value.copy(tint(col.secondary));
      bodyU.gear.value.copy(tint(col.gear, 0.1));
      const v = byName.get("Vanguard_VisorMat");
      if (v) {
        v.color.copy(tint(col.helmet));
        v.emissive = tint(col.helmet).multiplyScalar(0.25);
        v.metalness = 0.9;
        v.roughness = 0.12;
      }
    }
    // cosmetics
    clearAcc();
    const hc = tint(col.helmet);
    const soldier = def.model === "soldier";
    if (soldier) {
      for (const m of helmetMeshes) m.visible = p.headgear === "helmet";
      const hg = attach(headBone, [0, B.headY, 0]);
      const fm = fab(hc);
      if (p.headgear === "boonie") {
        hg.add(mesh(new THREE.CylinderGeometry(0.105, 0.115, 0.1, 20), fm, [0, 0.13, 0.0]));
        hg.add(mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.012, 24), fm, [0, 0.085, 0]));
      } else if (p.headgear === "cap") {
        hg.add(mesh(new THREE.SphereGeometry(0.108, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), fm, [0, 0.085, 0.0]));
        hg.add(mesh(new THREE.BoxGeometry(0.15, 0.012, 0.09), fm, [0, 0.092, -0.125], [0.1, 0, 0]));
      } else if (p.headgear === "beanie") {
        hg.add(mesh(new THREE.SphereGeometry(0.112, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), fm, [0, 0.075, 0.0]));
        hg.add(mesh(new THREE.TorusGeometry(0.108, 0.013, 8, 24), fm, [0, 0.093, 0], [Math.PI / 2, 0, 0]));
      }
    } else {
      helmetMeshes = [];
    }
    if (p.eyewear !== "none") {
      const eg = attach(headBone, [0, B.headY + 0.07, -0.088]);
      if (p.eyewear === "aviator") {
        const lens = glassMat(0x20262c, true);
        eg.add(mesh(new THREE.CircleGeometry(0.03, 20), lens, [-0.034, 0, -0.012], [0, Math.PI, 0]));
        eg.add(mesh(new THREE.CircleGeometry(0.03, 20), lens, [0.034, 0, -0.012], [0, Math.PI, 0]));
        eg.add(mesh(new THREE.BoxGeometry(0.16, 0.006, 0.006), metal(0xc9a23d, 0.25), [0, 0.018, -0.008]));
      } else if (p.eyewear === "goggles") {
        eg.add(mesh(new THREE.BoxGeometry(0.17, 0.05, 0.03), metal(0x222426, 0.6), [0, 0, 0.0]));
        eg.add(mesh(new THREE.BoxGeometry(0.15, 0.036, 0.008), glassMat(0xe0802a, false), [0, 0, -0.02]));
      } else {
        eg.add(mesh(new THREE.SphereGeometry(0.108, 20, 10, Math.PI * 0.75, Math.PI * 0.5, Math.PI * 0.36, Math.PI * 0.24), glassMat(0x6fb6ff, true), [0, -0.01, 0.1]));
      }
    }
    if (p.backpack !== "none") {
      const bg = attach(chestBone, [0, B.chestY, 0.17]);
      const bm = fab(tint(col.gear, 0.12), 0.9);
      if (p.backpack === "rucksack") {
        bg.add(mesh(new THREE.BoxGeometry(0.34, 0.46, 0.19), bm, [0, 0.06, 0.04]));
        bg.add(mesh(new THREE.BoxGeometry(0.3, 0.16, 0.08), bm, [0, 0.34, 0.03]));
        bg.add(mesh(new THREE.BoxGeometry(0.1, 0.18, 0.07), fab(tint(col.primary), 0.9), [0.1, -0.1, 0.14]));
      } else if (p.backpack === "radio") {
        bg.add(mesh(new THREE.BoxGeometry(0.28, 0.34, 0.14), metal(0x30363a, 0.55), [0, 0.05, 0.03]));
        bg.add(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.9, 6), metal(0x111111, 0.4), [0.1, 0.45, 0.06]));
        bg.add(mesh(new THREE.BoxGeometry(0.06, 0.03, 0.01), new THREE.MeshBasicMaterial({ color: 0x40ff80 }), [-0.06, 0.12, 0.105]));
      } else {
        const mm = fab(new THREE.Color(0xe6e6e0), 0.8);
        bg.add(mesh(new THREE.BoxGeometry(0.32, 0.4, 0.17), mm, [0, 0.05, 0.04]));
        const red = new THREE.MeshStandardMaterial({ color: 0xc02020, roughness: 0.6 });
        owned.push(red);
        bg.add(mesh(new THREE.BoxGeometry(0.16, 0.045, 0.01), red, [0, 0.07, 0.13]));
        bg.add(mesh(new THREE.BoxGeometry(0.045, 0.16, 0.01), red, [0, 0.07, 0.13]));
      }
    }
    if (p.patch !== "none") {
      const pg = attach(chestBone, [0.1, B.chestY + 0.14, -0.16]);
      if (p.patch === "stripe") {
        pg.add(mesh(new THREE.BoxGeometry(0.11, 0.016, 0.006), new THREE.MeshStandardMaterial({ color: 0xc02a2a, roughness: 0.7 })));
        pg.add(mesh(new THREE.BoxGeometry(0.11, 0.016, 0.006), new THREE.MeshStandardMaterial({ color: 0xe8e8e0, roughness: 0.7 }), [0, -0.024, 0]));
      } else if (p.patch === "star") {
        pg.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.008, 5), metal(0xd9b44a, 0.28), [0, 0, 0], [Math.PI / 2, 0, 0]));
      } else {
        pg.add(mesh(new THREE.BoxGeometry(0.16, 0.026, 0.008), metal(0xd9b44a, 0.25)));
      }
    }
    for (const g of accessories) g.traverse((o) => {
      const mm = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (mm) patchPBR(mm, { grime: 0.1, wet: false });
    });
  };
  applyProfile(profile);

  const pose = { w: 0, r: 0 };
  const av: Avatar = {
    root,
    body,
    height: def.height * def.scale,
    muzzle,
    armed,
    setArmed(a) {
      av.armed = a;
      gunHolder.visible = a;
    },
    setGun(k) {
      if (k !== gunKind) setGun(k);
    },
    setProfile: applyProfile,
    animate(dt, speed, pitch, shooting, crouch = 0) {
      pose.w = THREE.MathUtils.clamp(speed, 0, 1);
      pose.r = THREE.MathUtils.clamp((speed - (heavy ? 2.6 : 3.2)) / 1.2, 0, 1);
      idle.setEffectiveWeight(1 - pose.w);
      walk.setEffectiveWeight(pose.w * (1 - pose.r));
      run.setEffectiveWeight(pose.w * pose.r);
      walk.setEffectiveTimeScale(THREE.MathUtils.clamp(speed / 1.7, 0.5, 1.6));
      run.setEffectiveTimeScale(THREE.MathUtils.clamp(speed / 4.6, 0.7, 1.4));
      mixer.update(dt);
      s.rotation.x = -pitch * 0.5;
      holder.position.y = -box.min.y * sc - crouch * 0.22;
      if (av.armed) {
        gunHolder.position.z = B.gunPos[2] + (shooting ? 0.025 * Math.random() : 0);
        s.updateMatrixWorld(true);
        const gr = GRIPS[gunKind];
        gun.localToWorld(gR.set(gr.r[0], gr.r[1], gr.r[2]));
        gun.localToWorld(gL.set(gr.l[0], gr.l[1], gr.l[2]));
        s.getWorldQuaternion(qq);
        poleR.set(-0.6, -1, -0.3).applyQuaternion(qq);
        poleL.set(0.6, -1, 0.1).applyQuaternion(qq);
        twoBone(upR, loR, haR, gR, poleR);
        twoBone(upL, loL, haL, gL, poleL);
      }
      syncAcc();
    },
    dispose() {
      mixer.stopAllAction();
      clearAcc();
      mats.forEach((m) => m.dispose());
    },
  };
  return av;
}
