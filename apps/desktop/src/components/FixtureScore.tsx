// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  formatFixtureFirstLeg,
  formatFixturePens,
  formatFixtureScore,
} from "../fixtures/formatScore";
import { useLocale } from "../i18n/LocaleProvider";
import type { FixtureView } from "../worker/messages";

interface FixtureScoreProps {
  fixture: Pick<
    FixtureView,
    "homeScore" | "awayScore" | "homePens" | "awayPens" | "leg" | "firstLegHome" | "firstLegAway"
  >;
  empty?: string;
  className?: string;
}

/** Match score, with the first-leg result above on a return fixture. */
export function FixtureScore({ fixture, empty = "vs", className }: FixtureScoreProps) {
  const { t } = useLocale();
  const score = formatFixtureScore(fixture);
  const pens = formatFixturePens(fixture);
  const firstLeg = formatFixtureFirstLeg(fixture);
  if (!score && !firstLeg) {
    return <span className={className}>{empty}</span>;
  }
  return (
    <span className={`fixture-score-stack${className ? ` ${className}` : ""}`}>
      {firstLeg ? (
        <span
          className="fixture-score-agg"
          title={t("desktop.fixtureGrid.firstLeg", { score: firstLeg })}
        >
          {firstLeg}
        </span>
      ) : null}
      <span className="fixture-score-main">{score ?? empty}</span>
      {pens ? <span className="fixture-score-pens">{pens}</span> : null}
    </span>
  );
}
