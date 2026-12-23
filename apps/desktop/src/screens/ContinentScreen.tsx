// SPDX-License-Identifier: AGPL-3.0-or-later
import { ClubCountryFlag } from "../components/ClubCountryFlag";
import { CompetitionMark } from "../components/CompetitionMark";
import { useLocale } from "../i18n/LocaleProvider";
import {
  buildLeagueScopeCatalog,
  competitionsForScope,
  countriesInContinent,
  countryDisplayName,
  OTHER_LEAGUE_CONTINENT,
  type LeagueContinentKey,
} from "../league/competitionScope";
import type { SeasonView } from "../worker/messages";
import { ContinentalRankingScreen, type RankingView } from "./ContinentalRankingScreen";

export type ContinentTab = "structure" | "ranking";

interface ContinentScreenProps {
  season: SeasonView;
  continent: LeagueContinentKey;
  tab: ContinentTab;
  rankingView: RankingView;
  nationFilter: string;
  onRankingView: (view: RankingView) => void;
  onSelectCompetition: (id: string) => void;
  onSelectCountry: (countryCode: string) => void;
  onOpenClub: (clubId: string) => void;
}

export function continentTitle(continent: LeagueContinentKey, t: (key: string) => string): string {
  return continent === OTHER_LEAGUE_CONTINENT
    ? t("desktop.league.otherContinent")
    : t(`desktop.wizard.continent.${continent}`);
}

export function ContinentScreen({
  season,
  continent,
  tab,
  rankingView,
  nationFilter,
  onRankingView,
  onSelectCompetition,
  onSelectCountry,
  onOpenClub,
}: ContinentScreenProps) {
  const { t } = useLocale();
  const catalog = buildLeagueScopeCatalog(season);
  const competitions = competitionsForScope(season.competitions, { kind: "continent", continent });
  const countries = countriesInContinent(catalog, continent);
  const hasRanking = continent !== OTHER_LEAGUE_CONTINENT;
  const activeTab = hasRanking ? tab : "structure";

  return (
    <div className="continent-screen">
      {activeTab === "ranking" ? (
        <ContinentalRankingScreen
          season={season}
          continent={continent}
          view={rankingView}
          nationFilter={nationFilter}
          onView={onRankingView}
          onOpenClub={onOpenClub}
        />
      ) : (
        <div className="continent-structure">
          <section>
            <h3>{t("desktop.league.continentCompetitions")}</h3>
            {competitions.length === 0 ? (
              <p className="empty">{t("desktop.league.continentNoCompetitions")}</p>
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
            <h3>{t("desktop.wizard.countries")}</h3>
            <ul className="continent-item-list">
              {countries.map((country) => (
                <li key={country.code}>
                  <button
                    type="button"
                    className="continent-item"
                    onClick={() => onSelectCountry(country.code)}
                  >
                    <ClubCountryFlag code={country.code} />
                    <span>{countryDisplayName(season, country.code)}</span>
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
