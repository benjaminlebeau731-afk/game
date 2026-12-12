import { PRESETS, type Gfx } from "./graphics";
import type { MatchPublic } from "./net/protocol";

export type GameStatus = "menu" | "character" | "lobby" | "playing" | "paused" | "dead" | "shop" | "results";
export type GameMode = "solo" | "coop" | "duel";

export interface Settings {
  sens: number;
  volume: number;
  sfxVolume: number;
  musicVolume: number;
  ambienceVolume: number;
  fov: number;
  invertY: boolean;
  crosshair: "cross" | "dot" | "circle";
  showFps: boolean;
  gfx: Gfx;
}

export const DEFAULT_SETTINGS: Settings = {
  sens: 1,
  volume: 0.7,
  sfxVolume: 1,
  musicVolume: 0.6,
  ambienceVolume: 0.8,
  fov: 78,
  invertY: false,
  crosshair: "cross",
  showFps: false,
  gfx: { ...PRESETS.medium },
};

export interface ShopItem {
  id: string;
  group: string;
  name: string;
  desc: string;
  cost: number;
  level: number;
  max: number;
  canBuy: boolean;
  reason?: string;
}

export interface Medal {
  id: number;
  text: string;
  bonus: number;
}

export interface FeedEntry {
  id: number;
  text: string;
  kind: "kill" | "head" | "info" | "warn";
  t: number;
}

export interface Snapshot {
  status: GameStatus;
  mode: GameMode;
  hp: number;
  armor: number;
  weaponIdx: number;
  weapons: { id: string; name: string; ammo: number; reserve: number; mag: number }[];
  weaponName: string;
  caliber: string;
  ammo: number;
  mag: number;
  reserve: number;
  grenades: number;
  wave: number;
  waveState: "idle" | "active" | "intermission";
  enemiesLeft: number;
  intermission: number;
  score: number;
  credits: number;
  kills: number;
  headshots: number;
  combo: number;
  mult: number;
  comboT: number;
  best: number;
  accuracy: number;
  banner: string;
  bannerSub: string;
  bannerId: number;
  hitId: number;
  hitKind: number;
  indicators: { id: number; ang: number; t: number }[];
  feed: FeedEntry[];
  medal: Medal | null;
  reloading: number; // 0..1 progress or -1
  ads: number;
  /** true as soon as the player aims down sights (intent) or the zoom is in progress – hides the normal crosshair */
  zoomed: boolean;
  scoped: boolean;
  spread: number; // crosshair gap in px
  sprinting: boolean;
  prompt: string;
  fps: number;
  renderScale: number;
  dmgFlash: number;
  lowHp: boolean;
  yaw: number;
  px: number;
  pz: number;
  radar: { x: number; z: number; type: string; alert: boolean }[];
  allies: { x: number; z: number; name: string }[];
  pickups: { x: number; z: number; type: string }[];
  locked: boolean;
  deadT: number;
  shop: ShopItem[];
  survived: number;
  newBest: boolean;
  match: MatchPublic | null;
  selfId: number;
  spectating: boolean;
}
