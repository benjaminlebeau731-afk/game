import * as THREE from "three";
import { TextureSet } from "./textures";

interface P {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  vel: THREE.Vector3;
  life: number;
  max: number;
  s0: number;
  s1: number;
  a0: number;
  grav: number;
  drag: number;
  active: boolean;
  spin: number;
}

export interface SpawnOpts {
  pos: THREE.Vector3;
  vel?: THREE.Vector3;
  life: number;
  s0: number;
  s1: number;
  color: number;
  alpha?: number;
  add?: boolean;
  grav?: number;
  drag?: number;
  tex?: "soft" | "smoke" | "spark" | "flash";
  spin?: number;
}

export class FX {
  scene: THREE.Scene;
  T: TextureSet;
  parts: P[] = [];
  private cursor = 0;
  // tracers
  private tracers: { mesh: THREE.Mesh; a: THREE.Vector3; dir: THREE.Vector3; len: number; t: number; speed: number; active: boolean }[] = [];
  // decals
  private holes: THREE.Mesh[] = [];
  private holeIdx = 0;
  private scorches: THREE.Mesh[] = [];
  private scorchIdx = 0;
  // casings
  private casings: { mesh: THREE.Mesh; vel: THREE.Vector3; spin: THREE.Vector3; life: number; active: boolean; bounced: boolean }[] = [];
  private casingIdx = 0;
  onCasingBounce?: (p: THREE.Vector3) => void;
  // blood pools
  private pools: THREE.Mesh[] = [];
  private poolIdx = 0;

  constructor(scene: THREE.Scene, T: TextureSet) {
    this.scene = scene;
    this.T = T;
    const tex = { soft: T.soft, smoke: T.smoke, spark: T.spark, flash: T.flash };
    void tex;
    for (let i = 0; i < 360; i++) {
      const mat = new THREE.SpriteMaterial({ map: T.soft, transparent: true, depthWrite: false });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      scene.add(sprite);
      this.parts.push({
        sprite,
        mat,
        vel: new THREE.Vector3(),
        life: 0,
        max: 1,
        s0: 1,
        s1: 1,
        a0: 1,
        grav: 0,
        drag: 0,
        active: false,
        spin: 0,
      });
    }
    // tracers
    const tgeo = new THREE.BoxGeometry(0.018, 0.018, 1);
    for (let i = 0; i < 40; i++) {
      const mesh = new THREE.Mesh(
        tgeo,
        new THREE.MeshBasicMaterial({ color: 0xffd890, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      mesh.visible = false;
      scene.add(mesh);
      this.tracers.push({ mesh, a: new THREE.Vector3(), dir: new THREE.Vector3(), len: 0, t: 0, speed: 380, active: false });
    }
    // bullet holes
    const hgeo = new THREE.PlaneGeometry(0.14, 0.14);
    for (let i = 0; i < 90; i++) {
      const m = new THREE.Mesh(
        hgeo,
        new THREE.MeshBasicMaterial({
          map: T.hole,
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -4,
          color: 0xaaaaaa,
        })
      );
      m.visible = false;
      scene.add(m);
      this.holes.push(m);
    }
    const sgeo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(
        sgeo,
        new THREE.MeshBasicMaterial({
          map: T.scorch,
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        })
      );
      m.visible = false;
      scene.add(m);
      this.scorches.push(m);
    }
    const pgeo = new THREE.CircleGeometry(0.5, 14);
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(
        pgeo,
        new THREE.MeshBasicMaterial({
          color: 0x3a0707,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        })
      );
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      scene.add(m);
      this.pools.push(m);
    }
    // casings
    const cgeo = new THREE.CylinderGeometry(0.0055, 0.0055, 0.04, 8);
    const cmat = new THREE.MeshStandardMaterial({ color: 0xc9a043, metalness: 1, roughness: 0.3 });
    for (let i = 0; i < 28; i++) {
      const mesh = new THREE.Mesh(cgeo, cmat);
      mesh.visible = false;
      scene.add(mesh);
      this.casings.push({ mesh, vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0, active: false, bounced: false });
    }
  }

  spawn(o: SpawnOpts) {
    let p: P | null = null;
    for (let i = 0; i < this.parts.length; i++) {
      const c = this.parts[(this.cursor + i) % this.parts.length];
      if (!c.active) {
        p = c;
        this.cursor = (this.cursor + i + 1) % this.parts.length;
        break;
      }
    }
    if (!p) {
      p = this.parts[this.cursor];
      this.cursor = (this.cursor + 1) % this.parts.length;
    }
    p.active = true;
    p.life = p.max = o.life;
    p.s0 = o.s0;
    p.s1 = o.s1;
    p.a0 = o.alpha ?? 1;
    p.grav = o.grav ?? 0;
    p.drag = o.drag ?? 0;
    p.spin = o.spin ?? 0;
    p.vel.copy(o.vel ?? new THREE.Vector3());
    p.sprite.position.copy(o.pos);
    p.sprite.visible = true;
    p.mat.color.setHex(o.color);
    p.mat.blending = o.add ? THREE.AdditiveBlending : THREE.NormalBlending;
    p.mat.map = this.T[o.tex ?? "soft"];
    p.mat.opacity = p.a0;
    p.mat.rotation = Math.random() * 6.28;
    p.sprite.scale.setScalar(o.s0);
  }

  // convenience emitters ----------------------------------------------------
  private tmpV = new THREE.Vector3();
  private rv(s: number) {
    return this.tmpV.set((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }

  impact(point: THREE.Vector3, n: THREE.Vector3, kind: "dirt" | "concrete" | "metal" | "wood") {
    const dust = kind === "dirt" ? 0xa89270 : kind === "wood" ? 0x8a6a45 : 0x9a968e;
    for (let i = 0; i < 4; i++) {
      const v = this.rv(1.2).addScaledVector(n, 0.9 + Math.random() * 0.8);
      this.spawn({ pos: point, vel: v.clone(), life: 0.7 + Math.random() * 0.5, s0: 0.12, s1: 0.5 + Math.random() * 0.3, color: dust, alpha: 0.55, tex: "smoke", drag: 2.5, grav: -0.2 });
    }
    const sparks = kind === "metal" ? 10 : 4;
    for (let i = 0; i < sparks; i++) {
      const v = this.rv(3).addScaledVector(n, 2 + Math.random() * 3);
      this.spawn({ pos: point, vel: v.clone(), life: 0.25 + Math.random() * 0.25, s0: kind === "metal" ? 0.05 : 0.03, s1: 0.01, color: kind === "metal" ? 0xffd070 : 0xddccaa, add: kind === "metal", tex: "spark", grav: 9, drag: 0.5 });
    }
    // debris chips
    for (let i = 0; i < 3; i++) {
      const v = this.rv(2.5).addScaledVector(n, 1.5 + Math.random() * 2);
      this.spawn({ pos: point, vel: v.clone(), life: 0.5 + Math.random() * 0.3, s0: 0.035, s1: 0.03, color: dust, grav: 10, drag: 0.3 });
    }
  }

  blood(point: THREE.Vector3, dir: THREE.Vector3, amount = 6) {
    for (let i = 0; i < amount; i++) {
      const v = this.rv(2.2).addScaledVector(dir, 1.5 + Math.random() * 2.5);
      this.spawn({ pos: point, vel: v.clone(), life: 0.4 + Math.random() * 0.4, s0: 0.07, s1: 0.03, color: 0x8a0808, alpha: 0.9, grav: 9, drag: 0.8 });
    }
    this.spawn({ pos: point, vel: dir.clone().multiplyScalar(0.8), life: 0.5, s0: 0.15, s1: 0.5, color: 0x6a0a0a, alpha: 0.5, tex: "smoke", drag: 3 });
  }

  bloodPool(x: number, z: number) {
    const m = this.pools[this.poolIdx++ % this.pools.length];
    m.position.set(x, 0.045, z);
    m.scale.setScalar(0.1);
    m.userData.grow = 1.0 + Math.random() * 0.5;
    m.visible = true;
  }

  explosion(p: THREE.Vector3, size = 1) {
    for (let i = 0; i < 18; i++) {
      const v = this.rv(9 * size);
      v.y = Math.abs(v.y) * 0.6 + 1;
      this.spawn({ pos: p, vel: v, life: 0.5 + Math.random() * 0.5, s0: 1.0 * size, s1: (3 + Math.random() * 2) * size, color: 0xff8a2a, alpha: 0.9, add: true, tex: "soft", drag: 3 });
    }
    for (let i = 0; i < 14; i++) {
      const v = this.rv(6 * size);
      v.y = Math.abs(v.y) + 1.5;
      this.spawn({ pos: p, vel: v, life: 2 + Math.random() * 1.8, s0: 1.2 * size, s1: (4 + Math.random() * 3) * size, color: 0x2a2a2a, alpha: 0.7, tex: "smoke", drag: 1.3, grav: -0.8 });
    }
    for (let i = 0; i < 26; i++) {
      const v = this.rv(18 * size);
      v.y = Math.abs(v.y) + 4;
      this.spawn({ pos: p, vel: v, life: 0.6 + Math.random() * 0.6, s0: 0.12, s1: 0.03, color: 0xffc060, add: true, tex: "spark", grav: 14, drag: 0.4 });
    }
    this.spawn({ pos: p, life: 0.18, s0: 4 * size, s1: 12 * size, color: 0xfff0c0, add: true, tex: "flash", alpha: 1 });
  }

  muzzleSmoke(p: THREE.Vector3, dir: THREE.Vector3) {
    this.spawn({ pos: p, vel: dir.clone().multiplyScalar(1.2).add(new THREE.Vector3(0, 0.3, 0)), life: 0.9, s0: 0.08, s1: 0.4, color: 0xbbbbbb, alpha: 0.25, tex: "smoke", drag: 2 });
  }

  worldFlash(p: THREE.Vector3, dir: THREE.Vector3) {
    this.spawn({ pos: p.clone().addScaledVector(dir, 0.3), life: 0.05, s0: 0.7, s1: 0.9, color: 0xffd9a0, add: true, tex: "flash", alpha: 1 });
  }

  tracer(a: THREE.Vector3, b: THREE.Vector3, color = 0xffd890) {
    let t = this.tracers.find((x) => !x.active);
    if (!t) return;
    t.active = true;
    t.a.copy(a);
    t.dir.subVectors(b, a);
    t.len = t.dir.length();
    if (t.len < 0.5) {
      t.active = false;
      return;
    }
    t.dir.normalize();
    t.t = 0;
    (t.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
    t.mesh.visible = true;
  }

  bulletHole(point: THREE.Vector3, n: THREE.Vector3) {
    const m = this.holes[this.holeIdx++ % this.holes.length];
    m.position.copy(point).addScaledVector(n, 0.012);
    m.lookAt(point.x + n.x, point.y + n.y, point.z + n.z);
    m.rotateZ(Math.random() * 6.28);
    const s = 0.7 + Math.random() * 0.7;
    m.scale.set(s, s, 1);
    m.visible = true;
  }

  scorch(point: THREE.Vector3, size: number) {
    const m = this.scorches[this.scorchIdx++ % this.scorches.length];
    m.position.set(point.x, 0.04, point.z);
    m.rotation.set(-Math.PI / 2, 0, Math.random() * 6);
    m.scale.setScalar(size);
    m.visible = true;
  }

  casing(pos: THREE.Vector3, vel: THREE.Vector3, big = false) {
    const c = this.casings[this.casingIdx++ % this.casings.length];
    c.active = true;
    c.bounced = false;
    c.life = 4;
    c.mesh.position.copy(pos);
    c.vel.copy(vel);
    c.spin.set(Math.random() * 20, Math.random() * 20, Math.random() * 20);
    c.mesh.scale.set(big ? 1.5 : 1, big ? 1.5 : 1, big ? 1.5 : 1);
    c.mesh.visible = true;
  }

  update(dt: number) {
    for (const p of this.parts) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      const k = 1 - p.life / p.max;
      p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt));
      p.vel.y -= p.grav * dt;
      p.sprite.position.addScaledVector(p.vel, dt);
      p.sprite.scale.setScalar(p.s0 + (p.s1 - p.s0) * Math.sqrt(k));
      p.mat.opacity = p.a0 * (1 - k) * (1 - k * 0.2);
      if (p.spin) p.mat.rotation += p.spin * dt;
      if (p.sprite.position.y < 0.02 && p.grav > 0) {
        p.sprite.position.y = 0.02;
        p.vel.set(p.vel.x * 0.3, 0, p.vel.z * 0.3);
      }
    }
    for (const t of this.tracers) {
      if (!t.active) continue;
      t.t += dt;
      const head = Math.min(t.speed * t.t, t.len);
      const tail = Math.max(0, head - 7);
      if (tail >= t.len - 0.01) {
        t.active = false;
        t.mesh.visible = false;
        continue;
      }
      const l = Math.max(0.01, head - tail);
      t.mesh.scale.z = l;
      t.mesh.position.copy(t.a).addScaledVector(t.dir, tail + l / 2);
      t.mesh.lookAt(t.a.x + t.dir.x * 10, t.a.y + t.dir.y * 10, t.a.z + t.dir.z * 10);
      // lookAt from its own position: recompute direction target
      t.mesh.lookAt(t.mesh.position.x + t.dir.x, t.mesh.position.y + t.dir.y, t.mesh.position.z + t.dir.z);
    }
    for (const c of this.casings) {
      if (!c.active) continue;
      c.life -= dt;
      if (c.life <= 0) {
        c.active = false;
        c.mesh.visible = false;
        continue;
      }
      c.vel.y -= 9.8 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.spin.x * dt;
      c.mesh.rotation.y += c.spin.y * dt;
      c.mesh.rotation.z += c.spin.z * dt;
      if (c.mesh.position.y < 0.01) {
        c.mesh.position.y = 0.01;
        c.vel.y = Math.abs(c.vel.y) * 0.35;
        c.vel.x *= 0.5;
        c.vel.z *= 0.5;
        c.spin.multiplyScalar(0.4);
        if (!c.bounced && this.onCasingBounce) {
          c.bounced = true;
          this.onCasingBounce(c.mesh.position);
        }
        if (c.vel.y < 0.3) c.vel.set(0, 0, 0);
      }
    }
    for (const m of this.pools) {
      if (!m.visible) continue;
      const g = m.userData.grow as number;
      if (m.scale.x < g) m.scale.setScalar(Math.min(g, m.scale.x + dt * 0.8));
    }
  }

  reset() {
    for (const p of this.parts) {
      p.active = false;
      p.sprite.visible = false;
    }
    for (const t of this.tracers) {
      t.active = false;
      t.mesh.visible = false;
    }
    for (const c of this.casings) {
      c.active = false;
      c.mesh.visible = false;
    }
    for (const m of [...this.holes, ...this.scorches, ...this.pools]) m.visible = false;
  }
}
