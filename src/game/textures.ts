import * as THREE from "three";
import { TEX_SCALE } from "./graphics";

let seed = 1337;
export const rnd = () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** global procedural-texture resolution multiplier (set from the texture quality setting) */
let Q = 1;

/** canvas whose logical size is w x h but whose backing store is Q times larger; drawing code stays resolution independent */
function cv(w: number, h = w) {
  const c = document.createElement("canvas");
  c.width = Math.max(8, Math.round(w * Q));
  c.height = Math.max(8, Math.round(h * Q));
  const gc = c.getContext.bind(c) as (t: string, o?: unknown) => CanvasRenderingContext2D | null;
  let scaled = false;
  (c as unknown as { getContext: unknown }).getContext = (t: string, o?: unknown) => {
    const x = gc(t, o);
    if (x && !scaled && t === "2d") {
      x.scale(Q, Q);
      scaled = true;
    }
    return x;
  };
  return c;
}

function noise(ctx: CanvasRenderingContext2D, _w: number, _h: number, amt: number) {
  const img = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * amt;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

function blotches(ctx: CanvasRenderingContext2D, w: number, h: number, n: number, rmin: number, rmax: number, cols: string[], a: number) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * w,
      y = rnd() * h,
      r = rmin + rnd() * (rmax - rmin),
      c = cols[Math.floor(rnd() * cols.length)];
    for (const ox of [-w, 0, w])
      for (const oy of [-h, 0, h]) {
        const X = x + ox,
          Y = y + oy;
        if (X + r < 0 || X - r > w || Y + r < 0 || Y - r > h) continue;
        const g = ctx.createRadialGradient(X, Y, 0, X, Y, r);
        g.addColorStop(0, c);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.globalAlpha = a;
        ctx.fillStyle = g;
        ctx.fillRect(X - r, Y - r, r * 2, r * 2);
      }
  }
  ctx.globalAlpha = 1;
}

function tex(c: HTMLCanvasElement, srgb = true, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 16;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

export interface TexSet {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
}
const pair = (c: HTMLCanvasElement): TexSet => ({ map: tex(c), bump: tex(c, false) });

function concrete(): TexSet {
  const c = cv(512),
    x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = "#8f8c86";
  x.fillRect(0, 0, 512, 512);
  blotches(x, 512, 512, 40, 40, 160, ["#a6a29a", "#74716b", "#8a8680", "#6d6a64"], 0.35);
  blotches(x, 512, 512, 120, 4, 20, ["#5e5b56", "#b3afa6"], 0.3);
  noise(x, 512, 512, 38);
  for (let i = 0; i < 14; i++) {
    const px = rnd() * 512,
      py = rnd() * 256;
    const g = x.createLinearGradient(0, py, 0, py + 100 + rnd() * 200);
    g.addColorStop(0, "rgba(40,36,30,0.25)");
    g.addColorStop(1, "rgba(40,36,30,0)");
    x.fillStyle = g;
    x.fillRect(px, py, 2 + rnd() * 6, 300);
  }
  return pair(c);
}

function sand(): TexSet {
  const c = cv(512),
    x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = "#a08a63";
  x.fillRect(0, 0, 512, 512);
  blotches(x, 512, 512, 70, 30, 130, ["#b59f76", "#85714f", "#a58e66", "#6f5e42", "#c2ab80"], 0.4);
  blotches(x, 512, 512, 200, 3, 14, ["#5c4d36", "#c0aa80"], 0.35);
  noise(x, 512, 512, 34);
  for (let i = 0; i < 260; i++) {
    x.fillStyle = `rgba(${90 + rnd() * 80},${80 + rnd() * 60},${60 + rnd() * 40},0.8)`;
    x.beginPath();
    x.ellipse(rnd() * 512, rnd() * 512, 0.8 + rnd() * 2.4, 0.6 + rnd() * 1.4, rnd() * 3, 0, 7);
    x.fill();
  }
  return pair(c);
}

function asphalt(): TexSet {
  const c = cv(512),
    x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = "#3b3b3d";
  x.fillRect(0, 0, 512, 512);
  blotches(x, 512, 512, 50, 30, 120, ["#2b2b2d", "#4a4a4c", "#333335"], 0.4);
  noise(x, 512, 512, 55);
  for (let i = 0; i < 600; i++) {
    x.fillStyle = `rgba(${130 + rnd() * 90},${130 + rnd() * 90},${130 + rnd() * 90},0.45)`;
    x.fillRect(rnd() * 512, rnd() * 512, 1.5, 1.5);
  }
  x.strokeStyle = "rgba(10,10,10,.7)";
  for (let i = 0; i < 8; i++) {
    let px = rnd() * 512,
      py = rnd() * 512,
      a = rnd() * 6;
    x.beginPath();
    x.moveTo(px, py);
    for (let k = 0; k < 8; k++) {
      a += (rnd() - 0.5) * 1.2;
      px += Math.cos(a) * (8 + rnd() * 16);
      py += Math.sin(a) * (8 + rnd() * 16);
      x.lineTo(px, py);
    }
    x.stroke();
  }
  return pair(c);
}

function plaster(base: string): TexSet {
  const c = cv(512),
    x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = base;
  x.fillRect(0, 0, 512, 512);
  blotches(x, 512, 512, 50, 30, 140, ["rgba(0,0,0,.25)", "rgba(255,255,255,.18)", "rgba(110,70,30,.25)"], 0.4);
  noise(x, 512, 512, 30);
  for (let i = 0; i < 30; i++) {
    const px = rnd() * 512;
    const g = x.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, "rgba(60,40,20,0)");
    g.addColorStop(0.4, `rgba(60,40,20,${0.05 + rnd() * 0.15})`);
    g.addColorStop(1, "rgba(60,40,20,0)");
    x.fillStyle = g;
    x.fillRect(px, 0, 1 + rnd() * 5, 512);
  }
  return pair(c);
}

function brick(): TexSet {
  const c = cv(512),
    x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = "#8d877d";
  x.fillRect(0, 0, 512, 512);
  const rows = 16,
    bw = 64,
    bh = 512 / rows;
  for (let j = 0; j < rows; j++) {
    const off = j % 2 ? bw / 2 : 0;
    for (let s = -bw; s < 512 + bw; s += bw) {
      const o = 140 + rnd() * 50;
      x.fillStyle = `rgb(${o},${o * 0.45 + rnd() * 12},${o * 0.34})`;
      x.fillRect(s + off + 2, j * bh + 2, bw - 4, bh - 4);
    }
  }
  blotches(x, 512, 512, 50, 20, 90, ["#3d2a22", "#c89a7d", "#6d3a2a"], 0.25);
  noise(x, 512, 512, 44);
  return pair(c);
}

function wood(): TexSet {
  const c = cv(512),
    x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = "#7a5a38";
  x.fillRect(0, 0, 512, 512);
  const n = 4,
    ph = 512 / n;
  for (let j = 0; j < n; j++) {
    const e = 0.85 + rnd() * 0.3;
    x.fillStyle = `rgb(${130 * e},${98 * e},${60 * e})`;
    x.fillRect(0, j * ph + 3, 512, ph - 6);
    for (let s = 0; s < 40; s++) {
      const y = j * ph + 5 + rnd() * (ph - 10);
      x.strokeStyle = `rgba(${50 + rnd() * 30},${30 + rnd() * 20},15,${0.15 + rnd() * 0.3})`;
      x.lineWidth = 0.6 + rnd() * 1.4;
      x.beginPath();
      x.moveTo(0, y);
      for (let b = 0; b <= 512; b += 32) x.lineTo(b, y + Math.sin(b * 0.02 + s) * 2);
      x.stroke();
    }
  }
  const v = 34;
  x.fillStyle = "#5d4328";
  x.fillRect(0, 0, 512, v);
  x.fillRect(0, 512 - v, 512, v);
  x.fillRect(0, 0, v, 512);
  x.fillRect(512 - v, 0, v, 512);
  x.save();
  x.translate(256, 256);
  x.rotate(Math.PI / 4);
  x.fillRect(-368, -v / 2, 736, v);
  x.restore();
  x.strokeStyle = "rgba(0,0,0,0.5)";
  x.lineWidth = 3;
  x.strokeRect(v, v, 512 - v * 2, 512 - v * 2);
  for (const [px, py] of [[17, 17], [495, 17], [17, 495], [495, 495]]) {
    x.fillStyle = "#2a2118";
    x.beginPath();
    x.arc(px, py, 3, 0, 7);
    x.fill();
  }
  noise(x, 512, 512, 28);
  return pair(c);
}

function container(base: string): TexSet {
  const c = cv(512),
    x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = base;
  x.fillRect(0, 0, 512, 512);
  blotches(x, 512, 512, 40, 30, 140, ["rgba(0,0,0,0.5)", "rgba(255,255,255,0.15)", "rgba(110,50,20,0.4)"], 0.4);
  noise(x, 512, 512, 26);
  const ribs = 28,
    rw = 512 / ribs;
  for (let i = 0; i < ribs; i++) {
    const g = x.createLinearGradient(i * rw, 0, (i + 1) * rw, 0);
    g.addColorStop(0, "rgba(255,255,255,0.18)");
    g.addColorStop(0.35, "rgba(255,255,255,0.02)");
    g.addColorStop(0.5, "rgba(0,0,0,0)");
    g.addColorStop(0.8, "rgba(0,0,0,0.28)");
    g.addColorStop(1, "rgba(0,0,0,0.38)");
    x.fillStyle = g;
    x.fillRect(i * rw, 0, rw, 512);
  }
  for (let i = 0; i < 40; i++) {
    const px = rnd() * 512;
    const g = x.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, "rgba(120,60,20,0)");
    g.addColorStop(0.5, `rgba(120,60,20,${0.05 + rnd() * 0.2})`);
    g.addColorStop(1, "rgba(120,60,20,0)");
    x.fillStyle = g;
    x.fillRect(px, 0, 1 + rnd() * 4, 512);
  }
  return pair(c);
}

function barrelTex(base: string, hazard: boolean): THREE.CanvasTexture {
  const c = cv(256),
    x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = base;
  x.fillRect(0, 0, 256, 256);
  blotches(x, 256, 256, 30, 10, 50, ["rgba(0,0,0,0.5)", "rgba(120,60,20,0.5)", "rgba(255,255,255,0.15)"], 0.5);
  noise(x, 256, 256, 30);
  if (hazard) {
    x.save();
    x.translate(128, 128);
    x.fillStyle = "#e8c422";
    x.beginPath();
    x.moveTo(0, -56);
    x.lineTo(56, 0);
    x.lineTo(0, 56);
    x.lineTo(-56, 0);
    x.closePath();
    x.fill();
    x.strokeStyle = "#111";
    x.lineWidth = 4;
    x.stroke();
    x.fillStyle = "#111";
    x.beginPath();
    x.moveTo(0, -34);
    x.bezierCurveTo(22, -8, 22, 18, 0, 32);
    x.bezierCurveTo(-22, 18, -18, -4, 0, -34);
    x.fill();
    x.restore();
    x.fillStyle = "#e8c422";
    x.fillRect(0, 20, 256, 10);
    x.fillRect(0, 220, 256, 10);
  }
  return tex(c);
}

function hazardTex(): THREE.CanvasTexture {
  const c = cv(128),
    x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = "#d9b520";
  x.fillRect(0, 0, 128, 128);
  x.fillStyle = "#161616";
  for (let d = -128; d < 256; d += 32) {
    x.beginPath();
    x.moveTo(d, 0);
    x.lineTo(d + 16, 0);
    x.lineTo(d + 16 - 128, 128);
    x.lineTo(d - 128, 128);
    x.fill();
  }
  noise(x, 128, 128, 40);
  return tex(c);
}

function fenceTex(): THREE.CanvasTexture {
  const c = cv(128),
    x = c.getContext("2d", { willReadFrequently: true })!;
  x.strokeStyle = "rgba(150,155,160,0.95)";
  x.lineWidth = 2;
  for (let d = -128; d < 256; d += 16) {
    x.beginPath();
    x.moveTo(d, 0);
    x.lineTo(d + 128, 128);
    x.stroke();
    x.beginPath();
    x.moveTo(d + 128, 0);
    x.lineTo(d, 128);
    x.stroke();
  }
  return tex(c);
}

function snow(): TexSet {
  const c = cv(512),
    x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = "#e6ecf2";
  x.fillRect(0, 0, 512, 512);
  blotches(x, 512, 512, 60, 30, 140, ["#cfd9e6", "#f7fbff", "#c4d0e0", "#ffffff"], 0.45);
  blotches(x, 512, 512, 160, 3, 12, ["#b5c3d6", "#ffffff"], 0.35);
  noise(x, 512, 512, 18);
  for (let i = 0; i < 420; i++) {
    x.fillStyle = `rgba(255,255,255,${0.5 + rnd() * 0.5})`;
    x.fillRect(rnd() * 512, rnd() * 512, 1, 1);
  }
  return pair(c);
}

function ice(): TexSet {
  const c = cv(512),
    x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = "#9cc3da";
  x.fillRect(0, 0, 512, 512);
  blotches(x, 512, 512, 40, 40, 150, ["#c8e6f4", "#7aa9c6", "#e9f7ff", "#6f9cbc"], 0.4);
  noise(x, 512, 512, 14);
  x.strokeStyle = "rgba(240,250,255,0.55)";
  x.lineWidth = 1.2;
  for (let i = 0; i < 26; i++) {
    let px = rnd() * 512,
      py = rnd() * 512,
      a = rnd() * 6.28;
    x.beginPath();
    x.moveTo(px, py);
    for (let k = 0; k < 7; k++) {
      a += (rnd() - 0.5) * 1.4;
      px += Math.cos(a) * (10 + rnd() * 26);
      py += Math.sin(a) * (10 + rnd() * 26);
      x.lineTo(px, py);
    }
    x.stroke();
  }
  return pair(c);
}

function rust(): TexSet {
  const c = cv(512),
    x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = "#6a4a38";
  x.fillRect(0, 0, 512, 512);
  blotches(x, 512, 512, 70, 20, 120, ["#8a4a28", "#3c2c24", "#a45a2a", "#2c2622", "#5a5650"], 0.5);
  blotches(x, 512, 512, 220, 2, 10, ["#c27a3a", "#1c1815"], 0.4);
  noise(x, 512, 512, 44);
  x.strokeStyle = "rgba(20,14,10,0.55)";
  x.lineWidth = 2;
  for (let i = 1; i < 4; i++) {
    x.beginPath();
    x.moveTo(0, i * 128);
    x.lineTo(512, i * 128);
    x.stroke();
    x.beginPath();
    x.moveTo(i * 128, 0);
    x.lineTo(i * 128, 512);
    x.stroke();
  }
  for (let gx = 0; gx < 4; gx++)
    for (let gy = 0; gy < 4; gy++)
      for (const [ox, oy] of [[10, 10], [118, 10], [10, 118], [118, 118]]) {
        x.fillStyle = "rgba(30,24,20,0.8)";
        x.beginPath();
        x.arc(gx * 128 + ox, gy * 128 + oy, 3, 0, 7);
        x.fill();
        x.fillStyle = "rgba(190,130,80,0.5)";
        x.beginPath();
        x.arc(gx * 128 + ox - 1, gy * 128 + oy - 1, 1.2, 0, 7);
        x.fill();
      }
  return pair(c);
}

function paving(base = "#8a8a88"): TexSet {
  const c = cv(512),
    x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = "#4c4c4a";
  x.fillRect(0, 0, 512, 512);
  const n = 4,
    s = 512 / n;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const v = 0.86 + rnd() * 0.26;
      const col = new THREE.Color(base).multiplyScalar(v);
      x.fillStyle = `rgb(${col.r * 255 | 0},${col.g * 255 | 0},${col.b * 255 | 0})`;
      x.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
    }
  blotches(x, 512, 512, 40, 20, 100, ["rgba(0,0,0,.3)", "rgba(255,255,255,.12)"], 0.4);
  noise(x, 512, 512, 40);
  return pair(c);
}

export interface FacadeSet extends TexSet {
  emit: THREE.CanvasTexture;
}
/** window-grid building facade. `lit` windows go into a separate emissive map (night). */
function facade(base: string, litChance: number, warm = true): FacadeSet {
  const c = cv(512),
    e = cv(512),
    x = c.getContext("2d", { willReadFrequently: true })!,
    ex = e.getContext("2d")!;
  x.fillStyle = base;
  x.fillRect(0, 0, 512, 512);
  blotches(x, 512, 512, 50, 30, 120, ["rgba(0,0,0,.25)", "rgba(255,255,255,.12)", "rgba(80,60,40,.2)"], 0.4);
  noise(x, 512, 512, 26);
  ex.fillStyle = "#000";
  ex.fillRect(0, 0, 512, 512);
  const cols = 4,
    rows = 4,
    cw = 512 / cols,
    rh = 512 / rows;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const wx = i * cw + cw * 0.2,
        wy = j * rh + rh * 0.18,
        ww = cw * 0.6,
        wh = rh * 0.62;
      x.fillStyle = "rgba(10,10,10,0.55)";
      x.fillRect(wx - 5, wy - 5, ww + 10, wh + 10);
      const g = x.createLinearGradient(wx, wy, wx + ww, wy + wh);
      g.addColorStop(0, "#27384a");
      g.addColorStop(0.5, "#16202c");
      g.addColorStop(1, "#2b3d50");
      x.fillStyle = g;
      x.fillRect(wx, wy, ww, wh);
      x.strokeStyle = "rgba(20,20,20,0.9)";
      x.lineWidth = 3;
      x.beginPath();
      x.moveTo(wx + ww / 2, wy);
      x.lineTo(wx + ww / 2, wy + wh);
      x.moveTo(wx, wy + wh / 2);
      x.lineTo(wx + ww, wy + wh / 2);
      x.stroke();
      x.fillStyle = "rgba(200,200,200,0.5)";
      x.fillRect(wx - 6, wy + wh + 5, ww + 12, 4);
      if (rnd() < litChance) {
        const k = rnd();
        ex.fillStyle = warm ? (k > 0.3 ? "#ffc878" : "#ffe9b8") : k > 0.5 ? "#9fd0ff" : "#ffd9a0";
        ex.fillRect(wx, wy, ww, wh);
        ex.fillStyle = "rgba(0,0,0,0.6)";
        ex.fillRect(wx + ww / 2 - 1.5, wy, 3, wh);
        ex.fillRect(wx, wy + wh / 2 - 1.5, ww, 3);
      }
    }
  const emit = new THREE.CanvasTexture(e);
  emit.wrapS = emit.wrapT = THREE.RepeatWrapping;
  emit.anisotropy = 16;
  emit.colorSpace = THREE.SRGBColorSpace;
  return { ...pair(c), emit };
}

function soft(stops: [number, string][], size = 128): THREE.CanvasTexture {
  const c = cv(size),
    x = c.getContext("2d", { willReadFrequently: true })!;
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) g.addColorStop(o, col);
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  return tex(c, true, false);
}

function smoke(): THREE.CanvasTexture {
  const c = cv(128),
    x = c.getContext("2d", { willReadFrequently: true })!;
  for (let i = 0; i < 18; i++) {
    const px = 64 + (rnd() - 0.5) * 40,
      py = 64 + (rnd() - 0.5) * 40,
      r = 14 + rnd() * 24;
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, "rgba(255,255,255,0.35)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
  }
  const m = x.createRadialGradient(64, 64, 23, 64, 64, 64);
  m.addColorStop(0, "rgba(0,0,0,0)");
  m.addColorStop(1, "rgba(0,0,0,1)");
  x.globalCompositeOperation = "destination-out";
  x.fillStyle = m;
  x.fillRect(0, 0, 128, 128);
  return tex(c, true, false);
}

function flash(): THREE.CanvasTexture {
  const c = cv(128),
    x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = "#000";
  x.fillRect(0, 0, 128, 128);
  x.globalCompositeOperation = "lighter";
  x.translate(64, 64);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rnd() * 0.3,
      l = 128 * (0.25 + rnd() * 0.25);
    const g = x.createLinearGradient(0, 0, Math.cos(a) * l, Math.sin(a) * l);
    g.addColorStop(0, "rgba(255,240,200,1)");
    g.addColorStop(1, "rgba(255,120,20,0)");
    x.strokeStyle = g;
    x.lineWidth = 4 + rnd() * 5;
    x.lineCap = "round";
    x.beginPath();
    x.moveTo(0, 0);
    x.lineTo(Math.cos(a) * l, Math.sin(a) * l);
    x.stroke();
  }
  const g = x.createRadialGradient(0, 0, 0, 0, 0, 41);
  g.addColorStop(0, "rgba(255,255,240,1)");
  g.addColorStop(0.4, "rgba(255,190,90,0.8)");
  g.addColorStop(1, "rgba(255,90,10,0)");
  x.fillStyle = g;
  x.fillRect(-64, -64, 128, 128);
  return tex(c, true, false);
}

function hole(): THREE.CanvasTexture {
  const c = cv(64),
    x = c.getContext("2d", { willReadFrequently: true })!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(5,5,5,1)");
  g.addColorStop(0.22, "rgba(8,8,8,0.95)");
  g.addColorStop(0.45, "rgba(30,28,25,0.55)");
  g.addColorStop(1, "rgba(30,28,25,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  x.strokeStyle = "rgba(20,18,15,0.5)";
  for (let i = 0; i < 7; i++) {
    const a = rnd() * 6.28;
    x.beginPath();
    x.moveTo(32, 32);
    x.lineTo(32 + Math.cos(a) * (14 + rnd() * 16), 32 + Math.sin(a) * (14 + rnd() * 16));
    x.stroke();
  }
  return tex(c, true, false);
}

function scorch(): THREE.CanvasTexture {
  return soft([[0, "rgba(8,6,4,0.95)"], [0.5, "rgba(15,12,9,0.7)"], [1, "rgba(15,12,9,0)"]]);
}

function dune(): THREE.CanvasTexture {
  const c = cv(512, 128),
    x = c.getContext("2d", { willReadFrequently: true })!;
  x.clearRect(0, 0, 512, 128);
  x.fillStyle = "#fff";
  x.beginPath();
  x.moveTo(0, 128);
  let y = 70;
  for (let px = 0; px <= 512; px += 8) {
    y += (rnd() - 0.5) * 12;
    y = Math.max(24, Math.min(100, y));
    x.lineTo(px, y + Math.sin(px * 0.02) * 14);
  }
  x.lineTo(512, 128);
  x.closePath();
  x.fill();
  const t = tex(c, true, false);
  return t;
}

/* ---------------------------------------------------------------- estate textures */
function grass(): TexSet {
  const c = cv(512),
    x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = "#4f7a34";
  x.fillRect(0, 0, 512, 512);
  blotches(x, 512, 512, 90, 30, 130, ["#5f8c3c", "#3f6a2a", "#6a9442", "#486f2c", "#7a9a4a"], 0.45);
  blotches(x, 512, 512, 40, 20, 70, ["#8a8a46", "#35582a"], 0.25);
  noise(x, 512, 512, 26);
  // blades
  for (let i = 0; i < 5200; i++) {
    const px = rnd() * 512,
      py = rnd() * 512,
      l = 3 + rnd() * 7,
      a = -Math.PI / 2 + (rnd() - 0.5) * 1.1;
    const g = 90 + rnd() * 110;
    x.strokeStyle = `rgba(${40 + rnd() * 70},${g},${30 + rnd() * 40},${0.35 + rnd() * 0.4})`;
    x.lineWidth = 0.6 + rnd() * 0.8;
    x.beginPath();
    x.moveTo(px, py);
    x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l);
    x.stroke();
  }
  return pair(c);
}

function marble(): TexSet {
  const c = cv(512),
    x = c.getContext("2d", { willReadFrequently: true })!;
  const n = 4,
    s = 512 / n;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const dark = (i + j) % 2 === 1;
      x.fillStyle = dark ? "#34363a" : "#e8e2d6";
      x.fillRect(i * s, j * s, s, s);
      x.save();
      x.beginPath();
      x.rect(i * s, j * s, s, s);
      x.clip();
      for (let v = 0; v < 7; v++) {
        x.strokeStyle = dark ? `rgba(200,200,205,${0.1 + rnd() * 0.2})` : `rgba(110,105,100,${0.1 + rnd() * 0.22})`;
        x.lineWidth = 0.5 + rnd() * 1.6;
        x.beginPath();
        let px = i * s + rnd() * s,
          py = j * s;
        x.moveTo(px, py);
        for (let k = 0; k < 6; k++) {
          px += (rnd() - 0.5) * s * 0.45;
          py += s / 6;
          x.lineTo(px, py);
        }
        x.stroke();
      }
      x.restore();
    }
  noise(x, 512, 512, 10);
  x.strokeStyle = "rgba(20,20,20,0.45)";
  x.lineWidth = 1.2;
  for (let i = 0; i <= n; i++) {
    x.beginPath();
    x.moveTo(i * s, 0);
    x.lineTo(i * s, 512);
    x.moveTo(0, i * s);
    x.lineTo(512, i * s);
    x.stroke();
  }
  // smooth relief: flat stone with only the grout lines recessed
  const b = cv(512),
    bx = b.getContext("2d")!;
  bx.fillStyle = "#9a9a9a";
  bx.fillRect(0, 0, 512, 512);
  bx.strokeStyle = "#3a3a3a";
  bx.lineWidth = 3;
  for (let i = 0; i <= n; i++) {
    bx.beginPath();
    bx.moveTo(i * s, 0);
    bx.lineTo(i * s, 512);
    bx.moveTo(0, i * s);
    bx.lineTo(512, i * s);
    bx.stroke();
  }
  return { map: tex(c), bump: tex(b, false) };
}

function roofTile(): TexSet {
  const c = cv(512),
    x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = "#6a3a2a";
  x.fillRect(0, 0, 512, 512);
  const rows = 16,
    cols = 12,
    rh = 512 / rows,
    cw = 512 / cols;
  for (let r = 0; r < rows; r++)
    for (let q = -1; q < cols; q++) {
      const ox = (r % 2) * cw * 0.5,
        px = q * cw + ox,
        py = r * rh;
      const t = 0.75 + rnd() * 0.5;
      x.fillStyle = `rgb(${Math.round(150 * t)},${Math.round(74 * t)},${Math.round(50 * t)})`;
      x.beginPath();
      x.moveTo(px + 1, py);
      x.lineTo(px + cw - 1, py);
      x.lineTo(px + cw - 1, py + rh * 0.62);
      x.quadraticCurveTo(px + cw / 2, py + rh * 1.5, px + 1, py + rh * 0.62);
      x.closePath();
      x.fill();
      x.strokeStyle = "rgba(0,0,0,0.45)";
      x.lineWidth = 1.2;
      x.stroke();
      x.fillStyle = "rgba(255,230,200,0.08)";
      x.fillRect(px + 2, py + 1, cw - 4, 2);
    }
  blotches(x, 512, 512, 30, 20, 90, ["rgba(30,50,20,0.6)", "rgba(220,200,170,0.4)"], 0.25);
  noise(x, 512, 512, 22);
  return pair(c);
}

function gravel(): TexSet {
  const c = cv(512),
    x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = "#b5ab98";
  x.fillRect(0, 0, 512, 512);
  blotches(x, 512, 512, 60, 20, 90, ["#c4baa6", "#9d9381", "#a89e8b"], 0.4);
  for (let i = 0; i < 2600; i++) {
    const v = 120 + rnd() * 120;
    x.fillStyle = `rgba(${v},${v * 0.96},${v * 0.88},0.85)`;
    x.beginPath();
    x.ellipse(rnd() * 512, rnd() * 512, 1 + rnd() * 2.6, 0.8 + rnd() * 1.8, rnd() * 3, 0, 7);
    x.fill();
  }
  noise(x, 512, 512, 24);
  return pair(c);
}

/** woven / damask rug, bordered */
function rug(a: string, b: string, trim: string): THREE.CanvasTexture {
  const c = cv(256),
    x = c.getContext("2d")!;
  x.fillStyle = a;
  x.fillRect(0, 0, 256, 256);
  x.fillStyle = b;
  x.fillRect(14, 14, 228, 228);
  x.strokeStyle = trim;
  x.lineWidth = 3;
  x.strokeRect(22, 22, 212, 212);
  x.lineWidth = 1.2;
  x.strokeRect(30, 30, 196, 196);
  // medallion
  x.save();
  x.translate(128, 128);
  for (let k = 0; k < 3; k++) {
    x.strokeStyle = trim;
    x.lineWidth = 1.5;
    x.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + k * 0.2;
      const r = 70 - k * 20;
      x.moveTo(0, 0);
      x.quadraticCurveTo(Math.cos(ang + 0.5) * r * 0.9, Math.sin(ang + 0.5) * r * 0.9, Math.cos(ang) * r, Math.sin(ang) * r);
    }
    x.stroke();
    x.beginPath();
    x.arc(0, 0, 70 - k * 22, 0, 7);
    x.stroke();
  }
  x.fillStyle = a;
  x.beginPath();
  x.arc(0, 0, 14, 0, 7);
  x.fill();
  x.restore();
  for (let i = 0; i < 20; i++) for (const [px, py] of [[i * 12 + 6, 18], [i * 12 + 6, 238], [18, i * 12 + 6], [238, i * 12 + 6]]) {
    x.fillStyle = trim;
    x.globalAlpha = 0.6;
    x.fillRect(px - 2, py - 2, 4, 4);
  }
  x.globalAlpha = 1;
  noise(x, 256, 256, 18);
  const t = tex(c, true, false);
  return t;
}

/** framed-art canvases (abstract landscape / portrait wash) */
function painting(sky: string, land: string, sun: string, portrait = false): THREE.CanvasTexture {
  const c = cv(portrait ? 128 : 192, portrait ? 176 : 128),
    x = c.getContext("2d")!;
  const W = portrait ? 128 : 192,
    H = portrait ? 176 : 128;
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, sky);
  g.addColorStop(0.6, land);
  g.addColorStop(1, "#1d2a1c");
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  x.fillStyle = sun;
  x.beginPath();
  x.arc(W * (0.3 + rnd() * 0.4), H * 0.3, 11 + rnd() * 6, 0, 7);
  x.fill();
  for (let i = 0; i < 5; i++) {
    x.fillStyle = `rgba(${20 + rnd() * 60},${30 + rnd() * 60},${25 + rnd() * 50},0.55)`;
    x.beginPath();
    x.moveTo(0, H);
    const base = H * (0.55 + rnd() * 0.3);
    x.lineTo(0, base);
    for (let k = 1; k <= 6; k++) x.lineTo((k / 6) * W, base - rnd() * 22);
    x.lineTo(W, H);
    x.fill();
  }
  if (portrait) {
    x.fillStyle = "rgba(25,18,14,0.85)";
    x.beginPath();
    x.ellipse(W / 2, H * 0.62, W * 0.3, H * 0.34, 0, 0, 7);
    x.fill();
    x.fillStyle = "#d8b090";
    x.beginPath();
    x.ellipse(W / 2, H * 0.36, W * 0.16, H * 0.15, 0, 0, 7);
    x.fill();
  }
  noise(x, W, H, 22);
  return tex(c, true, false);
}

export type Textures = ReturnType<typeof makeTextures>;

export function makeTextures(quality = 1) {
  seed = 1337;
  Q = TEX_SCALE[Math.max(0, Math.min(TEX_SCALE.length - 1, quality))];
  return {
    snow: snow(),
    ice: ice(),
    rust: rust(),
    paving: paving(),
    pavingDark: paving("#5e6064"),
    facade: {
      brickDay: facade("#8a5a48", 0.1),
      stone: facade("#9a968c", 0.12),
      modern: facade("#4a5560", 0.1),
      brickNight: facade("#6a4638", 0.55),
      stoneNight: facade("#6c6a66", 0.5),
      modernNight: facade("#2e3844", 0.6, false),
    },
    corr: { grey: container("#7b8086"), white: container("#cfd3d4"), rust: container("#7a4a30"), blue: container("#3a5878"), green: container("#4a6a50") },
    concrete: concrete(),
    sand: sand(),
    asphalt: asphalt(),
    brick: brick(),
    wood: wood(),
    plaster: { tan: plaster("#b8a47e"), white: plaster("#d2cbbd"), green: plaster("#7f8c74") },
    container: {
      red: container("#9b3a28"),
      blue: container("#2f5d8a"),
      green: container("#3f6b45"),
      yellow: container("#c29a2a"),
      grey: container("#6f747a"),
      orange: container("#c0642a"),
    },
    barrelRed: barrelTex("#b02a1c", true),
    barrelBlue: barrelTex("#2a4f86", false),
    barrelGreen: barrelTex("#3b5a36", false),
    hazard: hazardTex(),
    fence: fenceTex(),
    soft: soft([[0, "rgba(255,255,255,1)"], [0.4, "rgba(255,255,255,0.5)"], [1, "rgba(255,255,255,0)"]]),
    glow: soft([[0, "rgba(255,230,160,1)"], [0.3, "rgba(255,170,60,0.7)"], [1, "rgba(255,120,30,0)"]]),
    smoke: smoke(),
    flash: flash(),
    hole: hole(),
    scorch: scorch(),
    dune: dune(),
    grass: grass(),
    marble: marble(),
    roofTile: roofTile(),
    gravel: gravel(),
    rugs: [rug("#6b1f2a", "#8c2c3a", "#e0c27a"), rug("#1f3a5a", "#2c527c", "#d8d2b8"), rug("#3b4a2c", "#566b3e", "#e4d6a4"), rug("#2a2a30", "#44444e", "#c9a45a")],
    art: [painting("#e8b98a", "#6a7a4a", "#fff0c0"), painting("#8aa8c8", "#4a6a5a", "#fffbe0"), painting("#c8785a", "#4a3a5a", "#ffd890"), painting("#6a8a9a", "#3a4a3a", "#f4f0d0", true), painting("#9a7a5a", "#2a3a4a", "#ffe8b0", true)],
  };
}
