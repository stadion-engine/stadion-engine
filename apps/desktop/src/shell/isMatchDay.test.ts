// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { SeasonView } from "../worker/messages";
import { isMatchDay } from "./GameShell";

function season(partial: Partial<SeasonView>): SeasonView {
  return {
    currentDate: "2026-04-12",
    fixtures: [],
    ...partial,
  } as SeasonView;
}

describe("isMatchDay", () => {
  it("stays off in observer mode even when the engine marks the day", () => {
    expect(
      isMatchDay(
        season({
          matchDay: true,
          fixtures: [
            {
              id: "1",
              homeId: "a",
              awayId: "b",
              scheduledOn: "2026-04-12",
              homeScore: null,
            } as SeasonView["fixtures"][number],
          ],
        }),
      ),
    ).toBe(false);
  });

  it("follows the managed club on match day", () => {
    expect(isMatchDay(season({ managedClubId: "a", matchDay: true }))).toBe(true);
    expect(isMatchDay(season({ managedClubId: "a", matchDay: false }))).toBe(false);
  });
});
