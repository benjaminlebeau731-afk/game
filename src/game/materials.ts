import * as THREE from "three";
import type { TexSet } from "./textures";

/** shared uniforms – updated live from graphics settings */
export const gfxUniforms = {
  uWet: { value: 0.1 },
  uTime: { value: 0 },
};

const NOISE = /* glsl */ `
varying vec3 vWPos;
varying vec3 vWNrm;
uniform float uWet;
uniform float uTime;
float idHash(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float idNoise(vec3 x){
  vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(idHash(i+vec3(0,0,0)),idHash(i+vec3(1,0,0)),f.x), mix(idHash(i+vec3(0,1,0)),idHash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(idHash(i+vec3(0,0,1)),idHash(i+vec3(1,0,1)),f.x), mix(idHash(i+vec3(0,1,1)),idHash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float idFbm(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*idNoise(p); p=p*2.03+7.1; a*=0.5; } return s; }
`;

const patched = new WeakSet<THREE.Material>();

export interface PatchOpts {
  /** grime / variation strength */
  grime?: number;
  /** allow wet puddles on upward facing surfaces */
  wet?: boolean;
}

/**
 * Adds procedural material variation (grime, edge dirt, rust-like mottling), wet-surface response and
 * writes a reflectivity mask into the alpha channel for the SSR pass.
 */
export function patchPBR(mat: THREE.Material, o: PatchOpts = {}) {
  const m = mat as THREE.MeshStandardMaterial;
  if (!m.isMeshStandardMaterial || patched.has(mat)) return;
  patched.add(mat);
  const grime = o.grime ?? 1;
  const wet = o.wet ?? true;
  const writeMask = !m.transparent;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    prev?.call(m, shader, renderer);
    shader.uniforms.uWet = gfxUniforms.uWet;
    shader.uniforms.uTime = gfxUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "varying vec3 vWPos;\nvarying vec3 vWNrm;\nvoid main() {")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNrm = normalize(mat3(modelMatrix) * objectNormal);");
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", NOISE + "\nvoid main() {")
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        float wetMask = 0.0;
        {
          float g = idFbm(vWPos * 0.85);
          float g2 = idNoise(vWPos * 9.0);
          float low = 1.0 - smoothstep(0.0, 1.8, vWPos.y);
          float k = ${grime.toFixed(2)};
          diffuseColor.rgb *= mix(1.0, mix(0.7, 1.14, g), k) * (1.0 - 0.3 * low * g2 * k) * mix(1.0, 0.94 + 0.1 * g2, k);
          ${wet ? "float puddle = smoothstep(0.52 - uWet * 0.28, 0.74 - uWet * 0.2, idFbm(vec3(vWPos.x, 0.0, vWPos.z) * 0.22)); wetMask = uWet * puddle * smoothstep(0.75, 0.96, vWNrm.y);\n          diffuseColor.rgb *= 1.0 - 0.42 * wetMask;" : ""}
        }`
      )
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.045, wetMask);")
      .replace("#include <opaque_fragment>", writeMask ? "#include <opaque_fragment>\ngl_FragColor.a = clamp((1.0 - roughnessFactor) * (0.25 + 0.75 * metalnessFactor) + wetMask * 0.9, 0.0, 1.0) * 0.97;" : "#include <opaque_fragment>");
  };
  m.customProgramCacheKey = () => `idpbr${grime}${wet}${writeMask}`;
  m.needsUpdate = true;
}

/* ------------------------------------------------ derived texture maps */
export interface PBRSet {
  map: THREE.Texture;
  normal: THREE.CanvasTexture;
  rough: THREE.CanvasTexture;
}
const derived = new WeakMap<THREE.Texture, { normal: THREE.CanvasTexture; rough: THREE.CanvasTexture }>();

/** Build tangent-space normal + roughness maps from the grayscale detail canvas of a TexSet. */
export function derivePBR(ts: TexSet, strength = 2.2, roughMin = 0.62): PBRSet {
  let d = derived.get(ts.bump);
  if (!d) {
    const src = ts.bump.image as HTMLCanvasElement;
    const w = src.width,
      h = src.height;
    const sx = src.getContext("2d")!.getImageData(0, 0, w, h).data;
    const lum = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) lum[i] = (sx[i * 4] * 0.3 + sx[i * 4 + 1] * 0.59 + sx[i * 4 + 2] * 0.11) / 255;
    const nc = document.createElement("canvas");
    nc.width = w;
    nc.height = h;
    const rc = document.createElement("canvas");
    rc.width = w;
    rc.height = h;
    const nctx = nc.getContext("2d")!,
      rctx = rc.getContext("2d")!;
    const nimg = nctx.createImageData(w, h),
      rimg = rctx.createImageData(w, h);
    const at = (x: number, y: number) => lum[((y + h) % h) * w + ((x + w) % w)];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1)) * strength;
        const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1)) * strength;
        const il = 1 / Math.hypot(dx, dy, 1);
        const i = (y * w + x) * 4;
        nimg.data[i] = (-dx * il * 0.5 + 0.5) * 255;
        nimg.data[i + 1] = (dy * il * 0.5 + 0.5) * 255;
        nimg.data[i + 2] = (il * 0.5 + 0.5) * 255;
        nimg.data[i + 3] = 255;
        const r = (roughMin + (1 - roughMin) * (1 - lum[y * w + x])) * 255;
        rimg.data[i] = rimg.data[i + 1] = rimg.data[i + 2] = r;
        rimg.data[i + 3] = 255;
      }
    nctx.putImageData(nimg, 0, 0);
    rctx.putImageData(rimg, 0, 0);
    const mk = (c: HTMLCanvasElement) => {
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = THREE.NoColorSpace;
      t.anisotropy = 8;
      return t;
    };
    d = { normal: mk(nc), rough: mk(rc) };
    derived.set(ts.bump, d);
  }
  return { map: ts.map, normal: d.normal, rough: d.rough };
}

/** apply texture options (anisotropy) to every texture on a scene graph */
export function setAnisotropy(root: THREE.Object3D, level: number) {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    for (const mat of Array.isArray(m) ? m : [m]) {
      const s = mat as THREE.MeshStandardMaterial;
      for (const t of [s.map, s.normalMap, s.roughnessMap, s.bumpMap, s.metalnessMap, s.emissiveMap]) if (t && t.anisotropy !== level) {
        t.anisotropy = level;
        t.needsUpdate = true;
      }
    }
  });
}
