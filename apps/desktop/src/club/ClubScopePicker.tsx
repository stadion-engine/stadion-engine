// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { flagSrcForCode } from "@stadion-engine/default-world";
import { currentFlagSrc } from "../components/flagSrc";
import { useLocale } from "../i18n/LocaleProvider";
import {
  clubHomeScope,
  clubScopeCatalog,
  divisionsForCountry,
  type ClubScopeSelection,
} from "../league/clubScope";
import {
  continentForCountryCode,
  countriesInContinent,
  OTHER_LEAGUE_CONTINENT,
  type LeagueContinentKey,
  type LeagueCountryOption,
} from "../league/competitionScope";
import type { SeasonView } from "../worker/messages";

interface ClubScopePickerProps {
  season: SeasonView;
  focusedClubId: string | null;
  selection: ClubScopeSelection | null;
  onSelect: (selection: ClubScopeSelection) => void;
}

interface MillerBrowse {
  continent: LeagueContinentKey | null;
  countryCode: string | null;
}

function continentLabel(continent: LeagueContinentKey, t: (key: string) => string): string {
  if (continent === OTHER_LEAGUE_CONTINENT) return t("desktop.league.otherContinent");
  return t(`desktop.wizard.continent.${continent}`);
}

function browseFromSelection(
  season: SeasonView,
  selection: ClubScopeSelection | null,
  focusedClubId: string | null,
): MillerBrowse {
  const home = selection ?? (focusedClubId ? clubHomeScope(season, focusedClubId) : null);
  if (!home) return { continent: null, countryCode: null };
  return {
    continent: continentForCountryCode(home.countryCode),
    countryCode: home.countryCode,
  };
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

export function ClubScopePicker({
  season,
  focusedClubId,
  selection,
  onSelect,
}: ClubScopePickerProps) {
  const { t } = useLocale();
  const catalog = useMemo(() => clubScopeCatalog(season), [season]);
  const [open, setOpen] = useState(false);
  const [browse, setBrowse] = useState<MillerBrowse>(() =>
    browseFromSelection(season, selection, focusedClubId),
  );
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const panelId = useId();
  const [coords, setCoords] = useState<{ top: number; left: number; width: number } | null>(null);
  const divisionCount = useMemo(
    () =>
      catalog.countries.reduce(
        (total, country) => total + divisionsForCountry(season, country.code).length,
        0,
      ),
    [catalog.countries, season],
  );
  const showPicker = catalog.countries.length > 1 || divisionCount > 1;

  useEffect(() => {
    if (!open) return;
    setBrowse(browseFromSelection(season, selection, focusedClubId));
  }, [open, season, selection, focusedClubId]);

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

  const countries = browse.continent ? countriesInContinent(catalog, browse.continent) : [];
  const divisions = browse.countryCode ? divisionsForCountry(season, browse.countryCode) : [];
  const nationalDivisions = divisions.filter((division) => !division.regionId);
  const regionalGroups = [
    ...divisions
      .filter((division) => division.regionId)
      .reduce((groups, division) => {
        const key = division.regionId ?? "";
        const list = groups.get(key) ?? [];
        list.push(division);
        groups.set(key, list);
        return groups;
      }, new Map<string, typeof divisions>()),
  ];
  const selectedCountry = browse.countryCode
    ? (catalog.countries.find((country) => country.code === browse.countryCode) ?? null)
    : null;

  function selectContinent(continent: LeagueContinentKey) {
    setBrowse({ continent, countryCode: null });
  }

  function selectCountry(country: LeagueCountryOption) {
    setBrowse({ continent: country.continent, countryCode: country.code });
  }

  function selectDivision(divisionId: string) {
    if (!browse.countryCode) return;
    onSelect({ countryCode: browse.countryCode, divisionId });
    setOpen(false);
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`league-scope-world-btn club-scope-world-btn${open ? " is-open" : ""}`}
        aria-label={t("desktop.club.scopePicker")}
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
              aria-label={t("desktop.club.scopePicker")}
              style={{ top: coords.top, left: coords.left, width: coords.width }}
            >
              <div
                className="miller-browser miller-browser--adaptive league-scope-miller"
                role="group"
                aria-label={t("desktop.club.scopePicker")}
              >
                <section className="miller-col" aria-label={t("desktop.wizard.territories")}>
                  <header className="miller-col-header">
                    <span>{t("desktop.wizard.territories")}</span>
                    <span className="miller-col-count">{catalog.continents.length}</span>
                  </header>
                  <ul className="miller-list">
                    {catalog.continents.map((continent) => (
                      <li key={continent}>
                        <button
                          type="button"
                          className={`miller-item${browse.continent === continent ? " active" : ""}`}
                          onClick={() => selectContinent(continent)}
                        >
                          <span className="miller-item-label">{continentLabel(continent, t)}</span>
                          <span className="miller-item-meta">
                            {countriesInContinent(catalog, continent).length}
                          </span>
                          <span className="miller-chevron" aria-hidden="true">
                            ›
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="miller-col" aria-label={t("desktop.league.scopeCountry")}>
                  <header className="miller-col-header">
                    <span>
                      {browse.continent
                        ? continentLabel(browse.continent, t)
                        : t("desktop.league.scopeCountry")}
                    </span>
                  </header>
                  {!browse.continent ? (
                    <p className="miller-empty muted">{t("desktop.club.selectScopePrompt")}</p>
                  ) : (
                    <ul className="miller-list">
                      {countries.map((country) => (
                        <li key={country.code}>
                          <button
                            type="button"
                            className={`miller-item${browse.countryCode === country.code ? " active" : ""}`}
                            onClick={() => selectCountry(country)}
                          >
                            <CountryFlag code={country.code} />
                            <span className="miller-item-label">{country.name}</span>
                            <span className="miller-item-meta">
                              {divisionsForCountry(season, country.code).length}
                            </span>
                            <span className="miller-chevron" aria-hidden="true">
                              ›
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section
                  className="miller-col"
                  aria-label={selectedCountry?.name ?? t("desktop.club.divisions")}
                >
                  <header className="miller-col-header">
                    <span>{selectedCountry?.name ?? t("desktop.club.divisions")}</span>
                    {browse.countryCode ? (
                      <span className="miller-col-count">{divisions.length}</span>
                    ) : null}
                  </header>
                  {!browse.countryCode ? (
                    <p className="miller-empty muted">{t("desktop.league.pickCountry")}</p>
                  ) : divisions.length === 0 ? (
                    <p className="miller-empty muted">{t("desktop.club.pickDivision")}</p>
                  ) : (
                    <ul className="miller-list">
                      {nationalDivisions.length > 0 ? (
                        <li className="miller-group-header">
                          {t("desktop.league.structureLeagues")}
                        </li>
                      ) : null}
                      {nationalDivisions.map((division) => (
                        <li key={division.id}>
                          <button
                            type="button"
                            title={division.name}
                            className={`miller-item${selection?.divisionId === division.id ? " active" : ""}`}
                            onClick={() => selectDivision(division.id)}
                          >
                            {division.tier !== undefined ? (
                              <span className="miller-tier-badge">D{division.tier}</span>
                            ) : null}
                            <span className="miller-item-label">
                              {division.shortName ?? division.name}
                            </span>
                            <span className="miller-item-meta">{division.clubIds.length}</span>
                          </button>
                        </li>
                      ))}
                      {regionalGroups.map(([regionId, regionDivisions]) => (
                        <li key={regionId} className="league-scope-region-block">
                          <div className="miller-group-header">
                            {t("desktop.league.structureRegion", { region: regionId })}
                          </div>
                          {regionDivisions.map((division) => (
                            <button
                              key={division.id}
                              type="button"
                              title={division.name}
                              className={`miller-item${selection?.divisionId === division.id ? " active" : ""}`}
                              onClick={() => selectDivision(division.id)}
                            >
                              {division.tier !== undefined ? (
                                <span className="miller-tier-badge">D{division.tier}</span>
                              ) : null}
                              <span className="miller-item-label">
                                {division.shortName ?? division.name}
                              </span>
                              <span className="miller-item-meta">{division.clubIds.length}</span>
                            </button>
                          ))}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
