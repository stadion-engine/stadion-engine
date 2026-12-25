// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { buildClubs, normalizeClubToponym } from "./club-helper.js";

describe("normalizeClubToponym", () => {
  it("strips admin wrappers to bare place names", () => {
    expect(normalizeClubToponym("Cidade de Campinas", "Campinas")).toEqual({
      name: "Campinas",
      shortName: "Campinas",
    });
    expect(normalizeClubToponym("Borough of Camden", "Camden")).toEqual({
      name: "Camden",
      shortName: "Camden",
    });
    expect(normalizeClubToponym("Provincia de Los Santos", "Los Santos")).toEqual({
      name: "Los Santos",
      shortName: "Los Santos",
    });
    expect(normalizeClubToponym("Bezirk Schwabing", "Schwabing")).toEqual({
      name: "Schwabing",
      shortName: "Schwabing",
    });
    expect(normalizeClubToponym("Provincia di Lucca", "Lucca")).toEqual({
      name: "Lucca",
      shortName: "Lucca",
    });
  });

  it("repairs shortNames that are not part of the place", () => {
    expect(normalizeClubToponym("Ciudad de Manizales", "Caldas")).toEqual({
      name: "Manizales",
      shortName: "Manizales",
    });
  });

  it("keeps Ciudad del Este as the city name", () => {
    expect(normalizeClubToponym("Ciudad del Este", "Ciudad del Este")).toEqual({
      name: "Ciudad del Este",
      shortName: "Ciudad del Este",
    });
  });

  it("keeps plain geographic toponyms", () => {
    expect(normalizeClubToponym("Cook County", "Cook County")).toEqual({
      name: "Cook County",
      shortName: "Cook County",
    });
    expect(normalizeClubToponym("Yorkshire Dales", "Yorkshire Dales")).toEqual({
      name: "Yorkshire Dales",
      shortName: "Yorkshire Dales",
    });
  });
});

describe("buildClubs", () => {
  it("emits normalized toponyms", () => {
    const clubs = buildClubs("bra", [
      ["Município de Guarulhos", "Guarulhos", 1, 7000, "São Paulo"],
      ["Região de Santo André", "Santo André", 1, 6900, "São Paulo"],
    ]);
    expect(clubs.map((c) => c.name)).toEqual(["Guarulhos", "Santo André"]);
  });
});
