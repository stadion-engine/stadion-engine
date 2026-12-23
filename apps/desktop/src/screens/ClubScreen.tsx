// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { FOOTBALL_BENCH_SIZE } from "@stadion-engine/football";
import { ClubColorChips, ClubCrest } from "../components/ClubCrest";
import { ReputationStars } from "../components/ReputationStars";
import { Select } from "../components/Select";
import {
  SquadRoleDialog,
  type SquadRole,
  type SquadRoleEditTarget,
} from "../components/SquadRoleDialog";
import { PlayerStatChips } from "../components/PlayerStatChips";
import { PlayerPortrait } from "../components/PlayerPortrait";
import { PlayerProfileModal } from "../components/PlayerProfileModal";
import { ClubFinancesPanel } from "../components/ClubFinancesPanel";
import { ScreenHelp } from "../components/ScreenHelp";
import { TacticsBoard } from "../components/TacticsBoard";
import { ClubScopePicker } from "../club/ClubScopePicker";
import { useLocale } from "../i18n/LocaleProvider";
import {
  clubHomeScope,
  clubsForDivision,
  divisionsForCountry,
  type ClubScopeSelection,
} from "../league/clubScope";
import { countryDisplayName } from "../league/competitionScope";
import { type ClubSubId } from "../state/types";
import type { ClubView, LineupSlotView, SeasonView, SquadPlayerView } from "../worker/messages";

function clubsSortedByName(clubs: ClubView[]) {
  return [...clubs].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
}

function clubSelectOptions(clubs: ClubView[]) {
  return clubsSortedByName(clubs).map((club) => ({ value: club.id, label: club.name }));
}

interface ClubScreenProps {
  season: SeasonView;
  focusedClub: ClubView | null;
  focusedClubId: string | null;
  onFocusClub: (id: string) => void;
  /** When set, only this club can be edited; picker still allows browsing others. */
  managedClubId?: string | null;
  sub: ClubSubId;
  onSub: (id: ClubSubId) => void;
  strategyId: string;
  onSetTactics: (
    clubId: string,
    strategyId: string,
    tactics: {
      mentality: number;
      pressing: number;
      defensiveLine: number;
      width: number;
      verticalSpread: number;
    },
  ) => void;
  onSetMatchdaySquad: (clubId: string, slots: LineupSlotView[], benchAthleteIds: string[]) => void;
  busy: boolean;
}

const SUB_KEYS: { id: ClubSubId; key: string }[] = [
  { id: "squad", key: "desktop.club.squad" },
  { id: "tactics", key: "desktop.club.tactics" },
  { id: "finances", key: "desktop.club.finances" },
];

type SquadRow = SquadPlayerView & { role: SquadRole; slotPosition?: string };

export function ClubScreen({
  season,
  focusedClub,
  focusedClubId,
  onFocusClub,
  managedClubId,
  sub,
  onSub,
  strategyId,
  onSetTactics,
  onSetMatchdaySquad,
  busy,
}: ClubScreenProps) {
  const { t } = useLocale();
  const [roleEdit, setRoleEdit] = useState<SquadRoleEditTarget | null>(null);
  const [profilePlayer, setProfilePlayer] = useState<SquadPlayerView | null>(null);
  const [clubScope, setClubScope] = useState<ClubScopeSelection | null>(() =>
    focusedClubId ? clubHomeScope(season, focusedClubId) : null,
  );
  const standing = focusedClub
    ? season.standings.find((row) => row.participantId === focusedClub.id)
    : undefined;
  const canEdit = Boolean(focusedClubId && (!managedClubId || managedClubId === focusedClubId));
  const scopedClubs = clubScope ? clubsForDivision(season, clubScope.divisionId) : [];
  const orderedClubs = clubsSortedByName(scopedClubs.length > 0 ? scopedClubs : season.clubs);
  const scopeDivision = clubScope
    ? divisionsForCountry(season, clubScope.countryCode).find(
        (division) => division.id === clubScope.divisionId,
      )
    : undefined;
  const scopeLabel =
    clubScope && scopeDivision
      ? `${countryDisplayName(season, clubScope.countryCode)} · ${scopeDivision.shortName ?? scopeDivision.name}`
      : null;

  useEffect(() => {
    if (!focusedClubId) return;
    const home = clubHomeScope(season, focusedClubId);
    if (!home) return;
    setClubScope((current) => {
      if (
        current &&
        clubsForDivision(season, current.divisionId).some((club) => club.id === focusedClubId)
      ) {
        return current;
      }
      return home;
    });
  }, [focusedClubId, season]);

  function selectClubScope(next: ClubScopeSelection) {
    setClubScope(next);
    const clubs = clubsForDivision(season, next.divisionId);
    if (focusedClubId && clubs.some((club) => club.id === focusedClubId)) return;
    const preferred =
      managedClubId && clubs.some((club) => club.id === managedClubId)
        ? managedClubId
        : clubs[0]?.id;
    if (preferred) onFocusClub(preferred);
  }

  const squadRows = useMemo((): SquadRow[] => {
    if (!focusedClub) return [];
    const byId = new Map(focusedClub.squad.map((player) => [player.athleteId, player]));
    const startingIds = new Set(
      focusedClub.preferredLineup.map((slot) => slot.athleteId).filter((id) => Boolean(id)),
    );
    const benchIds = new Set(focusedClub.preferredBench);
    const starters: SquadRow[] = focusedClub.preferredLineup.flatMap((slot) => {
      const player = byId.get(slot.athleteId);
      if (!player) return [];
      return [{ ...player, role: "starter" as const, slotPosition: slot.position }];
    });
    const bench: SquadRow[] = focusedClub.preferredBench.flatMap((athleteId) => {
      if (startingIds.has(athleteId)) return [];
      const player = byId.get(athleteId);
      if (!player) return [];
      return [{ ...player, role: "bench" as const }];
    });
    const reserves: SquadRow[] = focusedClub.squad
      .filter((player) => !startingIds.has(player.athleteId) && !benchIds.has(player.athleteId))
      .sort(
        (a, b) =>
          b.currentAbility - a.currentAbility ||
          a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
      )
      .map((player) => ({ ...player, role: "reserve" as const }));
    return [...starters, ...bench, ...reserves];
  }, [focusedClub]);

  const starterPlayers = useMemo(
    () => squadRows.filter((row) => row.role === "starter"),
    [squadRows],
  );
  const benchPlayers = useMemo(() => squadRows.filter((row) => row.role === "bench"), [squadRows]);
  const fillXiCandidates = useMemo(
    () => squadRows.filter((row) => row.role !== "starter"),
    [squadRows],
  );

  function roleLabel(role: SquadRole): string {
    if (role === "starter") return t("desktop.club.starters");
    if (role === "bench") return t("desktop.club.bench");
    return t("desktop.club.reserves");
  }

  function roleShort(role: SquadRole): string {
    if (role === "starter") return t("desktop.club.starterShort");
    if (role === "bench") return t("desktop.club.benchShort");
    return t("desktop.club.reserveShort");
  }

  const helpTips =
    sub === "squad"
      ? [t("desktop.help.squadRole"), t("desktop.lineupAutoWarning")]
      : sub === "tactics"
        ? [
            canEdit ? t("desktop.club.tacticsEditable") : t("desktop.club.tacticsReadonly"),
            t("desktop.club.tacticsPickHint"),
            t("desktop.club.tacticsFreeDrop"),
          ]
        : [t("desktop.help.finances")];

  const helpTitle =
    sub === "squad"
      ? t("desktop.club.squad")
      : sub === "tactics"
        ? t("desktop.club.tactics")
        : t("desktop.club.finances");

  function applyRoleChange(result: { role: SquadRole; replaceAthleteId?: string }) {
    if (!focusedClub || !focusedClubId || !roleEdit) return;

    const playerId = roleEdit.athleteId;
    const fromRole = roleEdit.role;
    const toRole = result.role;
    if (fromRole === toRole) {
      setRoleEdit(null);
      return;
    }

    const lineup: LineupSlotView[] = focusedClub.preferredLineup.map((slot) => ({ ...slot }));
    let bench = focusedClub.preferredBench.filter(
      (id) => !lineup.some((slot) => slot.athleteId === id),
    );

    const removeFromBench = (id: string) => {
      bench = bench.filter((athleteId) => athleteId !== id);
    };

    if (toRole === "starter") {
      const outId = result.replaceAthleteId;
      if (!outId) return;
      const slotIndex = lineup.findIndex((slot) => slot.athleteId === outId);
      if (slotIndex < 0) return;
      const slot = lineup[slotIndex]!;
      lineup[slotIndex] = { athleteId: playerId, position: slot.position };
      removeFromBench(playerId);
      if (fromRole === "bench") {
        removeFromBench(outId);
        bench.push(outId);
      }
    } else if (toRole === "bench") {
      if (fromRole === "starter") {
        const promoteId = result.replaceAthleteId;
        if (!promoteId) return;
        const slotIndex = lineup.findIndex((slot) => slot.athleteId === playerId);
        if (slotIndex < 0) return;
        const slot = lineup[slotIndex]!;
        lineup[slotIndex] = { athleteId: promoteId, position: slot.position };
        removeFromBench(promoteId);
      } else if (bench.length >= FOOTBALL_BENCH_SIZE) {
        const outBench = result.replaceAthleteId;
        if (!outBench) return;
        removeFromBench(outBench);
      }
      removeFromBench(playerId);
      if (bench.length < FOOTBALL_BENCH_SIZE) bench.push(playerId);
    } else {
      // reserve
      if (fromRole === "starter") {
        const promoteId = result.replaceAthleteId;
        if (!promoteId) return;
        const slotIndex = lineup.findIndex((slot) => slot.athleteId === playerId);
        if (slotIndex < 0) return;
        const slot = lineup[slotIndex]!;
        lineup[slotIndex] = { athleteId: promoteId, position: slot.position };
        removeFromBench(promoteId);
      }
      removeFromBench(playerId);
    }

    const startingIds = new Set(lineup.map((slot) => slot.athleteId).filter((id) => Boolean(id)));
    bench = bench.filter((id) => !startingIds.has(id)).slice(0, FOOTBALL_BENCH_SIZE);

    setRoleEdit(null);
    onSetMatchdaySquad(focusedClubId, lineup, bench);
  }

  const clubIndex = focusedClubId
    ? orderedClubs.findIndex((club) => club.id === focusedClubId)
    : -1;

  function stepClub(delta: number) {
    if (orderedClubs.length < 2 || clubIndex < 0) return;
    const next = orderedClubs[clubIndex + delta];
    if (next) onFocusClub(next.id);
  }

  const themeStyle = focusedClub
    ? ({
        "--club-primary": focusedClub.graphics.primary,
        "--club-secondary": focusedClub.graphics.secondary,
        "--club-accent": focusedClub.graphics.accent,
      } as CSSProperties)
    : undefined;

  const clubSwitcher = (
    <div className="club-picker club-hero-picker">
      <span className="club-hero-picker-label muted">{scopeLabel ?? t("desktop.club.club")}</span>
      <div className="club-switcher">
        {orderedClubs.length > 1 ? (
          <div className="club-step" role="group" aria-label={t("desktop.club.club")}>
            <button
              type="button"
              className="club-step-btn"
              disabled={clubIndex <= 0}
              onClick={() => stepClub(-1)}
              title={t("desktop.club.prevClub")}
              aria-label={t("desktop.club.prevClub")}
            >
              ▲
            </button>
            <button
              type="button"
              className="club-step-btn"
              disabled={clubIndex < 0 || clubIndex >= orderedClubs.length - 1}
              onClick={() => stepClub(1)}
              title={t("desktop.club.nextClub")}
              aria-label={t("desktop.club.nextClub")}
            >
              ▼
            </button>
          </div>
        ) : null}
        <Select
          id="club-focus"
          className="club-switcher-select"
          value={focusedClubId ?? ""}
          options={clubSelectOptions(orderedClubs)}
          onChange={onFocusClub}
          aria-label={t("desktop.club.club")}
        />
      </div>
    </div>
  );

  return (
    <div
      className={`screen club-screen${focusedClub ? " club-screen--themed" : ""}`}
      style={themeStyle}
    >
      {focusedClub ? (
        <header className="club-hero">
          <ClubScopePicker
            season={season}
            focusedClubId={focusedClubId}
            selection={clubScope}
            onSelect={selectClubScope}
          />
          <ScreenHelp className="hero-help-btn" title={helpTitle} tips={helpTips} />
          <div className="club-hero-top">
            <div className="club-hero-main">
              <ClubCrest crest={focusedClub.graphics.crest} name={focusedClub.name} size="lg" />
              <div className="club-hero-meta">
                <p className="club-hero-eyebrow muted">
                  {managedClubId && focusedClubId === managedClubId
                    ? t("desktop.managedClub")
                    : t("desktop.club.title")}
                </p>
                <h2 className="club-hero-name">{focusedClub.name}</h2>
                <ReputationStars reputation={focusedClub.reputation} />
                <div className="club-hero-extras">
                  <ClubColorChips
                    primary={focusedClub.graphics.primary}
                    secondary={focusedClub.graphics.secondary}
                    accent={focusedClub.graphics.accent}
                  />
                  <div className="club-kit-preview" aria-hidden="true">
                    <span
                      className="club-kit-thumb"
                      dangerouslySetInnerHTML={{ __html: focusedClub.graphics.homeKitMarkup }}
                      title="Home"
                    />
                    <span
                      className="club-kit-thumb"
                      dangerouslySetInnerHTML={{ __html: focusedClub.graphics.awayKitMarkup }}
                      title="Away"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="club-hero-bottom">
            <div
              className="sub-nav hero-sub-nav club-sub-nav"
              role="tablist"
              aria-label={t("desktop.club.title")}
            >
              {SUB_KEYS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="tab"
                  role="tab"
                  aria-selected={sub === item.id}
                  onClick={() => onSub(item.id)}
                >
                  {t(item.key)}
                </button>
              ))}
            </div>
            {clubSwitcher}
          </div>
        </header>
      ) : (
        <>
          <div className="screen-head-row">
            <h2 className="screen-title">{t("desktop.club.title")}</h2>
            <ClubScopePicker
              season={season}
              focusedClubId={focusedClubId}
              selection={clubScope}
              onSelect={selectClubScope}
            />
            {clubSwitcher}
          </div>
          <div className="sub-nav-with-help">
            <div
              className="sub-nav club-sub-nav"
              role="tablist"
              aria-label={t("desktop.club.title")}
            >
              {SUB_KEYS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="tab"
                  role="tab"
                  aria-selected={sub === item.id}
                  onClick={() => onSub(item.id)}
                >
                  {t(item.key)}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {!focusedClub ? (
        <p className="empty">{t("desktop.club.selectClub")}</p>
      ) : (
        <div className="view-body club-view-body" key={sub}>
          {sub === "squad" ? (
            <>
              <div className="lineup-grid">
                {squadRows.map((player) => (
                  <div
                    className={`lineup-row lineup-row--${player.role}`}
                    key={`${player.role}-${player.athleteId}`}
                  >
                    <button
                      type="button"
                      className={`lineup-role-flag lineup-role-flag--${player.role}`}
                      title={roleLabel(player.role)}
                      disabled={!canEdit || busy}
                      onClick={(event) => {
                        const rect = event.currentTarget.getBoundingClientRect();
                        setRoleEdit({
                          athleteId: player.athleteId,
                          name: player.name,
                          role: player.role,
                          anchor: {
                            top: rect.top,
                            left: rect.left,
                            bottom: rect.bottom,
                            right: rect.right,
                          },
                        });
                      }}
                    >
                      {roleShort(player.role)}
                    </button>
                    <span className="pos">
                      {(player.slotPosition ?? player.position).toUpperCase()}
                    </span>
                    <button
                      type="button"
                      className="lineup-player-trigger"
                      onClick={() => setProfilePlayer(player)}
                    >
                      <PlayerPortrait
                        athleteId={player.athleteId}
                        name={player.name}
                        age={player.age}
                        nationId={focusedClub.nationId}
                        clubId={focusedClub.id}
                        clubName={focusedClub.name}
                        kitColors={{
                          primary: focusedClub.graphics.primary,
                          secondary: focusedClub.graphics.secondary,
                          accent: focusedClub.graphics.accent,
                        }}
                        mode="bust"
                        size={34}
                      />
                      <span className="lineup-player-name">{player.name}</span>
                    </button>
                    <PlayerStatChips
                      age={player.age}
                      currentAbility={player.currentAbility}
                      potentialAbility={player.potentialAbility}
                      form={player.form}
                      fatigue={player.fatigue}
                    />
                  </div>
                ))}
              </div>
            </>
          ) : null}

          {sub === "tactics" && focusedClub && focusedClubId ? (
            <TacticsBoard
              lineup={focusedClub.preferredLineup}
              squad={focusedClub.squad}
              benchIds={focusedClub.preferredBench}
              strategyId={strategyId}
              editable={canEdit}
              busy={busy}
              onSetTactics={(nextStrategy, tactics) =>
                onSetTactics(focusedClubId, nextStrategy, tactics)
              }
              tacticsAxes={focusedClub.tacticsAxes}
              onSetMatchdaySquad={(slots, nextBench) =>
                onSetMatchdaySquad(focusedClubId, slots, nextBench)
              }
              onOpenRole={setRoleEdit}
            />
          ) : null}

          {sub === "finances" ? (
            <ClubFinancesPanel
              club={focusedClub}
              ledger={season.financeLedger ?? []}
              standing={standing}
            />
          ) : null}
        </div>
      )}

      <SquadRoleDialog
        open={Boolean(roleEdit)}
        player={roleEdit}
        starters={starterPlayers}
        bench={benchPlayers}
        fillXiCandidates={fillXiCandidates}
        onClose={() => setRoleEdit(null)}
        onApply={applyRoleChange}
      />
      <PlayerProfileModal
        player={profilePlayer}
        club={focusedClub}
        onClose={() => setProfilePlayer(null)}
      />
    </div>
  );
}
