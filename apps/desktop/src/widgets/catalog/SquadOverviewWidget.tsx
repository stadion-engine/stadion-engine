// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import type { SquadOverviewWidgetConfig } from "../../customScreens/types";
import { useLocale } from "../../i18n/LocaleProvider";
import { resolveClubTarget, type WidgetRenderContext } from "../registry";

interface SquadOverviewWidgetBodyProps {
  config: SquadOverviewWidgetConfig;
  ctx: WidgetRenderContext;
}

const POSITION_ORDER: Record<string, number> = {
  GK: 0,
  DF: 1,
  CB: 1,
  LB: 1,
  RB: 1,
  MF: 2,
  DM: 2,
  CM: 2,
  AM: 2,
  FW: 3,
  ST: 3,
  LW: 3,
  RW: 3,
};

export function SquadOverviewWidgetBody({ config, ctx }: SquadOverviewWidgetBodyProps) {
  const { t } = useLocale();
  const { season, focusedClub } = ctx;
  const resolved = resolveClubTarget(config.clubId, season, focusedClub);
  const club = resolved.club;

  const players = useMemo(() => {
    if (!club) return [];
    const list = [...club.squad];
    if (config.sortBy === "position") {
      list.sort(
        (a, b) =>
          (POSITION_ORDER[a.position] ?? 9) - (POSITION_ORDER[b.position] ?? 9) ||
          b.currentAbility - a.currentAbility,
      );
    } else {
      list.sort((a, b) => b.currentAbility - a.currentAbility || a.name.localeCompare(b.name));
    }
    return list.slice(0, config.limit);
  }, [club, config.limit, config.sortBy]);

  if (!club || players.length === 0) {
    return <p className="empty">{t("desktop.widgets.empty.squad")}</p>;
  }

  return (
    <div className="cw-squad">
      <div className="cw-meta-row">
        <button
          type="button"
          className="linkish cw-meta-label"
          onClick={() => ctx.onOpenClub(club.id)}
        >
          {club.name}
        </button>
        {resolved.fallback ? (
          <span className="cw-fallback-pill">{t("desktop.widgets.fallbackNotice")}</span>
        ) : null}
      </div>

      <div className="table-wrap cw-table-wrap">
        <table className="standings-table standings-table--compact">
          <thead>
            <tr>
              <th>{t("desktop.club.pos")}</th>
              <th>{t("desktop.club.player")}</th>
              <th className="num">{t("desktop.club.age")}</th>
              <th className="num">{t("desktop.club.ca")}</th>
            </tr>
          </thead>
          <tbody>
            {players.map((player) => (
              <tr key={player.athleteId}>
                <td>
                  <span className="pos-chip">{player.position}</span>
                </td>
                <td>{player.name}</td>
                <td className="num muted">{player.age}</td>
                <td className="num pts">{Math.round(player.currentAbility)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
