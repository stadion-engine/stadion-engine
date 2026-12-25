// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ClubColorChips } from "../components/ClubCrest";
import { CompetitionMark } from "../components/CompetitionMark";
import { ReputationStars } from "../components/ReputationStars";
import { Select } from "../components/Select";
import { useLocale } from "../i18n/useLocale";
import { LeagueScopePicker } from "../league/LeagueScopeBrowser";
import {
  competitionBelongsToScope,
  competitionsForScope,
  defaultCompetitionForScope,
  scopeForCompetition,
  type LeagueScope,
} from "../league/competitionScope";
import { competitionIdentity } from "../league/competitionIdentity";
import type { LeagueSubId } from "../state/types";
import { HistoryScreen } from "./HistoryScreen";
import { LeaguePhasesPanel } from "./LeaguePhasesPanel";
import { LEAGUE_FIXTURES_KEY } from "../sim/seasonSlices";
import { ContinentScreen, continentTitle, type ContinentTab } from "./ContinentScreen";
import type { RankingView } from "./ContinentalRankingScreen";
import { countryNameForCode } from "../components/ClubCountryFlag";
import type { LeagueContinentKey } from "../league/competitionScope";
import { LeagueRulesPanel } from "./LeagueRulesPanel";
import { WorldScreen, type WorldTab } from "./WorldScreen";
import type { CompetitionView, FixtureView, SeasonView } from "../worker/messages";

interface LeagueScreenProps {
  season: SeasonView;
  sub: LeagueSubId;
  onSub: (id: LeagueSubId) => void;
  selectedCompetitionId: string | null;
  onSelectCompetition: (id: string) => void;
  /** All fixtures for the active competition (played + upcoming). */
  competitionFixtures: FixtureView[];
  campaignEnded: boolean;
  onOpenClub: (clubId: string) => void;
  onWatchCupDraw?: () => void;
}

const ALL_SUB_KEYS: { id: LeagueSubId; key: string }[] = [
  { id: "table", key: "desktop.league.table" },
  { id: "rules", key: "desktop.league.rules" },
  { id: "history", key: "desktop.league.history" },
];

function visibleLeagueSub(sub: LeagueSubId | "matches"): LeagueSubId {
  return sub === "matches" ? "table" : sub;
}

export function LeagueScreen({
  season,
  sub,
  onSub,
  selectedCompetitionId,
  onSelectCompetition,
  competitionFixtures,
  campaignEnded,
  onOpenClub,
  onWatchCupDraw,
}: LeagueScreenProps) {
  const { t } = useLocale();
  const activeSub = visibleLeagueSub(sub);
  /** Last tab the user explicitly chose. */
  const preferredSubRef = useRef<LeagueSubId>(visibleLeagueSub(sub));

  const activeCompetition =
    season.competitions.find((competition) => competition.id === selectedCompetitionId) ??
    season.competitions[0] ??
    null;

  const showTable = Boolean(activeCompetition);
  const subKeys = showTable ? ALL_SUB_KEYS : ALL_SUB_KEYS.filter((item) => item.id !== "table");
  const identity = useMemo(
    () => (activeCompetition ? competitionIdentity(activeCompetition) : null),
    [activeCompetition],
  );
  const scopedCompetitions = useMemo(() => {
    if (!activeCompetition) return season.competitions;
    return competitionsForScope(season.competitions, scopeForCompetition(activeCompetition));
  }, [activeCompetition, season.competitions]);
  const [viewScope, setViewScope] = useState<LeagueScope | null>(null);
  const [worldOverview, setWorldOverview] = useState(false);
  const [worldTab, setWorldTab] = useState<WorldTab>("structure");
  const [continentOverview, setContinentOverview] = useState<LeagueContinentKey | null>(null);
  const [continentTab, setContinentTab] = useState<ContinentTab>("structure");
  const [rankingView, setRankingView] = useState<RankingView>("nations");
  const [rankingNationFilter, setRankingNationFilter] = useState("all");
  const continentRankingAvailable = continentOverview !== null && continentOverview !== "OTHER";
  const activeContinentTab = continentRankingAvailable ? continentTab : "structure";
  const showRankingNationFilter =
    continentOverview !== null &&
    activeContinentTab === "ranking" &&
    rankingView === "clubs" &&
    Boolean(season.coefficientRanking);

  function selectCompetition(id: string) {
    setWorldOverview(false);
    setContinentOverview(null);
    onSelectCompetition(id);
  }

  function openWorldOverview() {
    setContinentOverview(null);
    setWorldOverview(true);
    setWorldTab("structure");
    setViewScope({ kind: "world" });
  }

  function openContinentOverview(continent: LeagueContinentKey) {
    setWorldOverview(false);
    setContinentOverview(continent);
    setViewScope({ kind: "continent", continent });
  }

  const selectedCompetitionRef = useRef(selectedCompetitionId);
  useEffect(() => {
    if (selectedCompetitionRef.current !== selectedCompetitionId) {
      selectedCompetitionRef.current = selectedCompetitionId;
      setWorldOverview(false);
      setContinentOverview(null);
    }
  }, [selectedCompetitionId]);
  const resolvedViewScope = useMemo(() => {
    if (!activeCompetition) return null;
    if (viewScope && competitionBelongsToScope(activeCompetition, viewScope)) return viewScope;
    return scopeForCompetition(activeCompetition);
  }, [activeCompetition, viewScope]);
  const competitionIndex = activeCompetition
    ? scopedCompetitions.findIndex((competition) => competition.id === activeCompetition.id)
    : -1;
  const themeStyle = identity
    ? ({
        "--league-primary": identity.primary,
        "--league-secondary": identity.secondary,
        "--league-accent": identity.accent,
      } as CSSProperties)
    : undefined;

  const allFixturesPending =
    season.fixturesDate !== undefined && season.fixturesDate !== LEAGUE_FIXTURES_KEY;

  function selectSub(id: LeagueSubId) {
    preferredSubRef.current = id;
    onSub(id);
  }

  useEffect(() => {
    if (sub !== activeSub) onSub(activeSub);
  }, [activeSub, onSub, sub]);

  // On competition change: restore the user's preferred tab when possible.
  useEffect(() => {
    const preferred = preferredSubRef.current;
    if (preferred !== activeSub) onSub(preferred);
  }, [activeCompetition?.id]);

  return (
    <div
      className={`screen league-screen${identity ? " league-screen--themed" : ""}`}
      style={themeStyle}
    >
      {activeCompetition && identity ? (
        <header className="league-hero">
          <LeagueScopePicker
            season={season}
            activeCompetition={activeCompetition}
            viewScope={
              worldOverview
                ? { kind: "world" }
                : continentOverview
                  ? { kind: "continent", continent: continentOverview }
                  : (resolvedViewScope ?? scopeForCompetition(activeCompetition))
            }
            onSelectScope={(scope) => {
              setViewScope(scope);
              if (scope.kind !== "world") setWorldOverview(false);
              if (scope.kind !== "continent") setContinentOverview(null);
            }}
            onSelectCompetition={selectCompetition}
            onOpenContinent={openContinentOverview}
            onOpenWorld={openWorldOverview}
          />
          {worldOverview ? (
            <>
              <div className="league-hero-top">
                <div className="league-hero-main">
                  <div className="league-hero-meta">
                    <p className="league-hero-eyebrow muted">{t("desktop.league.structure")}</p>
                    <h2 className="league-hero-name">{t("desktop.league.scopeWorld")}</h2>
                  </div>
                </div>
              </div>
              <div className="league-hero-bottom">
                <div
                  className="sub-nav hero-sub-nav league-sub-nav"
                  role="tablist"
                  aria-label={t("desktop.league.scopeWorld")}
                >
                  <button
                    type="button"
                    className="tab"
                    role="tab"
                    aria-selected={worldTab === "structure"}
                    onClick={() => setWorldTab("structure")}
                  >
                    {t("desktop.league.structure")}
                  </button>
                  <button
                    type="button"
                    className="tab"
                    role="tab"
                    aria-selected={worldTab === "ranking"}
                    onClick={() => setWorldTab("ranking")}
                  >
                    {t("desktop.league.ranking")}
                  </button>
                </div>
              </div>
            </>
          ) : continentOverview ? (
            <>
              <div className="league-hero-top">
                <div className="league-hero-main">
                  <div className="league-hero-meta">
                    <p className="league-hero-eyebrow muted">
                      {t("desktop.league.scopeContinent")}
                    </p>
                    <h2 className="league-hero-name">{continentTitle(continentOverview, t)}</h2>
                  </div>
                </div>
              </div>
              <div className="league-hero-bottom">
                <div
                  className="sub-nav hero-sub-nav league-sub-nav"
                  role="tablist"
                  aria-label={continentTitle(continentOverview, t)}
                >
                  <button
                    type="button"
                    className="tab"
                    role="tab"
                    aria-selected={activeContinentTab === "structure"}
                    onClick={() => setContinentTab("structure")}
                  >
                    {t("desktop.league.structure")}
                  </button>
                  {continentRankingAvailable ? (
                    <button
                      type="button"
                      className="tab"
                      role="tab"
                      aria-selected={activeContinentTab === "ranking"}
                      onClick={() => setContinentTab("ranking")}
                    >
                      {t("desktop.league.ranking")}
                    </button>
                  ) : null}
                </div>
                {showRankingNationFilter && season.coefficientRanking ? (
                  <div className="league-hero-picker">
                    <span className="league-hero-picker-label muted">
                      {t("desktop.history.nation")}
                    </span>
                    <Select
                      id="continent-ranking-nation"
                      className="league-competition-select"
                      value={rankingNationFilter}
                      options={[
                        { value: "all", label: t("desktop.history.allNations") },
                        ...(
                          season.coefficientRanking.continents?.find(
                            (item) => item.continent === continentOverview,
                          )?.nations ?? season.coefficientRanking.nations
                        ).map((row) => ({
                          value: row.nation,
                          label: countryNameForCode(row.nation),
                        })),
                      ]}
                      onChange={setRankingNationFilter}
                      aria-label={t("desktop.history.nation")}
                    />
                  </div>
                ) : null}
              </div>
            </>
          ) : (
            <>
              <div className="league-hero-top">
                <div className="league-hero-main">
                  <CompetitionMark
                    competition={activeCompetition}
                    size="lg"
                    className="league-hero-mark"
                  />
                  <div className="league-hero-meta">
                    <p className="league-hero-eyebrow muted">
                      {competitionEyebrow(activeCompetition, t)}
                    </p>
                    <h2 className="league-hero-name">{activeCompetition.name}</h2>
                    <ReputationStars reputation={activeCompetition.reputation} />
                    <div className="league-hero-extras">
                      <ClubColorChips
                        primary={identity.primary}
                        secondary={identity.secondary}
                        accent={identity.accent}
                      />
                    </div>
                  </div>
                </div>
              </div>
              <div className="league-hero-bottom">
                <div
                  className="sub-nav hero-sub-nav league-sub-nav"
                  role="tablist"
                  aria-label={t("desktop.league.title")}
                >
                  {subKeys.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="tab"
                      role="tab"
                      aria-selected={activeSub === item.id}
                      onClick={() => selectSub(item.id)}
                    >
                      {t(item.key)}
                    </button>
                  ))}
                </div>
                {scopedCompetitions.length > 1 ? (
                  <div className="league-hero-picker">
                    <span className="league-hero-picker-label muted">
                      {t("desktop.league.competition")}
                    </span>
                    <div className="league-competition-switcher">
                      <div
                        className="league-competition-step"
                        role="group"
                        aria-label={t("desktop.league.competition")}
                      >
                        <button
                          type="button"
                          className="league-competition-step-btn"
                          disabled={competitionIndex <= 0}
                          onClick={() => {
                            const previous = scopedCompetitions[competitionIndex - 1];
                            if (previous) selectCompetition(previous.id);
                          }}
                          title={t("desktop.league.prevCompetition")}
                          aria-label={t("desktop.league.prevCompetition")}
                        >
                          ▲
                        </button>
                        <button
                          type="button"
                          className="league-competition-step-btn"
                          disabled={
                            competitionIndex < 0 ||
                            competitionIndex >= scopedCompetitions.length - 1
                          }
                          onClick={() => {
                            const next = scopedCompetitions[competitionIndex + 1];
                            if (next) selectCompetition(next.id);
                          }}
                          title={t("desktop.league.nextCompetition")}
                          aria-label={t("desktop.league.nextCompetition")}
                        >
                          ▼
                        </button>
                      </div>
                      <Select
                        id="league-competition"
                        className="league-competition-select"
                        value={activeCompetition.id}
                        options={scopedCompetitions.map((competition) => ({
                          value: competition.id,
                          label: competition.name,
                        }))}
                        onChange={selectCompetition}
                        aria-label={t("desktop.league.competition")}
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            </>
          )}
        </header>
      ) : (
        <>
          <h2 className="screen-title">{t("desktop.league.title")}</h2>
          <div
            className="sub-nav league-sub-nav"
            role="tablist"
            aria-label={t("desktop.league.title")}
          >
            {subKeys.map((item) => (
              <button
                key={item.id}
                type="button"
                className="tab"
                role="tab"
                aria-selected={activeSub === item.id}
                onClick={() => selectSub(item.id)}
              >
                {t(item.key)}
              </button>
            ))}
          </div>
        </>
      )}

      {worldOverview ? (
        <div className="view-body continent-view">
          <WorldScreen
            season={season}
            tab={worldTab}
            onSelectCompetition={selectCompetition}
            onSelectContinent={openContinentOverview}
            onOpenClub={onOpenClub}
          />
        </div>
      ) : continentOverview ? (
        <div className="view-body continent-view">
          <ContinentScreen
            season={season}
            continent={continentOverview}
            tab={activeContinentTab}
            rankingView={rankingView}
            nationFilter={rankingNationFilter}
            onRankingView={setRankingView}
            onSelectCompetition={selectCompetition}
            onSelectCountry={(countryCode) => {
              setWorldOverview(false);
              setContinentOverview(null);
              setViewScope({ kind: "country", countryCode });
              const competition = defaultCompetitionForScope(season, {
                kind: "country",
                countryCode,
              });
              if (competition) onSelectCompetition(competition.id);
            }}
            onOpenClub={onOpenClub}
          />
        </div>
      ) : (
        <div className="view-body" key={`${activeSub}-${activeCompetition?.id ?? "all"}`}>
          {activeSub === "table" && showTable && activeCompetition ? (
            <LeaguePhasesPanel
              season={season}
              competition={activeCompetition}
              fixtures={competitionFixtures}
              fixturesPending={allFixturesPending}
              campaignEnded={campaignEnded}
              onOpenClub={onOpenClub}
              {...(onWatchCupDraw ? { onWatchCupDraw } : {})}
            />
          ) : null}

          {activeSub === "rules" && activeCompetition ? (
            <LeagueRulesPanel competition={activeCompetition} />
          ) : null}

          {activeSub === "history" ? (
            <HistoryScreen
              season={season}
              competitionId={activeCompetition?.id ?? null}
              onOpenClub={onOpenClub}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}

function competitionEyebrow(
  competition: CompetitionView,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  if (competition.kind === "knockout") return t("desktop.league.kindCup");
  if (competition.tier !== undefined) {
    return `${t("desktop.league.kindLeague")} · ${t("desktop.league.tierLabel", {
      tier: competition.tier,
    })}`;
  }
  return t("desktop.league.kindLeague");
}
