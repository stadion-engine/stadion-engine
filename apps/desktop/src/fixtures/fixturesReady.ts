// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FixtureView } from "../worker/messages";

/** True when the shell already holds the fixture rows for `date`. */
export function fixturesReadyForDate(
  season: { fixturesDate?: string; fixtures: readonly Pick<FixtureView, "scheduledOn">[] },
  date: string | null | undefined,
): boolean {
  if (!date) return true;
  if (season.fixturesDate) return season.fixturesDate === date;
  if (season.fixtures.length === 0) return false;
  return season.fixtures.every((fixture) => !fixture.scheduledOn || fixture.scheduledOn === date);
}
