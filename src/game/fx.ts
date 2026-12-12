import * as THREE from "three";
import type { Textures } from "./textures";

interface P {
  s: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  max: number;
  s0: number;
  s1: number;
  a0: number;
  grav: number;
  drag: number;
  rotV: number;
  active: boolean;
  add: boolean;
}

export interface PartOpts {
  pos: THREE.Vector3;
  vel?: THREE.Vector3;
  life: number;
  s0: number;
  s1: number;
  color: number;
  a0?: number;
  grav?: number;
  drag?: number;
  add?: boolean;
  tex?: "soft" | "smoke" | "glow" | "flash";
  rotV?: number;
}

interface Tracer {
  m: THREE.Mesh;
  from: THREE.Vector3;
  dir: THREE.Vector3;
  dist: number;
  t: number;
  dur: number;
  len: number;
  active: boolean;
}

interface Casing {
  m: THREE.Mesh;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
  active: boolean;
  bounces: number;
}

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 0, 1);

export class FX {
  scene: THREE.Scene;
  T: Textures;
  parts: P[] = [];
  addPool: P[] = [];
  normPool: P[] = [];
  cursorA = 0;
  cursorN = 0;
  tracers: Tracer[] = [];
  tracerCursor = 0;
  casings: Casing[] = [];
  casingCursor = 0;
  decals: THREE.Mesh[] = [];
  decalCursor = 0;
  rings: { m: THREE.Mesh; t: number; dur: number; max: number }[] = [];
  dust: THREE.Points;
  dustVel: Float32Array;
  groundFn: (x: number, z: number, y: number) => number = () => 0;
  onCasingBounce?: (p: THREE.Vector3) => void;
  holeMat: THREE.MeshBasicMaterial;
  scorchMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene, T: Textures) {
    this.scene = scene;
    this.T = T;
    const mk = (add: boolean, n: number, pool: P[]) => {
      for (let i = 0; i < n; i++) {
        const mat = new THREE.SpriteMaterial({
          map: T.soft,
          transparent: true,
          depthWrite: false,
          blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
          fog: true,
        });
        const s = new THREE.Sprite(mat);
        s.visible = false;
        scene.add(s);
        const p: P = { s, vel: new THREE.Vector3(), life: 0, max: 1, s0: 1, s1: 1, a0: 1, grav: 0, drag: 0, rotV: 0, active: false, add };
        pool.push(p);
        this.parts.push(p);
      }
    };
    mk(true, 160, this.addPool);
    mk(false, 340, this.normPool);

    const tm = new THREE.MeshBasicMaterial({ color: 0xffd890, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const tg = new THREE.BoxGeometry(0.03, 0.03, 1);
    for (let i = 0; i < 48; i++) {
      const m = new THREE.Mesh(tg, tm.clone());
      m.visible = false;
      m.frustumCulled = false;
      scene.add(m);
      this.tracers.push({ m, from: new THREE.Vector3(), dir: new THREE.Vector3(), dist: 1, t: 0, dur: 0.1, len: 3, active: false });
    }

    const cg = new THREE.CylinderGeometry(0.0055, 0.0055, 0.03, 6);
    const cm = new THREE.MeshStandardMaterial({ color: 0xc9a23d, metalness: 1, roughness: 0.3 });
    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(cg, cm);
      m.visible = false;
      m.castShadow = false;
      scene.add(m);
      this.casings.push({ m, vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0, active: false, bounces: 0 });
    }

    this.holeMat = new THREE.MeshBasicMaterial({ map: T.hole, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: true });
    this.scorchMat = new THREE.MeshBasicMaterial({ map: T.scorch, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, fog: true });
    const dg = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 90; i++) {
      const m = new THREE.Mesh(dg, this.holeMat);
      m.visible = false;
      scene.add(m);
      this.decals.push(m);
    }

    // ambient dust
    const N = 260;
    const pos = new Float32Array(N * 3);
    this.dustVel = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 50;
      pos[i * 3 + 1] = Math.random() * 12;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 50;
      this.dustVel[i * 3] = 0.6 + Math.random() * 0.8;
      this.dustVel[i * 3 + 1] = (Math.random() - 0.5) * 0.15;
      this.dustVel[i * 3 + 2] = 0.2 + Math.random() * 0.3;
    }
    const dgeo = new THREE.BufferGeometry();
    dgeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(
      dgeo,
      new THREE.PointsMaterial({ map: T.soft, size: 0.12, color: 0xf0d8a8, transparent: true, opacity: 0.45, depthWrite: false, sizeAttenuation: true })
    );
    this.dust.frustumCulled = false;
    scene.add(this.dust);
  }

  spawn(o: PartOpts) {
    const pool = o.add ? this.addPool : this.normPool;
    const idx = o.add ? this.cursorA++ : this.cursorN++;
    const p = pool[idx % pool.length];
    p.active = true;
    p.s.visible = true;
    p.s.position.copy(o.pos);
    p.vel.copy(o.vel ?? _v.set(0, 0, 0));
    p.life = 0;
    p.max = o.life;
    p.s0 = o.s0;
    p.s1 = o.s1;
    p.a0 = o.a0 ?? 1;
    p.grav = o.grav ?? 0;
    p.drag = o.drag ?? 0;
    p.rotV = o.rotV ?? (Math.random() - 0.5) * 2;
    const mat = p.s.material;
    mat.color.setHex(o.color);
    mat.map = this.T[o.tex ?? "soft"];
    mat.rotation = Math.random() * 6.28;
    mat.opacity = p.a0;
    p.s.scale.set(o.s0, o.s0, 1);
  }

  tracer(from: THREE.Vector3, to: THREE.Vector3, color = 0xffd890, speed = 260, len = 5) {
    const t = this.tracers[this.tracerCursor++ % this.tracers.length];
    t.from.copy(from);
    t.dir.copy(to).sub(from);
    t.dist = t.dir.length();
    if (t.dist < 0.5) return;
    t.dir.divideScalar(t.dist);
    t.t = 0;
    t.dur = t.dist / speed;
    t.len = len;
    t.active = true;
    t.m.visible = true;
    (t.m.material as THREE.MeshBasicMaterial).color.setHex(color);
  }

  decal(pos: THREE.Vector3, n: THREE.Vector3, size = 0.12, scorch = false) {
    const m = this.decals[this.decalCursor++ % this.decals.length];
    m.material = scorch ? this.scorchMat : this.holeMat;
    m.visible = true;
    m.position.copy(pos).addScaledVector(n, 0.012 + Math.random() * 0.004);
    m.lookAt(_v.copy(pos).add(n));
    m.rotateZ(Math.random() * 6.28);
    m.scale.setScalar(size);
  }

  impact(pos: THREE.Vector3, n: THREE.Vector3, kind: string, big = 1) {
    const col = kind === "metal" ? 0xffcc77 : kind === "sand" ? 0xc9ac7a : kind === "wood" ? 0xa07848 : 0xb8b2a6;
    // dust puff
    for (let i = 0; i < 3 * big; i++)
      this.spawn({
        pos: pos.clone(),
        vel: new THREE.Vector3(n.x + (Math.random() - 0.5) * 0.8, n.y + Math.random() * 0.6, n.z + (Math.random() - 0.5) * 0.8).multiplyScalar(0.8 + Math.random() * 0.8),
        life: 0.5 + Math.random() * 0.4,
        s0: 0.08,
        s1: 0.45 * big,
        color: col,
        a0: 0.5,
        drag: 2.5,
        tex: "smoke",
      });
    if (kind === "metal" || kind === "concrete")
      for (let i = 0; i < 4; i++)
        this.spawn({
          pos: pos.clone(),
          vel: new THREE.Vector3(n.x + (Math.random() - 0.5) * 1.6, n.y + Math.random() * 1.2, n.z + (Math.random() - 0.5) * 1.6).multiplyScalar(2 + Math.random() * 4),
          life: 0.18 + Math.random() * 0.18,
          s0: 0.05,
          s1: 0.01,
          color: kind === "metal" ? 0xffd080 : 0xffe8b0,
          add: true,
          grav: 14,
        });
  }

  blood(pos: THREE.Vector3, dir: THREE.Vector3, n = 6, head = false) {
    for (let i = 0; i < n; i++)
      this.spawn({
        pos: pos.clone(),
        vel: new THREE.Vector3((Math.random() - 0.5) * 2 + dir.x * 2, Math.random() * 2 + 0.5, (Math.random() - 0.5) * 2 + dir.z * 2).multiplyScalar(head ? 1.6 : 1),
        life: 0.35 + Math.random() * 0.45,
        s0: 0.1,
        s1: 0.03,
        color: Math.random() > 0.5 ? 0x8a1010 : 0x5a0808,
        a0: 0.9,
        grav: 9,
        drag: 0.8,
      });
  }

  muzzleSmoke(pos: THREE.Vector3, dir: THREE.Vector3, amount = 1) {
    for (let i = 0; i < amount; i++)
      this.spawn({
        pos: pos.clone(),
        vel: dir.clone().multiplyScalar(0.6 + Math.random()).add(_v.set((Math.random() - 0.5) * 0.3, 0.3 + Math.random() * 0.3, (Math.random() - 0.5) * 0.3)),
        life: 0.9,
        s0: 0.08,
        s1: 0.6,
        color: 0xbbbbbb,
        a0: 0.22,
        drag: 1.8,
        tex: "smoke",
      });
  }

  casing(pos: THREE.Vector3, vel: THREE.Vector3) {
    const c = this.casings[this.casingCursor++ % this.casings.length];
    c.active = true;
    c.m.visible = true;
    c.m.position.copy(pos);
    c.vel.copy(vel);
    c.spin.set((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30);
    c.life = 6;
    c.bounces = 0;
  }

  explosion(pos: THREE.Vector3, scale = 1) {
    for (let i = 0; i < 14; i++)
      this.spawn({
        pos: pos.clone().add(_v.set((Math.random() - 0.5) * 2, Math.random() * 1.6, (Math.random() - 0.5) * 2).multiplyScalar(scale)),
        vel: new THREE.Vector3((Math.random() - 0.5) * 6, 1 + Math.random() * 5, (Math.random() - 0.5) * 6).multiplyScalar(scale),
        life: 0.5 + Math.random() * 0.5,
        s0: 1.5 * scale,
        s1: 6 * scale,
        color: 0xff8a30,
        a0: 0.9,
        add: true,
        drag: 2,
        tex: "glow",
      });
    for (let i = 0; i < 22; i++)
      this.spawn({
        pos: pos.clone().add(_v.set((Math.random() - 0.5) * 2.4, Math.random() * 2, (Math.random() - 0.5) * 2.4).multiplyScalar(scale)),
        vel: new THREE.Vector3((Math.random() - 0.5) * 5, 2 + Math.random() * 5, (Math.random() - 0.5) * 5).multiplyScalar(scale),
        life: 2 + Math.random() * 2,
        s0: 1.5 * scale,
        s1: 8 * scale,
        color: i % 3 ? 0x2a2622 : 0x5a5248,
        a0: 0.75,
        drag: 0.8,
        grav: -0.6,
        tex: "smoke",
      });
    for (let i = 0; i < 40; i++)
      this.spawn({
        pos: pos.clone(),
        vel: new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.2 + 0.2, (Math.random() - 0.5) * 2).normalize().multiplyScalar((6 + Math.random() * 16) * scale),
        life: 0.5 + Math.random() * 0.8,
        s0: 0.16,
        s1: 0.02,
        color: 0xffc060,
        add: true,
        grav: 16,
        drag: 0.4,
      });
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1, 48),
      new THREE.MeshBasicMaterial({ color: 0xffd8a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, opacity: 0.8 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, 0.15, pos.z);
    this.scene.add(ring);
    this.rings.push({ m: ring, t: 0, dur: 0.5, max: 9 * scale });
    const gp = new THREE.Vector3(pos.x, 0, pos.z);
    this.decal(gp, new THREE.Vector3(0, 1, 0), 7 * scale, true);
  }

  grenadeTrail(pos: THREE.Vector3) {
    this.spawn({ pos: pos.clone(), life: 0.5, s0: 0.06, s1: 0.25, color: 0xaaaaaa, a0: 0.25, tex: "smoke" });
  }

  update(dt: number, cam: THREE.Vector3) {
    for (const p of this.parts) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.max) {
        p.active = false;
        p.s.visible = false;
        continue;
      }
      const k = p.life / p.max;
      if (p.drag) p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt));
      p.vel.y -= p.grav * dt;
      p.s.position.addScaledVector(p.vel, dt);
      const sz = p.s0 + (p.s1 - p.s0) * (p.add ? k : Math.sqrt(k));
      p.s.scale.set(sz, sz, 1);
      const mat = p.s.material;
      mat.opacity = p.a0 * (1 - k) * (k < 0.08 ? k / 0.08 : 1);
      mat.rotation += p.rotV * dt;
    }
    for (const t of this.tracers) {
      if (!t.active) continue;
      t.t += dt;
      const f = t.t / t.dur;
      if (f >= 1.15) {
        t.active = false;
        t.m.visible = false;
        continue;
      }
      const head = Math.min(t.dist, f * t.dist);
      const tail = Math.max(0, head - t.len);
      const l = Math.max(0.01, head - tail);
      _v.copy(t.from).addScaledVector(t.dir, (head + tail) / 2);
      t.m.position.copy(_v);
      _q.setFromUnitVectors(UP, t.dir);
      t.m.quaternion.copy(_q);
      t.m.scale.set(1, 1, l);
    }
    for (const c of this.casings) {
      if (!c.active) continue;
      c.life -= dt;
      if (c.life <= 0) {
        c.active = false;
        c.m.visible = false;
        continue;
      }
      c.vel.y -= 9.8 * dt;
      c.m.position.addScaledVector(c.vel, dt);
      c.m.rotation.x += c.spin.x * dt;
      c.m.rotation.y += c.spin.y * dt;
      c.m.rotation.z += c.spin.z * dt;
      const g = this.groundFn(c.m.position.x, c.m.position.z, c.m.position.y) + 0.01;
      if (c.m.position.y < g) {
        c.m.position.y = g;
        if (c.bounces < 3 && Math.abs(c.vel.y) > 0.8) {
          c.vel.y *= -0.35;
          c.vel.x *= 0.5;
          c.vel.z *= 0.5;
          c.spin.multiplyScalar(0.5);
          c.bounces++;
          this.onCasingBounce?.(c.m.position);
        } else {
          c.vel.set(0, 0, 0);
          c.spin.set(0, 0, 0);
        }
      }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) {
        this.scene.remove(r.m);
        r.m.geometry.dispose();
        (r.m.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
        continue;
      }
      r.m.scale.setScalar(1 + k * r.max);
      (r.m.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k);
    }
    // dust
    const pos = this.dust.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i) + this.dustVel[i * 3] * dt,
        y = pos.getY(i) + this.dustVel[i * 3 + 1] * dt,
        z = pos.getZ(i) + this.dustVel[i * 3 + 2] * dt;
      if (x - cam.x > 25) x -= 50;
      if (x - cam.x < -25) x += 50;
      if (z - cam.z > 25) z -= 50;
      if (z - cam.z < -25) z += 50;
      if (y < 0.2) y = 12;
      if (y > 12) y = 0.3;
      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
  }

  reset() {
    for (const p of this.parts) {
      p.active = false;
      p.s.visible = false;
    }
    for (const t of this.tracers) {
      t.active = false;
      t.m.visible = false;
    }
    for (const c of this.casings) {
      c.active = false;
      c.m.visible = false;
    }
    for (const d of this.decals) d.visible = false;
  }
}
