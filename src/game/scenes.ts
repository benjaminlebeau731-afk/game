import * as THREE from "three";
import { cloneModel, prepGun } from "./assets";
import { derivePBR, patchPBR } from "./materials";
import type { Textures } from "./textures";

export const LOBBY_POS = new THREE.Vector3(520, 0, 0);
export const STAGE_POS = new THREE.Vector3(520, 0, -140);

interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Shared 3D lobby: a briefing hangar where party members walk around together. */
export class Lobby {
  group = new THREE.Group();
  rects: Rect[] = [];
  bounds: Rect;
  lights: THREE.Light[] = [];
  private disposables: { dispose(): void }[] = [];
  screenMat: THREE.MeshBasicMaterial;
  private screenCtx: CanvasRenderingContext2D;
  private screenTex: THREE.CanvasTexture;
  private lastScreen = "";

  constructor(T: Textures) {
    const g = this.group;
    g.position.copy(LOBBY_POS);
    const conc = derivePBR(T.concrete, 2.4, 0.7);
    const mat = (o: THREE.MeshStandardMaterialParameters) => {
      const m = new THREE.MeshStandardMaterial(o);
      patchPBR(m, { grime: 0.8, wet: false });
      this.disposables.push(m);
      return m;
    };
    const tile = (t: THREE.Texture, rx: number, ry: number) => {
      const c = t.clone();
      c.wrapS = c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(rx, ry);
      c.needsUpdate = true;
      this.disposables.push(c);
      return c;
    };
    const floorMat = mat({ map: tile(conc.map, 10, 8), normalMap: tile(conc.normal, 10, 8), roughnessMap: tile(conc.rough, 10, 8), color: 0x8d8a84, roughness: 0.3, metalness: 0.05 });
    const wallMat = mat({ map: tile(conc.map, 8, 3), normalMap: tile(conc.normal, 8, 3), roughnessMap: tile(conc.rough, 8, 3), color: 0xb0aaa0, roughness: 0.95 });
    const steel = mat({ color: 0x3b4044, roughness: 0.45, metalness: 0.85 });
    const dark = mat({ color: 0x1c1e20, roughness: 0.7, metalness: 0.4 });
    const wood = mat({ map: tile(T.wood.map, 1, 1), color: 0xb09070, roughness: 0.85 });
    const hazard = mat({ map: tile(T.hazard, 6, 1), roughness: 0.6 });

    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, solid = false) => {
      const geo = new THREE.BoxGeometry(w, h, d);
      this.disposables.push(geo);
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y + h / 2, z);
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
      if (solid) this.rects.push({ minX: x - w / 2 - LOBBY_POS.x, maxX: x + w / 2 - LOBBY_POS.x, minZ: z - d / 2, maxZ: z + d / 2 });
      return mesh;
    };
    // all coordinates below are local to the group (centre 0,0,0)
    const lx = 0;
    const px = (x: number) => x + LOBBY_POS.x; // for solid() world-space helper
    void px;
    const solid = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
      const b = box(w, h, d, m, x, y, z);
      b.position.x = x;
      this.rects.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
      return b;
    };
    void lx;

    box(40, 0.4, 32, floorMat, 0, -0.4, 0);
    box(38.8, 9, 0.9, wallMat, 0, 0, -15.3); // back wall
    box(0.9, 9, 30.6, wallMat, -19.4, 0, 0);
    box(0.9, 9, 30.6, wallMat, 19.4, 0, 0);
    for (const sx of [-1, 1]) {
      box(8, 9, 0.9, wallMat, sx * 15.6, 0, 15.3);
      box(26, 2.6, 0.9, wallMat, 0, 6.4, 15.3);
    }
    // ribs / columns
    for (let i = -3; i <= 3; i++) {
      box(0.5, 9, 0.5, steel, i * 5.4, 0, -14.7);
      if (i % 2 === 0) {
        box(0.5, 9, 0.5, steel, -18.8, 0, i * 4.2);
        box(0.5, 9, 0.5, steel, 18.8, 0, i * 4.2);
      }
    }
    // roof with skylight gaps + trusses
    for (let i = 0; i < 6; i++) box(5.6, 0.35, 31, steel, -17 + i * 6.8, 9, 0);
    for (let i = 0; i < 5; i++) box(40, 0.5, 0.5, dark, 0, 8.5, -12 + i * 6);
    // hazard floor lines
    box(30, 0.02, 0.35, hazard, 0, 0.005, 9);
    box(0.35, 0.02, 22, hazard, -14, 0.005, -1);
    box(0.35, 0.02, 22, hazard, 14, 0.005, -1);

    // briefing screen on back wall
    const sc = document.createElement("canvas");
    sc.width = 1024;
    sc.height = 400;
    this.screenCtx = sc.getContext("2d")!;
    this.screenTex = new THREE.CanvasTexture(sc);
    this.screenTex.colorSpace = THREE.SRGBColorSpace;
    this.screenMat = new THREE.MeshBasicMaterial({ map: this.screenTex, toneMapped: false });
    this.screenMat.color.setScalar(1.25);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(14, 5.47), this.screenMat);
    screen.position.set(0, 5.2, -14.8);
    g.add(screen);
    this.disposables.push(screen.geometry, this.screenMat, this.screenTex);
    box(14.6, 0.2, 0.3, steel, 0, 2.4, -14.75);
    box(14.6, 0.2, 0.3, steel, 0, 7.8, -14.75);
    this.drawScreen("COOP WAVE SURVIVAL", 1);

    // holo table
    solid(5.2, 0.9, 3.0, steel, 0, 0, -3);
    const mapTex = canvasTex(512, 300, (c) => {
      c.fillStyle = "#031a1f";
      c.fillRect(0, 0, 512, 300);
      c.strokeStyle = "rgba(60,240,255,0.35)";
      c.lineWidth = 1;
      for (let i = 0; i <= 512; i += 16) {
        c.beginPath();
        c.moveTo(i, 0);
        c.lineTo(i, 300);
        c.stroke();
      }
      for (let j = 0; j <= 300; j += 16) {
        c.beginPath();
        c.moveTo(0, j);
        c.lineTo(512, j);
        c.stroke();
      }
      c.strokeStyle = "rgba(120,255,255,0.9)";
      c.lineWidth = 2;
      c.strokeRect(150, 70, 210, 160);
      c.strokeRect(190, 100, 60, 40);
      c.strokeRect(270, 150, 50, 50);
      c.fillStyle = "#ffb020";
      for (const [x, y] of [[90, 60], [420, 80], [60, 230], [450, 240]]) {
        c.beginPath();
        c.arc(x, y, 5, 0, 7);
        c.fill();
      }
      c.fillStyle = "rgba(120,255,255,0.9)";
      c.font = "bold 18px sans-serif";
      c.fillText("COMPOUND 7", 20, 28);
    });
    const topGeo = new THREE.PlaneGeometry(4.8, 2.6);
    const top = new THREE.Mesh(topGeo, new THREE.MeshBasicMaterial({ map: mapTex, toneMapped: false, color: new THREE.Color(1.3, 1.3, 1.3) }));
    top.rotation.x = -Math.PI / 2;
    top.position.set(0, 0.93, -3);
    g.add(top);
    this.disposables.push(topGeo, mapTex);
    const tl = new THREE.PointLight(0x40e0ff, 14, 9, 1.6);
    tl.position.set(0, 1.8, -3);
    g.add(tl);
    this.lights.push(tl);

    // props: crates, barrels, containers, weapon rack
    for (const [x, z, s] of [[-15, -11, 1.4], [-13.4, -11.2, 1.2], [-15, -9.4, 1.2], [15, -11, 1.4], [13.3, -11, 1.1]] as const) solid(s, s, s, wood, x, 0, z);
    solid(1.2, 1.2, 1.2, wood, -14.6, 1.4, -11);
    const cont = new THREE.MeshStandardMaterial({ map: T.container.blue.map, color: 0xffffff, roughness: 0.55, metalness: 0.5 });
    patchPBR(cont, { grime: 0.8, wet: false });
    this.disposables.push(cont);
    solid(2.44, 2.6, 8, cont, -16.6, 0, 6);
    solid(2.44, 2.6, 6, new THREE.MeshStandardMaterial({ map: T.container.orange.map, roughness: 0.55, metalness: 0.5 }), 16.6, 0, 8);
    const brl = T.barrelRed;
    const bm = new THREE.MeshStandardMaterial({ map: brl, roughness: 0.5, metalness: 0.6 });
    patchPBR(bm, { grime: 0.6, wet: false });
    this.disposables.push(bm);
    for (const [x, z] of [[15.5, -4], [16.3, -3.4], [15.2, -2.6]] as const) {
      const geo = new THREE.CylinderGeometry(0.3, 0.3, 0.92, 16);
      this.disposables.push(geo);
      const m = new THREE.Mesh(geo, bm);
      m.position.set(x, 0.46, z);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
      this.rects.push({ minX: x - 0.3, maxX: x + 0.3, minZ: z - 0.3, maxZ: z + 0.3 });
    }
    // weapon rack
    box(7, 0.12, 0.5, steel, -9, 1.1, -14.4);
    box(7, 0.12, 0.5, steel, -9, 1.9, -14.4);
    const gunNames = ["rifle", "smg", "shotgun", "sniper", "pistol"] as const;
    gunNames.forEach((n, i) => {
      const m = cloneModel(n);
      prepGun(m, true);
      m.scale.setScalar(1.5);
      m.rotation.set(0, Math.PI / 2, 0.02);
      m.position.set(-11.5 + i * 1.3, i % 2 ? 1.2 : 2.0, -14.3);
      g.add(m);
    });
    // lamps
    for (const [x, z] of [[-10, -6], [10, -6], [-10, 6], [10, 6]] as const) {
      const pl = new THREE.PointLight(0xffd9a0, 34, 24, 1.5);
      pl.position.set(x, 7.6, z);
      g.add(pl);
      this.lights.push(pl);
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.4), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.0, 1.4), toneMapped: false }));
      bulb.position.set(x, 8.1, z);
      g.add(bulb);
      this.disposables.push(bulb.geometry);
    }
    const spot = new THREE.SpotLight(0xfff0d0, 260, 18, 0.7, 0.6, 1.4);
    spot.position.set(0, 8, -2);
    spot.target.position.set(0, 0, -3);
    spot.castShadow = true;
    spot.shadow.mapSize.set(1024, 1024);
    spot.shadow.bias = -0.0004;
    g.add(spot, spot.target);
    this.lights.push(spot);

    this.bounds = { minX: -17.8, maxX: 17.8, minZ: -13.6, maxZ: 26 };
    this.group.visible = false;
  }

  drawScreen(modeLabel: string, players: number) {
    const key = modeLabel + players;
    if (key === this.lastScreen) return;
    this.lastScreen = key;
    const c = this.screenCtx;
    const w = 1024,
      h = 400;
    const grd = c.createLinearGradient(0, 0, w, h);
    grd.addColorStop(0, "#0b1216");
    grd.addColorStop(1, "#14110a");
    c.fillStyle = grd;
    c.fillRect(0, 0, w, h);
    c.fillStyle = "rgba(255,255,255,0.03)";
    for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1);
    c.fillStyle = "#f5a524";
    c.fillRect(0, 0, w, 14);
    c.fillStyle = "#e8e4d8";
    c.font = "bold 88px Rajdhani, Arial Narrow, sans-serif";
    c.fillText("IRON DUST", 48, 140);
    c.fillStyle = "#f5a524";
    c.font = "bold 34px Rajdhani, Arial Narrow, sans-serif";
    c.fillText("COMPOUND 7  ·  BRIEFING ROOM", 52, 190);
    c.fillStyle = "rgba(232,228,216,0.75)";
    c.font = "600 30px Rajdhani, Arial Narrow, sans-serif";
    c.fillText("SELECTED OPERATION", 52, 270);
    c.fillStyle = "#6be4ff";
    c.font = "bold 58px Rajdhani, Arial Narrow, sans-serif";
    c.fillText(modeLabel, 52, 335);
    c.fillStyle = "#f5a524";
    c.font = "bold 120px Rajdhani, Arial Narrow, sans-serif";
    c.fillText(String(players), 860, 300);
    c.fillStyle = "rgba(232,228,216,0.6)";
    c.font = "600 26px Rajdhani, Arial Narrow, sans-serif";
    c.fillText("OPERATORS", 790, 345);
    this.screenTex.needsUpdate = true;
  }

  /** world-space spawn for the n-th party member (host first, others flank the host) */
  spawn(slot: number): { x: number; z: number; yaw: number } {
    const xs = [0, 2.3, -2.3, 4.6];
    // face the camera on arrival — the briefing wall is behind the player
    return { x: LOBBY_POS.x + xs[slot % 4], z: LOBBY_POS.z + 8, yaw: Math.PI };
  }

  /** keep a circle inside the hangar and out of props (world-space position) */
  resolve(p: THREE.Vector3, r = 0.4) {
    const lx = p.x - LOBBY_POS.x,
      lz = p.z - LOBBY_POS.z;
    let x = THREE.MathUtils.clamp(lx, this.bounds.minX, this.bounds.maxX);
    let z = THREE.MathUtils.clamp(lz, this.bounds.minZ, this.bounds.maxZ);
    for (const b of this.rects) {
      if (x + r < b.minX || x - r > b.maxX || z + r < b.minZ || z - r > b.maxZ) continue;
      const cx = THREE.MathUtils.clamp(x, b.minX, b.maxX),
        cz = THREE.MathUtils.clamp(z, b.minZ, b.maxZ);
      let dx = x - cx,
        dz = z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        x += (dx / d) * (r - d);
        z += (dz / d) * (r - d);
      } else {
        dx = Math.min(x - b.minX, b.maxX - x);
        dz = Math.min(z - b.minZ, b.maxZ - z);
        if (dx < dz) x += (x - b.minX < b.maxX - x ? -1 : 1) * (dx + r);
        else z += (z - b.minZ < b.maxZ - z ? -1 : 1) * (dz + r);
      }
    }
    p.x = x + LOBBY_POS.x;
    p.z = z + LOBBY_POS.z;
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry?.dispose();
    });
    this.disposables.forEach((d) => d.dispose());
  }
}

/** Character studio: dark cyclorama with key / rim lighting and a rotating platform. */
export class Stage {
  group = new THREE.Group();
  pivot = new THREE.Group();
  private disposables: { dispose(): void }[] = [];
  rim1: THREE.SpotLight;
  rim2: THREE.SpotLight;
  key: THREE.SpotLight;

  constructor(T: Textures) {
    const g = this.group;
    g.position.copy(STAGE_POS);
    const conc = derivePBR(T.concrete, 2.0, 0.7);
    const m = (o: THREE.MeshStandardMaterialParameters) => {
      const x = new THREE.MeshStandardMaterial(o);
      patchPBR(x, { grime: 0.5, wet: false });
      this.disposables.push(x);
      return x;
    };
    const t = (tex: THREE.Texture, r: number) => {
      const c = tex.clone();
      c.wrapS = c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(r, r);
      c.needsUpdate = true;
      this.disposables.push(c);
      return c;
    };
    const wall = m({ map: t(conc.map, 4), normalMap: t(conc.normal, 4), roughnessMap: t(conc.rough, 4), color: 0x55575a, roughness: 0.9 });
    const floor = m({ color: 0x15171a, roughness: 0.22, metalness: 0.75, map: t(conc.map, 3), normalMap: t(conc.normal, 3) });
    const slab = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) => {
      const geo = new THREE.BoxGeometry(w, h, d);
      this.disposables.push(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
    };
    slab(16, 0.4, 16, floor, 0, -0.2, 0);
    slab(16, 8, 0.6, wall, 0, 4, -8);
    slab(0.6, 8, 16, wall, -8, 4, 0);
    slab(0.6, 8, 16, wall, 8, 4, 0);
    slab(16, 0.6, 16, wall, 0, 8.3, 0);
    slab(16, 8, 0.6, wall, 0, 4, 8.6);
    // platform
    const platGeo = new THREE.CylinderGeometry(2.1, 2.3, 0.18, 48);
    const plat = new THREE.Mesh(platGeo, m({ color: 0x23272b, roughness: 0.25, metalness: 0.9 }));
    plat.position.y = 0.09;
    plat.castShadow = plat.receiveShadow = true;
    g.add(plat);
    const ringGeo = new THREE.TorusGeometry(2.14, 0.035, 8, 64);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.3, 0.2), toneMapped: false }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.18;
    g.add(ring);
    this.disposables.push(platGeo, ringGeo);
    // backlight panels
    for (const x of [-4.5, 0, 4.5]) {
      const geo = new THREE.BoxGeometry(0.25, 5, 0.1);
      this.disposables.push(geo);
      const p = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 1.5, 2.4), toneMapped: false }));
      p.position.set(x, 3.6, -7.6);
      g.add(p);
    }
    this.pivot.position.y = 0.18;
    g.add(this.pivot);

    const mkSpot = (color: number, intensity: number, pos: [number, number, number], shadow = false) => {
      const s = new THREE.SpotLight(color, intensity, 22, 0.55, 0.7, 1.5);
      s.position.set(...pos);
      s.target.position.set(0, 1.2, 0);
      s.castShadow = shadow;
      if (shadow) {
        s.shadow.mapSize.set(2048, 2048);
        s.shadow.bias = -0.0003;
        s.shadow.normalBias = 0.02;
      }
      g.add(s, s.target);
      return s;
    };
    this.key = mkSpot(0xfff0dc, 380, [3.6, 6.2, 6], true);
    this.rim1 = mkSpot(0x6fb2ff, 420, [-5.5, 5, -5]);
    this.rim2 = mkSpot(0xffa24a, 380, [5.5, 4.6, -5]);
    const fill = new THREE.PointLight(0x8aa0c0, 24, 14, 1.8);
    fill.position.set(-4, 2.2, 5);
    g.add(fill);
    this.group.visible = false;
  }

  dispose() {
    this.group.traverse((o) => {
      const mm = o as THREE.Mesh;
      if (mm.isMesh) mm.geometry?.dispose();
    });
    this.disposables.forEach((d) => d.dispose());
  }
}
