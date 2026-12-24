// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  parseClubWorldCup,
  parseFixedGroups,
  parseIntercontinentalClubCup,
  parseNationsWorldCup,
  parseWorldCompetitions,
  WorldCompetitionsContractError,
} from "./world-competitions.js";

function file(name: string): unknown {
  const path = fileURLToPath(new URL(`../../../data/world/${name}`, import.meta.url));
  const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
  return parsed;
}

describe("world competition files", () => {
  it("follow the contracts of world-competitions-schema.ts", () => {
    const pack = parseWorldCompetitions({
      clubWorldCup: file("club_world_cup.json"),
      intercontinentalClubCup: file("intercontinental_club_cup.json"),
      nationsWorldCup: file("nations_world_cup.json"),
      fixedGroups: file("fixed_groups_schema_example.json"),
    });
    expect(pack.clubWorldCup.competitionId).toBe("world_club_world_cup");
    expect(pack.clubWorldCup.format32.totalMatches).toBe(63);
    expect(pack.clubWorldCup.format32.enabled).toBe(true);
    expect(pack.clubWorldCup.format48.enabled).toBe(false);
    expect(pack.intercontinentalClubCup.entrants).toBe(6);
    expect(pack.intercontinentalClubCup.evenYear.stage1Playoff.hostContinent).toBe("AS");
    expect(pack.intercontinentalClubCup.oddYear.stage1Playoff.hostContinent).toBe("AF");
    expect(pack.nationsWorldCup.totalMatches).toBe(104);
    expect(pack.fixedGroups.fixedGroups).toHaveLength(12);
    expect(pack.fixedGroups.strictFixedGroups).toBe(true);
  });

  it("rejects a club world cup whose slot sum is not 32", () => {
    const raw = file("club_world_cup.json") as {
      presets: { format_32: { allocations: { EU: { slots: number } } } };
    };
    raw.presets.format_32.allocations.EU.slots = 11;
    expect(() => parseClubWorldCup(raw)).toThrow(WorldCompetitionsContractError);
  });

  it("rejects duplicated fixed-group teams", () => {
    const raw = file("fixed_groups_schema_example.json") as {
      exampleTournament: { fixedGroups: { teamIds: string[] }[] };
    };
    raw.exampleTournament.fixedGroups[1]!.teamIds[0] =
      raw.exampleTournament.fixedGroups[0]!.teamIds[0]!;
    expect(() => parseFixedGroups(raw)).toThrow(WorldCompetitionsContractError);
  });

  it("keeps the intercontinental even-year host on AS", () => {
    const parsed = parseIntercontinentalClubCup(file("intercontinental_club_cup.json"));
    expect(parsed.activeMode).toBe("compact_december");
    expect(parseNationsWorldCup(file("nations_world_cup.json")).fieldSize).toBe(48);
  });
});
