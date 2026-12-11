import * as THREE from "three";

let seed = 1337;
export const rnd = () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function cv(w: number, h = w) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function noise(ctx: CanvasRenderingContext2D, w: number, h: number, amt: number) {
  const img = ctx.getImageData(0, 0, w, h);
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
  t.anisotropy = 8;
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

export type Textures = ReturnType<typeof makeTextures>;

export function makeTextures() {
  seed = 1337;
  return {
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
  };
}
