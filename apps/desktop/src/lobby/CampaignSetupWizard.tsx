// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState } from "react";
import type { DataPack } from "@stadion-engine/data";
import type { ResolvedPacksResult } from "@stadion-engine/pack-resolver";
import { ClubNameCell } from "../components/ClubNameCell";
import { useLocale } from "../i18n/LocaleProvider";
import type { LobbyCampaignMode } from "../screens/LobbyScreen";
import {
  buildAdaptiveCampaignHierarchy,
  isSingleDivisionLeaf,
  territoryDisplayName,
  type WizardDivisionNode,
  type WizardTerritoryNode,
} from "./campaignHierarchy";
import type { LobbyClubOption } from "./clubOptions";
import { LobbyWizardShell } from "./LobbyWizardShell";
import type { PlayableNationOption } from "./playableNations";

export interface CampaignSetupWizardProps {
  dataPack: DataPack | null;
  resolvedPacks?: ResolvedPacksResult | null;
  clubOptions: readonly LobbyClubOption[];
  campaignMode?: LobbyCampaignMode;
  managedClubId: string | null;
  playableNationOptions?: readonly PlayableNationOption[];
  playableNationSlugs?: readonly string[];
  lockedPlayableNationSlug?: string | null;
  busy: boolean;
  onCampaignModeChange?: (mode: LobbyCampaignMode) => void;
  onManagedClubChange: (clubId: string) => void;
  onPlayableNationsChange?: (slugs: string[]) => void;
  onBack: () => void;
  onConfirmStart: () => void;
}

function TerritoryBadge({ territory }: { territory: WizardTerritoryNode }) {
  if (territory.flag) {
    if (territory.flag.kind === "image") {
      return (
        <span className="miller-flag" aria-hidden="true">
          <img className="miller-flag-img" src={territory.flag.src} alt="" draggable={false} />
        </span>
      );
    }
    return (
      <span
        className="miller-flag"
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: territory.flag.markup }}
      />
    );
  }
  if (territory.code) {
    return (
      <span className="miller-code-badge" aria-hidden="true">
        {territory.code}
      </span>
    );
  }
  return null;
}

function findNodeIn(
  list: readonly WizardTerritoryNode[],
  id: string | undefined,
): WizardTerritoryNode | null {
  if (!id) return null;
  return list.find((n) => n.id === id) ?? null;
}

function collectAllDivisions(roots: readonly WizardTerritoryNode[]): WizardDivisionNode[] {
  const out: WizardDivisionNode[] = [];
  const visit = (node: WizardTerritoryNode) => {
    out.push(...node.divisions);
    for (const child of node.children) visit(child);
  };
  for (const r of roots) visit(r);
  return out;
}

export function CampaignSetupWizard({
  dataPack,
  resolvedPacks = null,
  clubOptions,
  campaignMode = "manager",
  managedClubId,
  playableNationOptions = [],
  playableNationSlugs = [],
  lockedPlayableNationSlug = null,
  busy,
  onCampaignModeChange,
  onManagedClubChange,
  onPlayableNationsChange,
  onBack,
  onConfirmStart,
}: CampaignSetupWizardProps) {
  const { t } = useLocale();
  const [selectedTerritoryPath, setSelectedTerritoryPath] = useState<string[]>([]);
  const [selectedDivisionId, setSelectedDivisionId] = useState<string | null>(null);

  const roots = useMemo(
    () =>
      buildAdaptiveCampaignHierarchy({
        resolvedPacks,
        dataPack,
        clubOptions,
        fallbackTerritoryLabel: t("desktop.wizard.generatedWorld"),
        fallbackDivisionLabel: t("desktop.wizard.firstDivision"),
        otherClubsDivisionLabel: t("desktop.wizard.otherClubs"),
      }),
    [clubOptions, dataPack, resolvedPacks, t],
  );

  // Resolve valid selected territory chain from roots downward
  const activeChain = useMemo(() => {
    const chain: WizardTerritoryNode[] = [];
    let pool = roots;
    for (let depth = 0; depth < 8; depth += 1) {
      if (pool.length === 0) break;
      const picked =
        findNodeIn(pool, selectedTerritoryPath[depth]) ??
        (depth === 0 && pool.length === 1 ? pool[0]! : null);
      if (!picked) break;
      chain.push(picked);
      pool = picked.children;
    }
    return chain;
  }, [roots, selectedTerritoryPath]);

  const activeLeafTerritory = activeChain[activeChain.length - 1] ?? null;

  // Determine active division (within selected territory or auto-selected single division)
  const effectiveDivision = useMemo(() => {
    if (!activeLeafTerritory) return null;
    if (activeLeafTerritory.divisions.length === 0 && activeLeafTerritory.children.length === 0) {
      return null;
    }
    const directHit = activeLeafTerritory.divisions.find((d) => d.id === selectedDivisionId);
    if (directHit) return directHit;
    if (activeLeafTerritory.children.length === 0 && activeLeafTerritory.divisions.length === 1) {
      return activeLeafTerritory.divisions[0]!;
    }
    // Check parent nodes in chain if user clicked a division before keeping child open
    for (let i = activeChain.length - 1; i >= 0; i -= 1) {
      const hit = activeChain[i]!.divisions.find((d) => d.id === selectedDivisionId);
      if (hit) return hit;
    }
    return null;
  }, [activeChain, activeLeafTerritory, selectedDivisionId]);

  const allDivisions = useMemo(() => collectAllDivisions(roots), [roots]);
  const clubs = effectiveDivision?.clubs ?? [];
  const selectedClub =
    clubs.find((c) => c.id === managedClubId) ??
    (campaignMode === "manager" ? null : (allDivisions[0]?.clubs[0] ?? null));

  const handleSelectTerritoryAt = (depth: number, territoryId: string) => {
    const nextPath = [...selectedTerritoryPath.slice(0, depth), territoryId];
    setSelectedTerritoryPath(nextPath);
    setSelectedDivisionId(null);
  };

  const handleSelectDivision = (depth: number, divisionId: string) => {
    // Trim deeper territory selections so breadcrumb & column focus match this division's parent
    setSelectedTerritoryPath((prev) => prev.slice(0, depth + 1));
    setSelectedDivisionId(divisionId);
  };

  const subtitlePack = resolvedPacks?.mergedPack ?? dataPack;
  const sourcePackCount = resolvedPacks?.sourcePackCount ?? (subtitlePack ? 1 : 0);
  const packSubtitle = (() => {
    if (!subtitlePack) return t("desktop.newCampaignHint");
    const teams = subtitlePack.teams.length;
    const license = subtitlePack.manifest.license;
    if (sourcePackCount > 1) {
      return t("desktop.packReadyModules", {
        modules: sourcePackCount,
        teams,
        license,
      });
    }
    return t("desktop.packReady", {
      name: subtitlePack.manifest.shortName ?? subtitlePack.manifest.name,
      teams,
      license,
    });
  })();

  return (
    <LobbyWizardShell
      ariaLabel={t("desktop.wizard.title")}
      className="lobby-wizard-club-fullscreen"
      title={t("desktop.wizard.title")}
      subtitle={packSubtitle}
      languageSelectId="wizard-club-language"
      busy={busy}
      onBack={onBack}
      nav={
        <>
          <span className="wb-step done">
            <span className="wb-step-num">1–4</span>
            <span className="wb-step-label">{t("desktop.wizard.stepWorld")}</span>
          </span>
          <span className="wb-step active">
            <span className="wb-step-num">5</span>
            <span className="wb-step-label">{t("desktop.wizard.stepClub")}</span>
          </span>
        </>
      }
    >
      <div
        className="miller-browser miller-browser--adaptive"
        role="group"
        aria-label={t("desktop.pickClub")}
      >
        {/* Root Territory / World / Country Column */}
        <section className="miller-col" aria-label={t("desktop.wizard.territories")}>
          <header className="miller-col-header">
            <span>{t("desktop.wizard.territories")}</span>
            <span className="miller-col-count">{roots.length}</span>
          </header>
          <ul className="miller-list">
            {roots.map((node) => {
              const active = activeChain[0]?.id === node.id;
              const displayLabel = territoryDisplayName(node);
              const tooltip = node.fullName ?? node.name;
              return (
                <li key={node.id}>
                  <button
                    type="button"
                    disabled={busy}
                    title={tooltip}
                    className={`miller-item${active ? " active" : ""}`}
                    onClick={() => handleSelectTerritoryAt(0, node.id)}
                  >
                    <TerritoryBadge territory={node} />
                    <span className="miller-item-label">{displayLabel}</span>
                    <span className="miller-item-meta">
                      {node.divisions.length + node.children.length}
                    </span>
                    <span className="miller-chevron" aria-hidden="true">
                      ›
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Adaptive intermediate columns per selected territory */}
        {activeChain.map((parentNode, depth) => {
          // Leaf with one league: skip redundant "Norte → Norte" column; clubs open next.
          if (isSingleDivisionLeaf(parentNode)) return null;

          const nextChildId = activeChain[depth + 1]?.id;
          const uniquePyramids = new Set(
            parentNode.divisions.map((d) => d.pyramidId).filter(Boolean),
          );
          const showPyramidHeaders = uniquePyramids.size > 1;
          let lastPyramidId: string | undefined;

          return (
            <section
              key={`${parentNode.id}:${depth}`}
              className="miller-col"
              aria-label={territoryDisplayName(parentNode)}
            >
              <header className="miller-col-header">
                <span>{territoryDisplayName(parentNode)}</span>
                <span className="miller-col-count">
                  {parentNode.children.length + parentNode.divisions.length}
                </span>
              </header>
              <ul className="miller-list">
                {parentNode.divisions.map((division) => {
                  const showHeader =
                    showPyramidHeaders &&
                    division.pyramidId !== undefined &&
                    division.pyramidId !== lastPyramidId;
                  if (division.pyramidId) lastPyramidId = division.pyramidId;
                  const active = effectiveDivision?.id === division.id;

                  return (
                    <li key={division.id}>
                      {showHeader && division.pyramidLabel ? (
                        <div className="miller-group-header">{division.pyramidLabel}</div>
                      ) : null}
                      <button
                        type="button"
                        disabled={busy}
                        title={division.name}
                        className={`miller-item${active ? " active" : ""}`}
                        onClick={() => handleSelectDivision(depth, division.id)}
                      >
                        {division.isCup ? (
                          <span className="miller-tier-badge">C</span>
                        ) : division.tier !== undefined ? (
                          <span className="miller-tier-badge">D{division.tier}</span>
                        ) : division.code ? (
                          <span className="miller-code-badge">{division.code}</span>
                        ) : null}
                        <span className="miller-item-label">
                          {division.shortName ?? division.name}
                        </span>
                        <span className="miller-item-meta">{division.clubs.length}</span>
                        <span className="miller-chevron" aria-hidden="true">
                          ›
                        </span>
                      </button>
                    </li>
                  );
                })}

                {parentNode.children.length > 0 && parentNode.divisions.length > 0 ? (
                  <li className="miller-group-header">
                    {parentNode.kind === "world"
                      ? t("desktop.wizard.continentsSubHeading")
                      : parentNode.kind === "continent"
                        ? t("desktop.wizard.countriesSubHeading")
                        : parentNode.kind === "country"
                          ? t("desktop.wizard.regionsSubHeading")
                          : parentNode.kind === "region"
                            ? t("desktop.wizard.regionalsGroup")
                            : t("desktop.wizard.localsSubHeading")}
                  </li>
                ) : null}

                {parentNode.children.map((child) => {
                  const active = nextChildId === child.id;
                  const childOpensClubs = isSingleDivisionLeaf(child);
                  return (
                    <li key={child.id}>
                      <button
                        type="button"
                        disabled={busy}
                        title={child.fullName ?? child.name}
                        className={`miller-item${active ? " active" : ""}`}
                        onClick={() => handleSelectTerritoryAt(depth + 1, child.id)}
                      >
                        <TerritoryBadge territory={child} />
                        <span className="miller-item-label">{territoryDisplayName(child)}</span>
                        <span className="miller-item-meta">
                          {childOpensClubs
                            ? (child.divisions[0]?.clubs.length ?? 0)
                            : child.divisions.length + child.children.length}
                        </span>
                        <span className="miller-chevron" aria-hidden="true">
                          ›
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}

        {activeChain.length === 0 ? (
          <section className="miller-col" aria-label={t("desktop.wizard.divisions")}>
            <header className="miller-col-header">
              <span>{t("desktop.wizard.divisions")}</span>
            </header>
            <p className="miller-empty muted">{t("desktop.wizard.selectTerritoryPrompt")}</p>
          </section>
        ) : null}

        {/* Final column: Clubs or National Teams */}
        <section className="miller-col" aria-label={t("desktop.wizard.clubs")}>
          <header className="miller-col-header">
            <span>{t("desktop.wizard.clubs")}</span>
            {effectiveDivision ? <span className="miller-col-count">{clubs.length}</span> : null}
          </header>
          {effectiveDivision ? (
            <ul className="miller-list">
              {clubs.map((club) => {
                const active = campaignMode === "manager" && selectedClub?.id === club.id;
                return (
                  <li key={club.id}>
                    <button
                      type="button"
                      disabled={busy || campaignMode !== "manager"}
                      title={club.name}
                      className={`miller-item miller-item-club${active ? " active" : ""}`}
                      onClick={() => onManagedClubChange(club.id)}
                    >
                      <ClubNameCell
                        name={club.shortName ?? club.name}
                        crest={club.crest}
                        size="sm"
                      />
                      {club.code ? <span className="miller-code-badge">{club.code}</span> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="miller-empty muted">{t("desktop.wizard.selectDivisionPrompt")}</p>
          )}
        </section>
      </div>

      <footer className="lobby-wizard-footer">
        <div className="lobby-wizard-selection">
          <div className="lobby-wizard-breadcrumb">
            {activeChain.length > 0 ? (
              activeChain.map((node) => (
                <span key={node.id} className="lobby-wizard-crumb-country">
                  <TerritoryBadge territory={node} />
                  <span>{territoryDisplayName(node)}</span>
                  <span aria-hidden="true">›</span>
                </span>
              ))
            ) : (
              <span>— ›</span>
            )}
            <span>{effectiveDivision?.shortName ?? effectiveDivision?.name ?? "—"}</span>
            <span aria-hidden="true">›</span>
            <span className={selectedClub ? "lobby-wizard-crumb-club" : "muted"}>
              {campaignMode === "observer" ? (
                t("desktop.modeObserver")
              ) : selectedClub ? (
                <ClubNameCell
                  name={selectedClub.shortName ?? selectedClub.name}
                  crest={selectedClub.crest}
                  size="sm"
                />
              ) : (
                t("desktop.wizard.selectClubPrompt")
              )}
            </span>
          </div>
        </div>

        <div className="lobby-wizard-actions">
          {onCampaignModeChange ? (
            <div
              className="lobby-wizard-mode-toggle"
              role="group"
              aria-label={t("desktop.wizard.modeLabel")}
            >
              <button
                type="button"
                disabled={busy}
                className={`btn btn-compact${campaignMode === "manager" ? "" : " btn-secondary"}`}
                onClick={() => onCampaignModeChange("manager")}
              >
                {t("desktop.wizard.modeManager")}
              </button>
              <button
                type="button"
                disabled={busy}
                className={`btn btn-compact${campaignMode === "observer" ? "" : " btn-secondary"}`}
                onClick={() => onCampaignModeChange("observer")}
              >
                {t("desktop.modeObserver")}
              </button>
            </div>
          ) : null}

          {onPlayableNationsChange && playableNationOptions.length > 1 ? (
            <div
              className="lobby-wizard-playable-nations"
              role="group"
              aria-label={t("desktop.wizard.playableNations")}
            >
              <span className="lobby-wizard-playable-label">
                {t("desktop.wizard.playableNations")}
              </span>
              <div className="lobby-wizard-playable-chips">
                {playableNationOptions.map((nation) => {
                  const locked = lockedPlayableNationSlug === nation.slug;
                  const selected = playableNationSlugs.includes(nation.slug);
                  return (
                    <button
                      key={nation.slug}
                      type="button"
                      disabled={busy || locked}
                      title={
                        locked
                          ? t("desktop.wizard.playableNationLocked")
                          : (nation.code ?? nation.slug)
                      }
                      className={`btn btn-compact lobby-playable-chip${selected ? "" : " btn-secondary"}`}
                      aria-pressed={selected}
                      onClick={() => {
                        if (locked) return;
                        const next = selected
                          ? playableNationSlugs.filter((s) => s !== nation.slug)
                          : [...playableNationSlugs, nation.slug];
                        onPlayableNationsChange([...next]);
                      }}
                    >
                      {nation.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <button
            className="btn"
            type="button"
            disabled={busy || (campaignMode === "manager" && !selectedClub)}
            onClick={onConfirmStart}
          >
            {busy ? (
              <>
                <span className="btn-spinner" aria-hidden="true" />
                {t("desktop.starting")}
              </>
            ) : (
              t("desktop.startCampaign")
            )}
          </button>
        </div>
      </footer>
    </LobbyWizardShell>
  );
}
