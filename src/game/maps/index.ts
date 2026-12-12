import type { MapDef, MapId } from "./types";
import { compound } from "./compound";
import { urban } from "./urban";
import { foundry } from "./foundry";
import { outpost } from "./outpost";
import { arctic } from "./arctic";
import { harbor } from "./harbor";
import { estate } from "./estate";

export const MAPS: Record<MapId, MapDef> = { compound, urban, foundry, outpost, arctic, harbor, estate };
export const MAP_ORDER: MapId[] = ["compound", "urban", "foundry", "outpost", "arctic", "harbor", "estate"];
export const getMap = (id: string | undefined): MapDef => MAPS[(id as MapId) in MAPS ? (id as MapId) : "compound"];
export type { MapDef, MapId } from "./types";
