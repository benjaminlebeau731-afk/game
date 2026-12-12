/** Persistent player profile (name + character appearance). */

export type CharId = "ranger" | "scout" | "sentinel" | "bulwark";

export interface CharDef {
  id: CharId;
  name: string;
  role: string;
  blurb: string;
  model: "soldier" | "vanguard";
  scale: number;
  height: number;
  defaults: Profile["colors"];
}

export const CHARACTERS: CharDef[] = [
  { id: "ranger", name: "Ranger", role: "Rifleman", blurb: "Balanced field soldier in desert fatigues.", model: "soldier", scale: 1, height: 1.84, defaults: { primary: "#8a7a52", secondary: "#5b5a3a", gear: "#2a2a28", helmet: "#6b6a42" } },
  { id: "scout", name: "Scout", role: "Recon", blurb: "Lighter kit, urban camouflage, built to move.", model: "soldier", scale: 0.96, height: 1.84, defaults: { primary: "#6d7378", secondary: "#3d4247", gear: "#17181a", helmet: "#4a5056" } },
  { id: "sentinel", name: "Sentinel", role: "Armoured", blurb: "Powered hardsuit with a reflective visor.", model: "vanguard", scale: 1, height: 1.95, defaults: { primary: "#8a8f96", secondary: "#4c5258", gear: "#1b1d20", helmet: "#2fb4ff" } },
  { id: "bulwark", name: "Bulwark", role: "Heavy", blurb: "Oversized assault frame in warning orange.", model: "vanguard", scale: 1.08, height: 1.95, defaults: { primary: "#c4622a", secondary: "#3a3d42", gear: "#141516", helmet: "#ffb020" } },
];

export const OUTFITS: { id: string; name: string; colors: Profile["colors"] }[] = [
  { id: "desert", name: "Desert", colors: { primary: "#9a8658", secondary: "#6a5c3a", gear: "#2b2820", helmet: "#7a6b45" } },
  { id: "woodland", name: "Woodland", colors: { primary: "#566b3a", secondary: "#3b4a2a", gear: "#1d2118", helmet: "#4a5c33" } },
  { id: "urban", name: "Urban", colors: { primary: "#6d7378", secondary: "#3d4247", gear: "#17181a", helmet: "#4a5056" } },
  { id: "arctic", name: "Arctic", colors: { primary: "#d4dbe0", secondary: "#9aa7b0", gear: "#3a4147", helmet: "#c0cbd2" } },
  { id: "midnight", name: "Midnight", colors: { primary: "#23304a", secondary: "#141b2b", gear: "#0b0d12", helmet: "#1b2438" } },
  { id: "crimson", name: "Crimson", colors: { primary: "#8c2a2a", secondary: "#3a1c1c", gear: "#141010", helmet: "#6e2020" } },
];

export const SWATCHES = ["#8a7a52", "#566b3a", "#6d7378", "#d4dbe0", "#23304a", "#8c2a2a", "#c4622a", "#d9b44a", "#2f7d6d", "#6a4b8c", "#e8e2d0", "#141516"];
export const SKIN_TONES = ["#f1c9a5", "#e0ac7e", "#c68642", "#8d5524", "#5a3a22"];
export const HAIR_COLORS = ["#1a1410", "#3b2616", "#6b4a2a", "#a8742f", "#c9c3b5", "#8c2f1f"];

export const HEADGEAR = [
  { id: "helmet", name: "Combat helmet" },
  { id: "boonie", name: "Boonie hat" },
  { id: "cap", name: "Field cap" },
  { id: "beanie", name: "Beanie" },
  { id: "bare", name: "Bare head" },
];
export const EYEWEAR = [
  { id: "none", name: "None" },
  { id: "aviator", name: "Aviators" },
  { id: "goggles", name: "Tactical goggles" },
  { id: "visor", name: "Mirror visor" },
];
export const BACKPACKS = [
  { id: "none", name: "None" },
  { id: "rucksack", name: "Rucksack" },
  { id: "radio", name: "Radio pack" },
  { id: "medic", name: "Medic pack" },
];
export const PATCHES = [
  { id: "none", name: "None" },
  { id: "stripe", name: "Stripe" },
  { id: "star", name: "Star" },
  { id: "gold", name: "Gold band" },
];

export interface Profile {
  name: string;
  character: CharId;
  outfit: string;
  colors: { primary: string; secondary: string; gear: string; helmet: string };
  skin: number;
  hair: number;
  headgear: string;
  eyewear: string;
  backpack: string;
  patch: string;
  /** stable id used to reclaim a party slot after a dropped connection */
  cid: string;
}

const KEY = "irondust_profile_v1";

export function randomName() {
  const a = ["Iron", "Dust", "Ghost", "Viper", "Nomad", "Raven", "Echo", "Anvil", "Cinder", "Falcon"];
  return a[Math.floor(Math.random() * a.length)] + Math.floor(10 + Math.random() * 89);
}

export function defaultProfile(): Profile {
  const c = CHARACTERS[0];
  return {
    name: randomName(),
    character: c.id,
    outfit: "desert",
    colors: { ...c.defaults },
    skin: 1,
    hair: 1,
    headgear: "helmet",
    eyewear: "none",
    backpack: "none",
    patch: "none",
    cid: Math.random().toString(36).slice(2, 10),
  };
}

export function sanitizeProfile(p: Partial<Profile> | null | undefined): Profile {
  const d = defaultProfile();
  if (!p) return d;
  const hex = (s: unknown, f: string) => (typeof s === "string" && /^#[0-9a-fA-F]{6}$/.test(s) ? s : f);
  const known = (list: { id: string }[], v: unknown, f: string) => (typeof v === "string" && list.some((x) => x.id === v) ? v : f);
  const ch = CHARACTERS.find((c) => c.id === p.character) ?? CHARACTERS[0];
  return {
    name: (typeof p.name === "string" ? p.name : d.name).replace(/[^\w \-.]/g, "").slice(0, 16) || d.name,
    character: ch.id,
    outfit: typeof p.outfit === "string" ? p.outfit : "custom",
    colors: {
      primary: hex(p.colors?.primary, ch.defaults.primary),
      secondary: hex(p.colors?.secondary, ch.defaults.secondary),
      gear: hex(p.colors?.gear, ch.defaults.gear),
      helmet: hex(p.colors?.helmet, ch.defaults.helmet),
    },
    skin: Math.max(0, Math.min(SKIN_TONES.length - 1, Number(p.skin ?? 1) | 0)),
    hair: Math.max(0, Math.min(HAIR_COLORS.length - 1, Number(p.hair ?? 1) | 0)),
    headgear: known(HEADGEAR, p.headgear, "helmet"),
    eyewear: known(EYEWEAR, p.eyewear, "none"),
    backpack: known(BACKPACKS, p.backpack, "none"),
    patch: known(PATCHES, p.patch, "none"),
    cid: typeof p.cid === "string" && p.cid ? p.cid.slice(0, 16) : d.cid,
  };
}

export function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return sanitizeProfile(JSON.parse(raw));
  } catch {
    /* ignore */
  }
  const p = defaultProfile();
  saveProfile(p);
  return p;
}

export function saveProfile(p: Profile) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}
