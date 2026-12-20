// SPDX-License-Identifier: AGPL-3.0-or-later
import { useLocale } from "../i18n/LocaleProvider";
import type { CupDrawDayView } from "../worker/messages";

export function CupDrawPanel({
  draws,
  onWatch,
}: {
  draws: readonly CupDrawDayView[];
  onWatch?: () => void;
}) {
  const { t } = useLocale();
  if (draws.length === 0) return null;
  return (
    <div className="cup-draw-panel">
      {draws.map((draw) => (
        <section key={`${draw.competitionId}-${draw.round}`} className="cup-draw-block">
          <h4 className="cup-draw-title">
            {t("desktop.calendar.draw")} · {draw.competitionName}
          </h4>
          {draw.done && draw.ties.length > 0 ? (
            <ul className="cup-draw-ties">
              {draw.ties.map((tie) => (
                <li key={`${tie.homeId}-${tie.awayId}`}>
                  {tie.homeName} × {tie.awayName}
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">
              {draw.done ? t("desktop.calendar.drawEmpty") : t("desktop.calendar.drawPending")}
            </p>
          )}
          {onWatch && !draw.done ? (
            <button className="btn" type="button" onClick={onWatch}>
              {t("desktop.cupDraw.watch")}
            </button>
          ) : null}
        </section>
      ))}
    </div>
  );
}
