// SPDX-License-Identifier: AGPL-3.0-or-later
import { ClubCrest } from "./ClubCrest";
import { CompetitionMark } from "./CompetitionMark";
import { ReputationStars } from "./ReputationStars";
import {
  cupPhaseId,
  cupPhaseMessageKey,
  teamsRemainingAtRound,
  withCupLegLabel,
} from "../fixtures/cupPhaseLabel";
import { FixtureScore } from "./FixtureScore";
import { useLocale } from "../i18n/LocaleProvider";
import { formatFixtureDate } from "../state/types";
import type { ClubView, CompetitionView, FixtureView } from "../worker/messages";

interface MatchFixtureDetailProps {
  fixture: FixtureView | null;
  clubs: ClubView[];
  competition: CompetitionView | null;
  fieldSize?: number;
  divisionByClubId?: Record<string, number>;
  managedClubId?: string | null;
  onOpenClub?: (clubId: string) => void;
}

function clubOf(clubs: ClubView[], clubId: string): ClubView | undefined {
  return clubs.find((club) => club.id === clubId);
}

function phaseNameFromCompetitionId(competitionId: string): string | null {
  const idx = competitionId.indexOf("__PHASE__");
  if (idx === -1) return null;
  const rest = competitionId.slice(idx + "__PHASE__".length);
  const groupIdx = rest.indexOf("__GROUP__");
  const name = groupIdx === -1 ? rest : rest.slice(0, groupIdx);
  return name.length > 0 ? name : null;
}

/** Right-hand card with the selected fixture's competition, clubs and score. */
export function MatchFixtureDetail({
  fixture,
  clubs,
  competition,
  fieldSize,
  divisionByClubId,
  managedClubId,
  onOpenClub,
}: MatchFixtureDetailProps) {
  const { t, locale } = useLocale();

  if (!fixture) {
    return (
      <aside className="match-fixture-detail" aria-label={t("desktop.match.detailTitle")}>
        <h3 className="widget-title">{t("desktop.match.detailTitle")}</h3>
        <p className="empty">{t("desktop.match.detailEmpty")}</p>
      </aside>
    );
  }

  const home = clubOf(clubs, fixture.homeId);
  const away = clubOf(clubs, fixture.awayId);
  const played = fixture.homeScore !== null && fixture.awayScore !== null;
  const managedIsHome = managedClubId === fixture.homeId;
  const managedIsAway = managedClubId === fixture.awayId;
  const phaseName = phaseNameFromCompetitionId(fixture.competitionId);
  let stage = t("desktop.fixtureGrid.round", { round: fixture.round });
  if (competition?.kind === "knockout") {
    if (phaseName) {
      stage = phaseName;
    } else if (fieldSize && fieldSize >= 2) {
      const teams = teamsRemainingAtRound(fieldSize, fixture.round);
      const phase = cupPhaseId(teams);
      stage =
        phase === "roundOf"
          ? t(cupPhaseMessageKey(phase), { teams })
          : t(cupPhaseMessageKey(phase));
    }
    stage = withCupLegLabel(stage, [fixture], t);
  }

  function clubBlock(
    club: ClubView | undefined,
    clubId: string,
    name: string,
    side: "home" | "away",
  ) {
    const division = divisionByClubId?.[clubId];
    return (
      <div className={`match-fixture-detail-club match-fixture-detail-club--${side}`}>
        {club ? <ClubCrest crest={club.graphics.crest} name={name} size="md" /> : null}
        {onOpenClub ? (
          <button type="button" className="linkish" onClick={() => onOpenClub(clubId)}>
            {name}
          </button>
        ) : (
          <strong>{name}</strong>
        )}
        {club ? <ReputationStars reputation={club.reputation} size="sm" /> : null}
        {division !== undefined ? (
          <span className="muted">{t("desktop.league.tierLabel", { tier: division })}</span>
        ) : null}
        <span className="muted">
          {side === "home" ? t("desktop.match.venueHome") : t("desktop.match.venueAway")}
        </span>
      </div>
    );
  }

  return (
    <aside className="match-fixture-detail" aria-label={t("desktop.match.detailTitle")}>
      <h3 className="widget-title">{t("desktop.match.detailTitle")}</h3>
      <div className="match-fixture-detail-comp">
        {competition ? <CompetitionMark competition={competition} size="sm" layout="row" /> : null}
        <div>
          <p className="match-fixture-detail-comp-name">{fixture.competitionName}</p>
          <p className="meta">{stage}</p>
        </div>
      </div>
      <p className="meta">
        {fixture.scheduledOn ? formatFixtureDate(fixture.scheduledOn, locale) : null}
        {" · "}
        {played ? t("desktop.match.detailPlayed") : t("desktop.match.detailUpcoming")}
      </p>
      <div className="match-fixture-detail-scoreboard">
        {clubBlock(home, fixture.homeId, fixture.homeName, "home")}
        <div className="match-fixture-detail-score">
          {played || fixture.leg === 2 ? <FixtureScore fixture={fixture} /> : "vs"}
        </div>
        {clubBlock(away, fixture.awayId, fixture.awayName, "away")}
      </div>
      {managedIsHome || managedIsAway ? (
        <p className="meta">
          {managedIsHome ? t("desktop.match.venueHome") : t("desktop.match.venueAway")}
        </p>
      ) : null}
    </aside>
  );
}
