// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useState } from "react";
import { useLocale } from "../i18n/LocaleProvider";
import { WIDGET_CATALOG, WIDGET_CATEGORIES } from "../widgets/registry";
import type { SeasonView } from "../worker/messages";
import { createWidgetInstance, defaultWidgetConfig, defaultWidgetSpan } from "./storage";
import type {
  AnyWidgetInstance,
  WidgetCategoryId,
  WidgetConfigMap,
  WidgetSpan,
  WidgetTypeId,
} from "./types";
import { WidgetConfigFields } from "./WidgetConfigFields";

interface AddWidgetModalProps {
  open: boolean;
  season: SeasonView;
  onClose: () => void;
  onAdd: (widget: AnyWidgetInstance) => void;
}

const CATEGORY_KEY: Record<WidgetCategoryId, string> = {
  competitions: "desktop.widgets.categories.competitions",
  matches: "desktop.widgets.categories.matches",
  club: "desktop.widgets.categories.club",
  news: "desktop.widgets.categories.news",
};

export function AddWidgetModal({ open, season, onClose, onAdd }: AddWidgetModalProps) {
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  const [selectedType, setSelectedType] = useState<WidgetTypeId>("league-standings");
  const [title, setTitle] = useState("");
  const [span, setSpan] = useState<WidgetSpan>(() => defaultWidgetSpan("league-standings"));
  const [height, setHeight] = useState<number | undefined>(undefined);
  const [config, setConfig] = useState<WidgetConfigMap[WidgetTypeId]>(() =>
    defaultWidgetConfig("league-standings"),
  );

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setSelectedType("league-standings");
    setTitle("");
    setSpan(defaultWidgetSpan("league-standings"));
    setHeight(undefined);
    setConfig(defaultWidgetConfig("league-standings"));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return WIDGET_CATALOG;
    return WIDGET_CATALOG.filter((entry) => {
      const label = t(entry.titleKey).toLowerCase();
      const desc = t(entry.descriptionKey).toLowerCase();
      return label.includes(q) || desc.includes(q) || entry.type.includes(q);
    });
  }, [query, t]);

  if (!open) return null;

  function selectType(type: WidgetTypeId) {
    setSelectedType(type);
    setTitle("");
    setSpan(defaultWidgetSpan(type));
    setHeight(undefined);
    setConfig(defaultWidgetConfig(type));
  }

  function handleConfirm() {
    const widget = createWidgetInstance(selectedType, {
      title: title.trim() || undefined,
      span,
      ...(height !== undefined ? { height } : {}),
      config: config as Partial<WidgetConfigMap[typeof selectedType]>,
    });
    onAdd(widget);
    onClose();
  }

  const selectedEntry = WIDGET_CATALOG.find((e) => e.type === selectedType) ?? WIDGET_CATALOG[0]!;

  return (
    <div
      className="cs-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="cs-modal cs-modal--lg"
        role="dialog"
        aria-modal="true"
        aria-label={t("desktop.customScreens.addWidgetTitle")}
      >
        <div className="cs-modal-head">
          <h3>{t("desktop.customScreens.addWidgetTitle")}</h3>
          <button
            type="button"
            className="btn btn-secondary btn-compact"
            onClick={onClose}
            aria-label={t("desktop.close")}
          >
            ✕
          </button>
        </div>

        <div className="cs-modal-body cs-add-widget-layout">
          <div className="cs-catalog-pane">
            <input
              type="search"
              value={query}
              placeholder={t("desktop.customScreens.searchWidgets")}
              aria-label={t("desktop.customScreens.searchWidgets")}
              onChange={(event) => setQuery(event.target.value)}
            />

            <div className="cs-catalog-groups">
              {WIDGET_CATEGORIES.map((category) => {
                const entries = filteredCatalog.filter((e) => e.category === category);
                if (entries.length === 0) return null;
                return (
                  <div key={category} className="cs-catalog-group">
                    <h4 className="cs-catalog-group-title">{t(CATEGORY_KEY[category])}</h4>
                    <div className="cs-catalog-list">
                      {entries.map((entry) => (
                        <button
                          key={entry.type}
                          type="button"
                          className={`cs-catalog-item${selectedType === entry.type ? " active" : ""}`}
                          onClick={() => selectType(entry.type)}
                        >
                          <strong>{t(entry.titleKey)}</strong>
                          <span className="muted">{t(entry.descriptionKey)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
              {filteredCatalog.length === 0 ? (
                <p className="muted">{t("desktop.palette.empty")}</p>
              ) : null}
            </div>
          </div>

          <div className="cs-config-pane">
            <div className="cs-config-pane-head">
              <h4>{t(selectedEntry.titleKey)}</h4>
              <p className="muted">{t(selectedEntry.descriptionKey)}</p>
            </div>

            <WidgetConfigFields
              type={selectedType}
              title={title}
              onTitleChange={setTitle}
              span={span}
              onSpanChange={setSpan}
              height={height}
              onHeightChange={setHeight}
              config={config}
              onConfigChange={setConfig}
              season={season}
            />
          </div>
        </div>

        <div className="cs-modal-foot">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {t("desktop.cancel")}
          </button>
          <button type="button" className="btn" onClick={handleConfirm}>
            {t("desktop.customScreens.addWidgetConfirm")}
          </button>
        </div>
      </div>
    </div>
  );
}
