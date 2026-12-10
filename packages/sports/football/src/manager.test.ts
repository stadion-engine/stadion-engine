// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import {
  FOOTBALL_STARTING_SHAPE,
  preferredSlotsFromAutoXi,
  resolveStartingEleven,
  validateFootballLineup,
} from "./lineup.js";
import { footballCampaignFromSavePayload, footballSavePayloadFromCampaign } from "./save.js";
import {
  advanceToManagedMatchday,
  createFootballCampaign,
  setFootballClubLineup,
  setFootballClubTactics,
} from "./season.js";

describe("manager lineup", () => {
  it("validates and applies a preferred XI", () => {
    const campaign = createFootballCampaign({ seed: 7, teams: 4 });
    const club = campaign.universe.participants[0]!;
    const slots = preferredSlotsFromAutoXi(club, campaign.universe.athletes);
    expect(slots).toHaveLength(11);
    expect(validateFootballLineup(club, campaign.universe.athletes, slots).ok).toBe(true);

    const resolved = resolveStartingEleven(club, campaign.universe.athletes, slots);
    expect(resolved).toHaveLength(11);
    expect(resolved.map((p) => p.position)).toEqual([...FOOTBALL_STARTING_SHAPE]);
  });

  it("rejects incomplete lineups", () => {
    const campaign = createFootballCampaign({ seed: 7, teams: 4 });
    const club = campaign.universe.participants[0]!;
    const slots = preferredSlotsFromAutoXi(club, campaign.universe.athletes).slice(0, 10);
    const result = validateFootballLineup(club, campaign.universe.athletes, slots);
    expect(result.ok).toBe(false);
  });

  it("allows vacant preferred slots and fills them at kickoff", () => {
    const campaign = createFootballCampaign({ seed: 7, teams: 4 });
    const club = campaign.universe.participants[0]!;
    const slots = preferredSlotsFromAutoXi(club, campaign.universe.athletes).map((slot, index) =>
      index === 3 ? { ...slot, athleteId: "" } : slot,
    );
    expect(validateFootballLineup(club, campaign.universe.athletes, slots).ok).toBe(true);

    const resolved = resolveStartingEleven(club, campaign.universe.athletes, slots);
    expect(resolved).toHaveLength(11);
    expect(new Set(resolved.map((player) => player.athleteId)).size).toBe(11);
  });
});

describe("manager campaign", () => {
  it("stores managedClubId and lineup through save/resume", () => {
    const clubId = createFootballCampaign({ seed: 11, teams: 4 }).universe.participants[0]!.id;
    const campaign = createFootballCampaign({ seed: 11, teams: 4, managedClubId: clubId });
    expect(campaign.managedClubId).toBe(clubId);

    const club = campaign.universe.participants.find((p) => p.id === clubId)!;
    const slots = preferredSlotsFromAutoXi(club, campaign.universe.athletes);
    // Swap two outfield slots if possible
    if (slots[1] && slots[2]) {
      const tmp = slots[1].athleteId;
      slots[1] = { ...slots[1], athleteId: slots[2].athleteId };
      slots[2] = { ...slots[2], athleteId: tmp };
    }
    expect(setFootballClubLineup(campaign, clubId, slots).ok).toBe(true);

    expect(
      setFootballClubTactics(campaign, clubId, "attacking", {
        mentality: 80,
        pressing: 70,
        defensiveLine: 65,
        width: 88,
        verticalSpread: 77,
      }).ok,
    ).toBe(true);

    const payload = footballSavePayloadFromCampaign(campaign);
    expect(payload.managedClubId).toBe(clubId);
    expect(payload.lineupByClubId?.[clubId]).toHaveLength(11);
    expect(payload.tacticsAxesByClubId?.[clubId]).toEqual({
      mentality: 80,
      pressing: 70,
      defensiveLine: 65,
      width: 88,
      verticalSpread: 77,
    });

    const resumed = footballCampaignFromSavePayload(payload, 11);
    expect(resumed?.managedClubId).toBe(clubId);
    expect(resumed?.lineupByClubId?.[clubId]?.[0]?.athleteId).toBe(slots[0]?.athleteId);
    expect(resumed?.tacticsAxesByClubId?.[clubId]).toEqual({
      mentality: 80,
      pressing: 70,
      defensiveLine: 65,
      width: 88,
      verticalSpread: 77,
    });
  });

  it("advances to the managed club matchday", () => {
    const preview = createFootballCampaign({ seed: 21, teams: 4 });
    const clubId = preview.universe.participants[0]!.id;
    const campaign = createFootballCampaign({ seed: 21, teams: 4, managedClubId: clubId });

    const beforePlayed = campaign.fixtures.filter((f) => f.result).length;
    advanceToManagedMatchday(campaign);
    const afterPlayed = campaign.fixtures.filter((f) => f.result).length;
    expect(afterPlayed).toBeGreaterThan(beforePlayed);

    const managedPlayed = campaign.fixtures.filter(
      (f) => f.result && f.participantIds.includes(clubId),
    );
    expect(managedPlayed.length).toBeGreaterThan(0);
  });

  it("blocks lineup edits for non-managed clubs", () => {
    const campaign = createFootballCampaign({
      seed: 3,
      teams: 4,
      managedClubId: createFootballCampaign({ seed: 3, teams: 4 }).universe.participants[0]!.id,
    });
    const other = campaign.universe.participants.find((p) => p.id !== campaign.managedClubId)!;
    const slots = preferredSlotsFromAutoXi(other, campaign.universe.athletes);
    const result = setFootballClubLineup(campaign, other.id, slots);
    expect(result.ok).toBe(false);
  });
});
