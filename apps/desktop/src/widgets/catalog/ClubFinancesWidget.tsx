// SPDX-License-Identifier: AGPL-3.0-or-later
import { ClubFinancesPanel } from "../../components/ClubFinancesPanel";
import type { ClubFinancesWidgetConfig } from "../../customScreens/types";
import { useLocale } from "../../i18n/LocaleProvider";
import { resolveClubTarget, type WidgetRenderContext } from "../registry";

interface ClubFinancesWidgetBodyProps {
  config: ClubFinancesWidgetConfig;
  ctx: WidgetRenderContext;
}

export function ClubFinancesWidgetBody({ config, ctx }: ClubFinancesWidgetBodyProps) {
  const { t } = useLocale();
  const { season, focusedClub } = ctx;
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
    <div className="cw-finances">
      <div className="cw-meta-row">
        <span className="cw-meta-label">{club.name}</span>
        {resolved.fallback ? (
          <span className="cw-fallback-pill">{t("desktop.widgets.fallbackNotice")}</span>
        ) : null}
      </div>
      <ClubFinancesPanel club={club} ledger={season.financeLedger} standing={standing} />
    </div>
  );
}
