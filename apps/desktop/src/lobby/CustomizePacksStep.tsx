// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState } from "react";
import {
  ATLAS_COUNTRIES,
  isBuiltinDefaultWorldPath,
  regionFlagSpec,
  renderFlagSvg,
} from "@stadion-engine/default-world";
import { LanguageSelect, useLocale } from "../i18n/LocaleProvider";
import type { UserDataPackEntry } from "../userData/listDataPacks";

const ATLAS_BY_CODE = new Map(ATLAS_COUNTRIES.map((c) => [c.code, c]));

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

function displayName(entry: UserDataPackEntry): string {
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

export interface CustomizePacksStepProps {
  entries: readonly UserDataPackEntry[];
  userDataRoot: string | null;
  busy: boolean;
  exportBusy: boolean;
  exportFeedback: { kind: "ok" | "error"; message: string } | null;
  onBack: () => void;
  onRefreshPacks: () => void;
  onOpenDataPacksFolder: () => void;
  onValidatePicker: () => void;
  onValidateEntry: (entry: UserDataPackEntry) => void;
  onExportAsTemplate: (entry: UserDataPackEntry) => void;
}

export function CustomizePacksStep({
  entries,
  userDataRoot,
  busy,
  exportBusy,
  exportFeedback,
  onBack,
  onRefreshPacks,
  onOpenDataPacksFolder,
  onValidatePicker,
  onValidateEntry,
  onExportAsTemplate,
}: CustomizePacksStepProps) {
  const { t } = useLocale();
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const locked = busy || exportBusy;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((entry) => {
      const hay =
        `${entry.name} ${entry.shortName ?? ""} ${entry.id} ${entry.type ?? ""} ${entry.scope?.code ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [entries, query]);

  const { builtin, custom } = useMemo(() => partitionByOrigin(filtered), [filtered]);
  const selected = useMemo(
    () => entries.find((e) => e.path === selectedPath) ?? null,
    [entries, selectedPath],
  );
  const canExportSelected = selected != null && !isUserPack(selected);
  const canValidateSelected = selected != null && isUserPack(selected);

  const renderPackCard = (entry: UserDataPackEntry) => {
    const on = entry.path === selectedPath;
    const customPack = isUserPack(entry);
    const flagMarkup = flagMarkupForEntry(entry);
    const useNationCard = entry.type === "country" || entry.type === "region";

    if (useNationCard) {
      return (
        <button
          key={entry.path}
          type="button"
          className={`wb-nation-card${on ? " selected" : ""}${customPack ? " wb-nation-custom" : ""}`}
          disabled={locked}
          aria-pressed={on}
          title={entry.name}
          onClick={() => setSelectedPath(entry.path)}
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
            {customPack ? (
              <span className="wb-origin-badge custom">
                {t("desktop.worldBuilder.packOrigin.customShort")}
              </span>
            ) : null}
          </span>
          <strong>{displayName(entry)}</strong>
          <span className="muted">
            {entry.type ?? "—"}
            {entry.scope?.code ? ` · ${entry.scope.code}` : ""}
          </span>
        </button>
      );
    }

    return (
      <button
        key={entry.path}
        type="button"
        className={`wb-choice-card compact${customPack ? " wb-choice-custom" : ""}${on ? " selected" : ""}`}
        disabled={locked}
        aria-pressed={on}
        title={entry.name}
        onClick={() => setSelectedPath(entry.path)}
      >
        <span className="wb-choice-eyebrow">
          {customPack
            ? t("desktop.worldBuilder.packOrigin.customShort")
            : t("desktop.worldBuilder.packOrigin.builtinShort")}
        </span>
        <strong>{displayName(entry)}</strong>
        <span className="muted">{entry.type ?? entry.name}</span>
        {entry.license ? <span className="wb-choice-license muted">{entry.license}</span> : null}
      </button>
    );
  };

  return (
    <div
      className="lobby-wizard world-builder world-builder-fullscreen customize-packs"
      aria-label={t("desktop.customize")}
    >
      <header className="wb-topbar">
        <div className="wb-topbar-left">
          <button
            className="btn btn-secondary btn-compact"
            type="button"
            disabled={locked}
            onClick={onBack}
          >
            {t("desktop.back")}
          </button>
          <div className="wb-topbar-copy">
            <h2 className="lobby-step-title">{t("desktop.customize")}</h2>
            <p className="muted lobby-wizard-subtitle">{t("desktop.customizeHint")}</p>
          </div>
        </div>

        <nav className="wb-stepper" aria-label={t("desktop.customize")}>
          <span className="wb-step active">
            <span className="wb-step-num">1</span>
            <span className="wb-step-label">{t("desktop.customize")}</span>
          </span>
          <div className="wb-topbar-locale">
            <LanguageSelect id="customize-language" />
          </div>
        </nav>
      </header>

      <div className="wb-body">
        <section className="wb-main" aria-labelledby="customize-layer-title">
          <header className="wb-layer-header">
            <h3 id="customize-layer-title">{t("desktop.customize")}</h3>
            <p className="muted">{t("desktop.customizeHint")}</p>
          </header>

          <div className="wb-toolbar-row">
            <label className="wb-search">
              <span className="visually-hidden">{t("desktop.customizeSearch")}</span>
              <input
                type="search"
                disabled={locked}
                value={query}
                placeholder={t("desktop.customizeSearch")}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <div className="wb-toolbar-actions">
              <button
                type="button"
                className="btn btn-secondary btn-compact"
                disabled={locked}
                onClick={onOpenDataPacksFolder}
              >
                {t("desktop.openUserDataFolder")}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-compact"
                disabled={locked}
                onClick={onRefreshPacks}
              >
                {t("desktop.refreshPacks")}
              </button>
            </div>
          </div>

          {entries.length === 0 ? (
            <p className="muted">{t("desktop.customizeNoPacks")}</p>
          ) : filtered.length === 0 ? (
            <p className="muted">{t("desktop.customizeNoResults")}</p>
          ) : (
            <div className="wb-stack">
              {builtin.length > 0 ? (
                <section className="wb-section-block">
                  <h4>{t("desktop.worldBuilder.packOrigin.builtinShort")}</h4>
                  <p className="muted wb-section-hint wb-origin-legend">
                    <span className="wb-origin-badge builtin">
                      {t("desktop.worldBuilder.packOrigin.builtinShort")}
                    </span>
                    <span>{builtin.length}</span>
                  </p>
                  <div className="wb-choice-grid">{builtin.map(renderPackCard)}</div>
                </section>
              ) : null}

              {custom.length > 0 ? (
                <section className="wb-section-block wb-section-custom">
                  <h4>{t("desktop.worldBuilder.packOrigin.customShort")}</h4>
                  <p className="muted wb-section-hint">
                    {t("desktop.worldBuilder.packOrigin.customHint")}
                  </p>
                  <div className="wb-choice-grid">{custom.map(renderPackCard)}</div>
                </section>
              ) : null}
            </div>
          )}
        </section>

        <aside className="wb-side" aria-label={t("desktop.worldBuilder.summary")}>
          <div className="wb-side-card">
            <h4>{t("desktop.worldBuilder.summary")}</h4>
            <ul className="wb-summary-list">
              <li>
                {t("desktop.customizeBuiltinCount", {
                  count: partitionByOrigin(entries).builtin.length,
                })}
              </li>
              <li className="wb-summary-custom">
                {t("desktop.customizeCustomCount", {
                  count: partitionByOrigin(entries).custom.length,
                })}
              </li>
            </ul>
          </div>

          {selected ? (
            <div className="wb-side-card">
              <h4>{t("desktop.customizeSelected")}</h4>
              <ul className="wb-summary-list">
                <li>{displayName(selected)}</li>
                <li className="muted">{selected.type ?? "—"}</li>
                {selected.version ? <li className="muted">v{selected.version}</li> : null}
                {selected.license ? <li className="muted">{selected.license}</li> : null}
              </ul>
            </div>
          ) : (
            <div className="wb-side-card">
              <p className="muted">{t("desktop.customizeSelectPack")}</p>
            </div>
          )}

          <div className="wb-advanced-actions">
            {canExportSelected ? (
              <button
                type="button"
                className="btn"
                disabled={locked}
                onClick={() => {
                  if (selected) onExportAsTemplate(selected);
                }}
              >
                {exportBusy ? t("desktop.exportingTemplate") : t("desktop.exportAsTemplate")}
              </button>
            ) : null}
            {canValidateSelected ? (
              <button
                type="button"
                className="btn btn-secondary btn-compact"
                disabled={locked}
                onClick={() => {
                  if (selected) onValidateEntry(selected);
                }}
              >
                {t("desktop.validateDataPack")}
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-secondary btn-compact"
              disabled={locked}
              onClick={onValidatePicker}
            >
              {t("desktop.customizeValidateFolder")}
            </button>
          </div>

          {exportFeedback ? (
            <p className={`world-builder-alert ${exportFeedback.kind === "ok" ? "info" : "error"}`}>
              {exportFeedback.message}
            </p>
          ) : null}

          {userDataRoot ? (
            <p className="world-builder-path">
              <code>{userDataRoot}</code>
            </p>
          ) : null}
        </aside>
      </div>

      <footer className="wb-footer">
        <button className="btn btn-secondary" type="button" disabled={locked} onClick={onBack}>
          {t("desktop.back")}
        </button>
        {canExportSelected ? (
          <button
            className="btn"
            type="button"
            disabled={locked}
            onClick={() => {
              if (selected) onExportAsTemplate(selected);
            }}
          >
            {exportBusy ? (
              <>
                <span className="btn-spinner" aria-hidden="true" />
                {t("desktop.exportingTemplate")}
              </>
            ) : (
              t("desktop.exportAsTemplate")
            )}
          </button>
        ) : (
          <span />
        )}
      </footer>
    </div>
  );
}
