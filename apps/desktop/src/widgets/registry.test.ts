// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import {
  ALL_COMPETITIONS_ID,
  ALL_CUPS_TARGET_ID,
  AUTO_TARGET_ID,
  CLUB_LEAGUE_TARGET_ID,
  MANAGED_CLUB_TARGET_ID,
} from "../customScreens/types";
import type { ClubView, CompetitionView, SeasonView } from "../worker/messages";
import { resolveClubTarget, resolveCompetitionTarget } from "./registry";

const mockClubs = [
  { id: "club-a", name: "Club A" },
  { id: "club-b", name: "Club B" },
] as ClubView[];

const mockCompetitions = [
  { id: "cup-1", name: "National Cup", kind: "knockout", participantIds: ["club-a", "club-b"] },
  { id: "league-1", name: "First Division", kind: "roundRobin", participantIds: ["club-a"] },
  { id: "league-2", name: "Second Division", kind: "roundRobin", participantIds: ["club-b"] },
] as CompetitionView[];

const mockSeason = {
  clubs: mockClubs,
  competitions: mockCompetitions,
  standingsByCompetitionId: {},
  managedClubId: "club-b",
} as SeasonView;

describe("widget target resolvers", () => {
  it("resolves competition targets with auto, all, cups, club-league, exact, and fallback", () => {
    expect(
      resolveCompetitionTarget(ALL_COMPETITIONS_ID, mockSeason, "league-1", { allowAll: true }),
    ).toEqual({ competition: null, all: true, cupsOnly: false, fallback: false });

    expect(
      resolveCompetitionTarget(ALL_CUPS_TARGET_ID, mockSeason, "league-1", { allowCups: true }),
    ).toEqual({ competition: null, all: false, cupsOnly: true, fallback: false });

    expect(resolveCompetitionTarget(CLUB_LEAGUE_TARGET_ID, mockSeason, "league-1")).toEqual({
      competition: mockCompetitions[2],
      all: false,
      cupsOnly: false,
      fallback: false,
    });

    expect(
      resolveCompetitionTarget(CLUB_LEAGUE_TARGET_ID, mockSeason, "league-2", { clubId: "club-a" }),
    ).toEqual({ competition: mockCompetitions[1], all: false, cupsOnly: false, fallback: false });

    expect(
      resolveCompetitionTarget(AUTO_TARGET_ID, mockSeason, null, { preferRoundRobin: true })
        .competition?.id,
    ).toBe("league-1");

    expect(resolveCompetitionTarget("cup-1", mockSeason, "league-1")).toEqual({
      competition: mockCompetitions[0],
      all: false,
      cupsOnly: false,
      fallback: false,
    });

    const missing = resolveCompetitionTarget("missing-comp", mockSeason, "league-1");
    expect(missing.fallback).toBe(true);
    expect(missing.competition?.id).toBe("league-1");
  });

  it("resolves club targets with auto, managed, exact, and fallback", () => {
    expect(resolveClubTarget(AUTO_TARGET_ID, mockSeason, mockClubs[0]!).club?.id).toBe("club-a");
    expect(resolveClubTarget(MANAGED_CLUB_TARGET_ID, mockSeason, mockClubs[0]!).club?.id).toBe(
      "club-b",
    );
    expect(resolveClubTarget("club-a", mockSeason, null)).toEqual({
      club: mockClubs[0],
      fallback: false,
    });

    const missing = resolveClubTarget("old-save-club", mockSeason, mockClubs[0]!);
    expect(missing.fallback).toBe(true);
    expect(missing.club?.id).toBe("club-a");
  });
});
