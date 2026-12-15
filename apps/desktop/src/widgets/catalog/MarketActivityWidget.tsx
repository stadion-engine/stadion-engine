// SPDX-License-Identifier: AGPL-3.0-or-later
import type { MarketActivityWidgetConfig } from "../../customScreens/types";
import { useLocale } from "../../i18n/LocaleProvider";
import { formatMoney } from "../../state/types";
import type { WidgetRenderContext } from "../registry";

interface MarketActivityWidgetBodyProps {
  config: MarketActivityWidgetConfig;
  ctx: WidgetRenderContext;
}

export function MarketActivityWidgetBody({ config, ctx }: MarketActivityWidgetBodyProps) {
  const { t, locale } = useLocale();
  const events = ctx.season.marketEvents.slice(-config.limit).reverse();

  if (events.length === 0) {
    return <p className="empty">{t("desktop.widgets.empty.market")}</p>;
  }

  return (
    <div className="cw-market">
      <ul className="cw-feed-list">
        {events.map((event, idx) => (
          <li key={`${event.athleteId}-${idx}`} className="cw-feed-item">
            <div className="cw-feed-item-body">
              <p className="cw-feed-title">
                <strong>{event.athleteName}</strong>
                {event.fee !== undefined ? (
                  <span className="cw-market-fee"> · {formatMoney(event.fee, locale)}</span>
                ) : null}
              </p>
              <p className="cw-feed-sub muted">{event.detail}</p>
            </div>
          </li>
        ))}
      </ul>
      <div className="cw-footer-action">
        <button type="button" className="linkish" onClick={() => ctx.onNavigateBuiltin("market")}>
          {t("desktop.widgets.openMarket")}
        </button>
      </div>
    </div>
  );
}
