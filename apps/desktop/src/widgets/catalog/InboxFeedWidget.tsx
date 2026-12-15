// SPDX-License-Identifier: AGPL-3.0-or-later
import { InboxKindIcon } from "../../components/InboxKindIcon";
import type { InboxFeedWidgetConfig } from "../../customScreens/types";
import { useLocale } from "../../i18n/LocaleProvider";
import type { WidgetRenderContext } from "../registry";

interface InboxFeedWidgetBodyProps {
  config: InboxFeedWidgetConfig;
  ctx: WidgetRenderContext;
}

export function InboxFeedWidgetBody({ config, ctx }: InboxFeedWidgetBodyProps) {
  const { t } = useLocale();
  const items = ctx.inbox.slice(0, config.limit);

  if (items.length === 0) {
    return <p className="empty">{t("desktop.widgets.empty.inbox")}</p>;
  }

  return (
    <div className="cw-inbox">
      <ul className="cw-feed-list">
        {items.map((item) => (
          <li key={item.id} className="cw-feed-item">
            <InboxKindIcon kind={item.kind} label={t(`desktop.inbox.kind.${item.kind}`)} />
            <div className="cw-feed-item-body">
              <p className="cw-feed-title">{item.title}</p>
              <p className="cw-feed-sub muted">{item.body}</p>
            </div>
          </li>
        ))}
      </ul>
      <div className="cw-footer-action">
        <button type="button" className="linkish" onClick={() => ctx.onNavigateBuiltin("inbox")}>
          {t("desktop.widgets.openInbox")}
        </button>
      </div>
    </div>
  );
}
