// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useState } from "react";
import { InboxKindIcon } from "../components/InboxKindIcon";
import { useLocale } from "../i18n/useLocale";
import { deriveInbox, type InboxItem } from "../news/deriveInbox";
import type { SeasonView } from "../worker/messages";

interface InboxScreenProps {
  season: SeasonView;
}

export function InboxScreen({ season }: InboxScreenProps) {
  const { t, locale } = useLocale();
  const items = useMemo(() => deriveInbox(season, t), [season, t, locale]);
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    setSelectedId(items[0]?.id ?? null);
  }, [items]);

  const selected: InboxItem | null =
    items.find((item) => item.id === selectedId) ?? items[0] ?? null;

  function openItem(id: string) {
    setSelectedId(id);
    setReadIds((current) => new Set(current).add(id));
  }

  return (
    <div className="screen inbox-screen">
      <h2 className="screen-title">{t("desktop.inbox.title")}</h2>
      <p className="meta">{t("desktop.inbox.meta")}</p>

      {items.length === 0 ? (
        <p className="empty">{t("desktop.inbox.empty")}</p>
      ) : (
        <div className="inbox-layout">
          <ul className="inbox-list" aria-label={t("desktop.inbox.ariaList")}>
            {items.map((item) => {
              const unread = !readIds.has(item.id);
              const kindLabel = t(`desktop.inbox.kind.${item.kind}`);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`inbox-row${selected?.id === item.id ? " selected" : ""}${unread ? " unread" : ""}`}
                    onClick={() => openItem(item.id)}
                  >
                    <InboxKindIcon kind={item.kind} label={kindLabel} />
                    <span className="inbox-title">{item.title}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {selected ? (
            <article className="inbox-detail panel">
              <p className="inbox-detail-kind">
                <InboxKindIcon
                  kind={selected.kind}
                  label={t(`desktop.inbox.kind.${selected.kind}`)}
                />
                <span>{t(`desktop.inbox.kind.${selected.kind}`)}</span>
              </p>
              <h3 className="inbox-detail-title">{selected.title}</h3>
              <p>{selected.body}</p>
            </article>
          ) : null}
        </div>
      )}
    </div>
  );
}
