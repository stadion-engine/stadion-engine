// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ContinentCode } from "./types.js";
import { ATLAS_PACK_ID, WORLD_PACK_ID } from "./constants.js";

export { ATLAS_PACK_ID, WORLD_PACK_ID };

export interface WorldLinkAlloc {
  continent: ContinentCode;
  continentalCompId: string;
  slots: number;
}

export const WORLD_COMP_ID = "world_clubs_cup";

export const WORLD_LINK_ALLOCATIONS: readonly WorldLinkAlloc[] = [
  { continent: "EU", continentalCompId: "eu_continental_cup", slots: 4 },
  { continent: "SA", continentalCompId: "sa_continental_cup", slots: 4 },
  { continent: "NA", continentalCompId: "na_continental_cup", slots: 2 },
  { continent: "AS", continentalCompId: "as_continental_cup", slots: 2 },
  { continent: "AF", continentalCompId: "af_continental_cup", slots: 2 },
  { continent: "OC", continentalCompId: "oc_continental_cup", slots: 2 },
];
