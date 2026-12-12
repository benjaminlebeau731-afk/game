import type { World } from "../world";

export type MapId = "compound" | "urban" | "foundry" | "outpost" | "arctic" | "harbor" | "estate";

export interface Spawn {
  x: number;
  z: number;
  yaw: number;
}

export interface Atmosphere {
  sky: { kind: "preetham" | "night"; turbidity: number; rayleigh: number; mie: number; mieG: number; elevation: number; azimuth: number };
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  /** scene fog (used when the post pipeline fog is disabled) and haze colour used by the volumetric fog */
  fog: number;
  fogNear: number;
  fogFar: number;
  fogDensity: number;
  fogFall: number;
  god: number;
  exposure: number;
  envIntensity: number;
  tintLo: [number, number, number];
  tintHi: [number, number, number];
  sat: number;
  contrast: number;
  vig: number;
  weather: "none" | "dust" | "snow" | "ash" | "mist";
  weatherAmount: number;
  /** multiplier on the global wet-surface setting */
  wet: number;
}

export interface MapDef {
  id: MapId;
  name: string;
  tag: string;
  desc: string;
  /** half extent of the playable square in metres */
  half: number;
  size: string;
  features: string[];
  /** CSS colours for the selection card (sky top, sky bottom, accent) */
  palette: [string, string, string];
  spawn: Spawn;
  duel: [Spawn, Spawn];
  atmo: Atmosphere;
  build: (w: World) => void;
}
