// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { flagSrcForCode } from "@stadion-engine/default-world";
import { currentFlagSrc } from "../components/flagSrc";
import { useLocale } from "../i18n/useLocale";
import type { CompetitionView, SeasonView } from "../worker/messages";
import {
  buildLeagueScopeCatalog,
  competitionBelongsToScope,
  competitionsForScope,
  continentForCountryCode,
  countriesInContinent,
  countryLeagueStructure,
  defaultCompetitionForScope,
  OTHER_LEAGUE_CONTINENT,
  scopeForCompetition,
  type LeagueContinentKey,
  type LeagueCountryOption,
  type LeagueScope,
  type LeagueScopeCatalog,
} from "./competitionScope";

export interface LeagueScopeBrowserProps {
  season: SeasonView;
  activeCompetition: CompetitionView;
  viewScope: LeagueScope;
  onSelectScope: (scope: LeagueScope) => void;
  onSelectCompetition: (id: string) => void;
  /** Opens the continent page when the user chooses a continent itself. */
  onOpenContinent?: (continent: LeagueContinentKey) => void;
  /** Opens the world page when the user chooses Mundo itself. */
  onOpenWorld?: () => void;
}

type RootKey = "world" | "other" | LeagueContinentKey;

interface MillerBrowse {
  root: RootKey | null;
  countryCode: string | null;
}

function continentLabel(continent: LeagueContinentKey, t: (key: string) => string): string {
  if (continent === OTHER_LEAGUE_CONTINENT) return t("desktop.league.otherContinent");
  return t(`desktop.wizard.continent.${continent}`);
}

function browseFromScope(scope: LeagueScope): MillerBrowse {
  if (scope.kind === "world") return { root: "world", countryCode: null };
  if (scope.kind === "other") return { root: "other", countryCode: null };
  if (scope.kind === "continent") return { root: scope.continent, countryCode: null };
  return {
    root: continentForCountryCode(scope.countryCode),
    countryCode: scope.countryCode,
  };
}

function scopeFromRoot(root: RootKey): LeagueScope {
  if (root === "world") return { kind: "world" };
  if (root === "other") return { kind: "other" };
  return { kind: "continent", continent: root };
}

function MillerCompetitionItem({
  competition,
  selected,
  onSelect,
}: {
  competition: CompetitionView;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <li>
      <button
        type="button"
        title={competition.name}
        className={`miller-item${selected ? " active" : ""}`}
        onClick={() => onSelect(competition.id)}
      >
        {competition.kind === "knockout" ? (
          <span className="miller-tier-badge">C</span>
        ) : competition.tier !== undefined ? (
          <span className="miller-tier-badge">D{competition.tier}</span>
        ) : null}
        <span className="miller-item-label">{competition.name}</span>
      </button>
    </li>
  );
}

function CountryFlag({ code }: { code: string }) {
  const src = flagSrcForCode(code);
  if (!src) {
    return (
      <span className="miller-code-badge" aria-hidden="true">
        {code}
      </span>
    );
  }
  return (
    <span className="miller-flag" aria-hidden="true">
      <img
        className="miller-flag-img"
        src={currentFlagSrc(src)}
        alt=""
        draggable={false}
        loading="lazy"
        decoding="async"
      />
    </span>
  );
}

function ensureCompetitionForScope(
  season: SeasonView,
  catalog: LeagueScopeCatalog,
  scope: LeagueScope,
  activeCompetition: CompetitionView,
  onSelectCompetition: (id: string) => void,
) {
  if (competitionBelongsToScope(activeCompetition, scope)) return;
  const competition = defaultCompetitionForScope(season, scope);
  if (competition) {
    onSelectCompetition(competition.id);
    return;
  }
  const countries =
    scope.kind === "world"
      ? catalog.countries
      : scope.kind === "continent"
        ? countriesInContinent(catalog, scope.continent)
        : [];
  const country = countries[0];
  if (!country) return;
  const home = defaultCompetitionForScope(season, {
    kind: "country",
    countryCode: country.code,
  });
  if (home) onSelectCompetition(home.id);
}

function applyCountryScope(
  season: SeasonView,
  countryCode: string,
  onSelectScope: (scope: LeagueScope) => void,
  onSelectCompetition: (id: string) => void,
) {
  const scope: LeagueScope = { kind: "country", countryCode };
  onSelectScope(scope);
  const competition = defaultCompetitionForScope(season, scope);
  if (competition) onSelectCompetition(competition.id);
}

export function LeagueScopePicker({
  season,
  activeCompetition,
  viewScope,
  onSelectScope,
  onSelectCompetition,
  onOpenContinent,
  onOpenWorld,
}: LeagueScopeBrowserProps) {
  const { t } = useLocale();
  const catalog = useMemo(() => buildLeagueScopeCatalog(season), [season]);
  const [open, setOpen] = useState(false);
  const [browse, setBrowse] = useState<MillerBrowse>(() => browseFromScope(viewScope));
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const panelId = useId();
  const [coords, setCoords] = useState<{ top: number; left: number; width: number } | null>(null);
  const showWorldRoot =
    catalog.hasWorld || catalog.continents.length > 0 || catalog.countries.length > 0;
  const viewScopeKey =
    viewScope.kind === "continent"
      ? `continent:${viewScope.continent}`
      : viewScope.kind === "country"
        ? `country:${viewScope.countryCode}`
        : viewScope.kind;

  const showPicker =
    catalog.countries.length > 1 ||
    catalog.continents.length > 0 ||
    catalog.hasWorld ||
    season.competitions.length > 1;

  useEffect(() => {
    if (!open) return;
    setBrowse(browseFromScope(viewScope));
  }, [open, viewScope, viewScopeKey]);

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    function place() {
      const button = buttonRef.current;
      if (!button) return;
      const rect = button.getBoundingClientRect();
      const gap = 6;
      const width = Math.min(52 * 16, window.innerWidth - 16);
      let left = rect.right - width;
      left = Math.min(Math.max(8, left), window.innerWidth - width - 8);
      const panelHeight =
        panelRef.current?.offsetHeight ?? Math.min(22 * 16 + 16, window.innerHeight * 0.58);
      let top = rect.bottom + gap;
      if (top + panelHeight > window.innerHeight - 8) {
        const above = rect.top - panelHeight - gap;
        top = above >= 8 ? above : 8;
      }
      setCoords((current) => {
        if (current && current.top === top && current.left === left && current.width === width) {
          return current;
        }
        return { top, left, width };
      });
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, coords]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [open]);

  if (!showPicker) return null;

  const continent =
    browse.root && browse.root !== "world" && browse.root !== "other" ? browse.root : null;
  const countries = continent ? countriesInContinent(catalog, continent) : [];
  const continentCompetitions = continent
    ? competitionsForScope(season.competitions, { kind: "continent", continent })
    : [];
  const worldCompetitions = competitionsForScope(season.competitions, { kind: "world" });
  const otherCompetitions = competitionsForScope(season.competitions, { kind: "other" });
  const countryCompetitions = browse.countryCode
    ? competitionsForScope(season.competitions, {
        kind: "country",
        countryCode: browse.countryCode,
      })
    : [];
  const countryStructure = browse.countryCode ? countryLeagueStructure(countryCompetitions) : null;
  const selectedCountry = browse.countryCode
    ? (catalog.countries.find((country) => country.code === browse.countryCode) ?? null)
    : null;
  const worldContinents = catalog.continents;

  function selectRoot(root: RootKey) {
    const scope = scopeFromRoot(root);
    setBrowse({ root, countryCode: null });
    onSelectScope(scope);
    if (scope.kind === "continent" && onOpenContinent) {
      onOpenContinent(scope.continent);
      setOpen(false);
      return;
    }
    if (scope.kind === "world" && onOpenWorld) {
      onOpenWorld();
      setOpen(false);
      return;
    }
    ensureCompetitionForScope(season, catalog, scope, activeCompetition, onSelectCompetition);
  }

  function selectCountry(country: LeagueCountryOption) {
    setBrowse({ root: country.continent, countryCode: country.code });
    applyCountryScope(season, country.code, onSelectScope, onSelectCompetition);
  }

  function selectCompetition(id: string) {
    const competition = season.competitions.find((item) => item.id === id);
    if (competition) onSelectScope(scopeForCompetition(competition));
    onSelectCompetition(id);
    setOpen(false);
  }

  const secondTitle =
    browse.root === "world"
      ? t("desktop.league.scopeWorld")
      : browse.root === "other"
        ? t("desktop.league.scopeOther")
        : continent
          ? continentLabel(continent, t)
          : t("desktop.league.structure");

  const territoryCount =
    Number(showWorldRoot) +
    catalog.continents.filter((code) => code !== OTHER_LEAGUE_CONTINENT).length +
    Number(catalog.hasOther);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`league-scope-world-btn${open ? " is-open" : ""}`}
        aria-label={t("desktop.league.scopePicker")}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <ellipse
            cx="12"
            cy="12"
            rx="4"
            ry="9"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <path
            d="M3 12h18M5.2 7.5h13.6M5.2 16.5h13.6"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          />
        </svg>
      </button>
      {open && coords
        ? createPortal(
            <div
              ref={panelRef}
              id={panelId}
              className="league-scope-popover"
              role="dialog"
              aria-label={t("desktop.league.scopePicker")}
              style={{ top: coords.top, left: coords.left, width: coords.width }}
            >
              <div
                className="miller-browser miller-browser--adaptive league-scope-miller"
                role="group"
                aria-label={t("desktop.league.scopePicker")}
              >
                <section className="miller-col" aria-label={t("desktop.wizard.territories")}>
                  <header className="miller-col-header">
                    <span>{t("desktop.wizard.territories")}</span>
                    <span className="miller-col-count">{territoryCount}</span>
                  </header>
                  <ul className="miller-list">
                    {showWorldRoot ? (
                      <li>
                        <button
                          type="button"
                          className={`miller-item${browse.root === "world" ? " active" : ""}`}
                          onClick={() => selectRoot("world")}
                        >
                          <span className="miller-item-label">
                            {t("desktop.league.scopeWorld")}
                          </span>
                          <span className="miller-item-meta">
                            {worldCompetitions.length +
                              catalog.continents.filter((code) => code !== OTHER_LEAGUE_CONTINENT)
                                .length}
                          </span>
                          <span className="miller-chevron" aria-hidden="true">
                            ›
                          </span>
                        </button>
                      </li>
                    ) : null}
                    {catalog.continents
                      .filter((code) => code !== OTHER_LEAGUE_CONTINENT)
                      .map((code) => {
                        const count =
                          competitionsForScope(season.competitions, {
                            kind: "continent",
                            continent: code,
                          }).length + countriesInContinent(catalog, code).length;
                        return (
                          <li key={code}>
                            <button
                              type="button"
                              className={`miller-item${browse.root === code ? " active" : ""}`}
                              onClick={() => selectRoot(code)}
                            >
                              <span className="miller-item-label">{continentLabel(code, t)}</span>
                              <span className="miller-item-meta">{count}</span>
                              <span className="miller-chevron" aria-hidden="true">
                                ›
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    {catalog.hasOther ? (
                      <li>
                        <button
                          type="button"
                          className={`miller-item${browse.root === "other" ? " active" : ""}`}
                          onClick={() => selectRoot("other")}
                        >
                          <span className="miller-item-label">
                            {t("desktop.league.scopeOther")}
                          </span>
                          <span className="miller-item-meta">{otherCompetitions.length}</span>
                          <span className="miller-chevron" aria-hidden="true">
                            ›
                          </span>
                        </button>
                      </li>
                    ) : null}
                  </ul>
                </section>

                <section className="miller-col" aria-label={secondTitle}>
                  <header className="miller-col-header">
                    <span>{secondTitle}</span>
                  </header>
                  {!browse.root ? (
                    <p className="miller-empty muted">{t("desktop.league.selectScopePrompt")}</p>
                  ) : browse.root === "world" ? (
                    <ul className="miller-list">
                      {worldCompetitions.length > 0 ? (
                        <li className="miller-group-header">{t("desktop.league.structure")}</li>
                      ) : null}
                      {worldCompetitions.map((competition) => (
                        <MillerCompetitionItem
                          key={competition.id}
                          competition={competition}
                          selected={competition.id === activeCompetition.id}
                          onSelect={selectCompetition}
                        />
                      ))}
                      {worldContinents.length > 0 ? (
                        <li className="miller-group-header">
                          {t("desktop.league.scopeContinent")}
                        </li>
                      ) : null}
                      {worldContinents.map((code) => {
                        const count =
                          competitionsForScope(season.competitions, {
                            kind: "continent",
                            continent: code,
                          }).length + countriesInContinent(catalog, code).length;
                        return (
                          <li key={code}>
                            <button
                              type="button"
                              className={`miller-item${continent === code ? " active" : ""}`}
                              onClick={() => selectRoot(code)}
                            >
                              <span className="miller-item-label">{continentLabel(code, t)}</span>
                              <span className="miller-item-meta">{count}</span>
                              <span className="miller-chevron" aria-hidden="true">
                                ›
                              </span>
                            </button>
                          </li>
                        );
                      })}
                      {catalog.hasOther ? (
                        <li>
                          <button
                            type="button"
                            className="miller-item"
                            onClick={() => selectRoot("other")}
                          >
                            <span className="miller-item-label">
                              {t("desktop.league.scopeOther")}
                            </span>
                            <span className="miller-item-meta">{otherCompetitions.length}</span>
                            <span className="miller-chevron" aria-hidden="true">
                              ›
                            </span>
                          </button>
                        </li>
                      ) : null}
                    </ul>
                  ) : browse.root === "other" ? (
                    <ul className="miller-list">
                      {otherCompetitions.map((competition) => (
                        <MillerCompetitionItem
                          key={competition.id}
                          competition={competition}
                          selected={competition.id === activeCompetition.id}
                          onSelect={selectCompetition}
                        />
                      ))}
                    </ul>
                  ) : (
                    <ul className="miller-list">
                      {continentCompetitions.length > 0 ? (
                        <li className="miller-group-header">{t("desktop.league.structure")}</li>
                      ) : null}
                      {continentCompetitions.map((competition) => (
                        <MillerCompetitionItem
                          key={competition.id}
                          competition={competition}
                          selected={competition.id === activeCompetition.id}
                          onSelect={selectCompetition}
                        />
                      ))}
                      {countries.length > 0 ? (
                        <li className="miller-group-header">{t("desktop.wizard.countries")}</li>
                      ) : null}
                      {countries.map((country) => (
                        <li key={country.code}>
                          <button
                            type="button"
                            className={`miller-item${browse.countryCode === country.code ? " active" : ""}`}
                            onClick={() => selectCountry(country)}
                          >
                            <CountryFlag code={country.code} />
                            <span className="miller-item-label">{country.name}</span>
                            <span className="miller-chevron" aria-hidden="true">
                              ›
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                {browse.countryCode && countryStructure ? (
                  <section
                    className="miller-col"
                    aria-label={selectedCountry?.name ?? browse.countryCode}
                  >
                    <header className="miller-col-header">
                      <span>{selectedCountry?.name ?? browse.countryCode}</span>
                      <span className="miller-col-count">{countryCompetitions.length}</span>
                    </header>
                    <ul className="miller-list">
                      {countryStructure.leagues.length > 0 ? (
                        <li className="miller-group-header">
                          {t("desktop.league.structureLeagues")}
                        </li>
                      ) : null}
                      {countryStructure.leagues.map((competition) => (
                        <MillerCompetitionItem
                          key={competition.id}
                          competition={competition}
                          selected={competition.id === activeCompetition.id}
                          onSelect={selectCompetition}
                        />
                      ))}
                      {countryStructure.cups.length > 0 ? (
                        <li className="miller-group-header">{t("desktop.league.structureCups")}</li>
                      ) : null}
                      {countryStructure.cups.map((competition) => (
                        <MillerCompetitionItem
                          key={competition.id}
                          competition={competition}
                          selected={competition.id === activeCompetition.id}
                          onSelect={selectCompetition}
                        />
                      ))}
                      {countryStructure.regions.map((region) => (
                        <li key={region.id} className="league-scope-region-block">
                          <div className="miller-group-header">
                            {t("desktop.league.structureRegion", { region: region.id })}
                          </div>
                          {region.competitions.map((competition) => (
                            <button
                              key={competition.id}
                              type="button"
                              title={competition.name}
                              className={`miller-item${competition.id === activeCompetition.id ? " active" : ""}`}
                              onClick={() => selectCompetition(competition.id)}
                            >
                              {competition.kind === "knockout" ? (
                                <span className="miller-tier-badge">C</span>
                              ) : competition.tier !== undefined ? (
                                <span className="miller-tier-badge">D{competition.tier}</span>
                              ) : null}
                              <span className="miller-item-label">{competition.name}</span>
                            </button>
                          ))}
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : browse.root === "world" ? (
                  <section className="miller-col" aria-label={t("desktop.league.scopeContinent")}>
                    <header className="miller-col-header">
                      <span>{t("desktop.league.scopeContinent")}</span>
                    </header>
                    <p className="miller-empty muted">{t("desktop.league.pickContinent")}</p>
                  </section>
                ) : browse.root && browse.root !== "other" ? (
                  <section className="miller-col" aria-label={t("desktop.league.scopeCountry")}>
                    <header className="miller-col-header">
                      <span>{t("desktop.league.scopeCountry")}</span>
                    </header>
                    <p className="miller-empty muted">{t("desktop.league.pickCountry")}</p>
                  </section>
                ) : null}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
