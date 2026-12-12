import * as THREE from "three";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import type { Atmosphere } from "./maps/types";

const NIGHT_VERT = /* glsl */ `
varying vec3 vDir;
void main(){
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = vec4(p.xy, p.w, p.w);
}`;

const NIGHT_FRAG = /* glsl */ `
varying vec3 vDir; uniform vec3 uMoon;
float h(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
void main(){
  vec3 d = normalize(vDir);
  float up = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(vec3(0.055, 0.085, 0.15), vec3(0.004, 0.009, 0.026), pow(up, 0.45));
  col += vec3(0.13, 0.075, 0.04) * pow(1.0 - up, 7.0) * 0.9;           // city glow on the horizon
  vec3 sp = d * 240.0; vec3 id = floor(sp); vec3 f = fract(sp) - 0.5;
  float r = h(id);
  float star = step(0.9962, r) * smoothstep(0.38, 0.0, length(f)) * (0.35 + 0.65 * h(id + 7.0));
  col += vec3(0.85, 0.92, 1.0) * star * smoothstep(0.0, 0.12, d.y) * 1.8;
  float md = dot(d, uMoon);
  col += vec3(1.0, 0.96, 0.88) * smoothstep(0.99955, 0.9998, md) * 7.0;
  col += vec3(0.22, 0.3, 0.5) * pow(max(md, 0.0), 60.0) * 0.8 + vec3(0.08, 0.12, 0.22) * pow(max(md, 0.0), 6.0) * 0.5;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function makeSky(a: Atmosphere, sunDir: THREE.Vector3): THREE.Mesh {
  if (a.sky.kind === "night") {
    const m = new THREE.ShaderMaterial({ vertexShader: NIGHT_VERT, fragmentShader: NIGHT_FRAG, uniforms: { uMoon: { value: sunDir.clone().normalize() } }, side: THREE.BackSide, depthWrite: false, fog: false });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), m);
    mesh.scale.setScalar(3000);
    mesh.frustumCulled = false;
    return mesh;
  }
  const s = new Sky();
  s.scale.setScalar(3000);
  const u = s.material.uniforms;
  u.turbidity.value = a.sky.turbidity;
  u.rayleigh.value = a.sky.rayleigh;
  u.mieCoefficient.value = a.sky.mie;
  u.mieDirectionalG.value = a.sky.mieG;
  u.sunPosition.value.copy(sunDir);
  return s;
}

/** scene used to bake an environment map. `studio` adds softbox cards so metals get crisp, readable highlights. */
export function makeEnvScene(a: Atmosphere, sunDir: THREE.Vector3, studio: boolean): THREE.Scene {
  const sc = new THREE.Scene();
  sc.add(makeSky(a, sunDir));
  const night = a.sky.kind === "night";
  // a bright sun/moon disc so reflections pick up the key light direction
  const disc = new THREE.Mesh(new THREE.CircleGeometry(night ? 3 : 7, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(a.sunColor).multiplyScalar(night ? 6 : 14), toneMapped: false, side: THREE.DoubleSide }));
  disc.position.copy(sunDir).multiplyScalar(60);
  disc.lookAt(0, 0, 0);
  sc.add(disc);
  if (studio) {
    const card = (w: number, h: number, pos: [number, number, number], k: number, tint = 0xffffff) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(k), toneMapped: false, side: THREE.DoubleSide }));
      m.position.set(...pos);
      m.lookAt(0, 0, 0);
      sc.add(m);
    };
    const kk = night ? 0.4 : 1;
    card(18, 10, [14, 22, -12], 7 * kk, 0xfff2dc); // key
    card(8, 22, [-22, 8, 6], 3.5 * kk, 0xdce8ff); // cool fill
    card(26, 3, [0, 7, 24], 5 * kk); // rim strip
    card(30, 30, [0, -26, 0], 0.7 * kk, 0xb8a888); // warm ground bounce
  }
  return sc;
}

const KINDS = {
  snow: { color: [0.92, 0.96, 1.0], wind: [0.8, -1.7, 0.3], speed: 1, size: 0.028, alpha: 0.95, count: 2200, box: [46, 28, 46] },
  dust: { color: [0.95, 0.82, 0.58], wind: [6.5, -0.12, 1.4], speed: 1, size: 0.05, alpha: 0.4, count: 1300, box: [64, 14, 64] },
  ash: { color: [1.0, 0.62, 0.36], wind: [0.5, 0.45, 0.2], speed: 1, size: 0.03, alpha: 0.6, count: 800, box: [54, 20, 54] },
  mist: { color: [0.45, 0.58, 0.9], wind: [0.4, 0.02, 0.15], speed: 1, size: 2.8, alpha: 0.05, count: 260, box: [60, 6, 60] },
} as const;

/** GPU weather: every particle's position is computed in the vertex shader (no per-frame CPU cost). */
export class Weather {
  points: THREE.Points;
  private mat: THREE.ShaderMaterial;
  private kind: keyof typeof KINDS | "none" = "none";
  private amount = 0;
  private level = 2;
  private geo = new THREE.BufferGeometry();
  private maxN = 2400;

  constructor(scene: THREE.Scene) {
    const seed = new Float32Array(this.maxN * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    this.geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.maxN * 3), 3));
    this.geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uCam: { value: new THREE.Vector3() },
        uBox: { value: new THREE.Vector3(40, 20, 40) },
        uWind: { value: new THREE.Vector3(0, -1, 0) },
        uSize: { value: 0.03 },
        uProj: { value: 600 },
        uColor: { value: new THREE.Color(1, 1, 1) },
        uAlpha: { value: 0.5 },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uTime; uniform vec3 uCam; uniform vec3 uBox; uniform vec3 uWind; uniform float uSize; uniform float uProj;
        varying float vA;
        void main(){
          vec3 p = aSeed.xyz * uBox + uWind * uTime * (0.65 + 0.7 * aSeed.w);
          p.x += sin(uTime * 0.6 + aSeed.z * 31.0) * 0.5; p.z += cos(uTime * 0.5 + aSeed.x * 29.0) * 0.5;
          vec3 w = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5 + uCam;
          vec4 mv = viewMatrix * vec4(w, 1.0);
          gl_Position = projectionMatrix * mv;
          float d = max(-mv.z, 0.4);
          gl_PointSize = clamp(uSize * (0.55 + aSeed.w) * uProj / d, 1.0, 96.0);
          vec3 rel = (w - uCam) / (uBox * 0.5);
          vA = (1.0 - smoothstep(0.7, 1.0, max(abs(rel.x), max(abs(rel.y), abs(rel.z))))) * smoothstep(0.4, 1.6, d) * (0.5 + 0.5 * aSeed.w);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uAlpha; varying float vA;
        void main(){
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = smoothstep(1.0, 0.15, d) * vA * uAlpha;
          if (a < 0.003) discard;
          gl_FragColor = vec4(uColor * a, a);
        }`,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }

  set(kind: Atmosphere["weather"], amount: number, level: number) {
    this.kind = kind === "none" ? "none" : kind;
    this.amount = amount;
    this.level = level;
    const u = this.mat.uniforms;
    if (this.kind === "none" || level === 0 || amount <= 0) {
      this.points.visible = false;
      return;
    }
    const k = KINDS[this.kind];
    u.uColor.value.setRGB(k.color[0], k.color[1], k.color[2]);
    u.uWind.value.set(k.wind[0], k.wind[1], k.wind[2]);
    u.uBox.value.set(k.box[0], k.box[1], k.box[2]);
    u.uSize.value = k.size;
    u.uAlpha.value = k.alpha;
    this.geo.setDrawRange(0, Math.floor(Math.min(this.maxN, k.count) * Math.min(1, amount) * (level === 1 ? 0.5 : 1)));
    this.points.visible = true;
  }

  setLevel(level: number) {
    if (level !== this.level) this.set(this.kind === "none" ? "none" : this.kind, this.amount, level);
  }

  update(time: number, cam: THREE.PerspectiveCamera, viewportH: number) {
    if (!this.points.visible) return;
    const u = this.mat.uniforms;
    u.uTime.value = time;
    u.uCam.value.copy(cam.position);
    u.uProj.value = viewportH / (2 * Math.tan((cam.fov * Math.PI) / 360));
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.points.removeFromParent();
  }
}
