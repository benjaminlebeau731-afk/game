/** Graphics settings, presets and the dynamic resolution controller. */

export type PresetName = "performance" | "low" | "medium" | "high" | "ultra" | "insane";

export interface Gfx {
  preset: PresetName | "custom";
  /** settings schema version (used to migrate old saves) */
  ver: number;
  /** internal render resolution multiplier relative to the canvas (>1 = supersampling) */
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
  /** screen-space global illumination (indirect colour bounce) */
  gi: 0 | 1 | 2;
  contactShadows: boolean;
  bloom: boolean;
  /** bloom intensity 0..1 */
  bloomAmount: number;
  /** volumetric height fog + in-scattering */
  fog: boolean;
  godrays: 0 | 1 | 2;
  aa: "none" | "fxaa" | "taa";
  /** hardware multisampling of the scene target (geometric edges) */
  msaa: 0 | 2 | 4 | 8;
  motionBlur: boolean;
  /** 0..1 */
  mbStrength: number;
  dof: boolean;
  /** 0..1 */
  dofStrength: number;
  /** contrast-adaptive sharpening 0..1 */
  sharpen: number;
  /** filter used when internal resolution != output resolution */
  upscaler: "bilinear" | "sharp";
  grain: boolean;
  /** wet-surface amount 0..1 */
  wet: number;
  particles: 0 | 1 | 2;
  dynRes: boolean;
  /** lowest scale the dynamic resolution controller may drop to (absolute, not relative) */
  dynMin: number;
  anisotropy: 1 | 4 | 8 | 16;
  /** 0 low (256px) .. 3 max (1024px) procedural texture resolution */
  texQuality: 0 | 1 | 2 | 3;
}

export const GFX_VERSION = 3;

const base: Gfx = {
  preset: "medium",
  ver: GFX_VERSION,
  renderScale: 1,
  dpr: 1.25,
  pipeline: true,
  shadows: 1,
  shadowRes: 2048,
  ao: 0,
  ssr: 0,
  gi: 0,
  contactShadows: false,
  bloom: true,
  bloomAmount: 0.5,
  fog: true,
  godrays: 0,
  aa: "fxaa",
  msaa: 0,
  motionBlur: false,
  mbStrength: 0.35,
  dof: false,
  dofStrength: 0.3,
  sharpen: 0.25,
  upscaler: "sharp",
  grain: false,
  wet: 0.1,
  particles: 1,
  dynRes: false,
  dynMin: 0.7,
  anisotropy: 4,
  texQuality: 1,
};

export const PRESETS: Record<PresetName, Gfx> = {
  performance: { ...base, preset: "performance", renderScale: 0.65, dpr: 1, pipeline: false, shadows: 0, shadowRes: 1024, bloom: false, fog: false, aa: "none", sharpen: 0, upscaler: "bilinear", wet: 0, particles: 0, dynRes: true, dynMin: 0.5, anisotropy: 1, texQuality: 0 },
  low: { ...base, preset: "low", renderScale: 0.85, dpr: 1, pipeline: false, shadows: 1, shadowRes: 1024, bloom: false, fog: false, aa: "none", sharpen: 0, upscaler: "bilinear", wet: 0.05, particles: 1, dynRes: true, dynMin: 0.55, anisotropy: 1, texQuality: 0 },
  medium: { ...base, preset: "medium" },
  high: { ...base, preset: "high", dpr: 1.5, shadowRes: 4096, ao: 1, gi: 1, contactShadows: true, godrays: 1, msaa: 2, sharpen: 0.3, wet: 0.25, particles: 2, anisotropy: 8, texQuality: 2 },
  ultra: { ...base, preset: "ultra", dpr: 2, shadows: 2, shadowRes: 2048, ao: 2, gi: 1, ssr: 1, contactShadows: true, godrays: 1, aa: "taa", msaa: 2, sharpen: 0.4, wet: 0.4, particles: 2, dynRes: true, dynMin: 0.85, anisotropy: 16, texQuality: 2 },
  // Insane = highest *fidelity*: supersampled internal resolution, 4x MSAA + sharp TAA, 16x aniso, max textures.
  // Motion blur / depth of field are optional extras and are OFF so normal gameplay is crisp.
  insane: { ...base, preset: "insane", renderScale: 1.25, dpr: 2, shadows: 3, shadowRes: 4096, ao: 2, gi: 2, ssr: 2, contactShadows: true, godrays: 2, bloomAmount: 0.4, aa: "taa", msaa: 4, sharpen: 0.55, wet: 0.65, particles: 2, dynRes: true, dynMin: 1, anisotropy: 16, texQuality: 3 },
};

export const PRESET_ORDER: PresetName[] = ["performance", "low", "medium", "high", "ultra", "insane"];

export const PRESET_INFO: Record<PresetName, string> = {
  performance: "Lowest cost. Reduced resolution, no shadows or post-processing. For weak hardware.",
  low: "Basic dynamic shadows, native filtering. Good for integrated GPUs.",
  medium: "HDR pipeline with bloom, height fog, FXAA and sharp upscaling. Balanced.",
  high: "2x MSAA, ambient occlusion, GI bounce, contact shadows, light shafts, 4K shadows, 8x anisotropic.",
  ultra: "Cascaded shadows, SSR, 2x MSAA + sharp TAA, high-quality AO and GI, 16x anisotropic.",
  insane: "Maximum fidelity: 125% supersampling, 4x MSAA + sharp TAA, 4 cascades, max SSR/AO/GI, 16x aniso, 1K textures. Never drops below native resolution.",
};

/** procedural texture resolution multiplier per quality level */
export const TEX_SCALE = [0.5, 1, 1.5, 2];

/** settings that require rebuilding the scene materials/lights */
export function structuralKey(g: Gfx): string {
  return `${g.shadows}:${g.shadowRes}:${g.texQuality}`;
}

export function normaliseGfx(g: Partial<Gfx> | undefined): Gfx {
  if (!g || !g.preset) return { ...PRESETS.medium };
  // named presets are always applied wholesale so every preset really sets all of its values
  if (g.preset !== "custom" && PRESETS[g.preset]) return { ...PRESETS[g.preset] };
  const merged = { ...PRESETS.medium, ...g, preset: "custom" } as Gfx;
  if ((g.ver ?? 0) < GFX_VERSION) {
    // migrate legacy saves: old motion blur / DoF toggles blurred the whole frame, so they start disabled
    merged.motionBlur = false;
    merged.dof = false;
    merged.ver = GFX_VERSION;
    merged.renderScale = Math.min(Math.max(merged.renderScale, 0.5), 2);
    merged.dynMin = Math.min(merged.dynMin, merged.renderScale);
  }
  return merged;
}

/** Adjusts render scale based on frame time. */
export class DynRes {
  scale = 1;
  private ema = 16.7;
  private cool = 0;
  constructor(public target = 1000 / 52) {}
  reset(max: number) {
    this.scale = max;
    this.ema = 16.7;
    this.cool = 3;
  }
  /** returns new scale if it should change, else null. `floor` is the absolute minimum scale. */
  feed(dtMs: number, max: number, floor: number): number | null {
    if (dtMs > 250) return null; // tab switch / stall
    this.ema += (dtMs - this.ema) * 0.06;
    this.cool -= dtMs / 1000;
    if (this.cool > 0) return null;
    const lo = Math.min(max, floor);
    let next = this.scale;
    if (this.ema > this.target * 1.12) next = Math.max(lo, this.scale - 0.05);
    else if (this.ema < this.target * 0.8) next = Math.min(max, this.scale + 0.05);
    next = Math.round(next * 100) / 100;
    if (Math.abs(next - this.scale) < 0.01) return null;
    this.scale = next;
    this.cool = 1.5;
    return next;
  }
}
