// SPDX-License-Identifier: AGPL-3.0-or-later
import { ClubNameCell } from "../../components/ClubNameCell";
import { ReputationStars } from "../../components/ReputationStars";
import type { ClubSummaryWidgetConfig } from "../../customScreens/types";
import { useLocale } from "../../i18n/LocaleProvider";
import { formatMoney } from "../../state/types";
import { resolveClubTarget, type WidgetRenderContext } from "../registry";

interface ClubSummaryWidgetBodyProps {
  config: ClubSummaryWidgetConfig;
  ctx: WidgetRenderContext;
}

export function ClubSummaryWidgetBody({ config, ctx }: ClubSummaryWidgetBodyProps) {
  const { t, locale } = useLocale();
  const { season, focusedClub, onOpenClub } = ctx;
  const resolved = resolveClubTarget(config.clubId, season, focusedClub);
  const club = resolved.club;

  if (!club) {
    return <p className="empty">{t("desktop.home.selectFocus")}</p>;
  }

  const standing =
    season.standings.find((row) => row.participantId === club.id) ??
    Object.values(season.standingsByCompetitionId)
      .flat()
      .find((row) => row.participantId === club.id);

  return (
    <div className="home-club-stats">
      {resolved.fallback ? (
        <div className="cw-meta-row">
          <span className="cw-fallback-pill">{t("desktop.widgets.fallbackNotice")}</span>
        </div>
      ) : null}
      <p>
        <ClubNameCell
          name={club.name}
          crest={club.graphics.crest}
          clubId={club.id}
          onOpenClub={onOpenClub}
        />
      </p>
      <ReputationStars reputation={club.reputation} size="sm" />
      {standing ? (
        <>
          <p className="muted">
            {t("desktop.table.p")} {standing.played} · {t("desktop.table.w")} {standing.won} ·{" "}
            {t("desktop.table.d")} {standing.drawn} · {t("desktop.table.l")} {standing.lost} ·{" "}
            <span className="pts">
              {standing.points} {t("desktop.table.pts")}
            </span>
          </p>
          <p className="muted">
            {t("desktop.table.gf")} {standing.scoreFor} · {t("desktop.table.ga")}{" "}
            {standing.scoreAgainst}
          </p>
        </>
      ) : null}
      <p className="muted">
        {t("desktop.home.strategy", {
          id: t(`desktop.tactics.presets.${club.strategyId}`),
        })}
      </p>
      <p className="muted">
        {t("desktop.club.balance")}: <strong>{formatMoney(club.balance, locale)}</strong>
      </p>
    </div>
  );
}
