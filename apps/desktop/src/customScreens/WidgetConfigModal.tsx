// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import { useLocale } from "../i18n/LocaleProvider";
import { getWidgetCatalogEntry } from "../widgets/registry";
import type { SeasonView } from "../worker/messages";
import type { AnyWidgetInstance, WidgetConfigMap, WidgetSpan, WidgetTypeId } from "./types";
import { WidgetConfigFields } from "./WidgetConfigFields";

interface WidgetConfigModalProps {
  widget: AnyWidgetInstance | null;
  season: SeasonView;
  onClose: () => void;
  onSave: (updated: AnyWidgetInstance) => void;
}

export function WidgetConfigModal({ widget, season, onClose, onSave }: WidgetConfigModalProps) {
  const { t } = useLocale();
  const [title, setTitle] = useState("");
  const [span, setSpan] = useState<WidgetSpan>(6);
  const [height, setHeight] = useState<number | undefined>(undefined);
  const [config, setConfig] = useState<WidgetConfigMap[WidgetTypeId] | null>(null);

  useEffect(() => {
    if (!widget) return;
    setTitle(widget.title ?? "");
    setSpan(widget.span);
    setHeight(widget.height);
    setConfig({ ...widget.config });
  }, [widget]);

  useEffect(() => {
    if (!widget) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [widget, onClose]);

  if (!widget || !config) return null;

  const entry = getWidgetCatalogEntry(widget.type);

  function handleSave() {
    if (!widget || !config) return;
    const trimmed = title.trim();
    const updated = {
      ...widget,
      span,
      config,
    } as AnyWidgetInstance;
    if (trimmed) {
      updated.title = trimmed;
    } else {
      delete updated.title;
    }
    if (height !== undefined) {
      updated.height = height;
    } else {
      delete updated.height;
    }
    onSave(updated);
    onClose();
  }

  return (
    <div
      className="cs-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="cs-modal cs-modal--sm"
        role="dialog"
        aria-modal="true"
        aria-label={t("desktop.customScreens.configureWidgetTitle")}
      >
        <div className="cs-modal-head">
          <h3>
            {t("desktop.customScreens.configureWidgetTitle")} — {t(entry.titleKey)}
          </h3>
          <button
            type="button"
            className="btn btn-secondary btn-compact"
            onClick={onClose}
            aria-label={t("desktop.close")}
          >
            ✕
          </button>
        </div>

        <div className="cs-modal-body">
          <WidgetConfigFields
            type={widget.type}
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

        <div className="cs-modal-foot">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {t("desktop.cancel")}
          </button>
          <button type="button" className="btn" onClick={handleSave}>
            {t("desktop.save")}
          </button>
        </div>
      </div>
    </div>
  );
}
