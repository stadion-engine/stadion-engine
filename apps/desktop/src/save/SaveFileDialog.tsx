// SPDX-License-Identifier: AGPL-3.0-or-later
import { useId } from "react";
import { useLocale } from "../i18n/LocaleProvider";

interface SaveFileDialogProps {
  fileName: string;
  busy: boolean;
  onFileNameChange: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

export function SaveFileDialog({
  fileName,
  busy,
  onFileNameChange,
  onCancel,
  onConfirm,
}: SaveFileDialogProps) {
  const { t } = useLocale();
  const titleId = useId();
  const inputId = useId();
  const empty = fileName.trim().length === 0;

  return (
    <div className="cs-modal-backdrop save-file-backdrop" role="presentation" onClick={onCancel}>
      <div
        className="cs-modal cs-modal--sm"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="cs-modal-head">
          <h3 id={titleId}>{t("desktop.saveAs.title")}</h3>
        </header>
        <div className="cs-modal-body">
          <p className="muted">{t("desktop.saveAs.hint")}</p>
          <div className="field">
            <label htmlFor={inputId}>{t("desktop.saveAs.name")}</label>
            <input
              id={inputId}
              value={fileName}
              autoFocus
              disabled={busy}
              onChange={(event) => onFileNameChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !empty && !busy) onConfirm();
                if (event.key === "Escape") onCancel();
              }}
            />
          </div>
        </div>
        <footer className="cs-modal-foot">
          <button className="btn btn-secondary" type="button" onClick={onCancel} disabled={busy}>
            {t("desktop.cancel")}
          </button>
          <button className="btn" type="button" onClick={onConfirm} disabled={busy || empty}>
            {t("desktop.saveAs.confirm")}
          </button>
        </footer>
      </div>
    </div>
  );
}
