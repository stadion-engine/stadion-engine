// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { geographicClubNames, placesForRegion } from "./places.js";

describe("placesForRegion", () => {
  it("returns real Brazilian municipalities, never zone labels", () => {
    const places = placesForRegion(
      { code: "AC", name: "Acre", shortName: "AC" },
      "lusophone",
      4,
      "BRA",
    );
    expect(places.length).toBeGreaterThan(0);
    expect(places.some((p) => p.name === "Rio Branco")).toBe(true);
    // Reject synthetic "Acre Centro" zones; real names like "Cruzeiro do Sul" are fine.
    expect(places.every((p) => !/^Acre (Centro|Norte|Sul|Leste|Oeste)/.test(p.name))).toBe(true);
  });
});

describe("geographicClubNames", () => {
  it("does not invent extra zone names beyond the provided places", () => {
    const clubs = geographicClubNames(["Rio Branco", "Cruzeiro do Sul"], 16, "lusophone", "Acre");
    expect(clubs).toHaveLength(2);
    expect(clubs.map((c) => c.name)).toEqual(["Rio Branco", "Cruzeiro do Sul"]);
  });
});
