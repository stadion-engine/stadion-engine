// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef, useState } from "react";
import type { ScreenTemplateId } from "../customScreens/types";
import { useLocale } from "../i18n/LocaleProvider";

interface CreateScreenModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string, template: ScreenTemplateId) => void;
}

const TEMPLATES: { id: ScreenTemplateId; titleKey: string; descKey: string }[] = [
  {
    id: "blank",
    titleKey: "desktop.customScreens.templates.blank.title",
    descKey: "desktop.customScreens.templates.blank.description",
  },
  {
    id: "league-hub",
    titleKey: "desktop.customScreens.templates.leagueHub.title",
    descKey: "desktop.customScreens.templates.leagueHub.description",
  },
  {
    id: "club-dashboard",
    titleKey: "desktop.customScreens.templates.clubDashboard.title",
    descKey: "desktop.customScreens.templates.clubDashboard.description",
  },
];

export function CreateScreenModal({ open, onClose, onCreate }: CreateScreenModalProps) {
  const { t } = useLocale();
  const [name, setName] = useState("");
  const [template, setTemplate] = useState<ScreenTemplateId>("blank");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setName("");
    setTemplate("blank");
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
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

  if (!open) return null;

  const trimmed = name.trim();

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!trimmed) return;
    onCreate(trimmed, template);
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
        aria-label={t("desktop.customScreens.createTitle")}
      >
        <div className="cs-modal-head">
          <h3>{t("desktop.customScreens.createTitle")}</h3>
          <button
            type="button"
            className="btn btn-secondary btn-compact"
            onClick={onClose}
            aria-label={t("desktop.close")}
          >
            ✕
          </button>
        </div>

        <form className="cs-modal-body" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="cs-screen-name">{t("desktop.customScreens.nameLabel")}</label>
            <input
              ref={inputRef}
              id="cs-screen-name"
              type="text"
              value={name}
              maxLength={40}
              placeholder={t("desktop.customScreens.namePlaceholder")}
              onChange={(event) => setName(event.target.value)}
            />
          </div>

          <div className="field">
            <span className="cs-field-label">{t("desktop.customScreens.templateLabel")}</span>
            <div className="cs-template-grid">
              {TEMPLATES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`cs-template-card${template === item.id ? " active" : ""}`}
                  onClick={() => setTemplate(item.id)}
                >
                  <strong>{t(item.titleKey)}</strong>
                  <span className="muted">{t(item.descKey)}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="cs-modal-foot">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              {t("desktop.cancel")}
            </button>
            <button type="submit" className="btn" disabled={!trimmed}>
              {t("desktop.customScreens.createConfirm")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
