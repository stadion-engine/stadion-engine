// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { UserDataPackEntry } from "../userData/listDataPacks";
import {
  filterPackEntries,
  flagViewForEntry,
  isUserPackEntry,
  packEntryDisplayName,
  partitionPackEntriesByOrigin,
} from "./packEntryUtils";

function entry(
  overrides: Partial<UserDataPackEntry> & Pick<UserDataPackEntry, "id" | "path" | "name">,
): UserDataPackEntry {
  return {
    type: "country",
    scope: null,
    playable: true,
    standalone: true,
    sport: "football",
    license: null,
    links: [],
    fallbackScopes: [],
    validManifest: true,
    teams: null,
    ...overrides,
  };
}

describe("packEntryUtils", () => {
  it("detects builtin vs user packs by path", () => {
    expect(
      isUserPackEntry(
        entry({ id: "a", path: "builtin:default-world/default-country-bra", name: "BRA" }),
      ),
    ).toBe(false);
    expect(isUserPackEntry(entry({ id: "b", path: "/tmp/Data Packs/mine", name: "Mine" }))).toBe(
      true,
    );
  });

  it("prefers shortName except for regions", () => {
    expect(
      packEntryDisplayName(
        entry({ id: "c", path: "x", name: "Brasil", shortName: "BRA", type: "country" }),
      ),
    ).toBe("BRA");
    expect(
      packEntryDisplayName(
        entry({ id: "r", path: "y", name: "Rio Grande do Sul", shortName: "RS", type: "region" }),
      ),
    ).toBe("Rio Grande do Sul");
  });

  it("partitions and filters by origin / query", () => {
    const list = [
      entry({ id: "bra", path: "builtin:default-world/default-country-bra", name: "Brasil" }),
      entry({ id: "mine", path: "/docs/Data Packs/mine", name: "Mineiro Custom", type: "custom" }),
    ];
    const parts = partitionPackEntriesByOrigin(list);
    expect(parts.builtin).toHaveLength(1);
    expect(parts.custom).toHaveLength(1);
    expect(filterPackEntries(list, "mineiro")).toEqual([list[1]]);
  });

  it("uses shipped flag images for nations and Brazilian states", () => {
    expect(
      flagViewForEntry(
        entry({
          id: "bra",
          path: "builtin:default-world/default-country-bra",
          name: "Brasil",
          scope: { code: "BRA", countryCode: "BRA" },
        }),
      ),
    ).toEqual({ kind: "image", src: "/flags/countries/br.svg" });
    expect(
      flagViewForEntry(
        entry({
          id: "bra-sp",
          path: "builtin:default-world/default-region-bra-sp",
          name: "São Paulo",
          type: "region",
          scope: { code: "BRA-SP", countryCode: "BRA", regionCode: "SP" },
        }),
      ),
    ).toEqual({ kind: "image", src: "/flags/states/br-sp.svg" });
  });
});
