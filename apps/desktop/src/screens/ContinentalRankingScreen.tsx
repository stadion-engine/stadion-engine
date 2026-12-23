// SPDX-License-Identifier: AGPL-3.0-or-later
import { ClubCountryFlag, countryNameForCode } from "../components/ClubCountryFlag";
import { ClubNameCell } from "../components/ClubNameCell";
import { useLocale } from "../i18n/LocaleProvider";
import type { SeasonView } from "../worker/messages";

export type RankingView = "nations" | "clubs";

interface ContinentalRankingScreenProps {
  season: SeasonView;
  continent: string;
  view: RankingView;
  nationFilter: string;
  onView: (view: RankingView) => void;
  onOpenClub: (clubId: string) => void;
}

export function ContinentalRankingScreen({
  season,
  continent,
  view,
  nationFilter,
  onView,
  onOpenClub,
}: ContinentalRankingScreenProps) {
  const { t, locale } = useLocale();
  const ranking =
    season.coefficientRanking?.continents?.find((item) => item.continent === continent) ??
    (continent === "SA" ? season.coefficientRanking : undefined);
  const number = new Intl.NumberFormat(locale, {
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
  const showSecondary = ranking.nations.some((row) => row.secondarySlots > 0);
  const showTertiary = ranking.nations.some((row) => (row.tertiarySlots ?? 0) > 0);
  const continentRanking = season.coefficientRanking?.continents?.find(
    (item) => item.continent === continent,
  );
  const mainName = continentRanking?.mainCompetitionName || t("desktop.history.mainSlots");
  const secondaryName =
    continentRanking?.secondaryCompetitionName || t("desktop.history.secondarySlots");
  const tertiaryName =
    continentRanking?.tertiaryCompetitionName || t("desktop.history.tertiarySlots");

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
                <th>{mainName}</th>
                {showSecondary ? <th>{secondaryName}</th> : null}
                {showTertiary ? <th>{tertiaryName}</th> : null}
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
                  {showSecondary ? <td>{row.secondarySlots}</td> : null}
                  {showTertiary ? <td>{row.tertiarySlots}</td> : null}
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
