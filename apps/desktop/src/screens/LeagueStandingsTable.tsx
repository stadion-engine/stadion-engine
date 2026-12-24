// SPDX-License-Identifier: AGPL-3.0-or-later
import { ClubNameCell } from "../components/ClubNameCell";
import { StandingZoneMarker } from "../components/StandingZoneLegend";
import { useLocale } from "../i18n/useLocale";
import type { StandingZoneInfo } from "../league/standingZones";
import type { SeasonView, StandingView } from "../worker/messages";

interface LeagueStandingsTableProps {
  season: SeasonView;
  rows: StandingView[];
  zones: Array<StandingZoneInfo | null>;
  continentalCompetition: boolean;
  onOpenClub: (clubId: string) => void;
}

export function LeagueStandingsTable({
  season,
  rows,
  zones,
  continentalCompetition,
  onOpenClub,
}: LeagueStandingsTableProps) {
  const { t } = useLocale();
  return (
    <div className="table-wrap">
      <table className="table standings-table">
        <colgroup>
          <col className="col-pos" />
          <col className="col-club" />
          <col className="col-stat" />
          <col className="col-stat" />
          <col className="col-stat" />
          <col className="col-stat" />
          <col className="col-stat" />
          <col className="col-stat" />
          <col className="col-stat" />
          <col className="col-pts" />
        </colgroup>
        <thead>
          <tr>
            <th>#</th>
            <th>{t("desktop.table.club")}</th>
            <th>{t("desktop.table.p")}</th>
            <th>{t("desktop.table.w")}</th>
            <th>{t("desktop.table.d")}</th>
            <th>{t("desktop.table.l")}</th>
            <th>{t("desktop.table.gf")}</th>
            <th>{t("desktop.table.ga")}</th>
            <th>{t("desktop.table.gd")}</th>
            <th>{t("desktop.table.pts")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const gd = row.scoreFor - row.scoreAgainst;
            const club = season.clubs.find((item) => item.id === row.participantId);
            return (
              <tr key={row.participantId}>
                <td className="standing-position">
                  <StandingZoneMarker zone={zones[index]} />
                  {index + 1}
                </td>
                <td>
                  <ClubNameCell
                    name={row.name}
                    crest={club?.graphics?.crest}
                    clubId={row.participantId}
                    onOpenClub={onOpenClub}
                    countryCode={continentalCompetition ? club?.nationId : undefined}
                  />
                </td>
                <td>{row.played}</td>
                <td>{row.won}</td>
                <td>{row.drawn}</td>
                <td>{row.lost}</td>
                <td>{row.scoreFor}</td>
                <td>{row.scoreAgainst}</td>
                <td>{gd}</td>
                <td className="pts">{row.points}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
