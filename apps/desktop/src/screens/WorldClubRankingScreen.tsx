// SPDX-License-Identifier: AGPL-3.0-or-later
import { ClubCountryFlag, countryNameForCode } from "../components/ClubCountryFlag";
import { ClubNameCell } from "../components/ClubNameCell";
import { useLocale } from "../i18n/useLocale";
import type { SeasonView } from "../worker/messages";

interface WorldClubRankingScreenProps {
  season: SeasonView;
  onOpenClub: (clubId: string) => void;
}

export function WorldClubRankingScreen({ season, onOpenClub }: WorldClubRankingScreenProps) {
  const { t, locale } = useLocale();
  const ranking = season.worldClubRanking;
  const number = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });

  if (!ranking) {
    return <p className="empty">{t("desktop.league.worldClubRankingLoading")}</p>;
  }
  if (ranking.clubs.length === 0) {
    return <p className="empty">{t("desktop.league.worldClubRankingEmpty")}</p>;
  }

  return (
    <div className="coefficient-rankings">
      <h3>{t("desktop.league.worldClubRanking")}</h3>
      <p className="muted">{t("desktop.league.worldClubRankingHint")}</p>
      <div className="table-wrap">
        <table className="table history-table">
          <thead>
            <tr>
              <th>#</th>
              <th>{t("desktop.history.club")}</th>
              <th>{t("desktop.history.nation")}</th>
              <th>{t("desktop.league.worldClubRankingPoints")}</th>
            </tr>
          </thead>
          <tbody>
            {ranking.clubs.map((row) => {
              const club = season.clubs.find((item) => item.id === row.clubId);
              return (
                <tr key={row.clubId}>
                  <td>{row.rank}</td>
                  <td>
                    <ClubNameCell
                      name={row.clubName}
                      crest={club?.graphics.crest}
                      clubId={row.clubId}
                      onOpenClub={onOpenClub}
                    />
                  </td>
                  <td>
                    <span className="coefficient-nation">
                      <ClubCountryFlag code={row.nation} />
                      {countryNameForCode(row.nation)}
                    </span>
                  </td>
                  <td>{number.format(row.pointsMilli / 1000)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
