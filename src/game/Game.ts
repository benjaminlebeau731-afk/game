import * as THREE from "three";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import { createTextures, TextureSet, rand } from "./textures";
import { World, Barrel, HALF } from "./world";
import { FX } from "./fx";
import { AudioEngine } from "./audio";
import { WEAPONS, WeaponDef, WeaponView, buildWeaponView, buildSoldier, SoldierRig, EnemyType } from "./models";

export type Status = "menu" | "playing" | "paused" | "dead";

export interface HudState {
  status: Status;
  hp: number;
  armor: number;
  ammo: number;
  reserve: number;
  weaponName: string;
  caliber: string;
  weaponIdx: number;
  weaponNames: string[];
  grenades: number;
  reload: number; // 0..1 progress or -1
  wave: number;
  alive: number;
  remaining: number;
  kills: number;
  headshots: number;
  score: number;
  ads: number;
  scope: boolean;
  spread: number;
  hitId: number;
  hitKind: 0 | 1 | 2;
  dmgFlash: number;
  indicators: { id: number; angle: number }[];
  bannerId: number;
  banner: string;
  bannerSub: string;
  feed: { id: number; text: string }[];
  radar: { x: number; y: number; t: number }[];
  heading: number;
  accuracy: number;
  time: number;
  intermission: number;
  sprinting: boolean;
  lowAmmo: boolean;
  fps: number;
  noLock: boolean;
  prompt: string;
}

interface WeaponState {
  def: WeaponDef;
  view: WeaponView;
  ammo: number;
  reserve: number;
}

interface EnemyDef {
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
}

const EDEF: Record<EnemyType, EnemyDef> = {
  grunt: { hp: 100, speed: 3.4, dmg: 8, interval: 0.13, burst: [3, 6], cool: [0.7, 1.6], acc: 0.55, range: 60, engageMax: 50, prefMin: 14, prefMax: 30, reaction: 0.5, score: 100, sight: 95 },
  runner: { hp: 55, speed: 5.4, dmg: 5, interval: 0.09, burst: [4, 8], cool: [0.4, 1], acc: 0.4, range: 30, engageMax: 30, prefMin: 5, prefMax: 12, reaction: 0.3, score: 120, sight: 70 },
  heavy: { hp: 340, speed: 2.3, dmg: 11, interval: 0.085, burst: [8, 15], cool: [1, 1.8], acc: 0.42, range: 50, engageMax: 45, prefMin: 14, prefMax: 24, reaction: 0.7, score: 300, sight: 95 },
};

interface Enemy {
  id: number;
  type: EnemyType;
  def: EnemyDef;
  rig: SoldierRig;
  pos: THREE.Vector3;
  yaw: number;
  hp: number;
  maxHp: number;
  state: "alive" | "dying";
  dyingT: number;
  fallDir: number;
  phase: number;
  sees: boolean;
  seeT: number;
  losT: number;
  strafeDir: number;
  strafeT: number;
  burstLeft: number;
  burstCd: number;
  fireCd: number;
  flinch: number;
  speedScale: number;
  dmgScale: number;
  lastMove: number;
  poolDone: boolean;
  shotAt: number;
}

interface Pickup {
  mesh: THREE.Group;
  glow: THREE.Sprite;
  type: "ammo" | "health" | "armor";
  t: number;
  life: number;
}

interface Grenade {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
  spin: THREE.Vector3;
}

const PR = 0.35;
const STAND_H = 1.78;
const CROUCH_H = 1.2;
const EYE_STAND = 1.65;
const EYE_CROUCH = 1.1;
const BASE_FOV = 78;
const RAD = Math.PI / 180;

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const smooth = (t: number) => t * t * (3 - 2 * t);

export class Game {
  container: HTMLElement;
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  viewScene = new THREE.Scene();
  viewCamera: THREE.PerspectiveCamera;
  T: TextureSet;
  world: World;
  fx: FX;
  audio = new AudioEngine();
  sun: THREE.DirectionalLight;
  sunDir = new THREE.Vector3();
  muzzleLight: THREE.PointLight;
  viewFlashLight: THREE.PointLight;
  explLight: THREE.PointLight;

  status: Status = "menu";
  onState: (s: HudState) => void;
  onStatus?: (s: Status) => void;
  private raf = 0;
  private lastT = 0;
  private emitT = 0;
  private fpsAcc = 0;
  private fpsFrames = 0;
  private fps = 60;
  time = 0;

  keys = new Set<string>();
  mouseL = false;
  mouseR = false;
  triggerReady = true;
  locked = false;
  noLock = false;
  everLocked = false;
  sens = 1;
  mdx = 0;
  mdy = 0;

  // player
  p = {
    pos: new THREE.Vector3(0, 0, 48),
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
    camY: 0,
    eyeH: EYE_STAND,
    h: STAND_H,
    speed: 0,
    sprinting: false,
    landDip: 0,
    heartT: 0,
  };
  kickPitch = 0;
  kickYaw = 0;
  shake = 0;
  dmgFlash = 0;
  sway = new THREE.Vector2();

  // weapons
  weapons: WeaponState[] = [];
  cur = 0;
  weaponRoot = new THREE.Group();
  fireCd = 0;
  adsT = 0;
  ads = 0;
  sprintT = 0;
  kick = 0;
  bloom = 0;
  flashT = 0;
  swTarget = -1;
  swAnim = 0;
  cycleT = 99; // time since last shot (for pump / bolt animation)
  cycleEjected = true;
  cyclePlayed = true;
  slideKick = 0;
  reloading = false;
  reloadT = 0;
  reloadTotal = 1;
  reloadFlags = [false, false];
  shellTimer = 0;
  grenades = 3;
  throwDelay = 0;
  throwCd = 0;

  // world state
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
  shotsFired = 0;
  shotsHit = 0;

  // HUD events
  hitId = 0;
  hitKind: 0 | 1 | 2 = 0;
  indicators: { id: number; angle: number; t: number }[] = [];
  indId = 0;
  feed: { id: number; text: string; t: number }[] = [];
  feedId = 0;
  bannerId = 0;
  banner = "";
  bannerSub = "";
  prompt = "";

  private tmpV = new THREE.Vector3();
  private tmpV2 = new THREE.Vector3();
  private tmpV3 = new THREE.Vector3();
  private dirOut = { x: 0, z: 0 };
  private listeners: [EventTarget, string, EventListener][] = [];

  constructor(container: HTMLElement, onState: (s: HudState) => void, onStatus?: (s: Status) => void) {
    this.container = container;
    this.onState = onState;
    this.onStatus = onStatus;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.62;
    renderer.autoClear = false;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    this.camera = new THREE.PerspectiveCamera(BASE_FOV, container.clientWidth / container.clientHeight, 0.08, 4000);
    this.camera.rotation.order = "YXZ";
    this.scene.add(this.camera);
    this.viewCamera = new THREE.PerspectiveCamera(52, container.clientWidth / container.clientHeight, 0.01, 10);

    this.T = createTextures();

    // ---- sky / lighting ---------------------------------------------------
    const elev = 17;
    const azim = 112;
    this.sunDir.setFromSphericalCoords(1, (90 - elev) * RAD, azim * RAD);
    const mkSky = () => {
      const sky = new Sky();
      sky.scale.setScalar(3000);
      const u = sky.material.uniforms;
      u.turbidity.value = 7;
      u.rayleigh.value = 1.8;
      u.mieCoefficient.value = 0.006;
      u.mieDirectionalG.value = 0.86;
      u.sunPosition.value.copy(this.sunDir);
      return sky;
    };
    this.scene.add(mkSky());
    const envScene = new THREE.Scene();
    envScene.add(mkSky());
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(envScene, 0.02);
    this.scene.environment = envRT.texture;
    this.scene.environmentIntensity = 0.75;
    this.viewScene.environment = envRT.texture;
    this.viewScene.environmentIntensity = 0.9;
    pmrem.dispose();

    const fogCol = new THREE.Color(0xc9b99c);
    this.scene.fog = new THREE.Fog(fogCol, 40, 380);

    this.sun = new THREE.DirectionalLight(0xffdfb8, 3.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -48;
    sc.right = 48;
    sc.top = 48;
    sc.bottom = -48;
    sc.near = 1;
    sc.far = 260;
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.scene.add(new THREE.HemisphereLight(0xaec8f0, 0x8a7352, 0.65));

    this.muzzleLight = new THREE.PointLight(0xffc27a, 0, 22, 2);
    this.scene.add(this.muzzleLight);
    this.explLight = new THREE.PointLight(0xff9040, 0, 60, 2);
    this.scene.add(this.explLight);

    // view-model scene lights
    this.viewScene.add(new THREE.HemisphereLight(0xc8d8f0, 0x7a6a50, 1.0));
    const vs = new THREE.DirectionalLight(0xffe0bc, 2.4);
    vs.position.copy(this.sunDir).multiplyScalar(5);
    this.viewScene.add(vs);
    this.viewFlashLight = new THREE.PointLight(0xffb060, 0, 2.5, 2);
    this.viewScene.add(this.viewFlashLight);
    this.viewScene.add(this.weaponRoot);

    // ---- world -------------------------------------------------------------
    this.world = new World(this.scene, this.T);
    this.fx = new FX(this.scene, this.T);
    this.fx.onCasingBounce = (p) => this.audio.casing(p);

    for (const def of WEAPONS) {
      const view = buildWeaponView(def.id, this.T);
      view.group.visible = false;
      this.weaponRoot.add(view.group);
      this.weapons.push({ def, view, ammo: def.mag, reserve: def.reserve });
    }

    this.bind();
    this.resize();
    this.resetGame();
    this.lastT = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  // ------------------------------------------------------------------------
  // lifecycle
  // ------------------------------------------------------------------------
  private on(t: EventTarget, ev: string, fn: (e: any) => void, opts?: AddEventListenerOptions) {
    t.addEventListener(ev, fn as EventListener, opts);
    this.listeners.push([t, ev, fn as EventListener]);
  }

  private bind() {
    const cvs = this.renderer.domElement;
    this.on(window, "resize", () => this.resize());
    this.on(document, "keydown", (e: KeyboardEvent) => {
      if (this.status !== "playing") return;
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab"].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.onKey(e.code);
    });
    this.on(document, "keyup", (e: KeyboardEvent) => this.keys.delete(e.code));
    this.on(document, "mousemove", (e: MouseEvent) => {
      if (this.status !== "playing") return;
      if (!this.locked && !this.noLock) return;
      this.mdx += e.movementX || 0;
      this.mdy += e.movementY || 0;
    });
    this.on(document, "mousedown", (e: MouseEvent) => {
      if (this.status !== "playing") return;
      if (!this.locked && !this.noLock) {
        this.requestLock();
        return;
      }
      if (e.button === 0) this.mouseL = true;
      if (e.button === 2) this.mouseR = true;
    });
    this.on(document, "mouseup", (e: MouseEvent) => {
      if (e.button === 0) {
        this.mouseL = false;
        this.triggerReady = true;
      }
      if (e.button === 2) this.mouseR = false;
    });
    this.on(cvs, "contextmenu", (e: Event) => e.preventDefault());
    this.on(document, "wheel", (e: WheelEvent) => {
      if (this.status !== "playing") return;
      this.switchTo((this.cur + (e.deltaY > 0 ? 1 : -1) + this.weapons.length) % this.weapons.length);
    });
    this.on(document, "pointerlockchange", () => {
      this.locked = document.pointerLockElement === cvs;
      if (this.locked) this.everLocked = true;
      if (!this.locked && this.status === "playing" && !this.noLock) this.setStatus("paused");
      if (!this.locked) {
        this.mouseL = false;
        this.mouseR = false;
        this.keys.clear();
      }
    });
    this.on(document, "pointerlockerror", () => {
      if (!this.everLocked) {
        // environment forbids pointer lock (e.g. sandboxed iframe) -> fall back to cursor-look mode
        this.noLock = true;
        if (this.status === "paused" || this.status === "playing") this.setStatus("playing");
      }
    });
    this.on(window, "blur", () => {
      this.keys.clear();
      this.mouseL = this.mouseR = false;
    });
  }

  private requestLock() {
    const cvs = this.renderer.domElement;
    try {
      const r: any = cvs.requestPointerLock();
      if (r && r.catch) r.catch(() => {});
    } catch {
      /* ignore */
    }
  }

  private setStatus(s: Status) {
    if (this.status === s) return;
    this.status = s;
    this.onStatus?.(s);
    this.emit(true);
  }

  start() {
    this.audio.init();
    this.audio.setVolume(this.audio.volume);
    this.resetGame();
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

  restart() {
    this.start();
  }

  setSensitivity(v: number) {
    this.sens = v;
  }
  setVolume(v: number) {
    this.audio.setVolume(v);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    for (const [t, ev, fn] of this.listeners) t.removeEventListener(ev, fn);
    this.listeners = [];
    if (document.pointerLockElement) document.exitPointerLock();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.viewCamera.aspect = w / h;
    this.viewCamera.updateProjectionMatrix();
  }

  resetGame() {
    const p = this.p;
    p.pos.set(0, 0, 48);
    p.vel.set(0, 0, 0);
    p.yaw = 0;
    p.pitch = 0;
    p.hp = 100;
    p.armor = 50;
    p.dead = false;
    p.deadT = 0;
    p.crouch = 0;
    p.camY = 0;
    p.onGround = true;
    this.kickPitch = this.kickYaw = this.shake = this.dmgFlash = 0;
    for (const w of this.weapons) {
      w.ammo = w.def.mag;
      w.reserve = w.def.reserve;
    }
    this.cur = 0;
    this.swTarget = -1;
    this.swAnim = 0;
    this.reloading = false;
    this.grenades = 3;
    this.fireCd = 0;
    this.adsT = 0;
    for (const e of this.enemies) this.scene.remove(e.rig.root);
    this.enemies = [];
    for (const pk of this.pickups) this.scene.remove(pk.mesh);
    this.pickups = [];
    for (const g of this.grenadeList) this.scene.remove(g.mesh);
    this.grenadeList = [];
    this.pendingExplosions = [];
    for (const b of this.world.barrels) {
      if (b.exploded) {
        b.exploded = false;
        this.scene.add(b.mesh);
        b.collider.dead = false;
      }
      b.hp = 30;
    }
    this.fx.reset();
    this.wave = 0;
    this.waveState = "idle";
    this.queue = [];
    this.kills = this.headshots = this.score = this.shotsFired = this.shotsHit = 0;
    this.feed = [];
    this.indicators = [];
    this.time = 0;
    this.showWeapon();
    // starting supplies near spawn
    this.spawnPickup("ammo", new THREE.Vector3(-3, 0, 44));
    this.spawnPickup("health", new THREE.Vector3(3, 0, 44));
  }

  private showWeapon() {
    this.weapons.forEach((w, i) => (w.view.group.visible = i === this.cur));
  }

  // ------------------------------------------------------------------------
  // input
  // ------------------------------------------------------------------------
  private onKey(code: string) {
    if (this.p.dead) return;
    switch (code) {
      case "Digit1":
        this.switchTo(0);
        break;
      case "Digit2":
        this.switchTo(1);
        break;
      case "Digit3":
        this.switchTo(2);
        break;
      case "Digit4":
        this.switchTo(3);
        break;
      case "KeyR":
        this.startReload();
        break;
      case "KeyG":
        this.throwGrenade();
        break;
      case "KeyP":
        this.pause();
        break;
      case "KeyQ":
        this.switchTo((this.cur + 1) % this.weapons.length);
        break;
    }
  }

  private switchTo(i: number) {
    if (i === this.cur || this.swTarget >= 0) return;
    this.swTarget = i;
    this.reloading = false;
    this.audio.click("switch");
  }

  get w() {
    return this.weapons[this.cur];
  }

  // ------------------------------------------------------------------------
  // main loop
  // ------------------------------------------------------------------------
  private loop = (t: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min((t - this.lastT) / 1000, 0.05);
    this.lastT = t;
    this.fpsAcc += dt;
    this.fpsFrames++;
    if (this.fpsAcc > 0.5) {
      this.fps = this.fpsFrames / this.fpsAcc;
      this.fpsAcc = 0;
      this.fpsFrames = 0;
    }
    if (this.status === "playing" || this.status === "dead") {
      this.update(dt);
    } else if (this.status === "menu") {
      // idle camera orbit on menu
      this.time += dt;
      this.menuCamera();
    }
    this.render();
    this.emitT += dt;
    if (this.emitT > 0.04) {
      this.emitT = 0;
      this.emit();
    }
  };

  private menuCamera() {
    const a = this.time * 0.05;
    this.camera.position.set(Math.sin(a) * 30, 6, 40 + Math.cos(a) * 6);
    this.camera.lookAt(-10 + Math.sin(a * 2) * 6, 3, -10);
    this.camera.fov = 60;
    this.camera.updateProjectionMatrix();
    this.updateSun(this.camera.position);
    this.fx.update(0.016);
  }

  private render() {
    const r = this.renderer;
    r.clear();
    r.render(this.scene, this.camera);
    const scoped = this.w.def.scope && this.ads > 0.93;
    const showView = (this.status === "playing" || this.status === "paused") && !this.p.dead && !scoped;
    if (showView) {
      r.clearDepth();
      r.render(this.viewScene, this.viewCamera);
    }
  }

  private update(dt: number) {
    this.time += dt;
    this.updatePlayer(dt);
    this.updateCamera(dt);
    this.updateWeapon(dt);
    this.updateGrenades(dt);
    this.updateEnemies(dt);
    this.updateWaves(dt);
    this.updatePickups(dt);
    this.fx.update(dt);
    this.updateSun(this.p.pos);
    this.audio.setListener(this.camera.position, this.p.yaw);
    // light decay
    this.muzzleLight.intensity = Math.max(0, this.muzzleLight.intensity - dt * 900);
    this.viewFlashLight.intensity = Math.max(0, this.viewFlashLight.intensity - dt * 30);
    this.explLight.intensity = Math.max(0, this.explLight.intensity - dt * 900);
    this.dmgFlash = Math.max(0, this.dmgFlash - dt * 1.6);
    this.shake = Math.max(0, this.shake - dt * 1.4);
    for (let i = this.pendingExplosions.length - 1; i >= 0; i--) {
      const pe = this.pendingExplosions[i];
      pe.t -= dt;
      if (pe.t <= 0) {
        this.pendingExplosions.splice(i, 1);
        this.explodeBarrel(pe.b);
      }
    }
    const now = performance.now();
    this.indicators = this.indicators.filter((i) => now - i.t < 2200);
    this.feed = this.feed.filter((f) => now - f.t < 6000);
  }

  private updateSun(c: THREE.Vector3) {
    this.sun.position.set(c.x + this.sunDir.x * 140, c.y + this.sunDir.y * 140, c.z + this.sunDir.z * 140);
    this.sun.target.position.set(c.x, 0, c.z);
    this.sun.target.updateMatrixWorld();
  }

  // ------------------------------------------------------------------------
  // player
  // ------------------------------------------------------------------------
  private updatePlayer(dt: number) {
    const p = this.p;
    const k = this.keys;
    if (p.dead) {
      p.deadT += dt;
      p.vel.multiplyScalar(0.9);
      this.mdx = this.mdy = 0;
      return;
    }
    // look
    const fovScale = this.camera.fov / BASE_FOV;
    const s = 0.0022 * this.sens * fovScale;
    p.yaw -= this.mdx * s;
    p.pitch -= this.mdy * s;
    this.sway.x = clamp(-this.mdx * 0.0006, -0.03, 0.03);
    this.sway.y = clamp(this.mdy * 0.0006, -0.03, 0.03);
    this.mdx = this.mdy = 0;
    const kl = 1.9 * dt * fovScale;
    if (k.has("ArrowLeft")) p.yaw += kl;
    if (k.has("ArrowRight")) p.yaw -= kl;
    if (k.has("ArrowUp")) p.pitch += kl;
    if (k.has("ArrowDown")) p.pitch -= kl;
    p.pitch = clamp(p.pitch, -1.5, 1.5);

    const fwd = (k.has("KeyW") ? 1 : 0) - (k.has("KeyS") ? 1 : 0);
    const str = (k.has("KeyD") ? 1 : 0) - (k.has("KeyA") ? 1 : 0);
    const wantCrouch = k.has("KeyC") || k.has("ControlLeft");
    const crouchTarget = wantCrouch ? 1 : 0;
    // only stand if there is head room
    if (crouchTarget < p.crouch) {
      const ceil = this.world.ceilingAt(p.pos.x, p.pos.z, p.pos.y, STAND_H, PR);
      if (ceil < p.pos.y + STAND_H) {
        /* blocked */
      } else p.crouch = Math.max(crouchTarget, p.crouch - dt * 5);
    } else p.crouch = Math.min(crouchTarget, p.crouch + dt * 5);
    p.h = lerp(STAND_H, CROUCH_H, p.crouch);
    p.eyeH = lerp(EYE_STAND, EYE_CROUCH, p.crouch);

    const def = this.w.def;
    const sprinting = k.has("ShiftLeft") && fwd > 0 && p.crouch < 0.3 && !this.mouseR && p.onGround && !this.p.dead;
    p.sprinting = sprinting;
    let speed = p.crouch > 0.5 ? 2.2 : sprinting ? 7.0 : 4.2;
    speed *= def.speedMul;
    if (this.ads > 0.3) speed *= 0.6;
    const yaw = p.yaw;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    let wx = fx * fwd + rx * str;
    let wz = fz * fwd + rz * str;
    const wl = Math.hypot(wx, wz);
    if (wl > 0) {
      wx /= wl;
      wz /= wl;
    }
    const accel = p.onGround ? 12 : 1.8;
    const f = Math.min(1, accel * dt);
    p.vel.x += (wx * speed - p.vel.x) * f;
    p.vel.z += (wz * speed - p.vel.z) * f;

    // jump
    if (k.has("Space") && p.onGround && p.crouch < 0.4) {
      p.vel.y = 6.5;
      p.onGround = false;
    }
    if (!p.onGround) p.vel.y -= 20 * dt;

    const wasGround = p.onGround;
    this.world.move(p.pos, p.vel.x * dt, p.vel.z * dt, p.h, PR);
    // vertical
    const g = this.world.groundAt(p.pos.x, p.pos.z, p.pos.y, PR);
    const ny = p.pos.y + p.vel.y * dt;
    if (p.vel.y <= 0 && ny <= g + 0.001) {
      if (!wasGround && p.vel.y < -4) {
        this.audio.land();
        p.landDip = clamp(-p.vel.y * 0.012, 0.03, 0.14);
      }
      p.pos.y = g;
      p.vel.y = 0;
      p.onGround = true;
    } else if (wasGround && p.vel.y <= 0 && p.pos.y - g <= 0.46) {
      p.pos.y = g;
      p.vel.y = 0;
      p.onGround = true;
    } else {
      p.onGround = false;
      if (p.vel.y > 0) {
        const ceil = this.world.ceilingAt(p.pos.x, p.pos.z, p.pos.y, p.h, PR);
        if (ny + p.h >= ceil) {
          p.vel.y = 0;
          p.pos.y = Math.max(p.pos.y, ceil - p.h - 0.01);
        } else p.pos.y = ny;
      } else p.pos.y = ny;
    }
    if (p.pos.y < -5) p.pos.y = 0;

    const hs = Math.hypot(p.vel.x, p.vel.z);
    p.speed = hs;
    // footsteps & bob
    if (p.onGround && hs > 0.8) {
      p.bobT += dt * hs * (sprinting ? 1.35 : 1.55);
      p.stepAcc += hs * dt;
      const stride = sprinting ? 3.0 : p.crouch > 0.5 ? 1.9 : 2.2;
      if (p.stepAcc > stride) {
        p.stepAcc = 0;
        if (p.crouch < 0.5) this.audio.step(sprinting);
      }
    }
    p.landDip = Math.max(0, p.landDip - dt * 0.5);

    // low health heartbeat
    if (p.hp < 30) {
      p.heartT -= dt;
      if (p.heartT <= 0) {
        p.heartT = 0.9;
        this.audio.heartbeat();
      }
    }
  }

  private updateCamera(dt: number) {
    const p = this.p;
    const cam = this.camera;
    p.camY += (p.pos.y - p.camY) * Math.min(1, dt * 16);
    if (this.status === "menu") return;
    const sp = clamp(p.speed / 6, 0, 1.3) * (p.onGround ? 1 : 0.2);
    const bobY = Math.sin(p.bobT * 2) * 0.02 * sp * (1 - this.ads * 0.8) * (p.sprinting ? 1.5 : 1);
    const bobX = Math.cos(p.bobT) * 0.014 * sp * (1 - this.ads * 0.8);
    this.kickPitch *= Math.exp(-dt * 11);
    this.kickYaw *= Math.exp(-dt * 11);
    let y = p.camY + p.eyeH + bobY - p.landDip;
    let roll = 0;
    if (p.dead) {
      const t = Math.min(1, p.deadT / 0.7);
      y = p.camY + lerp(p.eyeH, 0.3, smooth(t));
      roll = smooth(t) * 1.2;
    } else {
      const str = (this.keys.has("KeyD") ? 1 : 0) - (this.keys.has("KeyA") ? 1 : 0);
      roll = -str * 0.014 * (1 - this.ads);
    }
    const sh = this.shake * 0.04;
    cam.position.set(p.pos.x, y, p.pos.z);
    const right = this.tmpV.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
    cam.position.addScaledVector(right, bobX);
    cam.rotation.set(p.pitch + this.kickPitch + (Math.random() - 0.5) * sh, p.yaw + this.kickYaw + (Math.random() - 0.5) * sh, roll);
    // fov
    const def = this.w.def;
    const target = lerp(BASE_FOV, def.adsFov, this.ads) + (p.sprinting ? 5 : 0);
    if (Math.abs(cam.fov - target) > 0.01) {
      cam.fov += (target - cam.fov) * Math.min(1, dt * 18);
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld(true);
  }

  damagePlayer(amount: number, from: THREE.Vector3) {
    const p = this.p;
    if (p.dead) return;
    const a = Math.min(p.armor, amount * 0.55);
    p.armor -= a;
    p.hp -= amount - a * 0.6;
    this.dmgFlash = Math.min(1, this.dmgFlash + 0.35 + amount * 0.02);
    this.shake = Math.min(1, this.shake + 0.2 + amount * 0.01);
    this.kickPitch += 0.01 + Math.random() * 0.012;
    this.kickYaw += (Math.random() - 0.5) * 0.02;
    this.audio.hurt();
    // direction indicator
    const dx = from.x - p.pos.x;
    const dz = from.z - p.pos.z;
    const l = Math.hypot(dx, dz) || 1;
    const fwd = (dx * -Math.sin(p.yaw) + dz * -Math.cos(p.yaw)) / l;
    const rgt = (dx * Math.cos(p.yaw) + dz * -Math.sin(p.yaw)) / l;
    this.indicators.push({ id: ++this.indId, angle: Math.atan2(rgt, fwd), t: performance.now() });
    if (this.indicators.length > 8) this.indicators.shift();
    if (p.hp <= 0) {
      p.hp = 0;
      p.dead = true;
      p.deadT = 0;
      this.mouseL = this.mouseR = false;
      if (document.pointerLockElement) document.exitPointerLock();
      this.setStatus("dead");
    }
  }

  // ------------------------------------------------------------------------
  // weapons
  // ------------------------------------------------------------------------
  private startReload() {
    const w = this.w;
    if (this.reloading || this.swTarget >= 0 || this.p.dead) return;
    if (w.ammo >= w.def.mag || w.reserve <= 0) return;
    this.reloading = true;
    this.reloadFlags = [false, false];
    if (w.def.id === "shotgun") {
      this.reloadTotal = 0.5;
      this.reloadT = 0.35;
      this.shellTimer = 0.45;
    } else {
      this.reloadTotal = w.def.reload;
      this.reloadT = w.def.reload;
    }
  }

  private updateWeapon(dt: number) {
    const w = this.w;
    const def = w.def;
    const p = this.p;
    if (p.dead) {
      this.weapons.forEach((x) => (x.view.group.visible = false));
      return;
    }
    // switching
    if (this.swTarget >= 0) {
      this.swAnim += dt / 0.2;
      if (this.swAnim >= 1) {
        this.cur = this.swTarget;
        this.swTarget = -1;
        this.swAnim = 1;
        this.showWeapon();
        this.adsT = 0;
        this.reloading = false;
        this.cycleT = 99;
      }
    } else if (this.swAnim > 0) {
      this.swAnim = Math.max(0, this.swAnim - dt / 0.24);
    }
    const sw = smooth(clamp(this.swAnim, 0, 1));
    const cw = this.w;
    const cdef = cw.def;
    void def;

    // ADS
    const wantAds = this.mouseR && !p.sprinting && this.swTarget < 0 && !p.dead && (!this.reloading || cdef.id === "shotgun");
    this.adsT = clamp(this.adsT + (wantAds ? dt : -dt) / cdef.adsTime, 0, 1);
    this.ads = smooth(this.adsT);
    this.sprintT += ((p.sprinting ? 1 : 0) - this.sprintT) * Math.min(1, dt * 9);

    this.fireCd -= dt;
    this.cycleT += dt;
    this.bloom = Math.max(0, this.bloom - dt * 3.5);
    this.kick *= Math.exp(-dt * 14);
    this.slideKick *= Math.exp(-dt * 18);
    this.throwCd = Math.max(0, this.throwCd - dt);

    // grenade throw delay
    if (this.throwDelay > 0) {
      this.throwDelay -= dt;
      if (this.throwDelay <= 0) this.releaseGrenade();
    }

    // reload logic
    let rlProgress = 0;
    if (this.reloading) {
      if (cdef.id === "shotgun") {
        // shell by shell
        this.reloadT -= dt;
        this.shellTimer -= dt;
        if (this.mouseL && cw.ammo > 0 && this.triggerReady) {
          this.reloading = false; // interrupt to shoot
        } else if (this.shellTimer <= 0) {
          if (cw.ammo < cdef.mag && cw.reserve > 0) {
            cw.ammo++;
            cw.reserve--;
            this.audio.click("shell");
            this.shellTimer = 0.5;
            this.kick += 0.2;
          }
          if (cw.ammo >= cdef.mag || cw.reserve <= 0) {
            this.reloading = false;
            this.audio.click("pump");
            this.cycleT = 0.25;
            this.cyclePlayed = true;
          }
        }
        rlProgress = 0.5;
      } else {
        this.reloadT -= dt;
        const t = 1 - this.reloadT / this.reloadTotal;
        rlProgress = t;
        if (!this.reloadFlags[0] && t > 0.3) {
          this.reloadFlags[0] = true;
          this.audio.click("mag-out");
        }
        if (!this.reloadFlags[1] && t > 0.66) {
          this.reloadFlags[1] = true;
          this.audio.click(cdef.id === "sniper" ? "bolt" : "mag-in");
        }
        if (this.reloadT <= 0) {
          const need = cdef.mag - cw.ammo;
          const take = Math.min(need, cw.reserve);
          cw.ammo += take;
          cw.reserve -= take;
          this.reloading = false;
        }
      }
    }

    // auto reload when empty
    if (cw.ammo <= 0 && !this.reloading && cw.reserve > 0 && this.swTarget < 0 && this.fireCd <= 0) this.startReload();

    // trigger
    const wantFire = this.mouseL && (cdef.auto || this.triggerReady);
    if (wantFire && this.fireCd <= 0 && this.swTarget < 0 && this.sprintT < 0.4 && this.throwDelay <= 0 && (!this.reloading || cdef.id === "shotgun")) {
      if (cw.ammo > 0) {
        if (this.reloading) this.reloading = false;
        this.fire(cw);
      } else if (this.triggerReady) {
        this.audio.click("empty");
        this.triggerReady = false;
        this.fireCd = 0.2;
      }
    }

    // flash
    if (this.flashT > 0) {
      this.flashT -= dt;
      if (this.flashT <= 0) cw.view.flash.visible = false;
    }

    // cycle animations (pump / bolt) and delayed ejection
    const v = cw.view;
    if (v.pump && v.pumpBase) {
      const pp = clamp((this.cycleT - 0.28) / 0.42, 0, 1);
      v.pump.position.z = v.pumpBase.z + 0.085 * Math.sin(Math.PI * pp) * (this.cycleT < 1.2 ? 1 : 0);
      if (!this.cyclePlayed && pp > 0.35) {
        this.cyclePlayed = true;
        this.audio.click("pump");
        this.ejectCasing(cw, true);
      }
    }
    if (v.bolt) {
      const pp = clamp((this.cycleT - 0.3) / 0.7, 0, 1);
      const env = Math.sin(Math.PI * pp);
      v.bolt.position.z = 0.1 * env;
      v.bolt.rotation.z = -1.1 * clamp(env * 3, 0, 1);
      if (!this.cyclePlayed && pp > 0.3) {
        this.cyclePlayed = true;
        this.audio.click("bolt");
        this.ejectCasing(cw, false);
      }
    }
    if (v.slide && v.slideBase) {
      const locked = cw.ammo <= 0 && !this.reloading ? 0.034 : 0;
      v.slide.position.z = v.slideBase.z + Math.max(this.slideKick * 0.034, locked);
    }

    // ---- view-model transform -------------------------------------------
    const g = v.group;
    const hip = cdef.hipPos;
    const ads = cdef.adsPos;
    const a = this.ads;
    const pos = this.tmpV2.set(lerp(hip[0], ads[0], a), lerp(hip[1], ads[1], a), lerp(hip[2], ads[2], a));
    const sp = clamp(p.speed / 6, 0, 1.2) * (p.onGround ? 1 : 0.15);
    const bob = sp * (1 - a * 0.9);
    pos.x += Math.sin(p.bobT) * 0.007 * bob * (p.sprinting ? 1.6 : 1);
    pos.y += (Math.abs(Math.cos(p.bobT)) * 0.012 - 0.006) * bob * (p.sprinting ? 1.7 : 1);
    pos.y += Math.sin(this.time * 1.6) * 0.0012 * (1 - a * 0.8);
    pos.x += Math.sin(this.time * 0.9) * 0.0008;
    pos.x += this.sway.x * (1 - a * 0.7) * 0.5;
    pos.y += this.sway.y * (1 - a * 0.7) * 0.5;
    pos.z += this.kick * 0.05;
    pos.y -= p.landDip * 0.5;
    let rx = this.kick * 0.09 + this.sway.y * 0.6;
    let ry = -this.sway.x * 0.6;
    let rz = 0;
    // sprint pose
    const s = smooth(this.sprintT);
    pos.x += -0.04 * s;
    pos.y += -0.05 * s;
    pos.z += 0.03 * s;
    rx += -0.35 * s;
    ry += 0.6 * s;
    rz += -0.12 * s;
    // switch pose
    pos.y -= 0.38 * sw;
    rx -= 0.9 * sw;
    // reload pose
    if (this.reloading && cdef.id !== "shotgun") {
      const t = 1 - this.reloadT / this.reloadTotal;
      const env = t < 0.18 ? smooth(t / 0.18) : t > 0.82 ? smooth((1 - t) / 0.18) : 1;
      pos.y -= 0.03 * env;
      pos.x -= 0.02 * env;
      rz += -0.55 * env;
      rx += 0.25 * env;
      ry += 0.25 * env;
      // left hand + magazine animation
      if (v.lhand) {
        const u = t < 0.3 ? smooth(t / 0.3) : t < 0.78 ? 1 : smooth((1 - t) / 0.22);
        if (v.magBase) v.lhand.position.set(0, -0.1 * u, 0.26 * u);
        else v.lhand.position.set(0, -0.06 * u, 0.2 * u);
      }
      if (v.mag && v.magBase) {
        if (t < 0.3) {
          v.mag.visible = true;
          v.mag.position.copy(v.magBase);
        } else if (t < 0.45) {
          v.mag.visible = true;
          v.mag.position.set(v.magBase.x, v.magBase.y - 0.35 * smooth((t - 0.3) / 0.15), v.magBase.z + 0.06 * ((t - 0.3) / 0.15));
        } else if (t < 0.52) {
          v.mag.visible = false;
        } else if (t < 0.68) {
          v.mag.visible = true;
          const k2 = smooth((t - 0.52) / 0.16);
          v.mag.position.set(v.magBase.x, v.magBase.y - 0.35 * (1 - k2), v.magBase.z + 0.04 * (1 - k2));
        } else {
          v.mag.visible = true;
          v.mag.position.copy(v.magBase);
        }
      }
    } else {
      if (v.lhand && cdef.id !== "shotgun") v.lhand.position.lerp(this.tmpV3.set(0, 0, 0), Math.min(1, dt * 12));
      if (v.mag && v.magBase) {
        v.mag.visible = true;
        v.mag.position.copy(v.magBase);
      }
    }
    if (this.reloading && cdef.id === "shotgun") {
      pos.y -= 0.02;
      rz += -0.3;
      rx += 0.3;
      pos.x -= 0.015;
      if (v.lhand) void 0;
    }
    g.position.copy(pos);
    g.rotation.set(rx, ry, rz);
    void rlProgress;
    void def;

    // muzzle flash scale jitter
    if (this.flashT > 0) cw.view.flash.rotation.z = Math.random() * 6.28;
    // crosshair spread
    this.currentSpread = this.computeSpread(cdef);
  }

  currentSpread = 0;
  private computeSpread(def: WeaponDef) {
    const p = this.p;
    const base = lerp(def.hipSpread, def.adsSpread, this.ads);
    const move = (p.speed / 6) * (1 + (p.sprinting ? 0.6 : 0)) * 1.0 + (p.onGround ? 0 : 1.5) - p.crouch * 0.25;
    return base * (1 + Math.max(0, move) * 0.9) + this.bloom * (1 - this.ads * 0.5);
  }

  private ejectCasing(w: WeaponState, big: boolean) {
    if (!w.def.shell) return;
    const e = w.view.eject.getWorldPosition(this.tmpV);
    this.camera.localToWorld(e);
    const right = this.tmpV2.setFromMatrixColumn(this.camera.matrixWorld, 0);
    const up = this.tmpV3.setFromMatrixColumn(this.camera.matrixWorld, 1);
    const vel = right.clone().multiplyScalar(2 + Math.random() * 1.2).addScaledVector(up, 1.4 + Math.random()).addScaledVector(this.p.vel, 0.6);
    this.fx.casing(e.clone(), vel, big);
  }

  private fire(w: WeaponState) {
    const def = w.def;
    const p = this.p;
    w.ammo--;
    this.fireCd = def.interval;
    if (!def.auto) this.triggerReady = false;
    this.shotsFired++;
    this.cycleT = 0;
    this.cyclePlayed = def.id === "rifle" || def.id === "pistol";
    const cam = this.camera;
    const origin = cam.getWorldPosition(new THREE.Vector3());
    const fwd = cam.getWorldDirection(new THREE.Vector3());
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    const spreadDeg = this.computeSpread(def);
    const muzzle = w.view.muzzle.getWorldPosition(new THREE.Vector3());
    cam.localToWorld(muzzle);

    let hitAny = false;
    for (let i = 0; i < def.pellets; i++) {
      const ang = Math.tan(spreadDeg * RAD) * Math.sqrt(Math.random());
      const phi = Math.random() * Math.PI * 2;
      const dir = fwd.clone().addScaledVector(right, Math.cos(phi) * ang).addScaledVector(up, Math.sin(phi) * ang).normalize();
      const r = this.shootRay(origin, dir, def, muzzle, def.pellets === 1 || i < 3);
      if (r) hitAny = true;
    }
    if (hitAny) this.shotsHit++;

    // fx
    this.audio.shot(def.sound);
    w.view.flash.visible = true;
    w.view.flash.scale.setScalar((def.id === "shotgun" ? 1.5 : def.id === "pistol" ? 0.65 : def.id === "sniper" ? 1.3 : 1) * (0.8 + Math.random() * 0.4));
    this.flashT = 0.045;
    this.muzzleLight.position.copy(muzzle);
    this.muzzleLight.intensity = def.id === "shotgun" || def.id === "sniper" ? 260 : 150;
    this.viewFlashLight.position.copy(w.view.muzzle.getWorldPosition(new THREE.Vector3()));
    this.viewFlashLight.intensity = 0.5;
    this.fx.muzzleSmoke(muzzle, fwd);
    if (def.id === "rifle" || def.id === "pistol") this.ejectCasing(w, false);
    this.slideKick = 1;

    // recoil
    const mod = (1 - this.ads * 0.3) * (1 - p.crouch * 0.2);
    const rp = def.recoil * RAD * (0.75 + Math.random() * 0.5) * mod;
    p.pitch += rp * 0.75;
    this.kickPitch += rp * 0.5;
    const rh = (Math.random() - 0.5) * 2 * def.recoilH * RAD * mod;
    p.yaw += rh * 0.75;
    this.kickYaw += rh * 0.3;
    this.kick = Math.min(1.6, this.kick + (def.id === "shotgun" || def.id === "sniper" ? 1.4 : def.id === "pistol" ? 0.8 : 0.45));
    this.bloom = Math.min(def.id === "rifle" ? 2.5 : 4, this.bloom + def.recoil * 0.35);
    this.shake = Math.min(1, this.shake + (def.id === "shotgun" || def.id === "sniper" ? 0.2 : 0.03));
  }

  /** trace one bullet. returns true if an enemy was hit */
  private shootRay(origin: THREE.Vector3, dir: THREE.Vector3, def: WeaponDef, muzzle: THREE.Vector3, tracer: boolean) {
    const maxT = 600;
    const wr = this.world.raycast(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, maxT);
    const eh = this.rayEnemies(origin, dir, wr.t);
    let tEnd = wr.t;
    let hitEnemy = false;
    if (eh) {
      tEnd = eh.t;
      hitEnemy = true;
      const falloff = clamp(1 - Math.max(0, eh.t - def.falloff) / (def.falloff * 2.5), 0.35, 1);
      const point = origin.clone().addScaledVector(dir, eh.t);
      this.damageEnemy(eh.e, def.damage * falloff, eh.part, dir, point, def);
    } else if (wr.t < maxT) {
      const point = origin.clone().addScaledVector(dir, wr.t);
      const n = new THREE.Vector3(wr.nx, wr.ny, wr.nz);
      this.worldImpact(point, n, wr.collider ? wr.collider.kind : "ground", def.damage, wr.collider?.barrel);
    }
    if (tracer) {
      const end = origin.clone().addScaledVector(dir, Math.min(tEnd, 300));
      this.fx.tracer(muzzle, end, 0xffe0a0);
    }
    return hitEnemy;
  }

  worldImpact(point: THREE.Vector3, n: THREE.Vector3, kind: string, dmg: number, barrel?: Barrel) {
    let mat: "dirt" | "concrete" | "metal" | "wood" = "concrete";
    if (kind === "ground" || kind === "sandbag") mat = "dirt";
    else if (["container", "vehicle", "pole", "shelf", "platform", "barrel", "fence"].includes(kind)) mat = "metal";
    else if (kind === "crate" || kind === "tree") mat = "wood";
    this.fx.impact(point, n, mat);
    this.fx.bulletHole(point, n);
    this.audio.impact(mat === "dirt" ? "dirt" : mat, point);
    if (barrel && !barrel.exploded) {
      barrel.hp -= dmg;
      if (barrel.hp <= 0) this.pendingExplosions.push({ t: 0.05, b: barrel });
    }
  }

  private raySphere(o: THREE.Vector3, d: THREE.Vector3, cx: number, cy: number, cz: number, r: number) {
    const ox = o.x - cx;
    const oy = o.y - cy;
    const oz = o.z - cz;
    const b = ox * d.x + oy * d.y + oz * d.z;
    const c = ox * ox + oy * oy + oz * oz - r * r;
    const disc = b * b - c;
    if (disc < 0) return -1;
    const t = -b - Math.sqrt(disc);
    return t > 0 ? t : -1;
  }

  private rayEnemies(o: THREE.Vector3, d: THREE.Vector3, maxT: number) {
    let best: { e: Enemy; t: number; part: "head" | "body" | "legs" } | null = null;
    for (const e of this.enemies) {
      if (e.state !== "alive") continue;
      const s = e.rig.scale;
      const x = e.pos.x;
      const z = e.pos.z;
      // quick reject
      const t0 = this.raySphere(o, d, x, e.pos.y + 1 * s, z, 1.25 * s);
      const inside = (o.x - x) ** 2 + (o.y - (e.pos.y + s)) ** 2 + (o.z - z) ** 2 < (1.25 * s) ** 2;
      if (t0 < 0 && !inside) continue;
      const tests: [number, number, "head" | "body" | "legs"][] = [
        [1.72, 0.14, "head"],
        [1.34, 0.26, "body"],
        [1.1, 0.24, "body"],
        [0.82, 0.22, "legs"],
        [0.55, 0.18, "legs"],
        [0.25, 0.16, "legs"],
      ];
      for (const [y, r, part] of tests) {
        const t = this.raySphere(o, d, x, e.pos.y + y * s, z, r * s);
        if (t > 0 && t < maxT && (!best || t < best.t)) best = { e, t, part };
      }
    }
    return best;
  }

  private damageEnemy(e: Enemy, dmg: number, part: "head" | "body" | "legs", dir: THREE.Vector3, point: THREE.Vector3, def?: WeaponDef | null) {
    if (e.state !== "alive") return;
    let mult = part === "head" ? def?.headMult ?? 2 : part === "legs" ? 0.75 : 1;
    if (e.type === "heavy" && part !== "head") mult *= 0.6;
    e.hp -= dmg * mult;
    e.flinch = 0.25;
    e.seeT = Math.max(e.seeT, 1);
    e.shotAt = this.time;
    this.fx.blood(point, dir, part === "head" ? 9 : 5);
    this.audio.impact("flesh", point);
    const killed = e.hp <= 0;
    this.hitId++;
    this.hitKind = killed ? 2 : part === "head" ? 1 : 0;
    this.audio.hitMarker(part === "head", killed);
    if (killed) {
      this.killEnemy(e, part === "head", def ? def.name : "Explosive");
    } else {
      this.audio.enemyHurt(e.pos);
    }
  }

  private killEnemy(e: Enemy, head: boolean, wname: string) {
    e.state = "dying";
    e.dyingT = 0;
    e.fallDir = Math.random() < 0.7 ? 1 : -1;
    this.kills++;
    if (head) this.headshots++;
    const pts = e.def.score + (head ? 50 : 0);
    this.score += pts;
    const names: Record<EnemyType, string> = { grunt: "Rifleman", runner: "Assailant", heavy: "Heavy Gunner" };
    this.feed.push({ id: ++this.feedId, text: `${head ? "HEADSHOT  " : ""}${names[e.type]} eliminated · ${wname} +${pts}`, t: performance.now() });
    if (this.feed.length > 5) this.feed.shift();
    this.audio.enemyDie(e.pos);
    // drops
    const r = Math.random();
    const dp = e.pos.clone();
    if (r < 0.24) this.spawnPickup("ammo", dp);
    else if (r < 0.36) this.spawnPickup("health", dp);
    else if (r < 0.46) this.spawnPickup("armor", dp);
  }

  // ------------------------------------------------------------------------
  // grenades & explosions
  // ------------------------------------------------------------------------
  private throwGrenade() {
    if (this.grenades <= 0 || this.throwCd > 0 || this.p.dead || this.swTarget >= 0) return;
    this.grenades--;
    this.throwCd = 1.2;
    this.throwDelay = 0.28;
    this.audio.grenadePin();
    this.reloading = false;
  }

  private releaseGrenade() {
    const cam = this.camera;
    const dir = cam.getWorldDirection(new THREE.Vector3());
    const mesh = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0x3d4a2a, metalness: 0.5, roughness: 0.5 })
    );
    body.scale.set(1, 1.2, 1);
    body.castShadow = true;
    mesh.add(body);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.03, 8), new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 0.9, roughness: 0.3 }));
    top.position.y = 0.06;
    mesh.add(top);
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.07, 0.015), new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 0.9, roughness: 0.3 }));
    lever.position.set(0.03, 0.03, 0);
    mesh.add(lever);
    const pos = cam.getWorldPosition(new THREE.Vector3()).addScaledVector(dir, 0.5);
    pos.y -= 0.12;
    mesh.position.copy(pos);
    this.scene.add(mesh);
    const vel = dir.clone().multiplyScalar(17);
    vel.y += 3.2;
    vel.addScaledVector(this.p.vel, 0.5);
    this.grenadeList.push({ mesh, pos, vel, fuse: 2.6, spin: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10) });
    this.kick += 0.4;
  }

  private updateGrenades(dt: number) {
    for (let i = this.grenadeList.length - 1; i >= 0; i--) {
      const g = this.grenadeList[i];
      g.fuse -= dt;
      g.vel.y -= 18 * dt;
      const speed = g.vel.length();
      if (speed > 0.05) {
        const dir = this.tmpV.copy(g.vel).divideScalar(speed);
        const dist = speed * dt;
        const hit = this.world.raycast(g.pos.x, g.pos.y, g.pos.z, dir.x, dir.y, dir.z, dist + 0.06);
        if (hit.t < dist + 0.06) {
          g.pos.addScaledVector(dir, Math.max(0, hit.t - 0.06));
          const n = this.tmpV2.set(hit.nx, hit.ny, hit.nz);
          const dot = g.vel.dot(n);
          g.vel.addScaledVector(n, -2 * dot).multiplyScalar(0.42);
          if (n.y > 0.5) {
            g.vel.x *= 0.7;
            g.vel.z *= 0.7;
            if (Math.abs(g.vel.y) < 1.2) g.vel.y = 0;
          }
          if (speed > 2.5) this.audio.grenadeBounce(g.pos);
          g.spin.multiplyScalar(0.6);
        } else g.pos.addScaledVector(g.vel, dt);
      }
      g.mesh.position.copy(g.pos);
      g.mesh.rotation.x += g.spin.x * dt;
      g.mesh.rotation.z += g.spin.z * dt;
      if (g.fuse <= 0) {
        this.scene.remove(g.mesh);
        this.grenadeList.splice(i, 1);
        this.explode(g.pos.clone(), 8, 190, "Grenade");
      }
    }
  }

  private explodeBarrel(b: Barrel) {
    if (b.exploded) return;
    b.exploded = true;
    b.collider.dead = true;
    this.scene.remove(b.mesh);
    this.explode(b.pos.clone(), 7, 150, "Explosive Barrel");
  }

  private explode(pos: THREE.Vector3, radius: number, maxDmg: number, source: string) {
    this.fx.explosion(pos, radius / 7);
    if (pos.y < 2) this.fx.scorch(pos, radius * 0.6);
    this.explLight.position.copy(pos).add(new THREE.Vector3(0, 1.5, 0));
    this.explLight.intensity = 2500;
    this.audio.explosion(pos);
    const eye = this.camera.position;
    const dp = eye.distanceTo(pos);
    this.shake = Math.min(1.2, this.shake + clamp(1.4 - dp / 25, 0, 1.2));
    // player
    if (!this.p.dead && dp < radius + 1) {
      if (this.world.visible(pos.x, pos.y + 0.4, pos.z, eye.x, eye.y - 0.3, eye.z) || dp < 2) {
        const f = clamp(1 - dp / (radius + 1), 0, 1);
        this.damagePlayer(maxDmg * 0.7 * f * f + 8 * f, pos);
        this.kickPitch += 0.04;
      }
    }
    // enemies
    for (const e of this.enemies) {
      if (e.state !== "alive") continue;
      const d = Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z, (e.pos.y + 1) - pos.y);
      if (d > radius) continue;
      if (!this.world.visible(pos.x, pos.y + 0.4, pos.z, e.pos.x, e.pos.y + 1, e.pos.z) && d > 2) continue;
      const f = 1 - d / radius;
      const dir = new THREE.Vector3(e.pos.x - pos.x, 0.6, e.pos.z - pos.z).normalize();
      this.damageEnemy(e, maxDmg * (0.35 + f * 0.9), "body", dir, new THREE.Vector3(e.pos.x, e.pos.y + 1.2, e.pos.z), null);
    }
    // chain reaction
    for (const b of this.world.barrels) {
      if (b.exploded) continue;
      const d = b.pos.distanceTo(pos);
      if (d < radius) {
        b.hp -= 100;
        if (b.hp <= 0 && !this.pendingExplosions.some((x) => x.b === b)) this.pendingExplosions.push({ t: 0.1 + Math.random() * 0.25, b });
      }
    }
    void source;
  }

  // ------------------------------------------------------------------------
  // pickups
  // ------------------------------------------------------------------------
  spawnPickup(type: "ammo" | "health" | "armor", at: THREE.Vector3) {
    const g = new THREE.Group();
    const M = (c: number, r = 0.6, m = 0.2) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
    let glowCol = 0xffffff;
    if (type === "health") {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.3), M(0xe8e8e2, 0.5, 0.1));
      g.add(box);
      const cm = M(0xc41e1e, 0.5, 0.1);
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, 0.07), cm);
      c1.position.y = 0.135;
      const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.02, 0.22), cm);
      c2.position.y = 0.135;
      g.add(c1, c2);
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.04), M(0x333333, 0.5, 0.6));
      h.position.set(0, 0.14, 0.17);
      g.add(h);
      glowCol = 0xff4040;
    } else if (type === "ammo") {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.3), M(0x4a5233, 0.7, 0.3));
      g.add(box);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.04, 0.32), M(0x3a4128, 0.7, 0.3));
      lid.position.y = 0.15;
      g.add(lid);
      for (let i = 0; i < 5; i++) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.09, 8), M(0xc9a043, 0.3, 1));
        b.position.set(-0.14 + i * 0.07, 0.0, 0.155);
        b.rotation.x = Math.PI / 2;
        g.add(b);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.04, 8), M(0x9a5a2a, 0.3, 0.8));
        tip.position.set(-0.14 + i * 0.07, 0.0, 0.22);
        tip.rotation.x = Math.PI / 2;
        g.add(tip);
      }
      const hd = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.04), M(0x222222, 0.5, 0.6));
      hd.position.set(0, 0.18, 0);
      g.add(hd);
      glowCol = 0xffc040;
    } else {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.1), M(0x23272b, 0.5, 0.5));
      g.add(plate);
      const inner = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.03), M(0x3b5a78, 0.4, 0.6));
      inner.position.z = 0.06;
      g.add(inner);
      g.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.04), M(0xd8b030, 0.5, 0.2)), { position: new THREE.Vector3(0, 0.0, 0.085) }));
      glowCol = 0x4aa0ff;
    }
    g.traverse((o) => (o.castShadow = true));
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.T.soft, color: glowCol, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.setScalar(1.6);
    g.add(glow);
    g.position.set(at.x, 0.5, at.z);
    this.scene.add(g);
    this.pickups.push({ mesh: g, glow, type, t: Math.random() * 6, life: 50 });
  }

  private updatePickups(dt: number) {
    const p = this.p;
    this.prompt = "";
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.t += dt;
      pk.life -= dt;
      pk.mesh.rotation.y += dt * 1.5;
      pk.mesh.position.y = 0.55 + Math.sin(pk.t * 2.4) * 0.08;
      pk.glow.material.opacity = 0.4 + Math.sin(pk.t * 4) * 0.15;
      if (pk.life < 6) pk.mesh.visible = Math.floor(pk.t * 6) % 2 === 0;
      if (pk.life <= 0) {
        this.scene.remove(pk.mesh);
        this.pickups.splice(i, 1);
        continue;
      }
      if (p.dead) continue;
      const dx = pk.mesh.position.x - p.pos.x;
      const dz = pk.mesh.position.z - p.pos.z;
      if (dx * dx + dz * dz < 1.6 * 1.6 && Math.abs(pk.mesh.position.y - p.pos.y) < 2.5) {
        let ok = false;
        if (pk.type === "health" && p.hp < 100) {
          p.hp = Math.min(100, p.hp + 40);
          ok = true;
          this.feedMsg("+40 Health");
        } else if (pk.type === "armor" && p.armor < 100) {
          p.armor = Math.min(100, p.armor + 50);
          ok = true;
          this.feedMsg("+50 Armor");
        } else if (pk.type === "ammo") {
          for (const w of this.weapons) w.reserve = Math.min(w.def.maxReserve, w.reserve + Math.ceil(w.def.maxReserve * 0.3));
          if (this.grenades < 4) this.grenades++;
          ok = true;
          this.feedMsg("Ammunition resupplied");
        }
        if (ok) {
          this.audio.pickup();
          this.scene.remove(pk.mesh);
          this.pickups.splice(i, 1);
        }
      }
    }
  }

  private feedMsg(text: string) {
    this.feed.push({ id: ++this.feedId, text, t: performance.now() });
    if (this.feed.length > 5) this.feed.shift();
  }

  // ------------------------------------------------------------------------
  // waves & enemies
  // ------------------------------------------------------------------------
  private startWave(n: number) {
    this.wave = n;
    this.waveState = "active";
    const total = Math.min(6 + n * 3, 40);
    const heavies = n >= 3 ? Math.floor((n - 1) / 2) : 0;
    const runners = n >= 2 ? Math.min(Math.floor(n * 1.3), 10) : 0;
    const grunts = Math.max(2, total - heavies - runners);
    const q: EnemyType[] = [];
    for (let i = 0; i < grunts; i++) q.push("grunt");
    for (let i = 0; i < runners; i++) q.push("runner");
    // shuffle
    for (let i = q.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [q[i], q[j]] = [q[j], q[i]];
    }
    for (let i = 0; i < heavies; i++) q.splice(Math.floor(q.length * (0.4 + 0.5 * Math.random())), 0, "heavy");
    this.queue = q;
    this.spawnCd = 2.5;
    this.banner = `WAVE ${n}`;
    this.bannerSub = n === 1 ? "Hostiles breaching the compound" : heavies > 0 ? "Heavy gunners incoming" : "Stay alert";
    this.bannerId++;
    this.audio.waveStart();
  }

  private updateWaves(dt: number) {
    if (this.p.dead) return;
    if (this.waveState === "active") {
      const alive = this.enemies.filter((e) => e.state === "alive").length;
      const maxAlive = Math.min(6 + this.wave * 1.5, 16);
      this.spawnCd -= dt;
      if (this.queue.length > 0 && alive < maxAlive && this.spawnCd <= 0) {
        this.spawnEnemy(this.queue.shift()!);
        this.spawnCd = 0.9 + Math.random() * 1.2;
      }
      if (this.queue.length === 0 && alive === 0) {
        this.waveState = "intermission";
        this.intermission = 9;
        const bonus = 250 * this.wave;
        this.score += bonus;
        this.banner = "WAVE CLEARED";
        this.bannerSub = `+${bonus} bonus · supplies dropped`;
        this.bannerId++;
        this.audio.beep(true);
        // supplies
        const p = this.p;
        p.hp = Math.min(100, p.hp + 25);
        p.armor = Math.min(100, p.armor + 20);
        for (const w of this.weapons) w.reserve = Math.min(w.def.maxReserve, w.reserve + Math.ceil(w.def.mag));
        if (this.grenades < 4) this.grenades++;
        const spots: [number, number][] = [
          [p.pos.x + 4, p.pos.z - 3],
          [p.pos.x - 4, p.pos.z - 3],
        ];
        for (const [x, z] of spots) {
          const c = this.world.groundAt(x, z, p.pos.y, 0.3);
          void c;
        }
        this.spawnPickup("ammo", new THREE.Vector3(p.pos.x + 2.2 * -Math.sin(p.yaw) + 1.2, 0, p.pos.z + 2.2 * -Math.cos(p.yaw)));
        this.spawnPickup("health", new THREE.Vector3(p.pos.x + 2.2 * -Math.sin(p.yaw) - 1.2, 0, p.pos.z + 2.2 * -Math.cos(p.yaw)));
      }
    } else if (this.waveState === "intermission") {
      this.intermission -= dt;
      if (this.intermission <= 0) this.startWave(this.wave + 1);
    }
  }

  private spawnEnemy(type: EnemyType) {
    const def = EDEF[type];
    // choose spawn far from player and ideally out of sight
    const pts = [...this.world.spawnPoints].sort(() => Math.random() - 0.5);
    let pick = pts[0];
    for (const sp of pts) {
      const d = Math.hypot(sp.x - this.p.pos.x, sp.z - this.p.pos.z);
      if (d > 40) {
        pick = sp;
        if (!this.world.visible(sp.x, 1.5, sp.z, this.p.pos.x, this.p.pos.y + 1.5, this.p.pos.z)) break;
      }
    }
    const rig = buildSoldier(type, this.T);
    const pos = new THREE.Vector3(pick.x + (Math.random() - 0.5) * 3, 0, pick.z + (Math.random() - 0.5) * 3);
    // keep inside arena and out of colliders
    pos.x = clamp(pos.x, -HALF + 2, HALF - 2);
    pos.z = clamp(pos.z, -HALF + 2, HALF - 2);
    rig.root.position.copy(pos);
    this.scene.add(rig.root);
    const hpScale = 1 + (this.wave - 1) * 0.07;
    const e: Enemy = {
      id: this.enemyId++,
      type,
      def,
      rig,
      pos,
      yaw: Math.atan2(-(this.p.pos.x - pos.x), -(this.p.pos.z - pos.z)),
      hp: def.hp * hpScale,
      maxHp: def.hp * hpScale,
      state: "alive",
      dyingT: 0,
      fallDir: 1,
      phase: Math.random() * 6,
      sees: false,
      seeT: 0,
      losT: Math.random() * 0.3,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      strafeT: 1 + Math.random() * 2,
      burstLeft: 0,
      burstCd: 0.5 + Math.random(),
      fireCd: 0,
      flinch: 0,
      speedScale: 0.9 + Math.random() * 0.2,
      dmgScale: 1 + (this.wave - 1) * 0.04,
      lastMove: 1,
      poolDone: false,
      shotAt: -10,
    };
    rig.root.rotation.y = e.yaw;
    this.enemies.push(e);
  }

  private updateEnemies(dt: number) {
    const p = this.p;
    this.world.nav.compute(p.pos.x, p.pos.z);
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.state === "dying") {
        this.updateDying(e, dt);
        if (e.dyingT > 14) {
          this.scene.remove(e.rig.root);
          this.enemies.splice(i, 1);
        }
        continue;
      }
      this.updateEnemy(e, dt);
    }
  }

  private updateDying(e: Enemy, dt: number) {
    e.dyingT += dt;
    const t = Math.min(1, e.dyingT / 0.75);
    const ease = 1 - (1 - t) * (1 - t);
    const r = e.rig;
    r.body.rotation.x = ease * 1.52 * e.fallDir;
    r.body.position.y = -ease * 0.05 + (e.fallDir > 0 ? 0 : 0);
    r.hipL.rotation.x = lerp(r.hipL.rotation.x, 0.3 * e.fallDir, ease * 0.2);
    r.hipR.rotation.x = lerp(r.hipR.rotation.x, -0.2 * e.fallDir, ease * 0.2);
    r.shL.rotation.x = lerp(r.shL.rotation.x, 0.2 + ease * 0.4, 0.1);
    r.shR.rotation.x = lerp(r.shR.rotation.x, 0.2 - ease * 0.3, 0.1);
    r.shL.rotation.z = lerp(r.shL.rotation.z, 0.9, 0.08);
    r.shR.rotation.z = lerp(r.shR.rotation.z, -0.9, 0.08);
    r.torso.rotation.x = lerp(r.torso.rotation.x, 0, 0.1);
    if (t >= 1 && !e.poolDone) {
      e.poolDone = true;
      this.fx.bloodPool(e.pos.x - Math.sin(e.yaw) * 0.3 * e.fallDir, e.pos.z - Math.cos(e.yaw) * 0.3 * e.fallDir);
    }
    if (e.dyingT > 11) r.root.position.y -= dt * 0.25;
  }

  private updateEnemy(e: Enemy, dt: number) {
    const p = this.p;
    const d = e.def;
    const rig = e.rig;
    e.flinch = Math.max(0, e.flinch - dt);
    const dx = p.pos.x - e.pos.x;
    const dz = p.pos.z - e.pos.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const eyeY = this.camera.position.y - 0.2;

    // sight
    e.losT -= dt;
    if (e.losT <= 0) {
      e.losT = 0.18 + Math.random() * 0.12;
      e.sees = !p.dead && dist < d.sight && this.world.visible(e.pos.x, 1.6 * rig.scale, e.pos.z, p.pos.x, eyeY, p.pos.z);
    }
    if (e.sees) e.seeT += dt;
    else e.seeT = Math.max(0, e.seeT - dt * 2);

    // movement intent
    let mx = 0;
    let mz = 0;
    let sf = 1;
    const nx = dx / dist;
    const nz = dz / dist;
    const engaging = e.sees && dist < d.engageMax && !p.dead;
    if (engaging) {
      e.strafeT -= dt;
      if (e.strafeT <= 0 || e.lastMove < 0.35) {
        e.strafeT = 1 + Math.random() * 2.2;
        e.strafeDir = e.lastMove < 0.35 ? -e.strafeDir : Math.random() < 0.5 ? -1 : 1;
        e.lastMove = 1;
      }
      mx = -nz * e.strafeDir * 0.75;
      mz = nx * e.strafeDir * 0.75;
      if (dist > d.prefMax) {
        mx += nx;
        mz += nz;
      } else if (dist < d.prefMin) {
        mx -= nx * 0.9;
        mz -= nz * 0.9;
      }
      sf = 0.62;
    } else if (!p.dead) {
      if (this.world.nav.dir(e.pos.x, e.pos.z, this.dirOut)) {
        mx = this.dirOut.x;
        mz = this.dirOut.z;
      } else {
        mx = nx;
        mz = nz;
      }
    } else {
      sf = 0;
    }
    // separation
    for (const o of this.enemies) {
      if (o === e || o.state !== "alive") continue;
      const ox = e.pos.x - o.pos.x;
      const oz = e.pos.z - o.pos.z;
      const od = ox * ox + oz * oz;
      if (od < 1.5 && od > 0.0001) {
        const l = Math.sqrt(od);
        mx += (ox / l) * 0.8;
        mz += (oz / l) * 0.8;
      }
    }
    const ml = Math.hypot(mx, mz);
    let moved = 0;
    if (ml > 0.001 && sf > 0) {
      mx /= ml;
      mz /= ml;
      const step = d.speed * e.speedScale * sf * dt * (e.flinch > 0 ? 0.4 : 1);
      const bx = e.pos.x;
      const bz = e.pos.z;
      this.world.move(e.pos, mx * step, mz * step, 1.8, 0.35);
      moved = Math.hypot(e.pos.x - bx, e.pos.z - bz);
      e.lastMove = lerp(e.lastMove, step > 0 ? moved / step : 1, Math.min(1, dt * 4));
    }
    const speedNow = moved / Math.max(dt, 0.001);

    // facing
    let ty = e.yaw;
    if (e.sees && !p.dead) ty = Math.atan2(-dx, -dz);
    else if (ml > 0.001) ty = Math.atan2(-mx, -mz);
    let diff = ty - e.yaw;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const turn = 7 * dt;
    e.yaw += clamp(diff, -turn, turn);
    rig.root.position.copy(e.pos);
    rig.root.rotation.y = e.yaw;

    // animation
    e.phase += speedNow * dt * 2.4;
    const amp = clamp(speedNow / 3.2, 0, 1);
    const sw = Math.sin(e.phase);
    rig.hipL.rotation.x = sw * 0.75 * amp;
    rig.hipR.rotation.x = -sw * 0.75 * amp;
    rig.kneeL.rotation.x = -Math.max(0, Math.cos(e.phase)) * 1.0 * amp - 0.05;
    rig.kneeR.rotation.x = -Math.max(0, -Math.cos(e.phase)) * 1.0 * amp - 0.05;
    rig.body.position.y = Math.abs(sw) * 0.035 * amp;
    rig.torso.rotation.y = sw * 0.09 * amp;
    rig.torso.rotation.x = -e.flinch * 1.2 + 0.05;
    rig.head.rotation.x = e.flinch * 0.8;
    rig.shR.rotation.x = 1.05 + Math.sin(e.phase * 2) * 0.02 * amp - (e.burstLeft > 0 ? 0.08 : 0);
    rig.shL.rotation.x = 1.25 + Math.sin(e.phase * 2 + 1) * 0.02 * amp;
    rig.body.rotation.x = 0;

    // shooting
    if (engaging && e.seeT > d.reaction && dist < d.range) {
      const facing = Math.abs(diff) < 0.45;
      e.fireCd -= dt;
      if (e.burstLeft > 0) {
        if (e.fireCd <= 0 && facing) {
          this.enemyFire(e, dist);
          e.burstLeft--;
          e.fireCd = d.interval;
          if (e.burstLeft <= 0) e.burstCd = d.cool[0] + Math.random() * (d.cool[1] - d.cool[0]);
        }
      } else {
        e.burstCd -= dt;
        if (e.burstCd <= 0) e.burstLeft = Math.floor(d.burst[0] + Math.random() * (d.burst[1] - d.burst[0] + 1));
      }
    } else if (e.burstLeft > 0 && !engaging) {
      e.burstLeft = 0;
    }
  }

  private enemyFire(e: Enemy, dist: number) {
    const p = this.p;
    const d = e.def;
    const s = e.rig.scale;
    const fx = -Math.sin(e.yaw);
    const fz = -Math.cos(e.yaw);
    const muzzle = new THREE.Vector3(e.pos.x + fx * 0.85, e.pos.y + 1.38 * s, e.pos.z + fz * 0.85);
    const target = new THREE.Vector3(p.pos.x, p.camY + p.eyeH - 0.4, p.pos.z);
    const dir = target.clone().sub(muzzle);
    const len = dir.length();
    dir.divideScalar(len);
    const moveMod = p.speed > 2.5 ? 0.72 : 1;
    const pHit = clamp(d.acc * (1 - dist / (d.range * 1.5)), 0.05, 0.75) * moveMod * (p.crouch > 0.5 ? 0.85 : 1) * (this.ads > 0.5 ? 0.9 : 1);
    const hit = Math.random() < pHit;
    this.audio.shot(e.type === "runner" ? "smg" : "enemy", muzzle);
    this.fx.worldFlash(muzzle, dir);
    this.fx.spawn({ pos: muzzle, vel: dir.clone().multiplyScalar(1), life: 0.4, s0: 0.1, s1: 0.35, color: 0xaaaaaa, alpha: 0.2, tex: "smoke", drag: 2 });
    if (hit) {
      this.fx.tracer(muzzle, target, 0xffb070);
      this.damagePlayer(d.dmg * e.dmgScale * (0.8 + Math.random() * 0.4), e.pos);
    } else {
      const off = 0.4 + Math.random() * 1.6;
      const miss = target.clone();
      miss.x += (Math.random() - 0.5) * 2 * off;
      miss.y += (Math.random() - 0.5) * 2 * off * 0.7;
      miss.z += (Math.random() - 0.5) * 2 * off;
      const md = miss.clone().sub(muzzle).normalize();
      const r = this.world.raycast(muzzle.x, muzzle.y, muzzle.z, md.x, md.y, md.z, 200);
      const end = muzzle.clone().addScaledVector(md, Math.min(r.t, 200));
      this.fx.tracer(muzzle, end, 0xffb070);
      if (r.t < 200 && r.t > 1) {
        const pt = end;
        this.fx.impact(pt, new THREE.Vector3(r.nx, r.ny, r.nz), r.collider ? "concrete" : "dirt");
        if (this.camera.position.distanceTo(pt) < 25) this.audio.impact(r.collider ? "concrete" : "dirt", pt);
        if (r.collider?.barrel && !r.collider.barrel.exploded) {
          r.collider.barrel.hp -= d.dmg;
          if (r.collider.barrel.hp <= 0) this.pendingExplosions.push({ t: 0.05, b: r.collider.barrel });
        }
      }
      // whiz
      const toP = target.clone().sub(muzzle);
      const along = toP.dot(md);
      const closest = muzzle.clone().addScaledVector(md, clamp(along, 0, 200));
      if (closest.distanceTo(target) < 3.5) this.audio.whiz(closest);
    }
  }

  // ------------------------------------------------------------------------
  // HUD
  // ------------------------------------------------------------------------
  private emit(force = false) {
    void force;
    const p = this.p;
    const w = this.w;
    const radar: { x: number; y: number; t: number }[] = [];
    const R = 45;
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    const rx = Math.cos(p.yaw);
    const rz = -Math.sin(p.yaw);
    let alive = 0;
    for (const e of this.enemies) {
      if (e.state !== "alive") continue;
      alive++;
      const dx = e.pos.x - p.pos.x;
      const dz = e.pos.z - p.pos.z;
      const x = (dx * rx + dz * rz) / R;
      const y = (dx * fx + dz * fz) / R;
      const l = Math.hypot(x, y);
      if (l > 1) radar.push({ x: x / l, y: y / l, t: e.type === "heavy" ? 2 : e.type === "runner" ? 1 : 0 });
      else radar.push({ x, y, t: e.type === "heavy" ? 2 : e.type === "runner" ? 1 : 0 });
    }
    const now = performance.now();
    const st: HudState = {
      status: this.status,
      hp: Math.ceil(p.hp),
      armor: Math.ceil(p.armor),
      ammo: w.ammo,
      reserve: w.reserve,
      weaponName: w.def.name,
      caliber: w.def.caliber,
      weaponIdx: this.cur,
      weaponNames: this.weapons.map((x) => x.def.name),
      grenades: this.grenades,
      reload: this.reloading ? clamp(1 - this.reloadT / this.reloadTotal, 0, 1) : -1,
      wave: this.wave,
      alive,
      remaining: alive + this.queue.length,
      kills: this.kills,
      headshots: this.headshots,
      score: this.score,
      ads: this.ads,
      scope: !!w.def.scope,
      spread: this.currentSpread,
      hitId: this.hitId,
      hitKind: this.hitKind,
      dmgFlash: this.dmgFlash,
      indicators: this.indicators.map((i) => ({ id: i.id, angle: i.angle })),
      bannerId: this.bannerId,
      banner: this.banner,
      bannerSub: this.bannerSub,
      feed: this.feed.map((f) => ({ id: f.id, text: f.text })),
      radar,
      heading: p.yaw,
      accuracy: this.shotsFired > 0 ? Math.round((this.shotsHit / this.shotsFired) * 100) : 0,
      time: this.time,
      intermission: this.waveState === "intermission" ? Math.max(0, this.intermission) : -1,
      sprinting: p.sprinting,
      lowAmmo: w.ammo <= Math.ceil(w.def.mag * 0.25),
      fps: Math.round(this.fps),
      noLock: this.noLock,
      prompt: this.prompt,
    };
    void now;
    this.onState(st);
  }
}

void rand;
