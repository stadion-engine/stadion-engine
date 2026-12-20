// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPack, DataPackCountry, DataPackTerritory } from "@stadion-engine/data";
import { ATLAS_COUNTRIES, CONTINENT_DEFS } from "../atlas-data.js";
import {
  ATLAS_PACK_ID,
  DEFAULT_WORLD_AUTHOR,
  DEFAULT_WORLD_LICENSE,
  DEFAULT_WORLD_VERSION,
} from "../constants.js";
import { flagAssetForCode } from "../flag-assets.js";
import { renderFlagSvg } from "../flags.js";

export function buildAtlasPack(): DataPack {
  const territories: DataPackTerritory[] = [];
  const countries: DataPackCountry[] = [];

  territories.push({
    id: "WORLD",
    kind: "world",
    name: "Mundo",
    shortName: "Mundo",
    code: "WORLD",
  });

  for (const continent of CONTINENT_DEFS) {
    territories.push({
      id: `cont_${continent.code}`,
      parentId: "WORLD",
      kind: "continent",
      name: continent.name,
      shortName: continent.shortName,
      code: continent.code,
    });
  }

  for (const country of ATLAS_COUNTRIES) {
    const flag = flagAssetForCode(country.code) ?? renderFlagSvg(country.flag);
    territories.push({
      id: country.code,
      parentId: `cont_${country.continent}`,
      kind: "country",
      name: country.name,
      ...(country.shortName ? { shortName: country.shortName } : {}),
      ...(country.fullName ? { fullName: country.fullName } : {}),
      code: country.code,
      flag,
    });
    countries.push({
      id: country.code,
      name: country.name,
      ...(country.shortName ? { shortName: country.shortName } : {}),
      ...(country.fullName ? { fullName: country.fullName } : {}),
      code: country.code,
      region: country.continent,
      flag,
    });
  }

  return {
    manifest: {
      schemaVersion: 2,
      id: ATLAS_PACK_ID,
      name: "Default World Atlas",
      shortName: "Atlas",
      code: "ATLAS",
      version: DEFAULT_WORLD_VERSION,
      type: "atlas",
      scope: { code: "WORLD", territoryId: "WORLD" },
      playable: false,
      standalone: false,
      sport: "football",
      license: DEFAULT_WORLD_LICENSE,
      author: DEFAULT_WORLD_AUTHOR,
      description:
        "Global geographic atlas (countries and continents) for the official default world. Toponyms only; no club trademarks.",
      files: {
        countries: "countries.json",
        territories: "territories.json",
      },
      competitionSchemaVersion: 2,
    },
    teams: [],
    athletes: [],
    competitions: [],
    countries,
    territories,
  };
}
