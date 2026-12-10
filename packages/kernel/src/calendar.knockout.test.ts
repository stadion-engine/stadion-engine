// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import {
  advanceKnockoutAfterResults,
  generateKnockoutBracket,
  listKnockoutByes,
  resolveKnockoutWinner,
} from "./calendar.js";
import { competitionId, participantId } from "./ids.js";
import type { Fixture } from "./types.js";

describe("generateKnockoutBracket", () => {
  it("pairs four clubs into two single-leg ties", () => {
    const participants = [1, 2, 3, 4].map((n) => participantId(`c${n}`));
    const fixtures = generateKnockoutBracket({
      competitionId: competitionId("cup"),
      participantIds: participants,
      legs: 1,
    });
    expect(fixtures).toHaveLength(2);
    expect(listKnockoutByes(participants)).toEqual([]);
  });

  it("gives byes when the field is not a power of two", () => {
    const participants = [1, 2, 3].map((n) => participantId(`c${n}`));
    const byes = listKnockoutByes(participants);
    expect(byes).toEqual([participantId("c1")]);
    const fixtures = generateKnockoutBracket({
      competitionId: competitionId("cup"),
      participantIds: participants,
      legs: 1,
    });
    expect(fixtures).toHaveLength(1);
    expect(fixtures[0]?.participantIds).toEqual([participantId("c2"), participantId("c3")]);
  });

  it("creates home-and-away legs when requested", () => {
    const participants = [1, 2, 3, 4].map((n) => participantId(`c${n}`));
    const fixtures = generateKnockoutBracket({
      competitionId: competitionId("cup"),
      participantIds: participants,
      legs: 2,
    });
    expect(fixtures).toHaveLength(4);
  });
});

describe("advanceKnockoutAfterResults", () => {
  it("builds the final after both semis complete", () => {
    const cupId = competitionId("cup");
    const fixtures: Fixture[] = generateKnockoutBracket({
      competitionId: cupId,
      participantIds: [1, 2, 3, 4].map((n) => participantId(`c${n}`)),
      legs: 1,
    });

    for (const fixture of fixtures) {
      const home = fixture.participantIds[0]!;
      const away = fixture.participantIds[1]!;
      fixture.result = {
        scores: { [home]: 2, [away]: 1 },
        winner: home,
      };
    }

    const advanced = advanceKnockoutAfterResults({
      competitionId: cupId,
      fixtures,
      legs: 1,
    });
    expect(advanced.nextFixtures).toHaveLength(1);
    expect(advanced.complete).toBe(false);
    expect(advanced.advancers).toHaveLength(2);

    fixtures.push(...advanced.nextFixtures);
    const final = advanced.nextFixtures[0]!;
    const home = final.participantIds[0]!;
    const away = final.participantIds[1]!;
    final.result = {
      scores: { [home]: 1, [away]: 0 },
      winner: home,
    };

    const done = advanceKnockoutAfterResults({
      competitionId: cupId,
      fixtures,
      legs: 1,
    });
    expect(done.nextFixtures).toHaveLength(0);
    expect(done.complete).toBe(true);
    expect(done.advancers).toEqual([home]);
  });

  it("folds opening byes into the second round", () => {
    const cupId = competitionId("cup");
    const participants = [1, 2, 3].map((n) => participantId(`c${n}`));
    const fixtures = generateKnockoutBracket({
      competitionId: cupId,
      participantIds: participants,
      legs: 1,
    });
    const only = fixtures[0]!;
    const home = only.participantIds[0]!;
    const away = only.participantIds[1]!;
    only.result = { scores: { [home]: 3, [away]: 0 }, winner: home };

    const advanced = advanceKnockoutAfterResults({
      competitionId: cupId,
      fixtures,
      legs: 1,
      byeParticipantIds: listKnockoutByes(participants),
    });
    expect(advanced.advancers).toHaveLength(2);
    expect(advanced.nextFixtures).toHaveLength(1);
  });
});

describe("resolveKnockoutWinner", () => {
  it("uses lexicographic id on aggregate draw", () => {
    const a = participantId("alpha");
    const b = participantId("bravo");
    expect(resolveKnockoutWinner(a, b, 1, 1)).toBe(a);
  });
});
