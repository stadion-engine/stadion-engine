// SPDX-License-Identifier: AGPL-3.0-or-later
import { CompetitionMark } from "../components/CompetitionMark";
import { useLocale } from "../i18n/useLocale";
import {
  buildLeagueScopeCatalog,
  competitionsForScope,
  OTHER_LEAGUE_CONTINENT,
  type LeagueContinentKey,
} from "../league/competitionScope";
import type { SeasonView } from "../worker/messages";
import { continentTitle } from "./ContinentScreen";
import { WorldClubRankingScreen } from "./WorldClubRankingScreen";

export type WorldTab = "structure" | "ranking";

interface WorldScreenProps {
  season: SeasonView;
  tab: WorldTab;
  onSelectCompetition: (id: string) => void;
  onSelectContinent: (continent: LeagueContinentKey) => void;
  onOpenClub: (clubId: string) => void;
}

export function WorldScreen({
  season,
  tab,
  onSelectCompetition,
  onSelectContinent,
  onOpenClub,
}: WorldScreenProps) {
  const { t } = useLocale();
  const catalog = buildLeagueScopeCatalog(season);
  const competitions = competitionsForScope(season.competitions, { kind: "world" });
  const continents = catalog.continents;

  return (
    <div className="continent-screen">
      {tab === "ranking" ? (
        <WorldClubRankingScreen season={season} onOpenClub={onOpenClub} />
      ) : (
        <div className="continent-structure">
          <section>
            <h3>{t("desktop.league.worldCompetitions")}</h3>
            {competitions.length === 0 ? (
              <p className="empty">{t("desktop.league.worldNoCompetitions")}</p>
            ) : (
              <ul className="continent-item-list">
                {competitions.map((competition) => (
                  <li key={competition.id}>
                    <button
                      type="button"
                      className="continent-item"
                      onClick={() => onSelectCompetition(competition.id)}
                    >
                      <CompetitionMark competition={competition} size="sm" />
                      <span>{competition.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h3>{t("desktop.wizard.continentsSubHeading")}</h3>
            <ul className="continent-item-list">
              {continents.map((continent) => (
                <li key={continent}>
                  <button
                    type="button"
                    className="continent-item"
                    onClick={() => onSelectContinent(continent)}
                  >
                    <span>
                      {continent === OTHER_LEAGUE_CONTINENT
                        ? t("desktop.league.otherContinent")
                        : continentTitle(continent, t)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
