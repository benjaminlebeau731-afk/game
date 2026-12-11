export type GameStatus = "menu" | "playing" | "paused" | "dead" | "shop";

export interface Settings {
  sens: number;
  volume: number;
  fov: number;
  quality: "low" | "medium" | "high";
  invertY: boolean;
  crosshair: "cross" | "dot" | "circle";
  showFps: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  sens: 1,
  volume: 0.7,
  fov: 78,
  quality: "medium",
  invertY: false,
  crosshair: "cross",
  showFps: false,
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
  scoped: boolean;
  spread: number; // crosshair gap in px
  sprinting: boolean;
  prompt: string;
  fps: number;
  dmgFlash: number;
  lowHp: boolean;
  yaw: number;
  px: number;
  pz: number;
  radar: { x: number; z: number; type: string; alert: boolean }[];
  pickups: { x: number; z: number; type: string }[];
  locked: boolean;
  deadT: number;
  shop: ShopItem[];
  survived: number;
  newBest: boolean;
}
