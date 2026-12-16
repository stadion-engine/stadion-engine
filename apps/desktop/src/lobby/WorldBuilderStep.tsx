// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useState } from "react";
import type { ValidationIssue } from "@stadion-engine/data";
import type { ResolveProgressEvent } from "@stadion-engine/pack-resolver";
import { useLocale } from "../i18n/LocaleProvider";
import type { UserDataPackEntry } from "../userData/listDataPacks";
import {
  buildWorldPackTree,
  evaluateWorldSelection,
  type WorldBuilderTreeNode,
} from "./worldBuilderModel";

export interface WorldBuilderStepProps {
  entries: readonly UserDataPackEntry[];
  selectedPaths: ReadonlySet<string>;
  autoGenerateMissing: boolean;
  seed: number;
  userDataRoot: string | null;
  busy: boolean;
  resolveProgress: ResolveProgressEvent | null;
  resolveErrors: readonly ValidationIssue[];
  onTogglePack: (path: string) => void;
  onPlayStandaloneOnly: (path: string) => void;
  onAutoGenerateChange: (enabled: boolean) => void;
  onSeedChange: (seed: number) => void;
  onRandomizeSeed: () => void;
  onRefreshPacks: () => void;
  onOpenDataPacksFolder: () => void;
  onPickPackFolder: () => void;
  onValidatePack: () => void;
  onPlayFictional: () => void;
  onBack: () => void;
  onContinue: () => void;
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
  onPlayStandaloneOnly,
  onAutoGenerateChange,
  onSeedChange,
  onRandomizeSeed,
  onRefreshPacks,
  onOpenDataPacksFolder,
  onPickPackFolder,
  onValidatePack,
  onPlayFictional,
  onBack,
  onContinue,
}: WorldBuilderStepProps) {
  const { t } = useLocale();
  const [licenseModalAction, setLicenseModalAction] = useState<
    { kind: "continue" } | { kind: "standalone"; path: string } | null
  >(null);
  const [acknowledgedKey, setAcknowledgedKey] = useState<string>("");

  const tree = useMemo(() => buildWorldPackTree(entries), [entries]);

  const [debouncedKey, setDebouncedKey] = useState<string>(() =>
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

  const completenessByPath = useMemo(
    () => new Map(validation.completeness.map((c) => [c.packPath, c])),
    [validation.completeness],
  );

  const restrictiveKey = useMemo(
    () =>
      validation.restrictiveLicenses
        .map((item) => `${item.packName}:${item.license}`)
        .sort()
        .join("|"),
    [validation.restrictiveLicenses],
  );

  const triggerContinue = () => {
    if (restrictiveKey && restrictiveKey !== acknowledgedKey) {
      setLicenseModalAction({ kind: "continue" });
      return;
    }
    onContinue();
  };

  const triggerStandalone = (entry: UserDataPackEntry) => {
    const single = evaluateWorldSelection(entries, new Set([entry.path]), autoGenerateMissing);
    if (single.restrictiveLicenses.length > 0 && restrictiveKey !== acknowledgedKey) {
      setLicenseModalAction({ kind: "standalone", path: entry.path });
      return;
    }
    onPlayStandaloneOnly(entry.path);
  };

  const renderTreeNode = (node: WorldBuilderTreeNode) => {
    const { entry, children, depth } = node;
    const checked = selectedPaths.has(entry.path);
    const comp = completenessByPath.get(entry.path);

    return (
      <li key={entry.path} className="world-builder-tree-branch">
        <div
          className={`world-builder-node${checked ? " selected" : ""}`}
          style={{ paddingLeft: `${0.75 + depth * 1.15}rem` }}
        >
          <label className="world-builder-check">
            <input
              type="checkbox"
              checked={checked}
              disabled={busy}
              onChange={() => onTogglePack(entry.path)}
            />
            <span className="world-builder-type-badge">{entry.type}</span>
            <span className="world-builder-node-text">
              <strong>{entry.shortName ?? entry.name}</strong>
              <span className="muted world-builder-node-meta">
                {entry.scope?.code ?? entry.id}
                {entry.license ? ` · ${entry.license}` : ""}
              </span>
            </span>
          </label>

          <div className="world-builder-node-actions">
            {comp ? (
              <span
                className={`world-builder-completeness${
                  comp.loadedTargets === comp.totalTargets ? " complete" : ""
                }`}
                title={t("desktop.worldBuilder.linksSummary", {
                  loaded: comp.loadedTargets,
                  total: comp.totalTargets,
                })}
              >
                {comp.loadedTargets}/{comp.totalTargets}
              </span>
            ) : entry.links.length > 0 ? (
              <span className="world-builder-links-hint">
                {t("desktop.worldBuilder.linkCount", { count: entry.links.length })}
              </span>
            ) : null}

            {entry.standalone ? (
              <button
                type="button"
                className="btn btn-secondary btn-compact"
                disabled={busy}
                onClick={() => triggerStandalone(entry)}
              >
                {t("desktop.worldBuilder.playThisOnly")}
              </button>
            ) : null}
          </div>
        </div>

        {children.length > 0 ? (
          <ul className="world-builder-tree-children">{children.map(renderTreeNode)}</ul>
        ) : null}
      </li>
    );
  };

  return (
    <div className="lobby-wizard world-builder" aria-label={t("desktop.worldBuilder.title")}>
      <header className="lobby-wizard-header">
        <div className="lobby-wizard-header-left">
          <button
            className="btn btn-secondary btn-compact"
            type="button"
            disabled={busy}
            onClick={onBack}
          >
            {t("desktop.back")}
          </button>
          <div>
            <h2 className="lobby-step-title">{t("desktop.worldBuilder.title")}</h2>
            <p className="muted lobby-wizard-subtitle">{t("desktop.worldBuilder.subtitle")}</p>
          </div>
        </div>

        <nav className="lobby-wizard-steps" aria-label={t("desktop.worldBuilder.title")}>
          <span className="lobby-wizard-step active">
            <span className="lobby-wizard-step-num">1</span>
            {t("desktop.wizard.stepWorld")}
          </span>
          <span className="lobby-wizard-step">
            <span className="lobby-wizard-step-num">2</span>
            {t("desktop.wizard.stepClub")}
          </span>
        </nav>
      </header>

      <div className="world-builder-toolbar">
        <button
          type="button"
          className="btn btn-secondary btn-compact"
          disabled={busy}
          onClick={onPlayFictional}
        >
          {t("desktop.worldBuilder.fictionalShortcut")}
        </button>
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
          <span className="muted">{t("desktop.userDataPath")}:</span>
          <code>{userDataRoot}</code>
        </p>
      ) : null}

      <div className="world-builder-grid">
        <section className="world-builder-catalog" aria-label={t("desktop.worldBuilder.modules")}>
          {tree.atlas.length > 0 ? (
            <div className="world-builder-section">
              <h3 className="world-builder-section-title">
                {t("desktop.worldBuilder.atlasLayer")}
              </h3>
              <ul className="world-builder-tree">
                {tree.atlas.map((entry) => {
                  const checked = selectedPaths.has(entry.path);
                  return (
                    <li key={entry.path} className="world-builder-tree-branch">
                      <div className={`world-builder-node${checked ? " selected" : ""}`}>
                        <label className="world-builder-check">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={busy}
                            onChange={() => onTogglePack(entry.path)}
                          />
                          <span className="world-builder-type-badge">atlas</span>
                          <span className="world-builder-node-text">
                            <strong>{entry.shortName ?? entry.name}</strong>
                            <span className="muted world-builder-node-meta">
                              {entry.scope?.code ?? entry.id}
                              {entry.license ? ` · ${entry.license}` : ""}
                            </span>
                          </span>
                        </label>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          <div className="world-builder-section">
            <h3 className="world-builder-section-title">{t("desktop.worldBuilder.modules")}</h3>
            {tree.playableRoots.length === 0 ? (
              <p className="muted world-builder-empty">{t("desktop.worldBuilder.noModules")}</p>
            ) : (
              <ul className="world-builder-tree">{tree.playableRoots.map(renderTreeNode)}</ul>
            )}
          </div>

          {tree.incompatible.length > 0 ? (
            <div className="world-builder-section">
              <h3 className="world-builder-section-title">
                {t("desktop.worldBuilder.incompatibleHeading")}
              </h3>
              <ul className="world-builder-tree">
                {tree.incompatible.map((entry) => (
                  <li key={entry.path} className="world-builder-tree-branch">
                    <div className="world-builder-node incompatible">
                      <div className="world-builder-check">
                        <span className="world-builder-badge-error">
                          {t("desktop.worldBuilder.incompatibleBadge")}
                        </span>
                        <span className="world-builder-node-text">
                          <strong>{entry.name}</strong>
                          <span className="muted world-builder-node-meta">
                            {entry.manifestError ?? t("desktop.worldBuilder.missingTypeHint")}
                          </span>
                        </span>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>

        <aside className="world-builder-sidebar" aria-label={t("desktop.worldBuilder.summary")}>
          <div className="world-builder-card">
            <label className="world-builder-toggle">
              <input
                type="checkbox"
                checked={autoGenerateMissing}
                disabled={busy}
                onChange={(e) => onAutoGenerateChange(e.target.checked)}
              />
              <span>{t("desktop.worldBuilder.autoGenerateMissing")}</span>
            </label>
            <p className="muted world-builder-hint">{t("desktop.worldBuilder.autoGenerateHint")}</p>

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
          </div>

          <div className="world-builder-card">
            <h3 className="world-builder-section-title">{t("desktop.worldBuilder.summary")}</h3>

            {!validation.hasPlayableSelection ? (
              <p className="muted">{t("desktop.worldBuilder.noSelectionFictional")}</p>
            ) : (
              <div className="world-builder-status-list">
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
                          scopes: validation.uncoveredMissingScopes
                            .map((m) => m.targetScope)
                            .join(", "),
                        })}
                  </p>
                ) : null}

                {validation.completeness.map((item) => (
                  <div key={item.packPath} className="world-builder-completeness-row">
                    <span>{item.packName}</span>
                    <span className="muted">
                      {t("desktop.worldBuilder.linksSummary", {
                        loaded: item.loadedTargets,
                        total: item.totalTargets,
                      })}
                    </span>
                  </div>
                ))}

                {validation.restrictiveLicenses.length > 0 ? (
                  <p className="world-builder-alert warning">
                    {t("desktop.worldBuilder.licenseNotice", {
                      packs: validation.restrictiveLicenses.map((l) => l.packName).join(", "),
                    })}
                  </p>
                ) : null}
              </div>
            )}
          </div>

          {resolveErrors.length > 0 ? (
            <div className="world-builder-card">
              {resolveErrors.map((err, idx) => (
                <p key={idx} className="world-builder-alert error">
                  [{err.code}] {err.message}
                </p>
              ))}
            </div>
          ) : null}

          {busy ? (
            <div className="world-builder-card world-builder-progress">
              <span className="btn-spinner" aria-hidden="true" />
              <span>
                {resolveProgress
                  ? t("desktop.worldBuilder.generatingScope", {
                      scope: resolveProgress.scopeCode,
                      current: resolveProgress.current,
                      total: resolveProgress.total,
                    })
                  : t("desktop.worldBuilder.resolving")}
              </span>
            </div>
          ) : null}
        </aside>
      </div>

      <footer className="lobby-wizard-footer">
        <div className="lobby-wizard-selection muted">
          {t("desktop.worldBuilder.selectedCount", { count: selectedPaths.size })}
        </div>

        <button
          className="btn"
          type="button"
          disabled={busy || !validation.canProceed}
          onClick={triggerContinue}
        >
          {busy ? (
            <>
              <span className="btn-spinner" aria-hidden="true" />
              {t("desktop.worldBuilder.resolving")}
            </>
          ) : validation.hasPlayableSelection ? (
            t("desktop.worldBuilder.buildAndContinue")
          ) : (
            t("desktop.worldBuilder.continueFictional")
          )}
        </button>
      </footer>

      {licenseModalAction ? (
        <div
          className="cs-modal-backdrop"
          role="presentation"
          onClick={() => setLicenseModalAction(null)}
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
                onClick={() => setLicenseModalAction(null)}
              >
                {t("desktop.cancel")}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  const action = licenseModalAction;
                  setAcknowledgedKey(restrictiveKey);
                  setLicenseModalAction(null);
                  if (action.kind === "standalone") {
                    onPlayStandaloneOnly(action.path);
                  } else {
                    onContinue();
                  }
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
