// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState } from "react";
import { useLocale } from "../i18n/LocaleProvider";
import type { UserDataPackEntry } from "../userData/listDataPacks";
import { LobbyWizardShell } from "./LobbyWizardShell";
import { PackEntryCard } from "./PackEntryCards";
import { PackOriginBadge } from "./PackOriginBadge";
import {
  filterPackEntries,
  isUserPackEntry,
  packEntryDisplayName,
  partitionPackEntriesByOrigin,
} from "./packEntryUtils";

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

  const filtered = useMemo(() => filterPackEntries(entries, query), [entries, query]);
  const { builtin, custom } = useMemo(() => partitionPackEntriesByOrigin(filtered), [filtered]);
  const originCounts = useMemo(() => partitionPackEntriesByOrigin(entries), [entries]);
  const selected = useMemo(
    () => entries.find((e) => e.path === selectedPath) ?? null,
    [entries, selectedPath],
  );
  const canExportSelected = selected != null && !isUserPackEntry(selected);
  const canValidateSelected = selected != null && isUserPackEntry(selected);

  return (
    <LobbyWizardShell
      ariaLabel={t("desktop.customize")}
      className="world-builder world-builder-fullscreen customize-packs"
      title={t("desktop.customize")}
      subtitle={t("desktop.customizeHint")}
      languageSelectId="customize-language"
      busy={locked}
      onBack={onBack}
      nav={
        <span className="wb-step active">
          <span className="wb-step-num">1</span>
          <span className="wb-step-label">{t("desktop.customize")}</span>
        </span>
      }
      footer={
        <>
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
        </>
      }
    >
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
                    <PackOriginBadge custom={false} />
                    <span>{builtin.length}</span>
                  </p>
                  <div className="wb-choice-grid">
                    {builtin.map((entry) => (
                      <PackEntryCard
                        key={entry.path}
                        entry={entry}
                        selected={entry.path === selectedPath}
                        disabled={locked}
                        subtitle={[entry.type ?? "—", entry.scope?.code]
                          .filter(Boolean)
                          .join(" · ")}
                        onClick={() => setSelectedPath(entry.path)}
                      />
                    ))}
                  </div>
                </section>
              ) : null}

              {custom.length > 0 ? (
                <section className="wb-section-block wb-section-custom">
                  <h4>{t("desktop.worldBuilder.packOrigin.customShort")}</h4>
                  <p className="muted wb-section-hint">
                    {t("desktop.worldBuilder.packOrigin.customHint")}
                  </p>
                  <div className="wb-choice-grid">
                    {custom.map((entry) => (
                      <PackEntryCard
                        key={entry.path}
                        entry={entry}
                        selected={entry.path === selectedPath}
                        disabled={locked}
                        subtitle={[entry.type ?? "—", entry.scope?.code]
                          .filter(Boolean)
                          .join(" · ")}
                        onClick={() => setSelectedPath(entry.path)}
                      />
                    ))}
                  </div>
                </section>
              ) : null}
            </div>
          )}
        </section>

        <aside className="wb-side" aria-label={t("desktop.worldBuilder.summary")}>
          <div className="wb-side-card">
            <h4>{t("desktop.worldBuilder.summary")}</h4>
            <ul className="wb-summary-list">
              <li>{t("desktop.customizeBuiltinCount", { count: originCounts.builtin.length })}</li>
              <li className="wb-summary-custom">
                {t("desktop.customizeCustomCount", { count: originCounts.custom.length })}
              </li>
            </ul>
          </div>

          {selected ? (
            <div className="wb-side-card">
              <h4>{t("desktop.customizeSelected")}</h4>
              <ul className="wb-summary-list">
                <li>{packEntryDisplayName(selected)}</li>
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
    </LobbyWizardShell>
  );
}
