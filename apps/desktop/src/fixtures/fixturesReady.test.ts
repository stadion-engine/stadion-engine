// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { fixturesReadyForDate } from "./fixturesReady";

describe("fixturesReadyForDate", () => {
  it("waits while the loaded day is still the previous date", () => {
    expect(
      fixturesReadyForDate(
        {
          fixturesDate: "2026-04-11",
          fixtures: [{ scheduledOn: "2026-04-11" }],
        },
        "2026-04-18",
      ),
    ).toBe(false);
  });

  it("is ready when the queried date is on the shell, even with no matches", () => {
    expect(fixturesReadyForDate({ fixturesDate: "2026-04-18", fixtures: [] }, "2026-04-18")).toBe(
      true,
    );
  });

  it("treats an empty shell without a loaded date as still loading", () => {
    expect(fixturesReadyForDate({ fixtures: [] }, "2026-04-18")).toBe(false);
  });
});
