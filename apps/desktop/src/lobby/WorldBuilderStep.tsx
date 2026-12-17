// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useState } from "react";
import type { ValidationIssue } from "@stadion-engine/data";
import {
  ATLAS_COUNTRIES,
  CONTINENT_DEFS,
  defaultWorldSelectionPaths,
  isBuiltinDefaultWorldPath,
  regionFlagSpec,
  renderFlagSvg,
  type ContinentCode,
} from "@stadion-engine/default-world";
import type { ResolveProgressEvent } from "@stadion-engine/pack-resolver";
import { LanguageSelect, useLocale } from "../i18n/LocaleProvider";
import type { UserDataPackEntry } from "../userData/listDataPacks";
import {
  entriesOfType,
  entriesUnderCountry,
  evaluateWorldSelection,
  withPackToggle,
} from "./worldBuilderModel";

export type WorldBuilderLayer = "universe" | "international" | "nations" | "regional";

const LAYERS: readonly WorldBuilderLayer[] = ["universe", "international", "nations", "regional"];

const ATLAS_BY_CODE = new Map(ATLAS_COUNTRIES.map((c) => [c.code, c]));
const OTHER_CONTINENT = "OTHER" as const;
type NationContinentKey = ContinentCode | typeof OTHER_CONTINENT;

function continentKeyForCountry(entry: UserDataPackEntry): NationContinentKey {
  const fromScope = entry.scope?.continentCode;
  if (
    fromScope === "SA" ||
    fromScope === "EU" ||
    fromScope === "NA" ||
    fromScope === "AS" ||
    fromScope === "AF" ||
    fromScope === "OC"
  ) {
    return fromScope;
  }
  const code = entry.scope?.code ?? entry.scope?.countryCode;
  const atlas = code ? ATLAS_BY_CODE.get(code) : undefined;
  return atlas?.continent ?? OTHER_CONTINENT;
}

function flagMarkupForEntry(entry: UserDataPackEntry): string | null {
  const scopeCode = entry.scope?.code;
  if (scopeCode) {
    const direct = ATLAS_BY_CODE.get(scopeCode);
    if (direct) {
      const asset = renderFlagSvg(direct.flag);
      return asset.kind === "svg" ? asset.markup : null;
    }
  }

  const countryCode = entry.scope?.countryCode;
  const regionKey = entry.scope?.code ?? entry.scope?.regionCode;
  if (countryCode && regionKey && regionKey !== countryCode) {
    const parent = ATLAS_BY_CODE.get(countryCode);
    if (parent) {
      const asset = renderFlagSvg(regionFlagSpec(parent.flag, regionKey));
      return asset.kind === "svg" ? asset.markup : null;
    }
  }

  if (countryCode) {
    const parent = ATLAS_BY_CODE.get(countryCode);
    if (parent) {
      const asset = renderFlagSvg(parent.flag);
      return asset.kind === "svg" ? asset.markup : null;
    }
  }

  return null;
}

export interface WorldBuilderStepProps {
  entries: readonly UserDataPackEntry[];
  selectedPaths: ReadonlySet<string>;
  autoGenerateMissing: boolean;
  seed: number;
  userDataRoot: string | null;
  busy: boolean;
  resolveProgress: ResolveProgressEvent | null;
  resolveErrors: readonly ValidationIssue[];
  onTogglePack: (paths: readonly string[]) => void;
  onSetSelectedPaths: (paths: readonly string[]) => void;
  onAutoGenerateChange: (enabled: boolean) => void;
  onSeedChange: (seed: number) => void;
  onRandomizeSeed: () => void;
  onRefreshPacks: () => void;
  onOpenDataPacksFolder: () => void;
  onPickPackFolder: () => void;
  onValidatePack: () => void;
  onBack: () => void;
  onContinue: () => void;
}

function displayName(entry: UserDataPackEntry): string {
  // Regions keep the UF/admin code in the subtitle — title uses the full place name.
  if (entry.type === "region") return entry.name;
  return entry.shortName ?? entry.name;
}

function isUserPack(entry: UserDataPackEntry): boolean {
  return !isBuiltinDefaultWorldPath(entry.path);
}

function partitionByOrigin(list: readonly UserDataPackEntry[]): {
  builtin: UserDataPackEntry[];
  custom: UserDataPackEntry[];
} {
  const builtin: UserDataPackEntry[] = [];
  const custom: UserDataPackEntry[] = [];
  for (const entry of list) {
    if (isUserPack(entry)) custom.push(entry);
    else builtin.push(entry);
  }
  return { builtin, custom };
}

export function WorldBuilderStep({
  entries,
  selectedPaths,
  autoGenerateMissing,
  seed,
  userDataRoot,
  busy,
  resolveProgress,
  resolveErrors,
  onTogglePack,
  onSetSelectedPaths,
  onAutoGenerateChange,
  onSeedChange,
  onRandomizeSeed,
  onRefreshPacks,
  onOpenDataPacksFolder,
  onPickPackFolder,
  onValidatePack,
  onBack,
  onContinue,
}: WorldBuilderStepProps) {
  const { t } = useLocale();
  const [layer, setLayer] = useState<WorldBuilderLayer>("universe");
  const [universeChoice, setUniverseChoice] = useState<"default" | null>(null);
  const [nationQuery, setNationQuery] = useState("");
  const [regionQuery, setRegionQuery] = useState("");
  const [regionCountryFilter, setRegionCountryFilter] = useState<string | "all">("all");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [licenseModalOpen, setLicenseModalOpen] = useState(false);
  const [acknowledgedKey, setAcknowledgedKey] = useState("");

  /** Alternate atlases only — builtin default atlas is part of "Mundo real", not a 3rd card. */
  const alternateAtlasEntries = useMemo(
    () => entriesOfType(entries, "atlas").filter((e) => !isBuiltinDefaultWorldPath(e.path)),
    [entries],
  );
  const worldEntries = useMemo(() => entriesOfType(entries, "world"), [entries]);
  const continentalEntries = useMemo(() => entriesOfType(entries, "continental"), [entries]);
  const countryEntries = useMemo(() => entriesOfType(entries, "country"), [entries]);
  const regionEntries = useMemo(() => entriesOfType(entries, "region"), [entries]);
  const worldByOrigin = useMemo(() => partitionByOrigin(worldEntries), [worldEntries]);
  const continentalByOrigin = useMemo(
    () => partitionByOrigin(continentalEntries),
    [continentalEntries],
  );
  const selectedCustomCount = useMemo(
    () => [...selectedPaths].filter((path) => !isBuiltinDefaultWorldPath(path)).length,
    [selectedPaths],
  );

  const defaultPaths = useMemo(() => defaultWorldSelectionPaths(), []);
  const usingDefaultWorld = useMemo(() => {
    if (universeChoice === "default") return true;
    if (defaultPaths.length === 0) return false;
    const selectedDefaults = defaultPaths.filter((p) => selectedPaths.has(p));
    return selectedDefaults.length >= Math.min(defaultPaths.length, 3);
  }, [defaultPaths, selectedPaths, universeChoice]);

  useEffect(() => {
    if (universeChoice !== null || defaultPaths.length === 0) return;
    setUniverseChoice("default");
    if (selectedPaths.size === 0) onSetSelectedPaths(defaultPaths);
  }, [defaultPaths, onSetSelectedPaths, selectedPaths.size, universeChoice]);

  const selectedCountries = useMemo(
    () => countryEntries.filter((e) => selectedPaths.has(e.path)),
    [countryEntries, selectedPaths],
  );

  const filteredCountries = useMemo(() => {
    const q = nationQuery.trim().toLowerCase();
    if (!q) return countryEntries;
    return countryEntries.filter((e) => {
      const hay = `${e.name} ${e.shortName ?? ""} ${e.scope?.code ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [countryEntries, nationQuery]);

  const countriesByContinent = useMemo(() => {
    const groups = new Map<NationContinentKey, UserDataPackEntry[]>();
    for (const entry of filteredCountries) {
      const key = continentKeyForCountry(entry);
      const list = groups.get(key) ?? [];
      list.push(entry);
      groups.set(key, list);
    }
    for (const list of groups.values()) {
      list.sort((a, b) =>
        displayName(a).localeCompare(displayName(b), undefined, { sensitivity: "base" }),
      );
    }
    return groups;
  }, [filteredCountries]);

  const continentSections = useMemo(() => {
    const sections: { key: NationContinentKey; name: string; countries: UserDataPackEntry[] }[] =
      [];
    for (const cont of CONTINENT_DEFS) {
      const countries = countriesByContinent.get(cont.code);
      if (!countries || countries.length === 0) continue;
      sections.push({ key: cont.code, name: cont.name, countries });
    }
    const other = countriesByContinent.get(OTHER_CONTINENT);
    if (other && other.length > 0) {
      sections.push({ key: OTHER_CONTINENT, name: "", countries: other });
    }
    return sections;
  }, [countriesByContinent]);

  const regionCountrySections = useMemo(() => {
    const countries =
      regionCountryFilter === "all"
        ? [...selectedCountries].sort((a, b) =>
            displayName(a).localeCompare(displayName(b), undefined, { sensitivity: "base" }),
          )
        : selectedCountries.filter((c) => c.scope?.code === regionCountryFilter);
    const q = regionQuery.trim().toLowerCase();
    const sections: { country: UserDataPackEntry; regions: UserDataPackEntry[] }[] = [];
    for (const country of countries) {
      const code = country.scope?.code;
      if (!code) continue;
      let regions = entriesUnderCountry(entries, code, ["region"]);
      if (q) {
        regions = regions.filter((r) => {
          const hay = `${r.name} ${r.shortName ?? ""} ${r.scope?.code ?? ""}`.toLowerCase();
          return hay.includes(q);
        });
      }
      regions = [...regions].sort((a, b) =>
        displayName(a).localeCompare(displayName(b), undefined, { sensitivity: "base" }),
      );
      if (regions.length === 0) continue;
      sections.push({ country, regions });
    }
    return sections;
  }, [regionCountryFilter, selectedCountries, entries, regionQuery]);

  const [debouncedKey, setDebouncedKey] = useState(() =>
    JSON.stringify([[...selectedPaths].sort(), autoGenerateMissing]),
  );
  useEffect(() => {
    const nextKey = JSON.stringify([[...selectedPaths].sort(), autoGenerateMissing]);
    const handle = window.setTimeout(() => setDebouncedKey(nextKey), 80);
    return () => window.clearTimeout(handle);
  }, [selectedPaths, autoGenerateMissing]);

  const validation = useMemo(() => {
    void debouncedKey;
    return evaluateWorldSelection(entries, selectedPaths, autoGenerateMissing);
  }, [entries, selectedPaths, autoGenerateMissing, debouncedKey]);

  const restrictiveKey = useMemo(
    () =>
      validation.restrictiveLicenses
        .map((item) => `${item.packName}:${item.license}`)
        .sort()
        .join("|"),
    [validation.restrictiveLicenses],
  );

  const layerIndex = LAYERS.indexOf(layer);

  const goNextLayer = () => {
    const next = LAYERS[layerIndex + 1];
    if (next) setLayer(next);
    else triggerContinue();
  };

  const goPrevLayer = () => {
    const prev = LAYERS[layerIndex - 1];
    if (prev) setLayer(prev);
    else onBack();
  };

  const triggerContinue = () => {
    if (restrictiveKey && restrictiveKey !== acknowledgedKey) {
      setLicenseModalOpen(true);
      return;
    }
    onContinue();
  };

  const selectDefaultUniverse = () => {
    setUniverseChoice("default");
    onSetSelectedPaths(defaultPaths.length > 0 ? defaultPaths : [...selectedPaths]);
  };

  const toggleCountry = (country: UserDataPackEntry) => {
    const code = country.scope?.code;
    const related = code ? entriesUnderCountry(entries, code).map((e) => e.path) : [];
    onSetSelectedPaths([...withPackToggle(selectedPaths, [country.path], related)]);
  };

  const selectAllCountries = () => {
    const next = new Set(selectedPaths);
    for (const c of countryEntries) next.add(c.path);
    for (const r of regionEntries) next.add(r.path);
    onSetSelectedPaths([...next]);
  };

  const clearAllCountries = () => {
    const next = new Set(selectedPaths);
    for (const c of countryEntries) next.delete(c.path);
    for (const r of regionEntries) next.delete(r.path);
    for (const e of entries) {
      if (e.type === "local") next.delete(e.path);
    }
    onSetSelectedPaths([...next]);
  };

  const setContinentCountries = (countries: readonly UserDataPackEntry[], include: boolean) => {
    const next = new Set(selectedPaths);
    for (const country of countries) {
      const code = country.scope?.code;
      const related = code ? entriesUnderCountry(entries, code).map((e) => e.path) : [];
      if (include) {
        next.add(country.path);
      } else {
        next.delete(country.path);
        for (const path of related) next.delete(path);
      }
    }
    onSetSelectedPaths([...next]);
  };

  const toggleRegion = (region: UserDataPackEntry) => {
    const related = entries
      .filter(
        (e) =>
          e.type === "local" &&
          e.scope &&
          (e.scope.parentScope === region.scope?.code || e.scope.regionCode === region.scope?.code),
      )
      .map((e) => e.path);
    onSetSelectedPaths([...withPackToggle(selectedPaths, [region.path], related)]);
  };

  const setCountryRegions = (regions: readonly UserDataPackEntry[], include: boolean) => {
    const next = new Set(selectedPaths);
    for (const region of regions) {
      const related = entries
        .filter(
          (e) =>
            e.type === "local" &&
            e.scope &&
            (e.scope.parentScope === region.scope?.code ||
              e.scope.regionCode === region.scope?.code),
        )
        .map((e) => e.path);
      if (include) {
        next.add(region.path);
      } else {
        next.delete(region.path);
        for (const path of related) next.delete(path);
      }
    }
    onSetSelectedPaths([...next]);
  };

  const layerTitle = t(`desktop.worldBuilder.layer.${layer}.title`);
  const layerHint = t(`desktop.worldBuilder.layer.${layer}.hint`);

  const renderPackChip = (entry: UserDataPackEntry) => {
    const on = selectedPaths.has(entry.path);
    const custom = isUserPack(entry);
    return (
      <button
        key={entry.path}
        type="button"
        className={`wb-chip${on ? " selected" : ""}${custom ? " wb-chip-custom" : ""}`}
        disabled={busy}
        title={
          custom
            ? t("desktop.worldBuilder.packOrigin.customTitle", {
                name: entry.name,
                license: entry.license ?? "—",
              })
            : t("desktop.worldBuilder.packOrigin.builtinTitle", { name: entry.name })
        }
        onClick={() => onTogglePack([entry.path])}
      >
        <span className="wb-chip-label">{displayName(entry)}</span>
        <span className={`wb-origin-badge${custom ? " custom" : " builtin"}`}>
          {custom
            ? t("desktop.worldBuilder.packOrigin.customShort")
            : t("desktop.worldBuilder.packOrigin.builtinShort")}
        </span>
      </button>
    );
  };

  const renderNationCard = (entry: UserDataPackEntry, onClick: () => void) => {
    const on = selectedPaths.has(entry.path);
    const custom = isUserPack(entry);
    const flagMarkup = flagMarkupForEntry(entry);
    return (
      <button
        key={entry.path}
        type="button"
        className={`wb-nation-card${on ? " selected" : ""}${custom ? " wb-nation-custom" : ""}`}
        disabled={busy}
        title={
          custom
            ? t("desktop.worldBuilder.packOrigin.customTitle", {
                name: entry.name,
                license: entry.license ?? "—",
              })
            : entry.name
        }
        onClick={onClick}
      >
        <span className="wb-nation-card-top">
          {flagMarkup ? (
            <span
              className="wb-nation-flag"
              aria-hidden="true"
              dangerouslySetInnerHTML={{ __html: flagMarkup }}
            />
          ) : (
            <span className="wb-nation-flag wb-nation-flag-empty" aria-hidden="true" />
          )}
          {custom ? (
            <span className="wb-origin-badge custom">
              {t("desktop.worldBuilder.packOrigin.customShort")}
            </span>
          ) : null}
        </span>
        <strong>{displayName(entry)}</strong>
        <span className="muted">
          {entry.scope?.code ?? entry.scope?.countryCode ?? entry.scope?.parentScope ?? entry.name}
          {entry.teams != null ? ` · ${entry.teams}` : ""}
        </span>
      </button>
    );
  };

  return (
    <div
      className="lobby-wizard world-builder world-builder-fullscreen"
      aria-label={t("desktop.worldBuilder.title")}
    >
      <header className="wb-topbar">
        <div className="wb-topbar-left">
          <button
            className="btn btn-secondary btn-compact"
            type="button"
            disabled={busy}
            onClick={onBack}
          >
            {t("desktop.back")}
          </button>
          <div className="wb-topbar-copy">
            <h2 className="lobby-step-title">{t("desktop.worldBuilder.title")}</h2>
            <p className="muted lobby-wizard-subtitle">{t("desktop.worldBuilder.subtitleFlow")}</p>
          </div>
        </div>

        <nav className="wb-stepper" aria-label={t("desktop.worldBuilder.title")}>
          {LAYERS.map((id, idx) => (
            <button
              key={id}
              type="button"
              className={`wb-step${layer === id ? " active" : ""}${idx < layerIndex ? " done" : ""}`}
              disabled={busy}
              onClick={() => setLayer(id)}
            >
              <span className="wb-step-num">{idx + 1}</span>
              <span className="wb-step-label">{t(`desktop.worldBuilder.layer.${id}.nav`)}</span>
            </button>
          ))}
          <span className="wb-step muted">
            <span className="wb-step-num">5</span>
            <span className="wb-step-label">{t("desktop.wizard.stepClub")}</span>
          </span>
          <div className="wb-topbar-locale">
            <LanguageSelect id="wizard-language" />
          </div>
        </nav>
      </header>

      <div className="wb-body">
        <section className="wb-main" aria-labelledby="wb-layer-title">
          <header className="wb-layer-header">
            <h3 id="wb-layer-title">{layerTitle}</h3>
            <p className="muted">{layerHint}</p>
          </header>

          {layer === "universe" ? (
            <div className="wb-choice-grid">
              <button
                type="button"
                className={`wb-choice-card${usingDefaultWorld ? " selected" : ""}`}
                disabled={busy || defaultPaths.length === 0}
                onClick={selectDefaultUniverse}
              >
                <span className="wb-choice-eyebrow">
                  {t("desktop.worldBuilder.defaultWorldBadge")}
                </span>
                <strong>{t("desktop.worldBuilder.layer.universe.defaultTitle")}</strong>
                <span className="muted">{t("desktop.worldBuilder.defaultWorldHint")}</span>
              </button>

              {alternateAtlasEntries.map((entry) => {
                const selected = selectedPaths.has(entry.path);
                return (
                  <button
                    key={entry.path}
                    type="button"
                    className={`wb-choice-card compact wb-choice-custom${selected ? " selected" : ""}`}
                    disabled={busy}
                    onClick={() => onTogglePack([entry.path])}
                  >
                    <span className="wb-choice-eyebrow">
                      {t("desktop.worldBuilder.packOrigin.customShort")}
                    </span>
                    <strong>{displayName(entry)}</strong>
                    <span className="muted">{entry.name}</span>
                    <span className="wb-choice-license muted">
                      {t("desktop.worldBuilder.packOrigin.customHint")}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}

          {layer === "international" ? (
            <div className="wb-stack">
              <p className="wb-origin-legend muted">
                {t("desktop.worldBuilder.packOrigin.legend")}
              </p>
              <div className="wb-section-block">
                <h4>{t("desktop.worldBuilder.layer.international.worldBuiltin")}</h4>
                <div className="wb-chip-grid">
                  {worldByOrigin.builtin.length === 0 ? (
                    <p className="muted">{t("desktop.worldBuilder.layer.empty")}</p>
                  ) : (
                    worldByOrigin.builtin.map(renderPackChip)
                  )}
                </div>
              </div>
              {worldByOrigin.custom.length > 0 ? (
                <div className="wb-section-block wb-section-custom">
                  <h4>{t("desktop.worldBuilder.layer.international.worldCustom")}</h4>
                  <p className="muted wb-section-hint">
                    {t("desktop.worldBuilder.packOrigin.customSectionHint")}
                  </p>
                  <div className="wb-chip-grid">{worldByOrigin.custom.map(renderPackChip)}</div>
                </div>
              ) : null}
              <div className="wb-section-block">
                <h4>{t("desktop.worldBuilder.layer.international.continentalBuiltin")}</h4>
                <div className="wb-chip-grid">
                  {continentalByOrigin.builtin.length === 0 ? (
                    <p className="muted">{t("desktop.worldBuilder.layer.empty")}</p>
                  ) : (
                    continentalByOrigin.builtin.map(renderPackChip)
                  )}
                </div>
              </div>
              {continentalByOrigin.custom.length > 0 ? (
                <div className="wb-section-block wb-section-custom">
                  <h4>{t("desktop.worldBuilder.layer.international.continentalCustom")}</h4>
                  <p className="muted wb-section-hint">
                    {t("desktop.worldBuilder.packOrigin.customSectionHint")}
                  </p>
                  <div className="wb-chip-grid">
                    {continentalByOrigin.custom.map(renderPackChip)}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {layer === "nations" ? (
            <div className="wb-stack">
              <div className="wb-toolbar-row">
                <input
                  type="search"
                  className="wb-search"
                  value={nationQuery}
                  disabled={busy}
                  placeholder={t("desktop.worldBuilder.layer.nations.search")}
                  onChange={(e) => setNationQuery(e.target.value)}
                />
                <div className="wb-toolbar-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-compact"
                    disabled={busy}
                    onClick={selectAllCountries}
                  >
                    {t("desktop.worldBuilder.layer.nations.selectAll")}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-compact"
                    disabled={busy}
                    onClick={clearAllCountries}
                  >
                    {t("desktop.worldBuilder.layer.nations.clearAll")}
                  </button>
                </div>
              </div>
              <p className="muted wb-inline-meta">
                {t("desktop.worldBuilder.layer.nations.selectedCount", {
                  count: selectedCountries.length,
                  total: countryEntries.length,
                })}
              </p>
              {continentSections.length === 0 ? (
                <p className="muted">{t("desktop.worldBuilder.layer.empty")}</p>
              ) : (
                continentSections.map((section) => {
                  const selectedInSection = section.countries.filter((c) =>
                    selectedPaths.has(c.path),
                  ).length;
                  const allSelected = selectedInSection === section.countries.length;
                  const title =
                    section.key === OTHER_CONTINENT
                      ? t("desktop.worldBuilder.layer.nations.otherContinent")
                      : section.name;
                  return (
                    <div key={section.key} className="wb-continent-block">
                      <div className="wb-continent-header">
                        <div className="wb-continent-title">
                          <h4>{title}</h4>
                          <span className="muted">
                            {t("desktop.worldBuilder.layer.nations.continentCount", {
                              selected: selectedInSection,
                              total: section.countries.length,
                            })}
                          </span>
                        </div>
                        <div className="wb-toolbar-actions">
                          <button
                            type="button"
                            className="btn btn-secondary btn-compact"
                            disabled={busy || allSelected}
                            onClick={() => setContinentCountries(section.countries, true)}
                          >
                            {t("desktop.worldBuilder.layer.nations.includeContinent")}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-compact"
                            disabled={busy || selectedInSection === 0}
                            onClick={() => setContinentCountries(section.countries, false)}
                          >
                            {t("desktop.worldBuilder.layer.nations.excludeContinent")}
                          </button>
                        </div>
                      </div>
                      <div className="wb-nation-grid">
                        {section.countries.map((entry) =>
                          renderNationCard(entry, () => toggleCountry(entry)),
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : null}

          {layer === "regional" ? (
            <div className="wb-stack">
              <div className="wb-toolbar-row">
                <input
                  type="search"
                  className="wb-search"
                  value={regionQuery}
                  disabled={busy}
                  placeholder={t("desktop.worldBuilder.layer.regional.search")}
                  onChange={(e) => setRegionQuery(e.target.value)}
                />
                <label className="wb-filter-label">
                  <span className="muted">
                    {t("desktop.worldBuilder.layer.regional.filterCountry")}
                  </span>
                  <select
                    disabled={busy || selectedCountries.length === 0}
                    value={regionCountryFilter}
                    onChange={(e) =>
                      setRegionCountryFilter(e.target.value === "all" ? "all" : e.target.value)
                    }
                  >
                    <option value="all">
                      {t("desktop.worldBuilder.layer.regional.allCountries")}
                    </option>
                    {selectedCountries.map((c) => (
                      <option key={c.path} value={c.scope?.code ?? ""}>
                        {displayName(c)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {selectedCountries.length === 0 ? (
                <p className="muted">{t("desktop.worldBuilder.layer.regional.needCountries")}</p>
              ) : regionCountrySections.length === 0 ? (
                <p className="muted">{t("desktop.worldBuilder.layer.regional.empty")}</p>
              ) : (
                regionCountrySections.map(({ country, regions }) => {
                  const selectedInSection = regions.filter((r) => selectedPaths.has(r.path)).length;
                  const allSelected = selectedInSection === regions.length;
                  const flagMarkup = flagMarkupForEntry(country);
                  const customCountry = isUserPack(country);
                  return (
                    <div key={country.path} className="wb-continent-block">
                      <div className="wb-continent-header">
                        <div className="wb-continent-title">
                          {flagMarkup ? (
                            <span
                              className="wb-nation-flag"
                              aria-hidden="true"
                              dangerouslySetInnerHTML={{ __html: flagMarkup }}
                            />
                          ) : null}
                          <h4>{displayName(country)}</h4>
                          {customCountry ? (
                            <span className="wb-origin-badge custom">
                              {t("desktop.worldBuilder.packOrigin.customShort")}
                            </span>
                          ) : null}
                          <span className="muted">
                            {t("desktop.worldBuilder.layer.regional.countryCount", {
                              selected: selectedInSection,
                              total: regions.length,
                            })}
                          </span>
                        </div>
                        <div className="wb-toolbar-actions">
                          <button
                            type="button"
                            className="btn btn-secondary btn-compact"
                            disabled={busy || allSelected}
                            onClick={() => setCountryRegions(regions, true)}
                          >
                            {t("desktop.worldBuilder.layer.regional.includeCountry")}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-compact"
                            disabled={busy || selectedInSection === 0}
                            onClick={() => setCountryRegions(regions, false)}
                          >
                            {t("desktop.worldBuilder.layer.regional.excludeCountry")}
                          </button>
                        </div>
                      </div>
                      <div className="wb-nation-grid">
                        {regions.map((entry) => renderNationCard(entry, () => toggleRegion(entry)))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : null}
        </section>

        <aside className="wb-side" aria-label={t("desktop.worldBuilder.summary")}>
          <div className="wb-side-card">
            <h4>{t("desktop.worldBuilder.summary")}</h4>
            <ul className="wb-summary-list">
              <li>
                {t("desktop.worldBuilder.layer.summary.international", {
                  count: [...worldEntries, ...continentalEntries].filter((e) =>
                    selectedPaths.has(e.path),
                  ).length,
                })}
              </li>
              <li>
                {t("desktop.worldBuilder.layer.summary.nations", {
                  count: selectedCountries.length,
                })}
              </li>
              <li>
                {t("desktop.worldBuilder.layer.summary.regions", {
                  count: regionEntries.filter((e) => selectedPaths.has(e.path)).length,
                })}
              </li>
              <li className="muted">
                {t("desktop.worldBuilder.selectedCount", { count: selectedPaths.size })}
              </li>
              {selectedCustomCount > 0 ? (
                <li className="wb-summary-custom">
                  {t("desktop.worldBuilder.packOrigin.selectedCustom", {
                    count: selectedCustomCount,
                  })}
                </li>
              ) : null}
            </ul>
          </div>

          {!validation.hasPlayableSelection ? (
            <div className="wb-side-card">
              <p className="muted">{t("desktop.worldBuilder.noSelection")}</p>
            </div>
          ) : null}

          {validation.duplicateScopeConflicts.map((conflict) => (
            <p key={conflict.scopeKey} className="world-builder-alert error">
              {t("desktop.worldBuilder.scopeConflict", {
                scope: conflict.scopeKey,
                packs: conflict.packNames.join(", "),
              })}
            </p>
          ))}
          {validation.cyclePackNames.length > 0 ? (
            <p className="world-builder-alert error">
              {t("desktop.worldBuilder.cycleError", {
                packs: validation.cyclePackNames.join(", "),
              })}
            </p>
          ) : null}
          {validation.uncoveredMissingScopes.length > 0 ? (
            <p className={`world-builder-alert ${autoGenerateMissing ? "info" : "warning"}`}>
              {autoGenerateMissing
                ? t("desktop.worldBuilder.autoGenNotice", {
                    count: validation.uncoveredMissingScopes.length,
                  })
                : t("desktop.worldBuilder.missingUncovered", {
                    scopes: validation.uncoveredMissingScopes.map((m) => m.targetScope).join(", "),
                  })}
            </p>
          ) : null}
          {resolveErrors.map((err, idx) => (
            <p key={idx} className="world-builder-alert error">
              [{err.code}] {err.message}
            </p>
          ))}

          {busy ? (
            <div className="wb-side-card world-builder-progress">
              <span className="btn-spinner" aria-hidden="true" />
              <span>
                {resolveProgress?.phase === "materializing_builtin"
                  ? t("desktop.worldBuilder.materializingBuiltin", {
                      pack: resolveProgress.packId ?? resolveProgress.scopeCode ?? "",
                      current: resolveProgress.current,
                      total: resolveProgress.total,
                    })
                  : resolveProgress
                    ? t("desktop.worldBuilder.generatingScope", {
                        scope: resolveProgress.scopeCode ?? "",
                        current: resolveProgress.current,
                        total: resolveProgress.total,
                      })
                    : t("desktop.worldBuilder.resolving")}
              </span>
            </div>
          ) : null}

          <details
            className="wb-advanced"
            open={advancedOpen}
            onToggle={(e) => setAdvancedOpen((e.target as HTMLDetailsElement).open)}
          >
            <summary>{t("desktop.worldBuilder.advanced")}</summary>
            <div className="wb-advanced-body">
              <label className="world-builder-toggle">
                <input
                  type="checkbox"
                  checked={autoGenerateMissing}
                  disabled={busy}
                  onChange={(e) => onAutoGenerateChange(e.target.checked)}
                />
                <span>{t("desktop.worldBuilder.autoGenerateMissing")}</span>
              </label>
              <p className="muted world-builder-hint">
                {t("desktop.worldBuilder.autoGenerateHint")}
              </p>
              <div className="world-builder-seed-row">
                <label htmlFor="wb-seed">{t("desktop.seed")}</label>
                <div className="world-builder-seed-controls">
                  <input
                    id="wb-seed"
                    type="number"
                    disabled={busy}
                    value={seed}
                    onChange={(e) => onSeedChange(Number(e.target.value) || 0)}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-compact"
                    disabled={busy}
                    onClick={onRandomizeSeed}
                  >
                    {t("desktop.worldBuilder.newSeed")}
                  </button>
                </div>
              </div>
              <div className="wb-advanced-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-compact"
                  disabled={busy}
                  onClick={onPickPackFolder}
                >
                  {t("desktop.worldBuilder.addFolder")}
                </button>
                {userDataRoot ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-secondary btn-compact"
                      disabled={busy}
                      onClick={onOpenDataPacksFolder}
                    >
                      {t("desktop.openUserDataFolder")}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-compact"
                      disabled={busy}
                      onClick={onRefreshPacks}
                    >
                      {t("desktop.refreshPacks")}
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  className="btn btn-secondary btn-compact"
                  disabled={busy}
                  onClick={onValidatePack}
                >
                  {t("desktop.validateDataPack")}
                </button>
              </div>
              {userDataRoot ? (
                <p className="world-builder-path">
                  <code>{userDataRoot}</code>
                </p>
              ) : null}
            </div>
          </details>
        </aside>
      </div>

      <footer className="wb-footer">
        <button className="btn btn-secondary" type="button" disabled={busy} onClick={goPrevLayer}>
          {layerIndex === 0 ? t("desktop.back") : t("desktop.worldBuilder.prevLayer")}
        </button>
        <button
          className="btn"
          type="button"
          disabled={
            busy ||
            (layer === "regional" && (!validation.canProceed || !validation.hasPlayableSelection))
          }
          onClick={goNextLayer}
        >
          {busy ? (
            <>
              <span className="btn-spinner" aria-hidden="true" />
              {t("desktop.worldBuilder.resolving")}
            </>
          ) : layer === "regional" ? (
            t("desktop.worldBuilder.buildAndContinue")
          ) : (
            t("desktop.worldBuilder.nextLayer")
          )}
        </button>
      </footer>

      {licenseModalOpen ? (
        <div
          className="cs-modal-backdrop"
          role="presentation"
          onClick={() => setLicenseModalOpen(false)}
        >
          <div
            className="cs-modal cs-modal--sm confirm-exit-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="wb-license-title"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="cs-modal-head">
              <h3 id="wb-license-title">{t("desktop.worldBuilder.licenseModalTitle")}</h3>
            </header>
            <div className="cs-modal-body">
              <p className="muted">
                {t("desktop.worldBuilder.licenseNotice", {
                  packs: validation.restrictiveLicenses.map((l) => l.packName).join(", "),
                })}
              </p>
            </div>
            <footer className="cs-modal-foot">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setLicenseModalOpen(false)}
              >
                {t("desktop.cancel")}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setAcknowledgedKey(restrictiveKey);
                  setLicenseModalOpen(false);
                  onContinue();
                }}
              >
                {t("desktop.worldBuilder.licenseConfirm")}
              </button>
            </footer>
          </div>
        </div>
      ) : null}
    </div>
  );
}
