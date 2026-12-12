import * as THREE from "three";
import { CSM } from "three/examples/jsm/csm/CSM.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { AudioEngine } from "./audio";
import { cloneModel, prepGun } from "./assets";
import { buildAvatar, type Avatar } from "./characters";
import { ENEMY_DEFS, buildRig, type EnemyDef, type EnemyType, type Rig } from "./enemies";
import { FX } from "./fx";
import { DynRes, normaliseGfx, type Gfx } from "./graphics";
import { gfxUniforms, patchPBR, setAnisotropy } from "./materials";
import { MP } from "./mp";
import type { Party } from "./net/party";
import { ENEMY_TYPES, Interp, lerpAngle, type EShot, type EState, type Msg, type MpMode } from "./net/protocol";
import { PostPipeline, DEFAULT_ATMO, type Atmo } from "./pipeline";
import { getMap } from "./maps";
import type { Atmosphere } from "./maps/types";
import { makeEnvScene, makeSky, Weather } from "./atmosphere";
import type { Profile } from "./profile";
import { Lobby, STAGE_POS, Stage } from "./scenes";
import { makeTextures, type Textures } from "./textures";
import { DEFAULT_SETTINGS, type FeedEntry, type GameMode, type GameStatus, type Medal, type Settings, type ShopItem, type Snapshot } from "./types";
import { WEAPONS, buildGrenadeView, buildView, makeHandMats, type View, type WeaponDef } from "./weapons";
import { World, type Barrel } from "./world";

const D2R = Math.PI / 180;
const STAND_H = 1.78,
  CROUCH_H = 1.25,
  EYE_STAND = 1.65,
  EYE_CROUCH = 1.1,
  PR = 0.35;
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const smooth = (t: number) => t * t * (3 - 2 * t);
const rr = (a: number, b: number) => a + Math.random() * (b - a);

export interface Enemy {
  id: number;
  type: EnemyType;
  def: EnemyDef;
  rig: Rig;
  pos: THREE.Vector3;
  yaw: number;
  hp: number;
  maxHp: number;
  state: "alive" | "dying";
  dyingT: number;
  fallDir: number;
  sees: boolean;
  seeT: number;
  losT: number;
  strafeDir: number;
  strafeT: number;
  burstLeft: number;
  burstCd: number;
  fireCd: number;
  speedCur: number;
  pitch: number;
  shootT: number;
  flinch: number;
  alert: boolean;
  dmgMul: number;
  stuckT: number;
  lastPos: THREE.Vector3;
  wander: number;
  animAcc: number;
  occ: boolean;
  occT: number;
  puppet: boolean;
  interp: Interp<EState> | null;
  by: number;
}

interface PlayerWeapon {
  def: WeaponDef;
  view: View;
  ammo: number;
  reserve: number;
  dmgLvl: number;
  magLvl: number;
}

interface Grenade {
  id: number;
  net: boolean;
  owner: number;
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
  tick: number;
  spin: THREE.Vector3;
}

interface Pickup {
  id: number;
  mesh: THREE.Group;
  type: "ammo" | "health" | "armor" | "grenade";
  pos: THREE.Vector3;
  phase: number;
  life: number;
}

export interface Callbacks {
  onState: (s: Snapshot) => void;
  onStatus: (s: GameStatus) => void;
}

const _f = new THREE.Vector3(),
  _e = new THREE.Vector3();

/** ray vs vertical cylinder; returns t or -1 */
function rayCyl(o: THREE.Vector3, d: THREE.Vector3, cx: number, cz: number, r: number, y0: number, y1: number, maxT: number): number {
  const ox = o.x - cx,
    oz = o.z - cz;
  const a = d.x * d.x + d.z * d.z;
  let best = -1;
  if (a > 1e-9) {
    const b = 2 * (ox * d.x + oz * d.z);
    const c = ox * ox + oz * oz - r * r;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sq = Math.sqrt(disc);
      const t0 = (-b - sq) / (2 * a);
      const t1 = (-b + sq) / (2 * a);
      for (const t of [t0, t1]) {
        if (t < 0 || t > maxT) continue;
        const y = o.y + d.y * t;
        if (y >= y0 && y <= y1) {
          best = t;
          break;
        }
      }
      // top cap
      if (Math.abs(d.y) > 1e-6) {
        const tc = (y1 - o.y) / d.y;
        if (tc > 0 && tc < maxT && (best < 0 || tc < best)) {
          const px = ox + d.x * tc,
            pz = oz + d.z * tc;
          if (px * px + pz * pz <= r * r) best = tc;
        }
      }
    }
  }
  return best;
}

function raySphere(o: THREE.Vector3, d: THREE.Vector3, c: THREE.Vector3, r: number, maxT: number): number {
  const ox = o.x - c.x,
    oy = o.y - c.y,
    oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z;
  const cc = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - cc;
  if (disc < 0) return -1;
  const t = -b - Math.sqrt(disc);
  if (t < 0 || t > maxT) return t < 0 && -b + Math.sqrt(disc) > 0 ? 0 : -1;
  return t;
}

export class Game {
  container: HTMLElement;
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  viewScene = new THREE.Scene();
  viewCamera: THREE.PerspectiveCamera;
  T: Textures;
  world: World;
  fx: FX;
  audio = new AudioEngine();
  sun: THREE.DirectionalLight;
  sunDir = new THREE.Vector3();
  muzzleLight: THREE.PointLight;
  viewFlashLight: THREE.PointLight;
  explLight: THREE.PointLight;

  settings: Settings;
  cb: Callbacks;
  status: GameStatus = "menu";
  raf = 0;
  lastT = 0;
  emitT = 0;
  fpsAcc = 0;
  fpsFrames = 0;
  fps = 60;
  time = 0;
  keys = new Set<string>();
  mouseL = false;
  mouseR = false;
  triggerReady = true;
  locked = false;
  noLock = false;
  everLocked = false;
  mdx = 0;
  mdy = 0;
  listeners: [EventTarget, string, EventListener][] = [];
  gfx: Gfx;
  pipe: PostPipeline | null = null;
  csm: CSM | null = null;
  dyn = new DynRes();
  renderScale = 1;
  mapId = "compound";
  mapWet = 1;
  atmo: Atmo = { ...DEFAULT_ATMO, tintLo: DEFAULT_ATMO.tintLo.clone(), tintHi: DEFAULT_ATMO.tintHi.clone() };
  skyMesh: THREE.Object3D | null = null;
  hemi!: THREE.HemisphereLight;
  viewHemi!: THREE.HemisphereLight;
  viewSun!: THREE.DirectionalLight;
  weather!: Weather;
  /** spring state for the view-model pose (x y z rx ry rz) */
  ps = new Float32Array(6);
  pv = new Float32Array(6);
  psInit = false;
  fogObj = new THREE.Fog(0xc9b894, 40, 380);
  hazeColor = new THREE.Color(0xc9b894);
  sunColor = new THREE.Color(1.0, 0.8, 0.52);
  lobby: Lobby;
  stage: Stage;
  stageAvatar: Avatar | null = null;
  stageKey = "";
  stageYaw = 0.35;
  stageDist = 3.8;
  stageDistT = 3.8;
  stageIdle = 0;
  menuShot = "main";
  shotPos = new THREE.Vector3();
  shotLook = new THREE.Vector3();
  shotInit = false;
  mode: GameMode = "solo";
  frozen = false;
  zoomIntent = false;
  party: Party;
  mp: MP;
  profile: Profile;
  view: "menu" | "character" | "lobby" | "game" = "menu";
  frameN = 0;
  lobbyDrag = false;
  lastShotEnd = new THREE.Vector3();
  prepared = new WeakSet<THREE.Material>();
  barrelBy = new Map<Barrel, number>();
  disposed = false;
  timeouts = new Set<number>();
  focusDist = 30;
  netPickupSeq = 1;
  netWaveState: "idle" | "active" | "intermission" = "idle";
  lastDt = 0.016;
  frustum = new THREE.Frustum();
  projScreen = new THREE.Matrix4();
  tgs: { id: number; pos: THREE.Vector3; h: number; speed: number; crouch: number; dead: boolean }[] = [];

  p = {
    pos: new THREE.Vector3(0, 0, 52),
    vel: new THREE.Vector3(),
    yaw: 0,
    pitch: 0,
    onGround: true,
    crouch: 0,
    hp: 100,
    armor: 50,
    bobT: 0,
    stepAcc: 0,
    dead: false,
    deadT: 0,
    eyeH: EYE_STAND,
    h: STAND_H,
    speed: 0,
    sprinting: false,
    landDip: 0,
    heartT: 0,
    sinceHurt: 99,
    roll: 0,
  };
  kickPitch = 0;
  kickYaw = 0;
  shake = 0;
  dmgFlash = 0;
  swayX = 0;
  swayY = 0;
  weapons: PlayerWeapon[] = [];
  cur = 0;
  weaponRoot = new THREE.Group();
  grenadeView: THREE.Group;
  fireCd = 0;
  ads = 0;
  sprintT = 0;
  kick = 0;
  bloom = 0;
  flashT = 0;
  swTarget = -1;
  swPhase = 0; // 0..1 lowering amount
  swDir = 0;
  cycleT = 99;
  cycleDur = 0.5;
  reloading = false;
  reloadT = 0;
  reloadTotal = 1;
  reloadFlags = [false, false, false];
  throwT = -1;
  throwCd = 0;
  grenades = 3;
  enemies: Enemy[] = [];
  pickups: Pickup[] = [];
  grenadeList: Grenade[] = [];
  pendingExplosions: { t: number; b: Barrel }[] = [];
  enemyId = 1;
  wave = 0;
  waveState: "idle" | "active" | "intermission" = "idle";
  intermission = 0;
  queue: EnemyType[] = [];
  spawnCd = 0;
  kills = 0;
  headshots = 0;
  score = 0;
  credits = 0;
  shotsFired = 0;
  shotsHit = 0;
  hitId = 0;
  hitKind = 0;
  indicators: { id: number; ang: number; t: number }[] = [];
  indId = 0;
  feed: FeedEntry[] = [];
  feedId = 0;
  bannerId = 0;
  banner = "";
  bannerSub = "";
  medal: Medal | null = null;
  medalId = 0;
  medalT = 0;
  combo = 0;
  comboT = 0;
  multiKills = 0;
  multiT = 0;
  best = 0;
  newBest = false;
  perks = { reload: false, speed: false, regen: false };
  matHands!: ReturnType<typeof makeHandMats>;
  tracerToggle = 0;
  flow = { x: 0, z: 0 };
  flowT = 0;
  radarRects: number[][] = [];
  survivedT = 0;
  blinkT = 0;

  constructor(container: HTMLElement, settings: Settings, cb: Callbacks, party: Party, profile: Profile) {
    this.container = container;
    this.settings = { ...DEFAULT_SETTINGS, ...settings, gfx: normaliseGfx(settings.gfx) };
    this.gfx = this.settings.gfx;
    this.cb = cb;
    this.party = party;
    this.profile = profile;
    try {
      this.best = Number(localStorage.getItem("irondust_best") || 0);
    } catch {
      this.best = 0;
    }
    const gfx = this.gfx;
    const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", stencil: false });
    r.shadowMap.enabled = gfx.shadows > 0;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.62;
    r.autoClear = false;
    r.domElement.style.display = "block";
    r.domElement.style.width = "100%";
    r.domElement.style.height = "100%";
    container.appendChild(r.domElement);
    this.renderer = r;

    this.camera = new THREE.PerspectiveCamera(this.settings.fov, container.clientWidth / container.clientHeight, 0.08, 4000);
    this.camera.rotation.order = "YXZ";
    this.scene.add(this.camera);
    this.viewCamera = new THREE.PerspectiveCamera(52, container.clientWidth / container.clientHeight, 0.01, 10);

    this.T = makeTextures(this.gfx.texQuality);
    this.matHands = makeHandMats(this.T);
    this.sunDir.setFromSphericalCoords(1, (90 - 17) * D2R, 112 * D2R);
    this.scene.fog = this.fogObj;
    this.sun = new THREE.DirectionalLight(0xffe8b8, 3.4);
    this.sun.castShadow = gfx.shadows === 1;
    if (gfx.shadows === 1) {
      this.sun.shadow.mapSize.set(gfx.shadowRes, gfx.shadowRes);
      const sc = this.sun.shadow.camera;
      sc.left = -48;
      sc.right = 48;
      sc.top = 48;
      sc.bottom = -48;
      sc.near = 1;
      sc.far = 260;
      this.sun.shadow.bias = -0.0003;
      this.sun.shadow.normalBias = 0.05;
    }
    this.scene.add(this.sun, this.sun.target);
    if (gfx.shadows >= 2) {
      this.csm = new CSM({
        maxFar: 170,
        cascades: gfx.shadows === 3 ? 4 : 3,
        mode: "practical",
        parent: this.scene,
        shadowMapSize: gfx.shadowRes,
        lightDirection: this.sunDir.clone().negate(),
        camera: this.camera,
        lightIntensity: 3.4,
        lightNear: 1,
        lightFar: 600,
        shadowBias: -0.0004,
      });
      this.csm.fade = true;
      for (const l of this.csm.lights) {
        l.color.set(0xffe8b8);
        l.shadow.normalBias = 0.04;
      }
      this.sun.visible = false;
    }
    this.hemi = new THREE.HemisphereLight(0xaec6f0, 0x8a7a52, 0.65);
    this.scene.add(this.hemi);
    this.muzzleLight = new THREE.PointLight(0xffd27a, 0, 22, 2);
    this.scene.add(this.muzzleLight);
    this.explLight = new THREE.PointLight(0xff9a40, 0, 60, 2);
    this.scene.add(this.explLight);

    this.viewHemi = new THREE.HemisphereLight(0xc8d8f0, 0x7a6a50, 1);
    this.viewScene.add(this.viewHemi);
    const vs = new THREE.DirectionalLight(0xffe9bc, 2.4);
    vs.position.copy(this.sunDir).multiplyScalar(5);
    this.viewSun = vs;
    this.viewScene.add(vs);
    this.viewFlashLight = new THREE.PointLight(0xffc860, 0, 2.5, 2);
    this.viewScene.add(this.viewFlashLight);
    this.viewScene.add(this.weaponRoot);

    this.world = new World(this.scene, this.T, getMap("compound"));
    this.weather = new Weather(this.scene);
    this.lobby = new Lobby(this.T);
    this.scene.add(this.lobby.group);
    this.stage = new Stage(this.T);
    this.scene.add(this.stage.group);
    this.fx = new FX(this.scene, this.T);
    this.fx.groundFn = (x, z, y) => this.world.groundAt(x, z, y + 0.3, 0.02, 0.5);
    this.fx.onCasingBounce = (p) => this.audio.casing(p);
    this.radarRects = this.world.colliders.filter((c) => c.solid && c.maxY - c.minY > 1.4 && c.maxX - c.minX > 0.7 && c.maxZ - c.minZ > 0.7 && !c.barrel).map((c) => [c.minX, c.minZ, c.maxX - c.minX, c.maxZ - c.minZ]);
    this.batchWorld();
    this.prep(this.scene);
    this.scene.addEventListener("childadded", (e) => this.prep(e.child));

    for (const def of WEAPONS) {
      const view = buildView(def, this.matHands);
      view.group.visible = false;
      this.weaponRoot.add(view.group);
      this.weapons.push({ def, view, ammo: def.mag, reserve: def.reserve, dmgLvl: 0, magLvl: 0 });
    }
    this.grenadeView = buildGrenadeView(this.matHands);
    this.grenadeView.visible = false;
    this.weaponRoot.add(this.grenadeView);

    this.mp = new MP(this, party);
    this.bind();
    this.audio.setVolumes(this.settings.volume, this.settings.sfxVolume, this.settings.musicVolume, this.settings.ambienceVolume);
    this.setView("menu");
    this.applyAtmosphere(this.world.map.atmo);
    this.applyGfx();
    this.resetGame();
    this.lastT = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  /** register materials of a sub-tree with CSM + the procedural PBR patch */
  prep(root: THREE.Object3D) {
    root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!m) return;
      for (const mat of Array.isArray(m) ? m : [m]) {
        const st = mat as THREE.MeshStandardMaterial;
        if (!st.isMeshStandardMaterial || this.prepared.has(mat)) continue;
        this.prepared.add(mat);
        const prev = st.onBeforeCompile;
        if (this.csm) {
          this.csm.setupMaterial(st);
          const csmFn = st.onBeforeCompile;
          st.onBeforeCompile = (sh, rr) => {
            prev?.call(st, sh, rr);
            csmFn.call(st, sh, rr);
          };
        }
        patchPBR(mat, { grime: 0.7 });
        mat.needsUpdate = true;
      }
    });
  }

  /** merge static world meshes per material + spatial cell: far fewer draw calls */
  batchWorld() {
    const grp = this.world.group;
    const skip = new Set<THREE.Object3D>(this.world.barrels.map((b) => b.mesh));
    const buckets = new Map<string, THREE.Mesh[]>();
    for (const c of [...grp.children]) {
      const m = c as THREE.Mesh;
      if (!m.isMesh || (m as unknown as { isInstancedMesh?: boolean }).isInstancedMesh || skip.has(m) || Array.isArray(m.material)) continue;
      const mat = m.material as THREE.Material;
      const geo = m.geometry;
      if (mat.transparent || !geo.index || !geo.attributes.uv || !geo.attributes.normal || geo.type === "PlaneGeometry" || !m.visible) continue;
      const key = `${mat.uuid}|${Math.floor(m.position.x / 40)}|${Math.floor(m.position.z / 40)}|${m.castShadow ? 1 : 0}${m.receiveShadow ? 1 : 0}`;
      let a = buckets.get(key);
      if (!a) buckets.set(key, (a = []));
      a.push(m);
    }
    for (const list of buckets.values()) {
      if (list.length < 2) continue;
      const geos = list.map((m) => {
        m.updateMatrix();
        const g = m.geometry.clone();
        g.applyMatrix4(m.matrix);
        return g;
      });
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) continue;
      const nm = new THREE.Mesh(merged, list[0].material);
      nm.castShadow = list[0].castShadow;
      nm.receiveShadow = list[0].receiveShadow;
      grp.add(nm);
      for (const m of list) {
        grp.remove(m);
        m.geometry.dispose();
      }
    }
  }

  later(fn: () => void, ms: number) {
    const id = window.setTimeout(() => {
      this.timeouts.delete(id);
      if (!this.disposed) fn();
    }, ms);
    this.timeouts.add(id);
  }

  /** apply (live) graphics settings */
  applyGfx() {
    const g = this.gfx;
    gfxUniforms.uWet.value = g.wet * this.mapWet;
    gfxUniforms.uDetail.value = [0.25, 0.6, 0.85, 1][g.texQuality] ?? 0.6;
    if (g.pipeline) {
      if (!this.pipe) this.pipe = new PostPipeline(this.renderer, g);
      else this.pipe.setConfig(g);
    } else if (this.pipe) {
      this.pipe.dispose();
      this.pipe = null;
    }
    this.scene.fog = g.pipeline && g.fog ? null : this.fogObj;
    const n = [0, 120, 260][g.particles];
    this.fx.dust.geometry.setDrawRange(0, n);
    this.fx.dust.visible = n > 0;
    const an = Math.min(g.anisotropy, this.renderer.capabilities.getMaxAnisotropy());
    setAnisotropy(this.scene, an);
    setAnisotropy(this.viewScene, an);
    this.weather.setLevel(g.particles);
    this.dyn.reset(g.renderScale);
    this.renderScale = g.renderScale;
    this.resize();
  }

  weatherOn = true;
  envRTs: THREE.WebGLRenderTarget[] = [];
  mapLayouts = new Map<string, { half: number; rects: number[][]; spawns: number[][] }>();

  /** apply a map's lighting / sky / fog / grading / weather */
  applyAtmosphere(a: Atmosphere) {
    const D2R = Math.PI / 180;
    this.sunDir.setFromSphericalCoords(1, (90 - a.sky.elevation) * D2R, a.sky.azimuth * D2R);
    const killObj = (root: THREE.Object3D) =>
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mt = m.material as THREE.Material | THREE.Material[] | undefined;
        if (mt) for (const x of Array.isArray(mt) ? mt : [mt]) x.dispose();
      });
    if (this.skyMesh) {
      this.scene.remove(this.skyMesh);
      killObj(this.skyMesh);
    }
    this.skyMesh = makeSky(a, this.sunDir);
    this.scene.add(this.skyMesh);
    // environment maps: one for the world, a "studio" variant with softbox cards for the weapon view-model
    for (const rt of this.envRTs) rt.dispose();
    this.envRTs = [];
    const pm = new THREE.PMREMGenerator(this.renderer);
    const bake = (studio: boolean) => {
      const sc = makeEnvScene(a, this.sunDir, studio);
      const rt = pm.fromScene(sc, 0.02);
      this.envRTs.push(rt);
      killObj(sc);
      return rt.texture;
    };
    this.scene.environment = bake(false);
    this.viewScene.environment = bake(true);
    pm.dispose();
    this.scene.environmentIntensity = a.envIntensity;
    this.viewScene.environmentIntensity = 0.55 + a.envIntensity * 0.55;
    // lights
    const sc = new THREE.Color(a.sunColor);
    this.sun.color.copy(sc);
    this.sun.intensity = a.sunIntensity;
    if (this.csm) {
      this.csm.lightDirection.copy(this.sunDir).negate().normalize();
      this.csm.lightIntensity = a.sunIntensity;
      for (const l of this.csm.lights) {
        l.color.copy(sc);
        l.intensity = a.sunIntensity;
      }
      this.csm.updateFrustums();
    }
    this.hemi.color.set(a.hemiSky);
    this.hemi.groundColor.set(a.hemiGround);
    this.hemi.intensity = a.hemiIntensity;
    this.viewHemi.color.set(a.hemiSky).lerp(new THREE.Color(0xffffff), 0.25);
    this.viewHemi.groundColor.set(a.hemiGround);
    this.viewHemi.intensity = 0.4 + a.hemiIntensity * 0.9;
    this.viewSun.color.copy(sc);
    this.viewSun.intensity = Math.max(1.5, a.sunIntensity * 0.7);
    this.viewSun.position.copy(this.sunDir).multiplyScalar(5);
    // fog + post
    this.fogObj.color.set(a.fog);
    this.fogObj.near = a.fogNear;
    this.fogObj.far = a.fogFar;
    this.hazeColor.set(a.fog);
    this.sunColor.copy(sc).multiplyScalar(0.8);
    this.renderer.toneMappingExposure = a.exposure;
    this.atmo.fogDensity = a.fogDensity;
    this.atmo.fogFall = a.fogFall;
    this.atmo.god = a.god;
    this.atmo.tintLo.setRGB(...a.tintLo);
    this.atmo.tintHi.setRGB(...a.tintHi);
    this.atmo.sat = a.sat;
    this.atmo.contrast = a.contrast;
    this.atmo.vig = a.vig;
    this.mapWet = a.wet;
    gfxUniforms.uWet.value = this.gfx.wet * a.wet;
    this.weatherOn = a.weather !== "none";
    this.weather.set(a.weather, a.weatherAmount, this.gfx.particles);
    this.weather.points.visible = this.weatherOn && this.gfx.particles > 0 && (this.view === "menu" || this.view === "game");
  }

  /** swap the playable map: rebuilds geometry, colliders, navigation and atmosphere */
  setMap(id: string) {
    const def = getMap(id);
    if (def.id === this.world.map.id) {
      this.mapId = def.id;
      return;
    }
    const old = this.world;
    this.scene.remove(old.group);
    old.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mt = m.material as THREE.Material | THREE.Material[] | undefined;
      if (mt) for (const x of Array.isArray(mt) ? mt : [mt]) x.dispose();
    });
    this.barrelBy.clear();
    this.world = new World(this.scene, this.T, def);
    this.mapId = def.id;
    this.radarRects = this.world.colliders.filter((c) => c.solid && c.maxY - c.minY > 1.4 && c.maxX - c.minX > 0.7 && c.maxZ - c.minZ > 0.7 && !c.barrel).map((c) => [c.minX, c.minZ, c.maxX - c.minX, c.maxZ - c.minZ]);
    this.batchWorld();
    this.prep(this.world.group);
    this.applyAtmosphere(def.atmo);
    this.applyGfx();
    this.setView(this.view);
    this.fx.reset();
  }

  /** top-down layout of a map for the selection screen (built headless, cached) */
  mapLayout(id: string) {
    let l = this.mapLayouts.get(id);
    if (l) return l;
    const def = getMap(id);
    const w = new World(null, this.T, def, false);
    const rects = w.colliders.filter((c) => c.solid && c.maxY - c.minY > 0.7 && c.maxX - c.minX > 0.3 && c.maxZ - c.minZ > 0.3 && c.maxX - c.minX < def.half * 1.5 && c.maxZ - c.minZ < def.half * 1.5).map((c) => [c.minX, c.minZ, c.maxX - c.minX, c.maxZ - c.minZ, c.maxY]);
    const spawns = [[def.spawn.x, def.spawn.z], ...w.spawnPoints.map((p) => [p.x, p.z])];
    w.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
    });
    l = { half: def.half, rects, spawns };
    this.mapLayouts.set(id, l);
    return l;
  }

  /* ------------------------------------------------------------ input */
  on(t: EventTarget, type: string, fn: (e: never) => void) {
    t.addEventListener(type, fn as EventListener);
    this.listeners.push([t, type, fn as EventListener]);
  }

  bind() {
    const el = this.renderer.domElement;
    const typing = (e: Event) => !!(e.target as HTMLElement | null)?.closest?.("input,textarea,select");
    this.on(window, "resize", () => this.resize());
    this.on(document, "keydown", (e: KeyboardEvent) => {
      if (typing(e)) return;
      const st = this.status;
      if (st !== "playing" && st !== "lobby") return;
      if (st === "playing" && ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab"].includes(e.code)) e.preventDefault();
      if (!e.repeat) {
        this.keys.add(e.code);
        if (st === "playing") this.onKey(e.code);
      }
    });
    this.on(document, "keyup", (e: KeyboardEvent) => this.keys.delete(e.code));
    this.on(document, "mousemove", (e: MouseEvent) => {
      if (this.status === "lobby") {
        if (this.lobbyDrag) {
          this.mp.lobbyCamYaw -= (e.movementX || 0) * 0.006;
          this.mp.lobbyCamPitch = clamp(this.mp.lobbyCamPitch + (e.movementY || 0) * 0.004, -0.05, 1.1);
        }
        return;
      }
      if (this.status !== "playing") return;
      if (this.locked || this.noLock) {
        this.mdx += e.movementX || 0;
        this.mdy += e.movementY || 0;
      }
    });
    this.on(document, "mousedown", (e: MouseEvent) => {
      if (this.status === "lobby") {
        if (e.target === el) this.lobbyDrag = true;
        return;
      }
      if (this.status !== "playing") return;
      if (!this.locked && !this.noLock) {
        this.requestLock();
        return;
      }
      if (e.button === 0) this.mouseL = true;
      if (e.button === 2) this.mouseR = true;
    });
    this.on(document, "mouseup", (e: MouseEvent) => {
      this.lobbyDrag = false;
      if (e.button === 0) {
        this.mouseL = false;
        this.triggerReady = true;
      }
      if (e.button === 2) this.mouseR = false;
    });
    this.on(el, "contextmenu", (e: Event) => e.preventDefault());
    this.on(document, "wheel", (e: WheelEvent) => {
      if (this.status === "playing") this.switchTo((this.cur + (e.deltaY > 0 ? 1 : -1) + this.weapons.length) % this.weapons.length);
      else if (this.status === "lobby" && e.target === el) this.mp.lobbyCamDist = clamp(this.mp.lobbyCamDist + e.deltaY * 0.004, 2.4, 9);
    });
    this.on(document, "pointerlockchange", () => {
      this.locked = document.pointerLockElement === el;
      if (this.locked) this.everLocked = true;
      if (!this.locked && this.status === "playing" && !this.noLock) this.setStatus("paused");
      if (!this.locked) {
        this.mouseL = this.mouseR = false;
        this.keys.clear();
      }
    });
    this.on(document, "pointerlockerror", () => {
      if (!this.everLocked && this.mode === "solo") {
        this.noLock = true;
        if (this.status === "paused" || this.status === "playing") this.setStatus("playing");
      }
    });
    this.on(window, "blur", () => {
      this.keys.clear();
      this.mouseL = this.mouseR = false;
      this.lobbyDrag = false;
    });
  }

  requestLock() {
    try {
      const p = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && p.catch) p.catch(() => undefined);
    } catch {
      /* ignore */
    }
  }

  setStatus(s: GameStatus) {
    if (this.status === s) return;
    this.status = s;
    this.cb.onStatus(s);
    this.emit();
  }

  start(mapId?: string) {
    this.audio.init();
    this.mode = "solo";
    this.setMap(mapId ?? this.mapId);
    this.resetGame();
    this.setView("game");
    this.setStatus("playing");
    this.requestLock();
    this.startWave(1);
  }

  resume() {
    this.audio.init();
    this.setStatus("playing");
    this.requestLock();
  }

  pause() {
    if (this.status === "playing") {
      if (document.pointerLockElement) document.exitPointerLock();
      this.setStatus("paused");
    }
  }

  toMenu() {
    if (document.pointerLockElement) document.exitPointerLock();
    this.mode = "solo";
    this.frozen = false;
    this.setMap("compound");
    this.resetGame();
    this.mp.exitLobby();
    this.setView("menu");
    this.setStatus("menu");
  }

  setView(v: "menu" | "character" | "lobby" | "game") {
    this.view = v;
    this.world.group.visible = v === "menu" || v === "game";
    this.weather.points.visible = (v === "menu" || v === "game") && this.weatherOn;
    this.lobby.group.visible = v === "lobby";
    this.stage.group.visible = v === "character";
    if (this.stageAvatar) this.stageAvatar.root.visible = v === "character";
    if (v !== "game") this.fx.reset();
    if (v === "menu") this.shotInit = false;
  }

  setShot(name: string) {
    this.menuShot = name;
  }

  openCharacter(profile: Profile) {
    this.profile = profile;
    this.audio.init();
    this.previewProfile(profile);
    this.setView("character");
    this.setStatus("character");
  }
  closeCharacter() {
    this.setView("menu");
    this.setStatus("menu");
  }

  /** update the studio preview (cheap when only colours / cosmetics change) */
  previewProfile(p: Profile) {
    this.profile = p;
    if (!this.stageAvatar || this.stageKey !== p.character) {
      if (this.stageAvatar) {
        this.stage.pivot.remove(this.stageAvatar.root);
        this.stageAvatar.dispose();
      }
      this.stageAvatar = buildAvatar(p, true);
      this.stageKey = p.character;
      this.stage.pivot.add(this.stageAvatar.root);
      this.stageAvatar.root.visible = this.view === "character";
    } else this.stageAvatar.setProfile(p);
  }
  stageRotate(dx: number) {
    this.stageYaw += dx * 0.011;
    this.stageIdle = 2.5;
  }
  stageZoom(dy: number) {
    this.stageDistT = clamp(this.stageDistT + dy * 0.003, 1.5, 6);
  }
  setStageZoom(v: number) {
    this.stageDistT = clamp(v, 1.5, 6);
  }

  enterLobby() {
    this.audio.init();
    this.mode = "solo";
    this.frozen = false;
    if (document.pointerLockElement) document.exitPointerLock();
    this.resetGame();
    this.setView("lobby");
    this.mp.enterLobby();
    this.setStatus("lobby");
  }

  /** both host and guests call this when the host starts / restarts a match */
  startNetMatch(mode: MpMode, mapId?: string) {
    this.audio.init();
    this.mode = mode;
    this.setMap(mapId ?? this.mapId);
    this.resetGame();
    const sp = this.mp.spawnFor(this.mp.selfId, mode);
    this.p.pos.set(sp.x, 0, sp.z);
    this.p.yaw = sp.yaw;
    this.mp.exitLobby();
    this.mp.beginMatch(mode);
    this.mp.setArmedAll(true);
    this.setView("game");
    this.frozen = true;
    this.setStatus("playing");
    this.requestLock();
  }

  showResults() {
    if (this.status === "results") return;
    if (document.pointerLockElement) document.exitPointerLock();
    this.mouseL = this.mouseR = false;
    this.keys.clear();
    this.setStatus("results");
  }

  revive(x: number, z: number, yaw: number, hp: number) {
    const p = this.p;
    p.dead = false;
    p.deadT = 0;
    p.hp = hp;
    p.armor = Math.max(p.armor, 30);
    p.pos.set(x, 0, z);
    p.vel.set(0, 0, 0);
    p.yaw = yaw;
    p.pitch = 0;
    p.roll = 0;
    p.sinceHurt = 99;
    this.dmgFlash = 0;
    this.kickPitch = this.kickYaw = 0;
    for (const w of this.weapons) w.reserve = Math.max(w.reserve, Math.ceil(w.def.mag * 2));
    if (this.status === "dead") {
      this.setStatus("playing");
      this.requestLock();
    }
  }

  applySettings(s: Settings) {
    this.settings = { ...s, gfx: normaliseGfx(s.gfx) };
    this.gfx = this.settings.gfx;
    this.audio.setVolumes(s.volume, s.sfxVolume, s.musicVolume, s.ambienceVolume);
    this.applyGfx();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    for (const [t, ty, fn] of this.listeners) t.removeEventListener(ty, fn);
    this.listeners = [];
    this.timeouts.forEach((t) => clearTimeout(t));
    this.timeouts.clear();
    if (document.pointerLockElement) document.exitPointerLock();
    this.mp.dispose();
    this.pipe?.dispose();
    this.weather.dispose();
    this.csm?.remove();
    this.csm?.dispose();
    this.audio.dispose();
    const kill = (root: THREE.Object3D) =>
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (!mat) return;
        for (const mm of Array.isArray(mat) ? mat : [mat]) {
          for (const v of Object.values(mm)) if (v && (v as THREE.Texture).isTexture) (v as THREE.Texture).dispose();
          mm.dispose();
        }
      });
    kill(this.scene);
    kill(this.viewScene);
    this.scene.environment?.dispose();
    for (const rt of this.envRTs) rt.dispose();
    this.lobby.dispose();
    this.stage.dispose();
    this.stageAvatar?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth,
      h = this.container.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, this.gfx.dpr);
    if (this.pipe) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
      this.pipe.resize(w * dpr, h * dpr, this.renderScale);
    } else {
      this.renderer.setPixelRatio(dpr * this.renderScale);
      this.renderer.setSize(w, h, false);
    }
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.viewCamera.aspect = w / h;
    this.viewCamera.updateProjectionMatrix();
    this.csm?.updateFrustums();
  }

  /* ------------------------------------------------------------ state */
  resetGame() {
    const p = this.p;
    const sp0 = this.world.map.spawn;
    p.pos.set(sp0.x, 0, sp0.z);
    p.vel.set(0, 0, 0);
    p.yaw = sp0.yaw;
    p.pitch = 0;
    p.hp = 100;
    p.armor = 50;
    p.dead = false;
    p.deadT = 0;
    p.crouch = 0;
    p.onGround = true;
    p.roll = 0;
    p.sinceHurt = 99;
    this.kickPitch = this.kickYaw = this.shake = this.dmgFlash = 0;
    for (const w of this.weapons) {
      w.dmgLvl = 0;
      w.magLvl = 0;
      w.ammo = w.def.mag;
      w.reserve = w.def.reserve;
    }
    this.perks = { reload: false, speed: false, regen: false };
    this.cur = 0;
    this.swTarget = -1;
    this.swDir = 0;
    this.swPhase = 0;
    this.reloading = false;
    this.throwT = -1;
    this.grenades = 3;
    this.fireCd = 0;
    this.ads = 0;
    for (const e of this.enemies) this.removeEnemy(e);
    this.enemies = [];
    for (const k of this.pickups) this.scene.remove(k.mesh);
    this.pickups = [];
    for (const g of this.grenadeList) this.scene.remove(g.mesh);
    this.grenadeList = [];
    this.pendingExplosions = [];
    for (const b of this.world.barrels) {
      if (b.exploded) {
        b.exploded = false;
        this.world.group.add(b.mesh);
        b.collider.dead = false;
        b.hp = b.explosive ? 30 : 9999;
      }
    }
    this.fx.reset();
    this.wave = 0;
    this.waveState = "idle";
    this.queue = [];
    this.kills = this.headshots = this.score = this.credits = this.shotsFired = this.shotsHit = 0;
    this.combo = 0;
    this.comboT = 0;
    this.feed = [];
    this.indicators = [];
    this.medal = null;
    this.banner = "";
    this.survivedT = 0;
    this.newBest = false;
    this.time = 0;
    this.zoomIntent = false;
    this.frozen = false;
    this.showWeapon();
    if (this.mode === "solo") this.spawnStartPickups();
  }

  spawnStartPickups() {
    this.spawnPickup("ammo", new THREE.Vector3(-3, 0, 46));
    this.spawnPickup("health", new THREE.Vector3(3, 0, 46));
  }

  get isGuest() {
    return this.mode !== "solo" && this.mp.active && !this.mp.isHost;
  }
  get selfId() {
    return this.mp.active ? this.mp.selfId : 0;
  }

  showWeapon() {
    this.weapons.forEach((w, i) => (w.view.group.visible = i === this.cur));
    this.grenadeView.visible = false;
  }

  get w(): PlayerWeapon {
    return this.weapons[this.cur];
  }
  magSize(w: PlayerWeapon) {
    return Math.round(w.def.mag * (1 + 0.3 * w.magLvl));
  }
  dmgOf(w: PlayerWeapon) {
    return w.def.damage * (1 + 0.14 * w.dmgLvl);
  }

  onKey(code: string) {
    if (this.p.dead) return;
    switch (code) {
      case "Digit1":
        return this.switchTo(0);
      case "Digit2":
        return this.switchTo(1);
      case "Digit3":
        return this.switchTo(2);
      case "Digit4":
        return this.switchTo(3);
      case "Digit5":
        return this.switchTo(4);
      case "KeyR":
        return this.startReload();
      case "KeyG":
        return this.throwGrenade();
      case "KeyP":
        return this.pause();
      case "KeyQ":
        return this.switchTo((this.cur + 1) % this.weapons.length);
      case "KeyB":
        if (this.waveState === "intermission") this.openShop();
        return;
    }
  }

  switchTo(i: number) {
    if (i === this.cur || this.swTarget >= 0 || i < 0 || i >= this.weapons.length || this.throwT >= 0) return;
    this.swTarget = i;
    this.swDir = 1;
    this.reloading = false;
    this.audio.click("switch");
  }

  /* ------------------------------------------------------------ shop */
  openShop() {
    if (this.waveState !== "intermission" || this.status !== "playing") return;
    this.setStatus("shop");
    if (document.pointerLockElement) document.exitPointerLock();
  }
  closeShop(deployNow = false) {
    if (this.status !== "shop") return;
    if (deployNow) this.intermission = 0.01;
    this.setStatus("playing");
    this.requestLock();
  }

  shopItems(): ShopItem[] {
    const items: ShopItem[] = [];
    const p = this.p;
    const add = (it: Omit<ShopItem, "canBuy" | "reason">, extra?: string) => {
      const can = this.credits >= it.cost && it.level < it.max && !extra;
      items.push({ ...it, canBuy: can, reason: it.level >= it.max ? "MAXED" : extra ?? (this.credits < it.cost ? "NEED CREDITS" : undefined) });
    };
    add({ id: "health", group: "SUPPLIES", name: "Trauma Kit", desc: "Restore 60 health", cost: 100, level: p.hp >= 100 ? 1 : 0, max: 1 });
    add({ id: "armor", group: "SUPPLIES", name: "Armor Plates", desc: "Restore armor to 100", cost: 120, level: p.armor >= 100 ? 1 : 0, max: 1 });
    add({ id: "ammo", group: "SUPPLIES", name: "Ammo Resupply", desc: "Refill reserve ammo for all weapons", cost: 150, level: this.weapons.every((w) => w.reserve >= w.def.maxReserve) ? 1 : 0, max: 1 });
    add({ id: "grenade", group: "SUPPLIES", name: "Frag Grenades x2", desc: "Carry up to 6", cost: 90, level: this.grenades >= 6 ? 1 : 0, max: 1 });
    const dmgCost = [350, 600, 900],
      magCost = [300, 550];
    for (const w of this.weapons) {
      add({ id: "dmg_" + w.def.id, group: w.def.name, name: "Hot Loads", desc: "+14% damage", cost: dmgCost[Math.min(w.dmgLvl, 2)], level: w.dmgLvl, max: 3 });
      add({ id: "mag_" + w.def.id, group: w.def.name, name: "Extended Mag", desc: "+30% magazine capacity", cost: magCost[Math.min(w.magLvl, 1)], level: w.magLvl, max: 2 });
    }
    add({ id: "perk_reload", group: "PERKS", name: "Speed Loader", desc: "Reload 30% faster", cost: 500, level: this.perks.reload ? 1 : 0, max: 1 });
    add({ id: "perk_speed", group: "PERKS", name: "Lightweight Kit", desc: "+10% movement speed", cost: 450, level: this.perks.speed ? 1 : 0, max: 1 });
    add({ id: "perk_regen", group: "PERKS", name: "Field Medic", desc: "Regenerate health up to 60 when out of combat", cost: 700, level: this.perks.regen ? 1 : 0, max: 1 });
    return items;
  }

  buy(id: string) {
    const it = this.shopItems().find((i) => i.id === id);
    if (!it || !it.canBuy) {
      this.audio.deny();
      return;
    }
    this.credits -= it.cost;
    const p = this.p;
    if (id === "health") p.hp = Math.min(100, p.hp + 60);
    else if (id === "armor") p.armor = 100;
    else if (id === "ammo") for (const w of this.weapons) w.reserve = w.def.maxReserve + w.magLvl * 10;
    else if (id === "grenade") this.grenades = Math.min(6, this.grenades + 2);
    else if (id === "perk_reload") this.perks.reload = true;
    else if (id === "perk_speed") this.perks.speed = true;
    else if (id === "perk_regen") this.perks.regen = true;
    else if (id.startsWith("dmg_")) this.weapons.find((w) => w.def.id === id.slice(4))!.dmgLvl++;
    else if (id.startsWith("mag_")) {
      const w = this.weapons.find((w) => w.def.id === id.slice(4))!;
      w.magLvl++;
      w.ammo = this.magSize(w);
    }
    this.audio.buy();
    this.emit();
  }

  /* ------------------------------------------------------------ loop */
  loop = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const rawDt = (now - this.lastT) / 1000;
    const dt = Math.min(rawDt, 0.05);
    this.lastT = now;
    this.lastDt = dt;
    this.frameN++;
    this.fpsAcc += dt;
    this.fpsFrames++;
    if (this.fpsAcc > 0.5) {
      this.fps = this.fpsFrames / this.fpsAcc;
      this.fpsAcc = 0;
      this.fpsFrames = 0;
    }
    if (this.gfx.dynRes) {
      const ns = this.dyn.feed(rawDt * 1000, this.gfx.renderScale, this.gfx.dynMin);
      if (ns !== null) {
        this.renderScale = ns;
        this.resize();
      }
    }
    const st = this.status;
    const sim = st === "playing" || st === "dead" || (this.mode !== "solo" && (st === "paused" || st === "shop" || st === "results"));
    if (sim) this.update(dt);
    else this.idleFrame(dt);
    this.mp.frame(dt);
    this.render();
    this.emitT += dt;
    const period = st === "menu" || st === "character" || st === "lobby" ? 0.5 : 0.05;
    if (this.emitT > period) {
      this.emitT = 0;
      this.emit();
    }
  };


  menuCamera(dt: number) {
    const t = this.time;
    const a = t * 0.045;
    let px: number, py: number, pz: number, lx: number, ly: number, lz: number, fov = 60;
    switch (this.menuShot) {
      case "multiplayer":
        px = -26 + Math.sin(t * 0.07) * 5;
        py = 2.4 + Math.sin(t * 0.11) * 0.3;
        pz = 44;
        lx = -46;
        ly = 2.8;
        lz = 24;
        fov = 52;
        break;
      case "settings":
        px = 52 * Math.cos(a * 0.6);
        py = 20 + Math.sin(a) * 2;
        pz = 52 * Math.sin(a * 0.6) + 10;
        lx = 0;
        ly = 3;
        lz = 0;
        fov = 55;
        break;
      case "credits":
        px = Math.sin(t * 0.03) * 10;
        py = 30 + Math.sin(t * 0.1) * 2;
        pz = 80;
        lx = 0;
        ly = 4;
        lz = -20;
        fov = 48;
        break;
      default:
        px = Math.sin(a) * 34;
        py = 7 + Math.sin(a * 2) * 1.5;
        pz = 30 + Math.cos(a) * 14;
        lx = -6 + Math.sin(a * 2) * 8;
        ly = 3;
        lz = -12;
    }
    _f.set(px, py, pz);
    _e.set(lx, ly, lz);
    if (!this.shotInit) {
      this.shotPos.copy(_f);
      this.shotLook.copy(_e);
      this.shotInit = true;
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    const k = 1 - Math.exp(-dt * 1.3);
    this.shotPos.lerp(_f, k);
    this.shotLook.lerp(_e, k);
    const cam = this.camera;
    cam.position.copy(this.shotPos);
    cam.position.y += Math.sin(t * 0.9) * 0.04;
    cam.lookAt(this.shotLook);
    if (Math.abs(cam.fov - fov) > 0.02) {
      cam.fov += (fov - cam.fov) * Math.min(1, dt * 2);
      cam.updateProjectionMatrix();
      this.csm?.updateFrustums();
    }
    cam.updateMatrixWorld(true);
  }

  stageCamera(dt: number) {
    this.stageDist += (this.stageDistT - this.stageDist) * Math.min(1, dt * 6);
    const av = this.stageAvatar;
    this.stageIdle -= dt;
    if (this.stageIdle <= 0) this.stageYaw += dt * 0.22;
    if (av) {
      av.root.rotation.y = lerpAngle(av.root.rotation.y, this.stageYaw + Math.PI, Math.min(1, dt * 9));
      av.animate(dt, 0, 0, false);
    }
    const t = clamp((6 - this.stageDist) / 4.5, 0, 1);
    _e.set(STAGE_POS.x, 0.18 + lerp(0.95, 1.6, t), STAGE_POS.z);
    _f.set(STAGE_POS.x + this.stageDist * 0.14, _e.y + lerp(0.3, 0.05, t), STAGE_POS.z + this.stageDist);
    const cam = this.camera;
    if (!this.shotInit) {
      cam.position.copy(_f);
      this.shotInit = true;
    }
    cam.position.lerp(_f, 1 - Math.exp(-dt * 7));
    cam.lookAt(_e);
    if (Math.abs(cam.fov - 36) > 0.05) {
      cam.fov = 36;
      cam.updateProjectionMatrix();
      this.csm?.updateFrustums();
    }
    cam.updateMatrixWorld(true);
    this.audio.setListener(cam.position, 0);
  }

  idleFrame(dt: number) {
    this.time += dt;
    gfxUniforms.uTime.value = this.time;
    if (this.status === "menu") this.menuCamera(dt);
    else if (this.status === "character") this.stageCamera(dt);
    this.fx.update(dt, this.camera.position);
    this.animateWorld(dt);
    this.updateSun(this.camera.position);
  }

  animateWorld(dt: number) {
    const w = this.world;
    const t = this.time;
    for (const f of w.flicker) f.mat.emissiveIntensity = f.base * (0.72 + 0.28 * Math.sin(t * 23 + f.seed) * Math.sin(t * 7.3 + f.seed * 2) + 0.1 * Math.sin(t * 61 + f.seed));
    for (const f of w.flickerLights) f.l.intensity = f.base * (0.78 + 0.22 * Math.sin(t * 19 + f.seed) * Math.sin(t * 5.1 + f.seed * 3));
    for (const a of w.anim) a(t, dt);
    this.blinkT += dt;
    if (this.world.blink) (this.world.blink.material as THREE.SpriteMaterial).opacity = Math.sin(this.blinkT * 3) > 0.6 ? 1 : 0.08;
  }

  render() {
    const r = this.renderer;
    const gameView = this.view === "game";
    this.weather.update(this.time, this.camera, this.pipe ? this.pipe.h : this.renderer.domElement.height);
    if (this.csm) {
      this.csm.update();
      const ls = this.csm.lights;
      for (let i = 0; i < ls.length; i++) {
        const sh = ls[i].shadow;
        sh.autoUpdate = false;
        sh.needsUpdate = i === 0 || this.frameN % (i + 1) === 0;
      }
    }
    if (this.pipe) {
      if (gameView && this.frameN % 5 === 0) {
        const c = this.camera;
        _f.set(0, 0, -1).transformDirection(c.matrixWorld);
        const h = this.world.raycast(c.position.x, c.position.y, c.position.z, _f.x, _f.y, _f.z, 120);
        this.focusDist += ((h ? h.t : 120) - this.focusDist) * 0.5;
      } else if (!gameView) this.focusDist = 8;
      this.pipe.render(this.scene, this.camera, { dt: this.lastDt, time: this.time, sunDir: this.sunDir, sunColor: this.sunColor, hazeColor: this.hazeColor, focus: this.focusDist, ads: this.ads, atmo: this.atmo });
    } else {
      r.clear();
      r.render(this.scene, this.camera);
    }
    const scoped = this.w.def.scope && this.ads > 0.93;
    if (gameView && (this.status === "playing" || this.status === "paused" || this.status === "shop") && !this.p.dead && !scoped) {
      r.clearDepth();
      r.render(this.viewScene, this.viewCamera);
    }
  }

  update(dt: number) {
    this.time += dt;
    gfxUniforms.uTime.value = this.time;
    if (!this.p.dead) this.survivedT += dt;
    this.updatePlayer(dt);
    this.updateCamera(dt);
    this.updateWeapon(dt);
    this.updateGrenades(dt);
    this.updateEnemies(dt);
    this.updateWaves(dt);
    this.updatePickups(dt);
    this.fx.update(dt, this.camera.position);
    this.animateWorld(dt);
    this.updateSun(this.p.pos);
    this.audio.setListener(this.camera.position, this.p.yaw);
    this.projScreen.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreen);
    this.muzzleLight.intensity = Math.max(0, this.muzzleLight.intensity - dt * 900);
    this.viewFlashLight.intensity = Math.max(0, this.viewFlashLight.intensity - dt * 30);
    this.explLight.intensity = Math.max(0, this.explLight.intensity - dt * 900);
    this.dmgFlash = Math.max(0, this.dmgFlash - dt * 1.6);
    this.shake = Math.max(0, this.shake - dt * 1.4);
    this.comboT = Math.max(0, this.comboT - dt);
    if (this.comboT <= 0) this.combo = 0;
    this.multiT -= dt;
    if (this.multiT <= 0) this.multiKills = 0;
    this.medalT -= dt;
    for (let i = this.pendingExplosions.length - 1; i >= 0; i--) {
      const e = this.pendingExplosions[i];
      e.t -= dt;
      if (e.t <= 0) {
        this.pendingExplosions.splice(i, 1);
        this.explodeBarrel(e.b);
      }
    }
    const now = performance.now();
    this.indicators = this.indicators.filter((d) => now - d.t < 2200);
    this.feed = this.feed.filter((f) => now - f.t < 6000);
  }

  updateSun(c: THREE.Vector3) {
    this.sun.position.set(c.x + this.sunDir.x * 140, c.y + this.sunDir.y * 140, c.z + this.sunDir.z * 140);
    this.sun.target.position.set(c.x, 0, c.z);
    this.sun.target.updateMatrixWorld();
  }

  /* ------------------------------------------------------------ player */
  updatePlayer(dt: number) {
    const p = this.p,
      k = this.keys;
    if (p.dead) {
      p.deadT += dt;
      p.vel.multiplyScalar(0.9);
      this.mdx = this.mdy = 0;
      if (p.deadT > 1.6 && document.pointerLockElement && this.mode === "solo") document.exitPointerLock();
      return;
    }
    if (this.frozen) {
      this.mdx = this.mdy = 0;
      p.vel.x = p.vel.z = 0;
      p.speed = 0;
      return;
    }
    // look
    const fovRatio = this.camera.fov / this.settings.fov;
    const sens = 0.0022 * this.settings.sens * fovRatio;
    p.yaw -= this.mdx * sens;
    p.pitch -= this.mdy * sens * (this.settings.invertY ? -1 : 1);
    p.pitch = clamp(p.pitch, -1.5, 1.5);
    this.swayX = lerp(this.swayX, clamp(-this.mdx * 0.0005, -0.03, 0.03), Math.min(1, dt * 12));
    this.swayY = lerp(this.swayY, clamp(this.mdy * 0.0005, -0.03, 0.03), Math.min(1, dt * 12));
    this.mdx = this.mdy = 0;

    // crouch
    const wantCrouch = k.has("ControlLeft") || k.has("KeyC");
    p.crouch = clamp(p.crouch + (wantCrouch ? 1 : -1) * dt * 7, 0, 1);
    p.h = lerp(STAND_H, CROUCH_H, p.crouch);
    p.eyeH = lerp(EYE_STAND, EYE_CROUCH, smooth(p.crouch));

    const fz = (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) - (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0);
    const rx = (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) - (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0);
    const moving = fz !== 0 || rx !== 0;
    const w = this.w;
    p.sprinting = k.has("ShiftLeft") && fz > 0 && p.crouch < 0.4 && this.ads < 0.4 && this.throwT < 0 && p.onGround;
    if (!p.sprinting && k.has("ShiftLeft") && fz > 0 && !p.onGround && p.speed > 6) p.sprinting = true;
    let speed = p.sprinting ? 7.6 : 4.7;
    if (p.crouch > 0.5) speed = 2.5;
    speed *= lerp(1, 0.62, this.ads) * w.def.speedMul * (this.perks.speed ? 1.1 : 1);
    if (rx !== 0 && fz === 0) speed *= 0.92;
    const sinY = Math.sin(p.yaw),
      cosY = Math.cos(p.yaw);
    let wx = -sinY * fz + cosY * rx,
      wz = -cosY * fz - sinY * rx;
    const wl = Math.hypot(wx, wz);
    if (wl > 0) {
      wx /= wl;
      wz /= wl;
    }
    const tx = moving ? wx * speed : 0,
      tz = moving ? wz * speed : 0;
    const accel = p.onGround ? (moving ? 60 : 48) : 7;
    p.vel.x += clamp(tx - p.vel.x, -accel * dt, accel * dt);
    p.vel.z += clamp(tz - p.vel.z, -accel * dt, accel * dt);
    if (k.has("Space") && p.onGround && p.crouch < 0.5) {
      p.vel.y = 6.6;
      p.onGround = false;
      this.audio.step(false);
    }
    p.pos.x += p.vel.x * dt;
    p.pos.z += p.vel.z * dt;
    this.world.resolve(p.pos, PR, p.h);
    p.speed = Math.hypot(p.vel.x, p.vel.z);
    // vertical
    p.vel.y -= 21 * dt;
    const wasAir = !p.onGround;
    p.pos.y += p.vel.y * dt;
    const g = this.world.groundAt(p.pos.x, p.pos.z, p.pos.y, PR * 0.8);
    if (p.pos.y <= g + 0.001) {
      if (wasAir && p.vel.y < -4) {
        p.landDip = Math.min(0.14, -p.vel.y * 0.012);
        this.audio.land();
        this.shake = Math.max(this.shake, 0.08);
      }
      p.pos.y = g;
      p.vel.y = 0;
      p.onGround = true;
    } else if (p.onGround && p.pos.y - g < 0.12 && p.vel.y <= 0) {
      p.pos.y = g;
      p.vel.y = 0;
    } else p.onGround = false;
    const ceil = this.world.ceilingAbove(p.pos.x, p.pos.z, p.pos.y, PR * 0.8);
    if (p.pos.y + p.h > ceil) {
      p.pos.y = ceil - p.h;
      if (p.vel.y > 0) p.vel.y = 0;
    }
    p.landDip = Math.max(0, p.landDip - dt * 0.6);

    // footsteps / bob
    if (p.onGround && p.speed > 0.5) {
      p.bobT += dt * p.speed * (p.sprinting ? 1.35 : 1.55);
      p.stepAcc += p.speed * dt;
      const stride = p.sprinting ? 2.6 : p.crouch > 0.5 ? 1.8 : 2.0;
      if (p.stepAcc > stride) {
        p.stepAcc = 0;
        if (p.crouch < 0.5) this.audio.step(p.sprinting);
      }
    }
    this.sprintT = lerp(this.sprintT, p.sprinting ? 1 : 0, Math.min(1, dt * 9));
    p.sinceHurt += dt;
    if (this.perks.regen && p.sinceHurt > 5 && p.hp < 60) p.hp = Math.min(60, p.hp + 7 * dt);
    if (p.hp < 30 && p.hp > 0) {
      p.heartT -= dt;
      if (p.heartT <= 0) {
        p.heartT = 0.35 + (p.hp / 30) * 0.7;
        this.audio.heartbeat();
      }
    }
  }

  updateCamera(dt: number) {
    const p = this.p,
      cam = this.camera;
    const bob = p.onGround && p.speed > 0.5 ? Math.sin(p.bobT * 2) * 0.035 * Math.min(1, p.speed / 4.7) * (1 - this.ads * 0.8) : 0;
    let y = p.pos.y + p.eyeH + bob - p.landDip;
    let roll = Math.sin(p.bobT) * 0.004 * Math.min(1, p.speed / 4) - (p.vel.x * Math.cos(p.yaw) - p.vel.z * Math.sin(p.yaw)) * 0.0016;
    if (p.dead) {
      const t = Math.min(1, p.deadT / 0.9);
      y = p.pos.y + lerp(p.eyeH, 0.3, t * t);
      roll = t * 0.9;
    }
    cam.position.set(p.pos.x, y, p.pos.z);
    // recoil recovery
    this.kickPitch = lerp(this.kickPitch, 0, Math.min(1, dt * 7));
    this.kickYaw = lerp(this.kickYaw, 0, Math.min(1, dt * 7));
    const sh = this.shake;
    const shx = (Math.random() - 0.5) * sh * 0.06,
      shy = (Math.random() - 0.5) * sh * 0.06;
    cam.rotation.set(p.pitch + this.kickPitch + shx, p.yaw + this.kickYaw + shy, roll + (Math.random() - 0.5) * sh * 0.03);
    const w = this.w.def;
    const base = this.settings.fov + this.sprintT * 6;
    const fov = lerp(base, w.adsFov, smooth(this.ads));
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
      this.csm?.updateFrustums();
    }
    cam.updateMatrixWorld(true);
  }

  hurtPlayer(dmg: number, from: THREE.Vector3 | null, by = -1) {
    const p = this.p;
    if (p.dead || this.frozen) return;
    this.mp.lastHitBy = by;
    const absorbed = Math.min(p.armor, dmg * 0.6);
    p.armor -= absorbed;
    p.hp -= dmg - absorbed;
    p.sinceHurt = 0;
    this.dmgFlash = Math.min(1, this.dmgFlash + 0.25 + dmg * 0.02);
    this.shake = Math.min(1, this.shake + 0.15 + dmg * 0.01);
    this.audio.hurt();
    if (from) {
      const dx = from.x - p.pos.x,
        dz = from.z - p.pos.z;
      const worldAng = Math.atan2(dx, -dz); // 0 = -z (north)
      const rel = worldAng + p.yaw;
      this.indicators.push({ id: this.indId++, ang: rel, t: performance.now() });
    }
    if (p.hp <= 0) this.killPlayer();
  }

  killPlayer() {
    const p = this.p;
    p.hp = 0;
    p.dead = true;
    p.deadT = 0;
    this.mouseL = this.mouseR = false;
    this.reloading = false;
    if (this.mode !== "solo") {
      if (this.mp.isHost) this.mp.onPlayerDied(this.selfId, this.mp.lastHitBy);
      else this.mp.emit({ t: "died", by: this.mp.lastHitBy });
      this.pushFeed("YOU ARE DOWN", "warn");
      this.setStatus("dead");
      return;
    }
    this.newBest = this.score > this.best;
    if (this.newBest) {
      this.best = this.score;
      try {
        localStorage.setItem("irondust_best", String(this.best));
      } catch {
        /* ignore */
      }
    }
    this.setStatus("dead");
  }

  /* ------------------------------------------------------------ weapons */
  startReload() {
    const w = this.w;
    if (this.reloading || this.swTarget >= 0 || this.throwT >= 0) return;
    if (w.ammo >= this.magSize(w) || w.reserve <= 0) return;
    this.reloading = true;
    this.reloadT = 0;
    this.reloadStartAmmo = w.ammo;
    const mul = this.perks.reload ? 0.7 : 1;
    if (w.def.shellPerReload) {
      this.reloadTotal = 0.4 * mul + (this.magSize(w) - w.ammo) * w.def.reload * mul;
    } else this.reloadTotal = w.def.reload * mul * (w.ammo > 0 ? 0.88 : 1);
    this.reloadFlags = [false, false, false];
  }

  updateWeapon(dt: number) {
    const p = this.p;
    const w = this.w;
    const def = w.def;
    const view = w.view;
    this.fireCd = Math.max(0, this.fireCd - dt);
    this.throwCd = Math.max(0, this.throwCd - dt);
    this.cycleT += dt;
    this.kick = lerp(this.kick, 0, Math.min(1, dt * 14));
    this.bloom = Math.max(0, this.bloom - dt * 2.2);

    // switching
    if (this.swDir === 1) {
      this.swPhase += dt / 0.16;
      if (this.swPhase >= 1) {
        this.swPhase = 1;
        this.cur = this.swTarget;
        this.swTarget = -1;
        this.swDir = -1;
        this.showWeapon();
        this.cycleT = 99;
      }
    } else if (this.swDir === -1) {
      this.swPhase -= dt / 0.2;
      if (this.swPhase <= 0) {
        this.swPhase = 0;
        this.swDir = 0;
      }
    }
    const busy = this.swDir !== 0 || this.throwT >= 0 || p.dead;

    // ADS
    const wantAds = this.mouseR && !busy && this.sprintT < 0.3 && !(this.reloading && !def.scope) && !p.dead;
    if (wantAds !== this.zoomIntent) {
      this.zoomIntent = wantAds;
      this.emit(); // crosshair state must flip immediately
    }
    const target = wantAds ? 1 : 0;
    this.ads = clamp(this.ads + Math.sign(target - this.ads) * (dt / Math.max(0.05, def.adsTime)), 0, 1);
    if (Math.abs(this.ads - target) < 0.001) this.ads = target;

    // reload
    if (this.reloading) {
      this.reloadT += dt;
      const t = this.reloadT / this.reloadTotal;
      if (def.shellPerReload) {
        const mul = this.perks.reload ? 0.7 : 1;
        const per = def.reload * mul;
        const start = 0.4 * mul;
        if (this.reloadT > start) {
          const idx = Math.floor((this.reloadT - start) / per);
          const loaded = idx; // shells inserted so far
          const shouldHave = this.reloadStartAmmo + loaded;
          if (w.ammo < shouldHave && w.ammo < this.magSize(w) && w.reserve > 0) {
            w.ammo++;
            w.reserve--;
            this.audio.click("magin");
          }
        }
        if (t >= 1 || w.ammo >= this.magSize(w) || w.reserve <= 0) {
          this.reloading = false;
          this.audio.click("pump");
          this.cycleT = 0;
        }
      } else {
        if (t > 0.25 && !this.reloadFlags[0]) {
          this.reloadFlags[0] = true;
          this.audio.click("magout");
        }
        if (t > 0.62 && !this.reloadFlags[1]) {
          this.reloadFlags[1] = true;
          this.audio.click("magin");
        }
        if (t > 0.85 && !this.reloadFlags[2]) {
          this.reloadFlags[2] = true;
          if (def.id !== "pistol") this.audio.click("bolt");
        }
        if (t >= 1) {
          const need = this.magSize(w) - w.ammo;
          const take = Math.min(need, w.reserve);
          w.ammo += take;
          w.reserve -= take;
          this.reloading = false;
        }
      }
    }

    // firing
    const canFire = !busy && this.sprintT < 0.5 && this.fireCd <= 0 && (!this.reloading || def.shellPerReload);
    if (this.mouseL && canFire && (def.auto || this.triggerReady)) {
      if (w.ammo > 0) {
        if (this.reloading) this.reloading = false;
        this.fire(w);
        if (!def.auto) this.triggerReady = false;
      } else if (this.triggerReady || def.auto) {
        this.triggerReady = false;
        this.audio.click("empty");
        this.fireCd = 0.25;
        if (w.reserve > 0) this.startReload();
      }
    }
    if (w.ammo <= 0 && !this.reloading && w.reserve > 0 && this.fireCd <= 0 && !busy && !this.mouseL) this.startReload();

    // muzzle flash
    this.flashT -= dt;
    view.flash.visible = this.flashT > 0;
    if (this.flashT > 0) {
      view.flash.rotation.z = Math.random() * 6.28;
      const fs = 0.85 + Math.random() * 0.5;
      view.flash.scale.setScalar((view.flash.userData.base ?? (view.flash.userData.base = view.flash.scale.x)) * fs);
    }

    // grenade throw
    if (this.throwT >= 0) {
      this.throwT += dt;
      if (this.throwT > 0.38 && !this.grenadeView.userData.thrown) {
        this.grenadeView.userData.thrown = true;
        this.launchGrenade();
      }
      if (this.throwT > 0.75) {
        this.throwT = -1;
        this.grenadeView.visible = false;
        w.view.group.visible = true;
        this.swPhase = 0.6;
        this.swDir = -1;
      }
    }

    this.poseWeapon(dt);
  }

  reloadStartAmmo = 0;

  fire(w: PlayerWeapon) {
    const def = w.def;
    const p = this.p;
    w.ammo--;
    this.shotsFired++;
    this.fireCd = def.interval;
    this.audio.gun(def.sound);
    this.flashT = 0.05;
    this.muzzleLight.intensity = 400;
    this.viewFlashLight.intensity = 7;
    this.cycleT = 0;
    this.cycleDur = def.id === "sniper" ? 0.7 : def.id === "shotgun" ? 0.55 : 0.12;

    const cam = this.camera;
    // spread
    const moving = Math.min(1, p.speed / 6);
    let spread = lerp(def.hipSpread, def.adsSpread, smooth(this.ads));
    spread *= 1 + this.bloom * 0.6 + moving * (def.scope ? 3 : 0.8) + (p.onGround ? 0 : 1.5);
    if (p.crouch > 0.5) spread *= 0.75;
    this.bloom = Math.min(2.2, this.bloom + (def.id === "shotgun" || def.scope ? 0 : 0.14));
    const spreadRad = spread * D2R;

    const fwd = new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld);
    const rgt = new THREE.Vector3(1, 0, 0).transformDirection(cam.matrixWorld);
    const upv = new THREE.Vector3(0, 1, 0).transformDirection(cam.matrixWorld);
    const origin = cam.position.clone();

    // muzzle world position (approx via view model)
    const mz = this.muzzleWorld(w);
    let anyHit = false;
    for (let i = 0; i < def.pellets; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.sqrt(Math.random()) * Math.tan(spreadRad);
      const dir = fwd.clone().addScaledVector(rgt, Math.cos(ang) * rad).addScaledVector(upv, Math.sin(ang) * rad).normalize();
      if (this.shootRay(origin, dir, w, mz, i)) anyHit = true;
    }
    if (anyHit) this.shotsHit++;
    this.fx.muzzleSmoke(mz, fwd, def.id === "shotgun" ? 4 : 1);
    this.mp.sendShot(this.cur, mz, this.lastShotEnd);

    // recoil
    const adsK = lerp(1, 0.6, this.ads);
    const kp = def.recoil * adsK * rr(0.8, 1.2) * D2R;
    p.pitch += kp * 0.55;
    this.kickPitch += kp * 0.45;
    const ky = (Math.random() - 0.5) * 2 * def.recoilH * adsK * D2R;
    p.yaw += ky * 0.5;
    this.kickYaw += ky * 0.5;
    this.kick = Math.min(1.6, this.kick + 1);
    this.shake = Math.min(1, this.shake + def.recoil * 0.015);

    // casing
    {
      const ep = this.w.view.eject.getWorldPosition(new THREE.Vector3());
      const wp = cam.localToWorld(ep);
      const vel = rgt.clone().multiplyScalar(rr(1.5, 2.8)).addScaledVector(upv, rr(1.2, 2.2)).addScaledVector(fwd, rr(-0.5, 0.5));
      if (def.id !== "shotgun") this.fx.casing(wp, vel);
      else this.later(() => this.fx.casing(wp, vel), 350);
    }
    if (def.id === "sniper") this.later(() => this.audio.click("bolt"), 350);
    if (def.id === "shotgun" && w.ammo > 0) this.later(() => this.audio.click("pump"), 320);
  }

  muzzleWorld(w: PlayerWeapon): THREE.Vector3 {
    const v = w.view.muzzle.getWorldPosition(new THREE.Vector3());
    // view-space (viewCamera at origin) -> world via main camera
    return this.camera.localToWorld(v);
  }

  /** fire one ray from the player; returns true if an enemy was hit */
  shootRay(o: THREE.Vector3, d: THREE.Vector3, w: PlayerWeapon, muzzle: THREE.Vector3, idx: number): boolean {
    const def = w.def;
    const maxT = 500;
    const wh = this.world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, maxT);
    const tWall = wh ? wh.t : maxT;
    let bestE: Enemy | null = null,
      bestT = tWall,
      head = false;
    for (const e of this.enemies) {
      if (e.state !== "alive") continue;
      const hit = this.rayEnemy(e, o, d, bestT);
      if (hit && hit.t < bestT) {
        bestT = hit.t;
        bestE = e;
        head = hit.head;
      }
    }
    let pvp: { id: number; t: number; head: boolean } | null = null;
    if (this.mode === "duel" && this.mp.active) {
      const h = this.mp.rayRemotes(o, d, bestT);
      if (h && h.t < bestT) {
        pvp = h;
        bestT = h.t;
        bestE = null;
      }
    }
    const hitP = d.clone().multiplyScalar(bestT).add(o);
    if (idx === 0) this.lastShotEnd.copy(hitP);
    if (idx < 3 && (def.pellets > 1 || ++this.tracerToggle % 2 === 0 || def.scope) && !(this.ads > 0.6 && !def.scope)) this.fx.tracer(muzzle, hitP, 0xffe0a0, 320, 4);
    const falloff = bestT <= def.falloff ? 1 : Math.max(0.35, 1 - (bestT - def.falloff) / def.falloff);
    if (pvp) {
      const dmg = this.dmgOf(w) * (pvp.head ? def.headMult : 1) * falloff;
      this.fx.blood(hitP, d, pvp.head ? 9 : 5, pvp.head);
      this.audio.impact("flesh", hitP);
      this.hitId++;
      this.hitKind = pvp.head ? 1 : 0;
      this.audio.hitMarker(pvp.head, false);
      if (this.mp.isHost) this.dmgPlayer(pvp.id, dmg, this.mp.selfId);
      else this.mp.emit({ t: "pvp", to: pvp.id, d: dmg, h: pvp.head });
      return true;
    }
    if (bestE) {
      const dmg = this.dmgOf(w) * (head ? def.headMult : 1) * falloff;
      this.fx.blood(hitP, d, head ? 9 : 5, head);
      this.audio.impact("flesh", hitP);
      this.dealEnemyDamage(bestE, dmg, head, bestT);
      return true;
    }
    if (wh) {
      const nrm = new THREE.Vector3(wh.nx, wh.ny, wh.nz);
      const kind = wh.box ? wh.box.kind : "sand";
      this.fx.impact(hitP, nrm, kind);
      this.fx.decal(hitP, nrm, 0.1 + Math.random() * 0.06);
      if (idx < 2) this.audio.impact(kind, hitP);
      if (wh.box?.barrel) this.hitBarrel(wh.box.barrel, this.dmgOf(w));
    }
    return false;
  }

  /** damage dealt by the local player to an enemy (guests only send a claim to the host) */
  dealEnemyDamage(e: Enemy, dmg: number, head: boolean, dist: number) {
    if (this.isGuest) {
      this.mp.emit({ t: "hit", e: e.id, d: Math.round(dmg), h: head, dist: Math.round(dist) });
      this.hitId++;
      this.hitKind = head ? 1 : 0;
      this.audio.hitMarker(head, false);
      this.audio.enemyHurt(e.pos);
      e.flinch = 0.2;
    } else this.damageEnemy(e, dmg, head, "bullet", dist, this.selfId);
  }

  hitBarrel(b: Barrel, dmg: number) {
    if (this.isGuest) this.mp.emit({ t: "bar", i: this.world.barrels.indexOf(b), d: dmg });
    else this.damageBarrel(b, dmg, this.selfId);
  }

  /** host: apply damage to a (possibly remote) player */
  dmgPlayer(id: number, dmg: number, by: number) {
    if (id === this.selfId) return this.hurtPlayer(dmg, this.posOfPlayer(by), by);
    const src = this.posOfPlayer(by);
    this.mp.toPlayer(id, { t: "dmg", d: dmg, x: src?.x ?? 0, z: src?.z ?? 0, by });
  }
  posOfPlayer(id: number): THREE.Vector3 | null {
    if (id === this.selfId) return this.p.pos;
    return this.mp.remotes.get(id)?.pos ?? null;
  }
  hurtTarget(tg: { pos: THREE.Vector3; id?: number }, dmg: number, from: THREE.Vector3) {
    if (tg === (this.p as unknown)) this.hurtPlayer(dmg, from, -1);
    else if (tg.id !== undefined) this.mp.toPlayer(tg.id, { t: "dmg", d: dmg, x: from.x, z: from.z, by: -1 });
  }

  rayEnemy(e: Enemy, o: THREE.Vector3, d: THREE.Vector3, maxT: number): { t: number; head: boolean } | null {
    const h = e.rig.height,
      s = e.rig.scale;
    _e.set(e.pos.x, e.pos.y + h - 0.13 * s, e.pos.z);
    const th = raySphere(o, d, _e, 0.19 * s, maxT);
    const tb = rayCyl(o, d, e.pos.x, e.pos.z, 0.33 * s, e.pos.y + 0.02, e.pos.y + h * 0.8, maxT);
    if (th >= 0 && (tb < 0 || th <= tb + 0.15)) return { t: th, head: true };
    if (tb >= 0) return { t: tb, head: false };
    return null;
  }

  /** compute view-model transform */
  poseWeapon(dt: number) {
    const w = this.w,
      def = w.def,
      v = w.view;
    const p = this.p;
    const ads = smooth(this.ads);
    const root = this.weaponRoot;
    if (this.throwT >= 0) {
      const t = this.throwT;
      const pull = smooth(clamp(t / 0.38, 0, 1));
      const swing = smooth(clamp((t - 0.38) / 0.16, 0, 1));
      const away = smooth(clamp((t - 0.55) / 0.2, 0, 1));
      root.position.set(0, 0, 0);
      root.rotation.set(0, 0, 0);
      this.grenadeView.position.set(0.14 - swing * 0.04, -0.26 + pull * 0.14 - away * 0.3, -0.62 + pull * 0.1 - swing * 0.25);
      this.grenadeView.rotation.set(pull * 0.5 - swing * 1.4, 0, 0);
      void dt;
      return;
    }
    const hip = def.hipPos,
      ap = def.adsPos;
    let x = lerp(hip[0], ap[0], ads),
      y = lerp(hip[1], ap[1], ads),
      z = lerp(hip[2], ap[2], ads);
    let rx = 0,
      ry = 0,
      rz = 0;
    const k = Math.min(1.6, p.speed / 4.7) * (p.onGround ? 1 : 0.1) * (1 - ads * 0.85);
    x += Math.sin(p.bobT) * 0.007 * k + this.swayX * (1 - ads * 0.7);
    y += Math.abs(Math.cos(p.bobT)) * -0.006 * k + this.swayY * (1 - ads * 0.7) - p.landDip * 0.5;
    rz += Math.sin(p.bobT) * 0.012 * k + this.swayX * 0.8;
    // idle breathing
    y += Math.sin(this.time * 1.6) * 0.0012 * (1 - ads * 0.6);
    // recoil
    const kk = this.kick;
    z += kk * (def.id === "shotgun" ? 0.07 : def.id === "sniper" ? 0.06 : 0.03) * (1 - ads * 0.4);
    rx += kk * (def.id === "shotgun" ? 0.12 : 0.05) * (1 - ads * 0.5);
    y += kk * 0.004;
    // sprint
    const sp = smooth(this.sprintT);
    x += -0.09 * sp;
    y += -0.07 * sp;
    z += 0.02 * sp;
    rx += -0.45 * sp;
    ry += 0.75 * sp;
    rz += 0.15 * sp;
    // reload pose
    let magOff = 0;
    if (this.reloading) {
      if (def.shellPerReload) {
        const tt = Math.min(1, this.reloadT / 0.3);
        const ph = ((this.reloadT / def.reload) % 1) * Math.PI;
        rz += -0.4 * tt;
        rx += 0.25 * tt;
        y += -0.04 * tt;
        x += -0.03 * tt;
        v.lhand.position.set(v.lhandBase.x, v.lhandBase.y - 0.05 * tt - Math.sin(ph) * 0.03, v.lhandBase.z + 0.1 * tt);
      } else {
        const t = clamp(this.reloadT / this.reloadTotal, 0, 1);
        const tilt = Math.sin(Math.PI * t);
        rz += -0.55 * tilt;
        rx += 0.18 * tilt;
        y += -0.05 * tilt;
        x += -0.02 * tilt;
        magOff = t < 0.25 ? 0 : t < 0.4 ? (t - 0.25) / 0.15 : t < 0.55 ? 1 : t < 0.72 ? 1 - (t - 0.55) / 0.17 : 0;
        const seat = t > 0.66 && t < 0.78 ? Math.sin(((t - 0.66) / 0.12) * Math.PI) : 0;
        y += -0.008 * seat;
        rx += 0.04 * seat;
        const hand = def.id === "pistol" ? 0.06 : 0.12;
        v.lhand.position.set(v.lhandBase.x, v.lhandBase.y - magOff * hand, v.lhandBase.z + (def.id === "pistol" ? 0 : -magOff * 0.0));
      }
    } else {
      v.lhand.position.copy(v.lhandBase);
    }
    // switching
    const sw = smooth(this.swPhase);
    y += -0.28 * sw;
    rx += -0.7 * sw;
    ry += 0.3 * sw;
    // strafing roll + vertical-velocity lag give the weapon weight
    const cy = Math.cos(p.yaw),
      sy = Math.sin(p.yaw);
    const lat = p.vel.x * cy - p.vel.z * sy;
    rz += -clamp(lat, -7, 7) * 0.0035 * (1 - ads * 0.8);
    rx += clamp(p.vel.y, -8, 8) * 0.004 * (1 - ads * 0.8);
    x += clamp(lat, -7, 7) * -0.0012 * (1 - ads * 0.8);
    // critically-damped spring toward the target pose: natural overshoot on recoil, landing and weapon switches
    const tgt = [x, y, z, rx, ry, rz];
    const S = this.ps,
      V = this.pv;
    if (!this.psInit) {
      for (let i = 0; i < 6; i++) S[i] = tgt[i];
      this.psInit = true;
    }
    const sdt = Math.min(dt, 0.033);
    for (let i = 0; i < 6; i++) {
      const stiff = i < 3 ? 420 : 320,
        damp = i < 3 ? 34 : 28;
      V[i] += ((tgt[i] - S[i]) * stiff - V[i] * damp) * sdt;
      S[i] += V[i] * sdt;
    }
    root.position.set(S[0], S[1], S[2]);
    root.rotation.set(S[3], S[4], S[5]);

    // moving parts
    if (v.mag && v.magBase) {
      v.mag.position.copy(v.magBase);
      v.mag.position.y -= magOff * 0.22;
      v.mag.visible = magOff < 0.9 || def.id === "pistol";
      if (magOff > 0 && magOff < 1) v.mag.position.z += 0.0;
    }
    if (v.mover && v.moverBase) {
      v.mover.position.copy(v.moverBase);
      let back = 0;
      if (v.moverKind === "slide") {
        back = this.cycleT < 0.12 ? Math.sin((this.cycleT / 0.12) * Math.PI * 0.5) * 0.035 : Math.max(0, 0.035 * (1 - (this.cycleT - 0.12) / 0.08));
        if (w.ammo === 0 && !this.reloading) back = 0.035;
      } else if (v.moverKind === "pump") {
        const c = clamp((this.cycleT - 0.22) / 0.4, 0, 1);
        back = Math.sin(c * Math.PI) * 0.09;
        v.lhand.position.z += back;
        v.lhand.position.y += 0;
      } else {
        const c = clamp((this.cycleT - 0.25) / 0.45, 0, 1);
        back = Math.sin(c * Math.PI) * 0.07;
        if (this.reloading && !def.shellPerReload) {
          const rt = clamp(this.reloadT / this.reloadTotal, 0, 1);
          back += rt > 0.8 && rt < 0.92 ? Math.sin(((rt - 0.8) / 0.12) * Math.PI) * 0.045 : 0;
        }
        if (def.id === "sniper") v.mover.position.x += 0;
      }
      v.mover.position.z -= back;
    }
    // scoped sniper: hide model parts
    for (const sp2 of v.scopeParts) sp2.visible = true;
    void dt;
  }

  /* ------------------------------------------------------------ grenades */
  throwGrenade() {
    if (this.grenades <= 0 || this.throwT >= 0 || this.throwCd > 0 || this.swDir !== 0 || this.p.dead) return;
    this.throwT = 0;
    this.reloading = false;
    this.grenadeView.userData.thrown = false;
    this.grenadeView.visible = true;
    this.w.view.group.visible = false;
    this.audio.click("pin");
    this.throwCd = 1.2;
  }

  launchGrenade() {
    this.grenades--;
    const cam = this.camera;
    _f.set(0, 0, -1).transformDirection(cam.matrixWorld);
    const pos = cam.position.clone().addScaledVector(_f, 0.5);
    pos.y -= 0.15;
    const vel = _f.clone().multiplyScalar(17).add(new THREE.Vector3(0, 3.6 + Math.max(0, this.p.pitch) * 3, 0)).addScaledVector(this.p.vel, 0.6);
    const id = this.mp.active ? this.mp.newId() : 0;
    this.spawnGrenade(id, pos, vel, this.selfId, this.isGuest);
    if (this.mode !== "solo") this.mp.emit({ t: this.isGuest ? "gren" : "gs", id, p: [pos.x, pos.y, pos.z], v: [vel.x, vel.y, vel.z], o: this.selfId });
    this.audio.noise(0.15, { type: "bandpass", freq: 1200, freqEnd: 400, gain: 0.3, decay: 0.12 });
  }

  spawnGrenade(id: number, pos: THREE.Vector3, vel: THREE.Vector3, owner: number, net: boolean) {
    const m = cloneModel("grenade");
    prepGun(m, true);
    m.scale.setScalar(1.4);
    this.scene.add(m);
    m.position.copy(pos);
    this.grenadeList.push({ id, net, owner, mesh: m, pos: pos.clone(), vel: vel.clone(), fuse: 2.6, tick: 0, spin: new THREE.Vector3(rr(-8, 8), rr(-8, 8), rr(-8, 8)) });
  }

  updateGrenades(dt: number) {
    for (let i = this.grenadeList.length - 1; i >= 0; i--) {
      const g = this.grenadeList[i];
      g.fuse -= dt;
      g.vel.y -= 18 * dt;
      const prev = g.pos.clone();
      g.pos.addScaledVector(g.vel, dt);
      // ground / box collisions
      const gr = this.world.groundAt(g.pos.x, g.pos.z, g.pos.y + 0.3, 0.05, 1.0) + 0.07;
      if (g.pos.y < gr) {
        g.pos.y = gr;
        if (Math.abs(g.vel.y) > 1.5) this.audio.grenadeBounce(g.pos);
        g.vel.y *= -0.42;
        g.vel.x *= 0.7;
        g.vel.z *= 0.7;
        if (Math.abs(g.vel.y) < 0.8) g.vel.y = 0;
      }
      for (const b of this.world.colliders) {
        if (b.dead || !b.solid) continue;
        if (g.pos.x < b.minX - 0.06 || g.pos.x > b.maxX + 0.06 || g.pos.z < b.minZ - 0.06 || g.pos.z > b.maxZ + 0.06 || g.pos.y < b.minY || g.pos.y > b.maxY) continue;
        // inside: reflect on axis we came from
        if (prev.x <= b.minX - 0.06 || prev.x >= b.maxX + 0.06) {
          g.vel.x *= -0.45;
          g.pos.x = prev.x;
        }
        if (prev.z <= b.minZ - 0.06 || prev.z >= b.maxZ + 0.06) {
          g.vel.z *= -0.45;
          g.pos.z = prev.z;
        }
        if (prev.y >= b.maxY && g.pos.y < b.maxY) {
          g.pos.y = b.maxY + 0.02;
          g.vel.y *= -0.4;
        }
        this.audio.grenadeBounce(g.pos);
        break;
      }
      g.mesh.position.copy(g.pos);
      const spd = g.vel.length();
      if (spd > 1) {
        g.mesh.rotation.x += g.spin.x * dt * Math.min(1, spd / 6);
        g.mesh.rotation.z += g.spin.z * dt * Math.min(1, spd / 6);
        if (Math.random() < 0.3) this.fx.grenadeTrail(g.pos);
      }
      g.tick -= dt;
      if (g.tick <= 0 && g.fuse < 1.2) {
        g.tick = g.fuse < 0.5 ? 0.08 : 0.22;
        this.audio.beepTick(g.pos);
      }
      if (g.fuse <= 0 && (!g.net || g.fuse < -3)) {
        this.scene.remove(g.mesh);
        this.grenadeList.splice(i, 1);
        if (!g.net) this.explode(g.pos, 10, 260, "grenade", g.owner, g.id);
      }
    }
  }

  /* ------------------------------------------------------------ explosions */
  damageBarrel(b: Barrel, dmg: number, by = 0) {
    if (b.exploded || !b.explosive) return;
    b.hp -= dmg;
    this.barrelBy.set(b, by);
    if (b.hp <= 0) this.explodeBarrel(b);
  }

  explodeBarrel(b: Barrel, visualOnly = false) {
    if (b.exploded) return;
    b.exploded = true;
    this.world.group.remove(b.mesh);
    b.collider.dead = true;
    this.world.refreshBarrelCell(b);
    if (visualOnly) return;
    if (this.mode !== "solo" && this.mp.isHost) this.mp.emit({ t: "bx", i: this.world.barrels.indexOf(b) });
    const pos = b.pos.clone();
    pos.y = 0.6;
    this.explode(pos, 8, 170, "barrel", this.barrelBy.get(b) ?? this.selfId);
  }

  explodeVisual(pos: THREE.Vector3, src: "barrel" | "grenade") {
    this.fx.explosion(pos, src === "grenade" ? 0.9 : 1);
    this.audio.explosion(pos);
    this.explLight.position.set(pos.x, pos.y + 1.5, pos.z);
    this.explLight.intensity = 1500;
    const pd = this.camera.position.distanceTo(pos);
    this.shake = Math.min(1, this.shake + Math.max(0, 1.1 - pd / 30));
  }

  explode(pos: THREE.Vector3, radius: number, dmg: number, src: "barrel" | "grenade", by = 0, gid = 0) {
    this.explodeVisual(pos, src);
    if (this.mode !== "solo" && this.mp.active) this.mp.emit({ t: "ex", x: pos.x, y: pos.y, z: pos.z, s: src, g: gid });
    for (const e of this.enemies) {
      if (e.state !== "alive") continue;
      const d = new THREE.Vector3(e.pos.x, e.pos.y + 1, e.pos.z).distanceTo(pos);
      if (d > radius) continue;
      if (!this.world.visible(pos.x, pos.y + 0.8, pos.z, e.pos.x, e.pos.y + 1.0, e.pos.z)) continue;
      const f = Math.pow(1 - d / radius, 0.7);
      this.damageEnemy(e, dmg * f * (e.type === "boss" ? 0.7 : 1), false, src, d, by);
    }
    const p = this.p;
    const hurtsMe = this.mode === "solo" || this.mode === "duel" || by === this.selfId;
    if (!p.dead && hurtsMe) {
      const d = new THREE.Vector3(p.pos.x, p.pos.y + 1, p.pos.z).distanceTo(pos);
      if (d < radius && this.world.visible(pos.x, pos.y + 0.8, pos.z, p.pos.x, p.pos.y + 1, p.pos.z)) {
        const f = Math.pow(1 - d / radius, 0.8);
        this.hurtPlayer(dmg * 0.45 * f, pos, by);
        this.pushFeed(src === "grenade" ? "FRAG DAMAGE" : "EXPLOSION DAMAGE", "warn");
      }
    }
    if (this.mode !== "solo" && this.mp.active) {
      for (const t of this.mp.remoteTargets()) {
        if (t.dead || !(this.mode === "duel" || by === t.id)) continue;
        const d = new THREE.Vector3(t.pos.x, t.pos.y + 1, t.pos.z).distanceTo(pos);
        if (d < radius && this.world.visible(pos.x, pos.y + 0.8, pos.z, t.pos.x, t.pos.y + 1, t.pos.z)) this.dmgPlayer(t.id, dmg * 0.45 * Math.pow(1 - d / radius, 0.8), by);
      }
    }
    for (const b of this.world.barrels) {
      if (b.exploded || !b.explosive) continue;
      const d = b.pos.distanceTo(pos);
      if (d < radius && d > 0.1 && !this.pendingExplosions.find((q) => q.b === b)) {
        this.barrelBy.set(b, by);
        this.pendingExplosions.push({ b, t: 0.12 + d * 0.035 });
      }
    }
  }

  /* ------------------------------------------------------------ pickups */
  spawnPickup(type: Pickup["type"], at: THREE.Vector3, life = Infinity, id = 0, announce = true) {
    const g = new THREE.Group();
    const color = type === "ammo" ? 0xe0a030 : type === "health" ? 0x40d070 : type === "armor" ? 0x4a90e0 : 0xd05040;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.32, 0.34), new THREE.MeshStandardMaterial({ color: type === "ammo" ? 0x4b5a35 : 0xe8e8e0, roughness: 0.6, metalness: 0.2 }));
    box.castShadow = true;
    g.add(box);
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, 0.1), new THREE.MeshBasicMaterial({ color }));
    mark.position.y = 0.17;
    g.add(mark);
    if (type !== "ammo") {
      const m2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 0.3), new THREE.MeshBasicMaterial({ color }));
      m2.position.y = 0.17;
      g.add(m2);
    }
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.1, 3.2, 10, 1, true),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })
    );
    beam.position.y = 1.7;
    g.add(beam);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.T.soft, color, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.set(1.8, 1.8, 1);
    glow.position.y = 0.2;
    g.add(glow);
    const pos = at.clone();
    pos.y = this.world.groundAt(pos.x, pos.z, 0.3, 0.3, 1.2);
    g.position.copy(pos).add(new THREE.Vector3(0, 0.5, 0));
    this.scene.add(g);
    if (this.mode !== "solo" && this.mp.active && this.mp.isHost && announce && !id) {
      id = this.mp.newId();
      this.mp.emit({ t: "pk", id, ty: type, x: pos.x, z: pos.z, life: Number.isFinite(life) ? life : 0 });
    }
    this.pickups.push({ id, mesh: g, type, pos, phase: Math.random() * 6, life });
  }

  updatePickups(dt: number) {
    const p = this.p;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const k = this.pickups[i];
      k.phase += dt;
      k.life -= dt;
      k.mesh.position.y = k.pos.y + 0.55 + Math.sin(k.phase * 2.2) * 0.1;
      k.mesh.rotation.y += dt * 1.4;
      k.mesh.visible = k.life > 5 || Math.floor(k.life * 4) % 2 === 0;
      if (k.life <= 0) {
        this.scene.remove(k.mesh);
        this.pickups.splice(i, 1);
        continue;
      }
      if (p.dead) continue;
      if (Math.abs(k.pos.x - p.pos.x) < 1.6 && Math.abs(k.pos.z - p.pos.z) < 1.6 && Math.abs(k.pos.y - p.pos.y) < 2) {
        let used = false;
        if (k.type === "ammo") {
          for (const w of this.weapons) {
            const maxR = w.def.maxReserve + w.magLvl * 10;
            if (w.reserve < maxR) {
              used = true;
              w.reserve = Math.min(maxR, w.reserve + Math.ceil(w.def.mag * 1.5));
            }
          }
          if (used) this.pushFeed("AMMO RESUPPLIED", "info");
        } else if (k.type === "health") {
          if (p.hp < 100) {
            p.hp = Math.min(100, p.hp + 35);
            used = true;
            this.pushFeed("+35 HEALTH", "info");
          }
        } else if (k.type === "armor") {
          if (p.armor < 100) {
            p.armor = Math.min(100, p.armor + 40);
            used = true;
            this.pushFeed("+40 ARMOR", "info");
          }
        } else if (this.grenades < 6) {
          this.grenades++;
          used = true;
          this.pushFeed("+1 GRENADE", "info");
        }
        if (used) {
          this.audio.pickup();
          this.scene.remove(k.mesh);
          this.pickups.splice(i, 1);
          if (this.mode !== "solo" && k.id) {
            if (this.mp.isHost) this.mp.emit({ t: "pt", id: k.id });
            else this.mp.emit({ t: "claim", id: k.id });
          }
        }
      }
    }
  }

  dropLoot(e: Enemy) {
    if (this.isGuest) return;
    const r = Math.random();
    const at = e.pos.clone();
    const boss = e.type === "boss";
    if (boss) {
      this.spawnPickup("health", at.clone().add(new THREE.Vector3(1, 0, 0)), 60);
      this.spawnPickup("armor", at.clone().add(new THREE.Vector3(-1, 0, 0)), 60);
      this.spawnPickup("ammo", at.clone().add(new THREE.Vector3(0, 0, 1)), 60);
      return;
    }
    const heavy = e.type === "heavy" ? 0.15 : 0;
    if (r < 0.16 + heavy) this.spawnPickup("ammo", at, 35);
    else if (r < 0.26 + heavy && this.p.hp < 90) this.spawnPickup("health", at, 35);
    else if (r < 0.31 + heavy) this.spawnPickup("armor", at, 35);
    else if (r < 0.35 + heavy) this.spawnPickup("grenade", at, 35);
  }

  /* ------------------------------------------------------------ enemies */
  removeEnemy(e: Enemy) {
    this.scene.remove(e.rig.root);
    e.rig.dispose();
  }

  playerPositions(): THREE.Vector3[] {
    const out: THREE.Vector3[] = [];
    if (!this.p.dead) out.push(this.p.pos);
    if (this.mode === "coop") for (const t of this.mp.remoteTargets()) if (!t.dead) out.push(t.pos);
    if (!out.length) out.push(this.p.pos);
    return out;
  }

  coopPlayers() {
    return this.mode === "coop" && this.mp.active ? this.mp.party.members.length : 1;
  }

  newEnemy(type: EnemyType, id: number, pos: THREE.Vector3, yaw: number, puppet: boolean): Enemy {
    const def = ENEMY_DEFS[type];
    const rig = buildRig(type);
    rig.root.position.copy(pos);
    this.scene.add(rig.root);
    const mul = 1 + (this.wave - 1) * 0.07;
    return {
      id,
      type,
      def,
      rig,
      pos,
      yaw,
      hp: def.hp * mul,
      maxHp: def.hp * mul,
      state: "alive",
      dyingT: 0,
      fallDir: 1,
      sees: false,
      seeT: 0,
      losT: Math.random() * 0.3,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      strafeT: 1 + Math.random() * 2,
      burstLeft: 0,
      burstCd: 0.5 + Math.random() * 1.2,
      fireCd: 0,
      speedCur: 0,
      pitch: 0,
      shootT: 0,
      flinch: 0,
      alert: false,
      dmgMul: 1 + (this.wave - 1) * 0.03,
      stuckT: 0,
      lastPos: pos.clone(),
      wander: Math.random() * 6,
      animAcc: 0,
      occ: false,
      occT: Math.random() * 0.3,
      puppet,
      interp: puppet ? new Interp<EState>() : null,
      by: 0,
    };
  }

  spawnEnemy(type: EnemyType) {
    const pts = [...this.world.spawnPoints].sort(() => Math.random() - 0.5);
    const pl = this.playerPositions();
    let pick = pts[0];
    for (const o of pts) {
      if (pl.every((q) => Math.hypot(o.x - q.x, o.z - q.z) > 40)) {
        pick = o;
        if (pl.every((q) => !this.world.visible(o.x, 1.5, o.z, q.x, q.y + 1.5, q.z))) break;
      }
    }
    const pos = new THREE.Vector3(clamp(pick.x + (Math.random() - 0.5) * 3, -this.world.half + 2, this.world.half - 2), 0, clamp(pick.z + (Math.random() - 0.5) * 3, -this.world.half + 2, this.world.half - 2));
    const t = pl[0];
    this.enemies.push(this.newEnemy(type, this.enemyId++, pos, Math.atan2(-(t.x - pos.x), -(t.z - pos.z)), false));
  }

  /** guest: create / update puppets from a host snapshot */
  applyEnemySnapshot(list: EState[], keyframe: boolean, now: number) {
    const seen = new Set<number>();
    for (const es of list) {
      seen.add(es.id);
      let e = this.enemies.find((x) => x.id === es.id);
      if (!e) {
        e = this.newEnemy(ENEMY_TYPES[es.type] ?? "grunt", es.id, new THREE.Vector3(es.x, 0, es.z), es.yaw, true);
        this.enemies.push(e);
      }
      if (es.flags & 1 && e.state === "alive") {
        e.state = "dying";
        e.dyingT = 0;
      }
      e.interp?.push(es, now);
    }
    if (keyframe)
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        if (e.puppet && e.state === "alive" && !seen.has(e.id)) {
          this.removeEnemy(e);
          this.enemies.splice(i, 1);
        }
      }
  }

  enemyShotVisual(sh: EShot) {
    const e = this.enemies.find((x) => x.id === sh.src);
    if (!e) return;
    const mz = e.rig.muzzle.getWorldPosition(new THREE.Vector3());
    this.fx.tracer(mz, new THREE.Vector3(sh.x, sh.y, sh.z), e.type === "boss" ? 0xff7050 : 0xffb070, 220, 4);
    this.audio.gun("enemy", mz);
    this.fx.spawn({ pos: mz, life: 0.06, s0: 0.5, s1: 0.8, color: 0xffd080, add: true, tex: "flash", a0: 1 });
    e.shootT = 0.12;
  }

  updatePuppet(e: Enemy, dt: number) {
    const s = e.interp!.sample(performance.now(), 120);
    if (s) {
      const [a, b, k] = s;
      e.pos.set(lerp(a.x, b.x, k), 0, lerp(a.z, b.z, k));
      e.yaw = lerpAngle(a.yaw, b.yaw, k);
      e.pitch = lerp(a.pitch, b.pitch, k);
      e.speedCur = lerp(a.speed, b.speed, k);
      e.alert = (b.flags & 2) !== 0;
      e.hp = (b.hp / 255) * e.maxHp;
    }
    e.shootT = Math.max(0, e.shootT - dt);
    e.rig.root.position.copy(e.pos);
    e.rig.root.rotation.y = e.yaw;
    this.animEnemy(e, dt);
  }

  /** animation LOD + frustum / line-of-sight occlusion culling for enemy rigs */
  animEnemy(e: Enemy, dt: number) {
    e.animAcc += dt;
    const cam = this.camera.position;
    const camD = e.pos.distanceTo(cam);
    e.occT -= dt;
    if (e.occT <= 0) {
      e.occT = 0.25 + Math.random() * 0.15;
      e.occ = camD > 9 && !this.world.visible(cam.x, cam.y, cam.z, e.pos.x, e.pos.y + 1.6, e.pos.z) && !this.world.visible(cam.x, cam.y, cam.z, e.pos.x, e.pos.y + 0.6, e.pos.z);
    }
    _e.set(e.pos.x, e.pos.y + e.rig.height * 0.5, e.pos.z);
    const inView = this.view !== "game" || camD < 4 || this.frustum.containsPoint(_e) || this.frustumSphere(_e, 1.6);
    e.rig.root.visible = !e.occ && inView;
    if (!e.rig.root.visible) return;
    const every = camD < 25 ? 1 : camD < 55 ? 2 : 3;
    if ((this.frameN + e.id) % every !== 0) return;
    const adt = e.animAcc;
    e.animAcc = 0;
    e.rig.animate(adt, e.speedCur, e.pitch, e.shootT > 0);
  }
  private sph = new THREE.Sphere();
  frustumSphere(c: THREE.Vector3, r: number) {
    this.sph.center.copy(c);
    this.sph.radius = r;
    return this.frustum.intersectsSphere(this.sph);
  }

  pickTarget(e: Enemy): { pos: THREE.Vector3; dead: boolean; h: number; speed: number; crouch: number; id?: number } {
    if (this.mode !== "coop" || !this.mp.active) return this.p;
    let best: { pos: THREE.Vector3; dead: boolean; h: number; speed: number; crouch: number; id?: number } | null = this.p.dead ? null : this.p;
    let bd = best ? e.pos.distanceToSquared(this.p.pos) : Infinity;
    for (const t of this.tgs) {
      if (t.dead) continue;
      const d = e.pos.distanceToSquared(t.pos);
      if (d < bd) {
        bd = d;
        best = t;
      }
    }
    return best ?? this.p;
  }

  damageEnemy(e: Enemy, dmg: number, head: boolean, src: string, dist: number, by = 0) {
    if (e.state !== "alive") return;
    e.hp -= dmg;
    e.by = by;
    e.flinch = 0.25;
    e.seeT = Math.max(e.seeT, e.def.reaction + 0.1);
    e.alert = true;
    this.hitId++;
    this.hitKind = head ? 1 : 0;
    if (e.hp <= 0) {
      this.hitKind = 2;
      this.killEnemy(e, head, src, dist, by);
    } else this.audio.enemyHurt(e.pos);
    this.audio.hitMarker(head, e.hp <= 0);
  }

  killEnemy(e: Enemy, head: boolean, src: string, dist: number, by = 0) {
    e.state = "dying";
    e.dyingT = 0;
    e.fallDir = head || Math.random() < 0.6 ? 1 : -1;
    this.audio.enemyDie(e.pos);
    this.fx.blood(new THREE.Vector3(e.pos.x, e.pos.y + 1.3, e.pos.z), new THREE.Vector3(0, 0, 0), head ? 16 : 10, head);
    if (this.mode === "coop" && this.mp.active) this.mp.emit({ t: "ek", id: e.id, by, h: head, s: src, d: Math.round(dist), ty: e.type });
    if (this.mode === "coop" && by !== this.selfId) {
      this.dropLoot(e);
      return;
    }
    this.scoreKill(e.type, head, src, dist);
    this.dropLoot(e);
  }

  /** local scoring for a kill credited to the local player */
  scoreKill(type: EnemyType, head: boolean, src: string, dist: number) {
    const def = ENEMY_DEFS[type];
    this.kills++;
    if (head) this.headshots++;
    this.combo++;
    this.comboT = 4.5;
    const mult = Math.min(5, 1 + Math.floor((this.combo - 1) / 3));
    const base = def.score + (head ? 50 : 0);
    this.multiKills++;
    this.multiT = 1.6;
    const gain = base * mult;
    this.score += gain;
    this.credits += gain;
    const label = def.name;
    const method = src === "grenade" ? "FRAG" : src === "barrel" || src === "explosion" ? "EXPLOSION" : head ? "HEADSHOT" : this.w.def.name.split(" ")[0];
    this.pushFeed(`${method} · ${label}  +${gain}`, head ? "head" : "kill");
    if (type === "boss") this.awardMedal("WARLORD DOWN", 1000);
    else if (head && src === "bullet") this.awardMedal("HEADSHOT", 0);
    if (this.multiKills === 2) this.awardMedal("DOUBLE KILL", 100);
    else if (this.multiKills === 3) this.awardMedal("TRIPLE KILL", 200);
    else if (this.multiKills >= 4) this.awardMedal("MULTI KILL x" + this.multiKills, 300);
    if (src === "bullet" && dist > 70) this.awardMedal("LONG SHOT", 150);
    if ((src === "barrel" || src === "grenade") && this.multiKills >= 2) this.awardMedal("DEMOLITION", 150);
  }

  awardMedal(text: string, bonus: number) {
    if (bonus) {
      this.score += bonus;
      this.credits += bonus;
    }
    this.medal = { id: ++this.medalId, text, bonus };
    this.medalT = 2.2;
    this.audio.medal();
  }

  pushFeed(text: string, kind: FeedEntry["kind"]) {
    this.feed.push({ id: this.feedId++, text, kind, t: performance.now() });
    if (this.feed.length > 6) this.feed.shift();
  }

  updateEnemies(dt: number) {
    const p = this.p;
    this.tgs = this.mode === "coop" && this.mp.active ? this.mp.remoteTargets() : [];
    if (!this.isGuest) {
      this.flowT -= dt;
      if (this.flowT <= 0) {
        this.flowT = 0.25;
        this.world.computeFlow(this.selfId, p.pos.x, p.pos.z);
        for (const t of this.tgs) if (!t.dead) this.world.computeFlow(t.id, t.pos.x, t.pos.z);
      }
    }
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.state === "dying") {
        e.dyingT += dt;
        const k = Math.min(1, e.dyingT / 0.6);
        const ease = k * k * (3 - 2 * k);
        e.rig.body.rotation.x = e.fallDir * ease * 1.52;
        e.rig.body.position.y = -ease * 0.12;
        e.rig.body.position.z = 0;
        e.rig.root.position.copy(e.pos);
        e.rig.root.rotation.y = e.yaw;
        if (e.dyingT > 6) e.rig.root.position.y -= (e.dyingT - 6) * 0.5;
        if (e.dyingT > 8) {
          this.removeEnemy(e);
          this.enemies.splice(i, 1);
        }
        continue;
      }
      if (e.puppet) this.updatePuppet(e, dt);
      else this.aiEnemy(e, dt);
    }
  }

  aiEnemy(e: Enemy, dt: number) {
    const p = this.pickTarget(e),
      def = e.def;
    const slot = p.id ?? this.selfId;
    const dx = p.pos.x - e.pos.x,
      dz = p.pos.z - e.pos.z;
    const dist = Math.hypot(dx, dz);
    e.flinch = Math.max(0, e.flinch - dt);
    e.shootT = Math.max(0, e.shootT - dt);

    // LOS
    e.losT -= dt;
    if (e.losT <= 0) {
      e.losT = 0.18 + Math.random() * 0.12;
      const eyeY = e.pos.y + e.rig.height * 0.9;
      e.sees = !p.dead && dist < def.sight && this.world.visible(e.pos.x, eyeY, e.pos.z, p.pos.x, p.pos.y + p.h * 0.75, p.pos.z);
    }
    if (e.sees) e.seeT += dt;
    else e.seeT = Math.max(0, e.seeT - dt * 0.6);
    e.alert = e.sees || e.alert;
    if (!e.sees && e.seeT <= 0) e.alert = e.alert && dist < 30;

    const engaged = e.sees && e.seeT > def.reaction && dist < def.engageMax && !p.dead;
    // desired movement
    let mx = 0,
      mz = 0,
      sp = 0;
    const nx = dist > 0.01 ? dx / dist : 0,
      nz = dist > 0.01 ? dz / dist : 0;
    if (p.dead) {
      sp = 0;
    } else if (engaged) {
      if (dist > def.prefMax) {
        // advance: direct if clear else flow
        this.world.flowDir(slot, e.pos.x, e.pos.z, this.flow);
        mx = this.flow.x * 0.6 + nx * 0.4;
        mz = this.flow.z * 0.6 + nz * 0.4;
        sp = def.speed;
      } else if (dist < def.prefMin && e.type !== "runner") {
        mx = -nx;
        mz = -nz;
        sp = def.speed * 0.8;
      } else {
        e.strafeT -= dt;
        if (e.strafeT <= 0) {
          e.strafeT = 1 + Math.random() * 2.2;
          e.strafeDir = Math.random() < 0.5 ? -1 : 1;
          if (Math.random() < 0.25) e.strafeT *= 0.4;
        }
        mx = -nz * e.strafeDir;
        mz = nx * e.strafeDir;
        sp = def.speed * (e.type === "runner" ? 0.9 : 0.5);
        if (e.type === "runner" && dist > def.prefMin) {
          mx += nx * 0.8;
          mz += nz * 0.8;
        }
      }
    } else {
      const ok = this.world.flowDir(slot, e.pos.x, e.pos.z, this.flow);
      if (ok) {
        mx = this.flow.x;
        mz = this.flow.z;
        sp = def.speed;
      } else {
        mx = nx;
        mz = nz;
        sp = def.speed * 0.7;
      }
    }
    // separation
    for (const o of this.enemies) {
      if (o === e || o.state !== "alive") continue;
      const sx = e.pos.x - o.pos.x,
        sz = e.pos.z - o.pos.z;
      const d2 = sx * sx + sz * sz;
      if (d2 < 1.6 && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        mx += (sx / d) * (1.2 - d) * 1.5;
        mz += (sz / d) * (1.2 - d) * 1.5;
      }
    }
    const ml = Math.hypot(mx, mz);
    if (ml > 0.001) {
      mx /= ml;
      mz /= ml;
    }
    const slow = e.flinch > 0 ? 0.55 : 1;
    const target = ml > 0.001 ? sp * slow : 0;
    e.speedCur = lerp(e.speedCur, target, Math.min(1, dt * 6));
    e.pos.x += mx * e.speedCur * dt;
    e.pos.z += mz * e.speedCur * dt;
    const touched = this.world.resolve(e.pos, def.radius, e.rig.height);
    if (touched && engaged && dist <= def.prefMax) e.strafeDir *= -1;
    // stuck detection
    e.stuckT += dt;
    if (e.stuckT > 1.2) {
      e.stuckT = 0;
      if (e.pos.distanceTo(e.lastPos) < 0.4 && e.speedCur > 0.5) e.strafeDir *= -1;
      e.lastPos.copy(e.pos);
    }
    // facing
    let want = e.yaw;
    if ((e.sees || dist < 14) && !p.dead) want = Math.atan2(-dx, -dz);
    else if (ml > 0.001) want = Math.atan2(-mx, -mz);
    let dy = want - e.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    e.yaw += dy * Math.min(1, dt * (e.sees ? 9 : 6));

    // shooting
    if (engaged && !p.dead) {
      if (e.burstLeft > 0) {
        e.fireCd -= dt;
        if (e.fireCd <= 0) {
          e.fireCd = def.interval;
          e.burstLeft--;
          this.enemyFire(e, dist);
          if (e.burstLeft === 0) e.burstCd = rr(def.cool[0], def.cool[1]);
        }
      } else {
        e.burstCd -= dt;
        if (e.burstCd <= 0 && dist < def.range) {
          e.burstLeft = Math.floor(rr(def.burst[0], def.burst[1] + 1));
          e.fireCd = 0.05;
        }
      }
    } else if (e.burstLeft > 0) e.burstLeft = 0;

    // pitch for aim
    const eyeDy = p.pos.y + 1.3 - (e.pos.y + e.rig.height * 0.7);
    const targetPitch = engaged ? Math.atan2(eyeDy, Math.max(1, dist)) : 0;
    e.pitch = lerp(e.pitch, targetPitch, Math.min(1, dt * 8));
    e.rig.root.position.copy(e.pos);
    e.rig.root.rotation.y = e.yaw;
    this.animEnemy(e, dt);
  }

  enemyFire(e: Enemy, dist: number) {
    const p = this.pickTarget(e);
    e.shootT = 0.12;
    const mz = e.rig.muzzle.getWorldPosition(new THREE.Vector3());
    const target = new THREE.Vector3(p.pos.x, p.pos.y + p.h * 0.7, p.pos.z);
    const dir = target.clone().sub(mz);
    const td = dir.length();
    dir.divideScalar(td);
    // hit chance
    let acc = e.def.acc * (1 - clamp(dist / e.def.range, 0, 1) * 0.55);
    if (p.speed > 3) acc *= 0.72;
    if (p.crouch > 0.5) acc *= 0.82;
    if ((p as unknown) === this.p && this.ads > 0.5) acc *= 0.9;
    const hit = Math.random() < acc;
    const end = target.clone();
    if (!hit) {
      const off = rr(0.4, 1.8);
      const a = Math.random() * 6.28;
      end.x += Math.cos(a) * off;
      end.y += Math.sin(a) * off * 0.6;
      end.z += Math.sin(a) * off;
      dir.copy(end).sub(mz).normalize();
    }
    // blocked by cover?
    const wh = this.world.raycast(mz.x, mz.y, mz.z, dir.x, dir.y, dir.z, td + (hit ? 0 : 6));
    const blocked = wh && wh.t < td - 0.3;
    let tracerEnd = end.clone();
    if (blocked && wh) {
      tracerEnd.copy(dir).multiplyScalar(wh.t).add(mz);
      const nrm = new THREE.Vector3(wh.nx, wh.ny, wh.nz);
      this.fx.impact(tracerEnd, nrm, wh.box ? wh.box.kind : "sand", 0.7);
      this.fx.decal(tracerEnd, nrm, 0.12);
      this.audio.impact(wh.box ? wh.box.kind : "sand", tracerEnd);
      if (wh.box?.barrel) this.damageBarrel(wh.box.barrel, e.def.dmg);
    } else if (hit) {
      this.hurtTarget(p, e.def.dmg * e.dmgMul, e.pos);
    } else {
      tracerEnd.copy(dir).multiplyScalar(Math.max(td, 20) + 15).add(mz);
      // whiz
      const closest = this.camera.position.clone().sub(mz);
      const proj = closest.dot(dir);
      if (proj > 0) {
        const perp = closest.addScaledVector(dir, -proj).length();
        if (perp < 2.5) this.audio.whiz(this.camera.position.clone().add(new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5)));
      }
    }
    if (this.mode === "coop" && this.mp.active) this.mp.enemyShot({ src: e.id, x: tracerEnd.x, y: tracerEnd.y, z: tracerEnd.z, hit });
    this.fx.tracer(mz, tracerEnd, e.type === "boss" ? 0xff7050 : 0xffb070, 220, 4);
    this.audio.gun("enemy", mz);
    this.fx.spawn({ pos: mz, life: 0.06, s0: 0.5, s1: 0.8, color: 0xffd080, add: true, tex: "flash", a0: 1 });
    if (Math.random() < 0.3) this.fx.muzzleSmoke(mz, dir, 1);
  }

  /* ------------------------------------------------------------ waves */
  startWave(n: number) {
    this.wave = n;
    this.waveState = "active";
    const scale = 1 + (this.coopPlayers() - 1) * 0.55;
    const total = Math.round(Math.min(6 + n * 3, 42) * scale);
    const heavies = n >= 3 ? Math.round(Math.floor((n - 1) / 2) * scale) : 0;
    const runners = n >= 2 ? Math.round(Math.min(Math.floor(n * 1.3), 10) * scale) : 0;
    const grunts = Math.max(2, total - heavies - runners);
    const list: EnemyType[] = [];
    for (let i = 0; i < grunts; i++) list.push("grunt");
    for (let i = 0; i < runners; i++) list.push("runner");
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    for (let i = 0; i < heavies; i++) list.splice(Math.floor(list.length * (0.4 + 0.5 * Math.random())), 0, "heavy");
    const boss = n % 5 === 0;
    if (boss) list.splice(Math.floor(list.length * 0.5), 0, "boss");
    this.queue = list;
    this.spawnCd = 2.5;
    this.banner = boss ? `WAVE ${n} · WARLORD` : `WAVE ${n}`;
    this.bannerSub = boss ? "A heavily armoured commander has arrived" : n === 1 ? "Hostiles breaching the compound" : heavies > 0 ? "Heavy gunners incoming" : "Stay alert";
    this.bannerId++;
    this.audio.waveStart();
    if (this.mode === "coop" && this.mp.active) {
      this.mp.emit({ t: "ban", text: this.banner, sub: this.bannerSub });
      if (n > 1) this.mp.reviveAll();
    }
  }

  enemiesLeft() {
    if (this.isGuest) return this.mp.netLeft;
    return this.queue.length + this.enemies.filter((e) => e.state === "alive").length;
  }

  updateWaves(dt: number) {
    if (this.isGuest || this.mode === "duel") return;
    if (this.mode === "coop" && this.mp.ms.phase !== "playing") return;
    if (this.mode === "solo" && this.p.dead) return;
    if (this.waveState === "active") {
      const alive = this.enemies.filter((e) => e.state === "alive").length;
      const cap = Math.round(Math.min(6 + this.wave * 1.5, 18) * (1 + (this.coopPlayers() - 1) * 0.5));
      this.spawnCd -= dt;
      if (this.queue.length > 0 && alive < cap && this.spawnCd <= 0) {
        this.spawnEnemy(this.queue.shift()!);
        this.spawnCd = 0.9 + Math.random() * 1.2;
      }
      if (this.queue.length === 0 && alive === 0) {
        this.waveState = "intermission";
        this.intermission = 20;
        const bonus = 250 * this.wave;
        this.waveRewards(bonus);
        this.banner = "WAVE CLEARED";
        this.bannerSub = `+${bonus} bonus · supplies dropped · press B for the armory`;
        this.bannerId++;
        this.audio.beep(true);
        if (this.mode === "coop") this.mp.emit({ t: "clr", bonus, text: this.banner, sub: this.bannerSub });
        const p = this.p;
        const fx = -Math.sin(p.yaw) * 3,
          fz = -Math.cos(p.yaw) * 3;
        this.spawnPickup("ammo", new THREE.Vector3(p.pos.x + fx + 1.2, 0, p.pos.z + fz));
        this.spawnPickup("health", new THREE.Vector3(p.pos.x + fx - 1.2, 0, p.pos.z + fz));
      }
    } else if (this.waveState === "intermission") {
      this.intermission -= dt;
      if (this.intermission <= 0) this.startWave(this.wave + 1);
    }
  }

  /** local rewards when a wave is cleared (host and guests each apply their own) */
  waveRewards(bonus: number) {
    this.score += bonus;
    this.credits += bonus;
    const p = this.p;
    if (p.dead) return;
    p.hp = Math.min(100, p.hp + 25);
    p.armor = Math.min(100, p.armor + 20);
    for (const w of this.weapons) w.reserve = Math.min(w.def.maxReserve + w.magLvl * 10, w.reserve + Math.ceil(w.def.mag));
    if (this.grenades < 4) this.grenades++;
  }

  /** guest: wave state pushed by the host */
  netWave(wave: number, ws: "idle" | "active" | "intermission", inter: number) {
    this.wave = wave;
    this.waveState = ws;
    this.intermission = inter;
  }

  setBanner(text: string, sub: string) {
    this.banner = text;
    this.bannerSub = sub;
    this.bannerId++;
  }

  /** reliable game events from the network */
  onNetMsg(from: number, m: Msg) {
    const host = this.mp.isHost;
    const v3 = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);
    switch (m.t) {
      case "hit": {
        if (!host) return;
        const e = this.enemies.find((x) => x.id === m.e);
        if (e) this.damageEnemy(e, Math.min(400, Math.max(0, Number(m.d) || 0)), !!m.h, "bullet", Number(m.dist) || 20, from);
        return;
      }
      case "pvp": {
        if (!host || this.mode !== "duel" || this.mp.ms.phase !== "playing") return;
        this.dmgPlayer(m.to, Math.min(200, Math.max(0, Number(m.d) || 0)), from);
        return;
      }
      case "bar": {
        if (!host) return;
        const b = this.world.barrels[m.i];
        if (b) this.damageBarrel(b, Number(m.d) || 0, from);
        return;
      }
      case "gren": {
        if (!host) return;
        this.spawnGrenade(m.id, v3(m.p), v3(m.v), from, false);
        this.mp.emit({ t: "gs", id: m.id, p: m.p, v: m.v, o: from }, from);
        return;
      }
      case "claim": {
        if (!host) return;
        const i = this.pickups.findIndex((k) => k.id === m.id);
        if (i >= 0) {
          this.scene.remove(this.pickups[i].mesh);
          this.pickups.splice(i, 1);
        }
        this.mp.emit({ t: "pt", id: m.id }, from);
        return;
      }
      case "stat":
        if (host) this.mp.stat(from, m as never);
        return;
      case "died":
        if (host) this.mp.onPlayerDied(from, Number(m.by));
        return;
      case "match":
        this.mp.applyMatch(m);
        return;
      case "ban":
        this.setBanner(m.text, m.sub);
        this.audio.waveStart();
        return;
      case "clr":
        this.setBanner(m.text, m.sub);
        this.audio.beep(true);
        this.waveRewards(Number(m.bonus) || 0);
        return;
      case "ek": {
        const e = this.enemies.find((x) => x.id === m.id);
        if (e && e.state === "alive" && !host) {
          e.state = "dying";
          e.dyingT = 0;
          e.fallDir = m.h || Math.random() < 0.6 ? 1 : -1;
          this.audio.enemyDie(e.pos);
          this.fx.blood(new THREE.Vector3(e.pos.x, e.pos.y + 1.3, e.pos.z), new THREE.Vector3(0, 0, 0), m.h ? 16 : 10, !!m.h);
        }
        if (!host && m.by === this.selfId) this.scoreKill(m.ty, !!m.h, m.s, Number(m.d) || 0);
        return;
      }
      case "ex": {
        if (host) return;
        this.explodeVisual(v3([m.x, m.y, m.z]), m.s);
        if (m.g) {
          const i = this.grenadeList.findIndex((g) => g.id === m.g);
          if (i >= 0) {
            this.scene.remove(this.grenadeList[i].mesh);
            this.grenadeList.splice(i, 1);
          }
        }
        return;
      }
      case "bx": {
        const b = this.world.barrels[m.i];
        if (b && !host) this.explodeBarrel(b, true);
        return;
      }
      case "gs":
        if (!host) this.spawnGrenade(m.id, v3(m.p), v3(m.v), m.o, true);
        return;
      case "pk":
        if (!host) this.spawnPickup(m.ty, new THREE.Vector3(m.x, 0, m.z), m.life || Infinity, m.id, false);
        return;
      case "pt": {
        const i = this.pickups.findIndex((k) => k.id === m.id);
        if (i >= 0) {
          this.scene.remove(this.pickups[i].mesh);
          this.pickups.splice(i, 1);
        }
        return;
      }
      case "dmg":
        this.hurtPlayer(Number(m.d) || 0, new THREE.Vector3(m.x, 0, m.z), Number(m.by));
        return;
      case "rev":
        this.revive(m.x, m.z, m.yaw, m.hp);
        return;
    }
  }

  /* ------------------------------------------------------------ snapshot */
  emit() {
    const p = this.p;
    const w = this.w;
    const now = performance.now();
    const aliveEnemies = this.enemies.filter((e) => e.state === "alive");
    const radar = aliveEnemies
      .filter((e) => Math.abs(e.pos.x - p.pos.x) < 64 && Math.abs(e.pos.z - p.pos.z) < 64)
      .map((e) => ({ x: e.pos.x - p.pos.x, z: e.pos.z - p.pos.z, type: e.type, alert: e.alert }));
    const spreadDeg = lerp(w.def.hipSpread, w.def.adsSpread, smooth(this.ads)) * (1 + this.bloom * 0.6 + Math.min(1, p.speed / 6) * 0.8 + (p.onGround ? 0 : 1.5));
    const fovRad = this.camera.fov * D2R;
    const spreadPx = (Math.tan(spreadDeg * D2R) / Math.tan(fovRad / 2)) * (this.container.clientHeight / 2);
    const mult = Math.min(5, 1 + Math.floor(Math.max(0, this.combo - 1) / 3));
    const snap: Snapshot = {
      status: this.status,
      mode: this.mode,
      hp: Math.ceil(p.hp),
      armor: Math.ceil(p.armor),
      weaponIdx: this.cur,
      weapons: this.weapons.map((x) => ({ id: x.def.id, name: x.def.name, ammo: x.ammo, reserve: x.reserve, mag: this.magSize(x) })),
      weaponName: w.def.name,
      caliber: w.def.caliber,
      ammo: w.ammo,
      mag: this.magSize(w),
      reserve: w.reserve,
      grenades: this.grenades,
      wave: this.wave,
      waveState: this.waveState,
      enemiesLeft: this.enemiesLeft(),
      intermission: Math.max(0, this.intermission),
      score: this.score,
      credits: this.credits,
      kills: this.kills,
      headshots: this.headshots,
      combo: this.combo,
      mult,
      comboT: this.comboT,
      best: this.best,
      accuracy: this.shotsFired ? Math.round((this.shotsHit / this.shotsFired) * 100) : 0,
      banner: this.banner,
      bannerSub: this.bannerSub,
      bannerId: this.bannerId,
      hitId: this.hitId,
      hitKind: this.hitKind,
      indicators: this.indicators.map((i) => ({ id: i.id, ang: i.ang, t: now - i.t })),
      feed: [...this.feed],
      medal: this.medalT > 0 ? this.medal : null,
      reloading: this.reloading ? clamp(this.reloadT / this.reloadTotal, 0, 1) : -1,
      ads: this.ads,
      scoped: !!w.def.scope && this.ads > 0.93,
      spread: Math.max(6, spreadPx),
      sprinting: p.sprinting,
      prompt: this.waveState === "intermission" ? `[B] ARMORY · NEXT WAVE IN ${Math.ceil(this.intermission)}s` : "",
      fps: Math.round(this.fps),
      dmgFlash: this.dmgFlash,
      lowHp: p.hp < 30 && !p.dead,
      yaw: p.yaw,
      px: p.pos.x,
      pz: p.pos.z,
      radar,
      pickups: this.pickups.map((k) => ({ x: k.pos.x - p.pos.x, z: k.pos.z - p.pos.z, type: k.type })),
      locked: this.locked || this.noLock,
      deadT: p.deadT,
      shop: this.status === "shop" ? this.shopItems() : [],
      survived: Math.round(this.survivedT),
      newBest: this.newBest,
      zoomed: this.zoomIntent || (!!w.def.scope && this.ads > 0.93),
      renderScale: this.renderScale,
      allies: this.mode === "solo" ? [] : [...this.mp.remotes.values()].filter((r) => !r.dead).map((r) => ({ x: r.pos.x - p.pos.x, z: r.pos.z - p.pos.z, name: r.name })),
      match: this.mode === "solo" ? null : this.mp.match,
      selfId: this.selfId,
      spectating: this.mode === "coop" && p.dead,
    };
    this.cb.onState(snap);
  }
}
