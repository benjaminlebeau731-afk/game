import * as THREE from "three";

/** ray vs vertical cylinder; returns t or -1 */
export function rayCyl(o: THREE.Vector3, d: THREE.Vector3, cx: number, cz: number, r: number, y0: number, y1: number, maxT: number): number {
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

export function raySphere(o: THREE.Vector3, d: THREE.Vector3, c: THREE.Vector3, r: number, maxT: number): number {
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
