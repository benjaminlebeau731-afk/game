/** Graphics settings, presets and the dynamic resolution controller. */

export type PresetName = "performance" | "low" | "medium" | "high" | "ultra" | "insane";

export interface Gfx {
  preset: PresetName | "custom";
  /** internal render resolution multiplier (also the ceiling for dynamic resolution) */
  renderScale: number;
  /** max device pixel ratio */
  dpr: number;
  /** HDR post-processing pipeline (AO, SSR, volumetrics, bloom, TAA ...) */
  pipeline: boolean;
  /** 0 off, 1 single shadow map, 2 = 3 cascades, 3 = 4 cascades */
  shadows: 0 | 1 | 2 | 3;
  shadowRes: 1024 | 2048 | 4096;
  ao: 0 | 1 | 2;
  ssr: 0 | 1 | 2;
  contactShadows: boolean;
  bloom: boolean;
  /** volumetric height fog + in-scattering */
  fog: boolean;
  godrays: 0 | 1 | 2;
  aa: "none" | "fxaa" | "taa";
  motionBlur: boolean;
  dof: boolean;
  sharpen: number;
  grain: boolean;
  /** wet-surface amount 0..1 */
  wet: number;
  particles: 0 | 1 | 2;
  dynRes: boolean;
  anisotropy: 1 | 4 | 8 | 16;
}

const base: Gfx = {
  preset: "medium",
  renderScale: 1,
  dpr: 1.25,
  pipeline: true,
  shadows: 1,
  shadowRes: 2048,
  ao: 0,
  ssr: 0,
  contactShadows: false,
  bloom: true,
  fog: true,
  godrays: 0,
  aa: "fxaa",
  motionBlur: false,
  dof: false,
  sharpen: 0.2,
  grain: false,
  wet: 0.1,
  particles: 1,
  dynRes: false,
  anisotropy: 4,
};

export const PRESETS: Record<PresetName, Gfx> = {
  performance: { ...base, preset: "performance", renderScale: 0.6, dpr: 1, pipeline: false, shadows: 0, shadowRes: 1024, bloom: false, fog: false, aa: "none", sharpen: 0, wet: 0, particles: 0, dynRes: true, anisotropy: 1 },
  low: { ...base, preset: "low", renderScale: 0.8, dpr: 1, pipeline: false, shadows: 1, shadowRes: 1024, bloom: false, fog: false, aa: "none", sharpen: 0, wet: 0.05, particles: 1, dynRes: true, anisotropy: 1 },
  medium: { ...base, preset: "medium" },
  high: { ...base, preset: "high", dpr: 1.5, shadowRes: 4096, ao: 1, contactShadows: true, godrays: 1, sharpen: 0.3, grain: true, wet: 0.25, particles: 2, anisotropy: 8 },
  ultra: { ...base, preset: "ultra", dpr: 2, shadows: 2, shadowRes: 2048, ao: 2, ssr: 1, contactShadows: true, godrays: 1, aa: "taa", sharpen: 0.35, grain: true, wet: 0.4, particles: 2, dynRes: true, anisotropy: 16 },
  insane: { ...base, preset: "insane", dpr: 2, shadows: 3, shadowRes: 4096, ao: 2, ssr: 2, contactShadows: true, godrays: 2, aa: "taa", motionBlur: true, dof: true, sharpen: 0.5, grain: true, wet: 0.65, particles: 2, dynRes: true, anisotropy: 16 },
};

export const PRESET_ORDER: PresetName[] = ["performance", "low", "medium", "high", "ultra", "insane"];

export const PRESET_INFO: Record<PresetName, string> = {
  performance: "Lowest cost. Reduced resolution, no shadows or post-processing. For weak hardware.",
  low: "Basic dynamic shadows, native filtering. Good for integrated GPUs.",
  medium: "HDR pipeline with bloom, height fog and FXAA. Balanced.",
  high: "Adds ambient occlusion, contact shadows, light shafts and 4K shadows.",
  ultra: "Cascaded shadows, screen-space reflections, TAA, high-quality AO.",
  insane: "Everything: 4 cascades, max SSR, TAA, motion blur, depth of field, volumetric light, wet surfaces.",
};

/** settings that require rebuilding the scene materials/lights */
export function structuralKey(g: Gfx): string {
  return `${g.shadows}:${g.shadowRes}`;
}

export function normaliseGfx(g: Partial<Gfx> | undefined): Gfx {
  const p = g?.preset && g.preset !== "custom" && PRESETS[g.preset] ? PRESETS[g.preset] : PRESETS.medium;
  return { ...p, ...(g ?? {}) } as Gfx;
}

/** Adjusts render scale based on frame time. */
export class DynRes {
  scale = 1;
  private ema = 16.7;
  private cool = 0;
  constructor(public min = 0.55, public target = 1000 / 52) {}
  reset(max: number) {
    this.scale = max;
    this.ema = 16.7;
    this.cool = 2;
  }
  /** returns new scale if it should change, else null */
  feed(dtMs: number, max: number): number | null {
    if (dtMs > 250) return null; // tab switch / stall
    this.ema += (dtMs - this.ema) * 0.06;
    this.cool -= dtMs / 1000;
    if (this.cool > 0) return null;
    let next = this.scale;
    if (this.ema > this.target * 1.12) next = Math.max(this.min * max, this.scale - 0.08);
    else if (this.ema < this.target * 0.72) next = Math.min(max, this.scale + 0.04);
    next = Math.round(next * 100) / 100;
    if (Math.abs(next - this.scale) < 0.01) return null;
    this.scale = next;
    this.cool = 1.2;
    return next;
  }
}
