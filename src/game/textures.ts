import * as THREE from "three";

// ---------------------------------------------------------------------------
// Procedural texture generation (everything is drawn on canvases at startup)
// ---------------------------------------------------------------------------

let seed = 1337;
export const rand = () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function mkCanvas(w: number, h = w) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function grain(ctx: CanvasRenderingContext2D, w: number, h: number, amt: number) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * amt;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

function blotches(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  n: number,
  rmin: number,
  rmax: number,
  colors: string[],
  alpha: number
) {
  for (let i = 0; i < n; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = rmin + rand() * (rmax - rmin);
    const col = colors[Math.floor(rand() * colors.length)];
    for (const ox of [-w, 0, w]) {
      for (const oy of [-h, 0, h]) {
        const cx = x + ox;
        const cy = y + oy;
        if (cx + r < 0 || cx - r > w || cy + r < 0 || cy - r > h) continue;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, col);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.globalAlpha = alpha;
        ctx.fillStyle = g;
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
    }
  }
  ctx.globalAlpha = 1;
}

function toTex(c: HTMLCanvasElement, srgb = true, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
  }
  t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

function bumpOf(c: HTMLCanvasElement) {
  return toTex(c, false);
}

function cracks(ctx: CanvasRenderingContext2D, w: number, h: number, n: number, col: string) {
  ctx.strokeStyle = col;
  ctx.lineWidth = 1;
  for (let i = 0; i < n; i++) {
    let x = rand() * w;
    let y = rand() * h;
    ctx.globalAlpha = 0.25 + rand() * 0.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const segs = 4 + Math.floor(rand() * 8);
    let a = rand() * Math.PI * 2;
    for (let s = 0; s < segs; s++) {
      a += (rand() - 0.5) * 1.2;
      x += Math.cos(a) * (6 + rand() * 18);
      y += Math.sin(a) * (6 + rand() * 18);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

export interface Tex {
  map: THREE.Texture;
  bump?: THREE.Texture;
}

function pair(c: HTMLCanvasElement, withBump = true): Tex {
  return { map: toTex(c), bump: withBump ? bumpOf(c) : undefined };
}

function concrete(): Tex {
  const s = 512;
  const c = mkCanvas(s);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#8f8c86";
  ctx.fillRect(0, 0, s, s);
  blotches(ctx, s, s, 40, 40, 160, ["#a6a29a", "#74716b", "#8a8680", "#6d6a64"], 0.35);
  blotches(ctx, s, s, 120, 4, 20, ["#5e5b56", "#b3afa6"], 0.3);
  grain(ctx, s, s, 38);
  // drips / stains
  for (let i = 0; i < 14; i++) {
    const x = rand() * s;
    const y = rand() * s * 0.5;
    const g = ctx.createLinearGradient(0, y, 0, y + 100 + rand() * 200);
    g.addColorStop(0, "rgba(40,36,30,0.25)");
    g.addColorStop(1, "rgba(40,36,30,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, y, 2 + rand() * 6, 300);
  }
  cracks(ctx, s, s, 10, "#37352f");
  // panel seam
  ctx.fillStyle = "rgba(30,28,25,0.55)";
  ctx.fillRect(0, 0, s, 3);
  ctx.fillRect(0, 0, 3, s);
  return pair(c);
}

function ground(): Tex {
  const s = 512;
  const c = mkCanvas(s);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#9b8661";
  ctx.fillRect(0, 0, s, s);
  blotches(ctx, s, s, 60, 30, 130, ["#b09a72", "#85714f", "#a58e66", "#6f5e42"], 0.4);
  blotches(ctx, s, s, 200, 3, 14, ["#5c4d36", "#c0aa80"], 0.35);
  grain(ctx, s, s, 34);
  // pebbles
  for (let i = 0; i < 260; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const r = 0.8 + rand() * 2.4;
    ctx.fillStyle = `rgba(${90 + rand() * 80},${80 + rand() * 60},${60 + rand() * 40},0.8)`;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.7, rand() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // dry grass tufts
  ctx.lineWidth = 1;
  for (let i = 0; i < 160; i++) {
    const x = rand() * s;
    const y = rand() * s;
    ctx.strokeStyle = `rgba(${110 + rand() * 40},${105 + rand() * 30},${55 + rand() * 20},0.7)`;
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * 10, y - 4 - rand() * 8);
      ctx.stroke();
    }
  }
  return pair(c);
}

function asphalt(): Tex {
  const s = 512;
  const c = mkCanvas(s);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#3b3b3d";
  ctx.fillRect(0, 0, s, s);
  blotches(ctx, s, s, 50, 30, 120, ["#2b2b2d", "#4a4a4c", "#333335"], 0.4);
  grain(ctx, s, s, 55);
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = `rgba(${130 + rand() * 90},${130 + rand() * 90},${130 + rand() * 90},0.45)`;
    ctx.fillRect(rand() * s, rand() * s, 1.5, 1.5);
  }
  cracks(ctx, s, s, 8, "#151516");
  return pair(c);
}

function brick(): Tex {
  const s = 512;
  const c = mkCanvas(s);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#9a948a";
  ctx.fillRect(0, 0, s, s);
  const rows = 16;
  const bw = 64;
  const bh = s / rows;
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? bw / 2 : 0;
    for (let x = -bw; x < s + bw; x += bw) {
      const rr = 150 + rand() * 40;
      ctx.fillStyle = `rgb(${rr},${rr * 0.44 + rand() * 10},${rr * 0.34})`;
      ctx.fillRect(x + off + 2, r * bh + 2, bw - 4, bh - 4);
    }
  }
  blotches(ctx, s, s, 50, 20, 90, ["#3d2a22", "#c89a7d", "#6d3a2a"], 0.25);
  grain(ctx, s, s, 44);
  return pair(c);
}

function wood(): Tex {
  const s = 512;
  const c = mkCanvas(s);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#7a5a38";
  ctx.fillRect(0, 0, s, s);
  const planks = 4;
  const ph = s / planks;
  for (let p = 0; p < planks; p++) {
    const tone = 0.85 + rand() * 0.3;
    ctx.fillStyle = `rgb(${130 * tone},${98 * tone},${60 * tone})`;
    ctx.fillRect(0, p * ph + 3, s, ph - 6);
    for (let i = 0; i < 40; i++) {
      const y = p * ph + 5 + rand() * (ph - 10);
      ctx.strokeStyle = `rgba(${50 + rand() * 30},${30 + rand() * 20},15,${0.15 + rand() * 0.3})`;
      ctx.lineWidth = 0.6 + rand() * 1.4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= s; x += 32) ctx.lineTo(x, y + Math.sin(x * 0.02 + i) * 2);
      ctx.stroke();
    }
    // knot
    if (rand() > 0.5) {
      const kx = rand() * s;
      const ky = p * ph + ph / 2;
      ctx.strokeStyle = "rgba(40,24,10,0.6)";
      for (let k = 1; k < 5; k++) {
        ctx.beginPath();
        ctx.ellipse(kx, ky, k * 3, k * 2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
  // frame
  ctx.fillStyle = "#5d4328";
  const f = 34;
  ctx.fillRect(0, 0, s, f);
  ctx.fillRect(0, s - f, s, f);
  ctx.fillRect(0, 0, f, s);
  ctx.fillRect(s - f, 0, f, s);
  // diagonal brace
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-s * 0.72, -f / 2, s * 1.44, f);
  ctx.restore();
  ctx.fillStyle = "#5d4328";
  ctx.fillRect(0, 0, s, f);
  ctx.fillRect(0, s - f, s, f);
  ctx.fillRect(0, 0, f, s);
  ctx.fillRect(s - f, 0, f, s);
  ctx.strokeStyle = "rgba(0,0,0,0.5)";
  ctx.lineWidth = 3;
  ctx.strokeRect(f, f, s - f * 2, s - f * 2);
  for (const [nx, ny] of [
    [17, 17],
    [s - 17, 17],
    [17, s - 17],
    [s - 17, s - 17],
  ]) {
    ctx.fillStyle = "#2a2118";
    ctx.beginPath();
    ctx.arc(nx, ny, 3, 0, 7);
    ctx.fill();
  }
  grain(ctx, s, s, 28);
  return pair(c);
}

function containerTex(base: string): Tex {
  const w = 512;
  const h = 512;
  const c = mkCanvas(w, h);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  blotches(ctx, w, h, 40, 30, 140, ["rgba(0,0,0,0.5)", "rgba(255,255,255,0.15)", "rgba(110,50,20,0.4)"], 0.4);
  grain(ctx, w, h, 26);
  // vertical corrugation shading
  const ridges = 28;
  const rw = w / ridges;
  for (let i = 0; i < ridges; i++) {
    const g = ctx.createLinearGradient(i * rw, 0, (i + 1) * rw, 0);
    g.addColorStop(0, "rgba(255,255,255,0.18)");
    g.addColorStop(0.35, "rgba(255,255,255,0.02)");
    g.addColorStop(0.5, "rgba(0,0,0,0.0)");
    g.addColorStop(0.8, "rgba(0,0,0,0.28)");
    g.addColorStop(1, "rgba(0,0,0,0.38)");
    ctx.fillStyle = g;
    ctx.fillRect(i * rw, 0, rw, h);
  }
  // rust streaks
  for (let i = 0; i < 40; i++) {
    const x = rand() * w;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(120,60,20,0)");
    g.addColorStop(0.5, `rgba(120,60,20,${0.05 + rand() * 0.2})`);
    g.addColorStop(1, "rgba(120,60,20,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 1 + rand() * 4, h);
  }
  return pair(c);
}

function sandbag(): Tex {
  const s = 256;
  const c = mkCanvas(s);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#a08c63";
  ctx.fillRect(0, 0, s, s);
  blotches(ctx, s, s, 30, 20, 60, ["#8a764f", "#b9a47a", "#6e5e3f"], 0.4);
  ctx.strokeStyle = "rgba(60,48,28,0.35)";
  ctx.lineWidth = 1;
  for (let i = 0; i < s; i += 4) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, s);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(s, i);
    ctx.stroke();
  }
  grain(ctx, s, s, 40);
  return pair(c);
}

function camo(colors: string[]): THREE.Texture {
  const s = 256;
  const c = mkCanvas(s);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = colors[0];
  ctx.fillRect(0, 0, s, s);
  for (let i = 1; i < colors.length; i++) {
    ctx.fillStyle = colors[i];
    for (let k = 0; k < 28; k++) {
      const x = rand() * s;
      const y = rand() * s;
      const r = 12 + rand() * 32;
      for (const ox of [-s, 0, s]) {
        for (const oy of [-s, 0, s]) {
          ctx.beginPath();
          ctx.ellipse(x + ox, y + oy, r, r * (0.5 + rand() * 0.5), rand() * 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
  grain(ctx, s, s, 30);
  return toTex(c);
}

function barrelLabel(color: string, hazard: boolean): THREE.Texture {
  const s = 256;
  const c = mkCanvas(s);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, s, s);
  blotches(ctx, s, s, 30, 10, 50, ["rgba(0,0,0,0.5)", "rgba(120,60,20,0.5)", "rgba(255,255,255,0.15)"], 0.5);
  grain(ctx, s, s, 30);
  if (hazard) {
    // hazard diamond with flame
    ctx.save();
    ctx.translate(s / 2, s / 2);
    ctx.fillStyle = "#e8c422";
    ctx.beginPath();
    ctx.moveTo(0, -56);
    ctx.lineTo(56, 0);
    ctx.lineTo(0, 56);
    ctx.lineTo(-56, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#111";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = "#111";
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.bezierCurveTo(22, -8, 22, 18, 0, 32);
    ctx.bezierCurveTo(-22, 18, -18, -4, 0, -34);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#e8c422";
    ctx.fillRect(0, 20, s, 10);
    ctx.fillRect(0, s - 36, s, 10);
  }
  // rust edges
  const g = ctx.createLinearGradient(0, 0, 0, s);
  g.addColorStop(0, "rgba(0,0,0,0.35)");
  g.addColorStop(0.15, "rgba(0,0,0,0)");
  g.addColorStop(0.85, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(0,0,0,0.4)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  return toTex(c);
}

function woodGun(): Tex {
  const w = 256;
  const c = mkCanvas(w);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#6b3f21";
  ctx.fillRect(0, 0, w, w);
  for (let i = 0; i < 90; i++) {
    const y = rand() * w;
    ctx.strokeStyle = `rgba(${30 + rand() * 40},${15 + rand() * 20},5,${0.2 + rand() * 0.4})`;
    ctx.lineWidth = 0.5 + rand() * 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= w; x += 16) ctx.lineTo(x, y + Math.sin(x * 0.04 + i) * 3);
    ctx.stroke();
  }
  grain(ctx, w, w, 20);
  return pair(c);
}

function hazard(): THREE.Texture {
  const s = 128;
  const c = mkCanvas(s);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#d9b520";
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = "#161616";
  for (let i = -s; i < s * 2; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 16, 0);
    ctx.lineTo(i + 16 - s, s);
    ctx.lineTo(i - s, s);
    ctx.fill();
  }
  grain(ctx, s, s, 40);
  return toTex(c);
}

function fence(): THREE.Texture {
  const s = 128;
  const c = mkCanvas(s);
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, s, s);
  ctx.strokeStyle = "rgba(150,155,160,0.95)";
  ctx.lineWidth = 2;
  for (let i = -s; i < s * 2; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + s, s);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + s, 0);
    ctx.lineTo(i, s);
    ctx.stroke();
  }
  return toTex(c);
}

// ----- sprite textures ------------------------------------------------------
function radial(stops: [number, string][], size = 128): THREE.Texture {
  const c = mkCanvas(size);
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) g.addColorStop(o, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return toTex(c, true, false);
}

function smoke(): THREE.Texture {
  const s = 128;
  const c = mkCanvas(s);
  const ctx = c.getContext("2d")!;
  for (let i = 0; i < 18; i++) {
    const x = s / 2 + (rand() - 0.5) * 40;
    const y = s / 2 + (rand() - 0.5) * 40;
    const r = 14 + rand() * 24;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(255,255,255,0.35)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  }
  // fade edges
  const m = ctx.createRadialGradient(s / 2, s / 2, s * 0.18, s / 2, s / 2, s / 2);
  m.addColorStop(0, "rgba(0,0,0,0)");
  m.addColorStop(1, "rgba(0,0,0,1)");
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = m;
  ctx.fillRect(0, 0, s, s);
  return toTex(c, true, false);
}

function flash(): THREE.Texture {
  const s = 128;
  const c = mkCanvas(s);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, s, s);
  ctx.globalCompositeOperation = "lighter";
  ctx.translate(s / 2, s / 2);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rand() * 0.3;
    const l = s * (0.25 + rand() * 0.25);
    const g = ctx.createLinearGradient(0, 0, Math.cos(a) * l, Math.sin(a) * l);
    g.addColorStop(0, "rgba(255,240,200,1)");
    g.addColorStop(1, "rgba(255,120,20,0)");
    ctx.strokeStyle = g;
    ctx.lineWidth = 4 + rand() * 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * l, Math.sin(a) * l);
    ctx.stroke();
  }
  const core = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 0.32);
  core.addColorStop(0, "rgba(255,255,240,1)");
  core.addColorStop(0.4, "rgba(255,190,90,0.8)");
  core.addColorStop(1, "rgba(255,90,10,0)");
  ctx.fillStyle = core;
  ctx.fillRect(-s / 2, -s / 2, s, s);
  return toTex(c, true, false);
}

function bulletHole(): THREE.Texture {
  const s = 64;
  const c = mkCanvas(s);
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, "rgba(5,5,5,1)");
  g.addColorStop(0.22, "rgba(8,8,8,0.95)");
  g.addColorStop(0.45, "rgba(30,28,25,0.55)");
  g.addColorStop(1, "rgba(30,28,25,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = "rgba(20,18,15,0.5)";
  for (let i = 0; i < 7; i++) {
    const a = rand() * 6.28;
    ctx.beginPath();
    ctx.moveTo(s / 2, s / 2);
    ctx.lineTo(s / 2 + Math.cos(a) * (14 + rand() * 16), s / 2 + Math.sin(a) * (14 + rand() * 16));
    ctx.stroke();
  }
  return toTex(c, true, false);
}

function scorch(): THREE.Texture {
  const s = 128;
  const c = mkCanvas(s);
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, "rgba(10,8,6,0.95)");
  g.addColorStop(0.5, "rgba(15,12,9,0.7)");
  g.addColorStop(1, "rgba(15,12,9,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 40; i++) {
    const a = rand() * 6.28;
    const r = 20 + rand() * 40;
    ctx.fillStyle = "rgba(10,8,6,0.5)";
    ctx.beginPath();
    ctx.arc(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r, 1 + rand() * 4, 0, 7);
    ctx.fill();
  }
  return toTex(c, true, false);
}

export interface TextureSet {
  concrete: Tex;
  ground: Tex;
  asphalt: Tex;
  brick: Tex;
  wood: Tex;
  sandbag: Tex;
  woodGun: Tex;
  containers: Record<string, Tex>;
  hazard: THREE.Texture;
  fence: THREE.Texture;
  camoGrunt: THREE.Texture;
  camoHeavy: THREE.Texture;
  camoRunner: THREE.Texture;
  barrelRed: THREE.Texture;
  barrelBlue: THREE.Texture;
  barrelGreen: THREE.Texture;
  soft: THREE.Texture;
  smoke: THREE.Texture;
  flash: THREE.Texture;
  hole: THREE.Texture;
  scorch: THREE.Texture;
  spark: THREE.Texture;
}

let cache: TextureSet | null = null;
export function createTextures(): TextureSet {
  if (cache) return cache;
  cache = {
    concrete: concrete(),
    ground: ground(),
    asphalt: asphalt(),
    brick: brick(),
    wood: wood(),
    sandbag: sandbag(),
    woodGun: woodGun(),
    containers: {
      red: containerTex("#8a3326"),
      blue: containerTex("#2f5278"),
      green: containerTex("#40583c"),
      yellow: containerTex("#b98a2c"),
      grey: containerTex("#6d7276"),
    },
    hazard: hazard(),
    fence: fence(),
    camoGrunt: camo(["#4b5230", "#3a4126", "#6b6a45", "#2a2e1c"]),
    camoHeavy: camo(["#2e3034", "#3b3e43", "#24262a", "#4a4d52"]),
    camoRunner: camo(["#a08b62", "#8a774f", "#b7a47c", "#6d5d3e"]),
    barrelRed: barrelLabel("#a3261c", true),
    barrelBlue: barrelLabel("#27476b", false),
    barrelGreen: barrelLabel("#3b5a3a", false),
    soft: radial([
      [0, "rgba(255,255,255,1)"],
      [0.4, "rgba(255,255,255,0.5)"],
      [1, "rgba(255,255,255,0)"],
    ]),
    smoke: smoke(),
    flash: flash(),
    hole: bulletHole(),
    scorch: scorch(),
    spark: radial(
      [
        [0, "rgba(255,255,255,1)"],
        [0.25, "rgba(255,220,140,1)"],
        [1, "rgba(255,120,30,0)"],
      ],
      32
    ),
  };
  return cache;
}
