// SPDX-License-Identifier: AGPL-3.0-or-later
import { ClubCountryFlag, countryNameForCode } from "../components/ClubCountryFlag";
import { ClubNameCell } from "../components/ClubNameCell";
import { useLocale } from "../i18n/LocaleProvider";
import { dateLocaleTag } from "../i18n/dateLocaleTag";
import type { SeasonView } from "../worker/messages";

export type RankingView = "nations" | "clubs";

interface ContinentalRankingScreenProps {
  season: SeasonView;
  view: RankingView;
  nationFilter: string;
  onView: (view: RankingView) => void;
  onOpenClub: (clubId: string) => void;
}

export function ContinentalRankingScreen({
  season,
  view,
  nationFilter,
  onView,
  onOpenClub,
}: ContinentalRankingScreenProps) {
  const { t, locale } = useLocale();
  const ranking = season.coefficientRanking;
  const number = new Intl.NumberFormat(dateLocaleTag(locale), {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });

  if (!ranking) {
    return <p className="empty">{t("desktop.history.rankingLoading")}</p>;
  }

  const clubs =
    nationFilter === "all"
      ? ranking.clubs
      : ranking.clubs.filter((row) => row.nation === nationFilter);

  return (
    <div className="coefficient-rankings">
      <p className="meta">{t("desktop.history.coefficientMeta")}</p>
      <div className="coefficient-ranking-toolbar">
        <div className="sub-nav" role="tablist" aria-label={t("desktop.league.ranking")}>
          <button
            type="button"
            className="tab"
            role="tab"
            aria-selected={view === "nations"}
            onClick={() => onView("nations")}
          >
            {t("desktop.history.nationRanking")}
          </button>
          <button
            type="button"
            className="tab"
            role="tab"
            aria-selected={view === "clubs"}
            onClick={() => onView("clubs")}
          >
            {t("desktop.history.clubRanking")}
          </button>
        </div>
      </div>

      {view === "nations" ? (
        <div className="table-wrap">
          <table className="table history-table">
            <thead>
              <tr>
                <th>#</th>
                <th>{t("desktop.history.nation")}</th>
                <th>{t("desktop.history.coefficient")}</th>
                <th>{t("desktop.history.mainSlots")}</th>
                <th>{t("desktop.history.secondarySlots")}</th>
              </tr>
            </thead>
            <tbody>
              {ranking.nations.map((row) => (
                <tr key={row.nation}>
                  <td>{row.rank}</td>
                  <td>
                    <span className="coefficient-nation">
                      <ClubCountryFlag code={row.nation} />
                      {countryNameForCode(row.nation)}
                    </span>
                  </td>
                  <td>{number.format(row.coefficient)}</td>
                  <td>{row.mainSlots}</td>
                  <td>{row.secondarySlots}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table history-table">
            <thead>
              <tr>
                <th>#</th>
                <th>{t("desktop.history.club")}</th>
                <th>{t("desktop.history.nation")}</th>
                <th>{t("desktop.history.coefficient")}</th>
              </tr>
            </thead>
            <tbody>
              {clubs.map((row) => {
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
                    <td>{number.format(row.coefficient)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
