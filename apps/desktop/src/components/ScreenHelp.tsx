// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale } from "../i18n/LocaleProvider";

export interface ScreenHelpProps {
  /** Dialog title; defaults to a generic “Tips” label. */
  title?: string;
  /** Tip paragraphs shown in the dialog. */
  tips: readonly string[];
  className?: string;
}

/**
 * Compact “?” control that opens a tips dialog for the current screen/view.
 */
export function ScreenHelp({ title, tips, className }: ScreenHelpProps) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const resolvedTitle = title ?? t("desktop.help.title");

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    dialogRef.current?.querySelector<HTMLElement>("button, [href], [tabindex]")?.focus();
  }, [open]);

  if (tips.length === 0) return null;

  return (
    <>
      <button
        type="button"
        className={["screen-help-btn", className].filter(Boolean).join(" ")}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t("desktop.help.open", { title: resolvedTitle })}
        title={t("desktop.help.open", { title: resolvedTitle })}
        onClick={() => setOpen(true)}
      >
        ?
      </button>
      {open
        ? createPortal(
            <div
              className="screen-help-backdrop"
              role="presentation"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) setOpen(false);
              }}
            >
              <div
                ref={dialogRef}
                className="screen-help-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
              >
                <header className="screen-help-header">
                  <h2 id={titleId} className="screen-help-title">
                    {resolvedTitle}
                  </h2>
                  <button
                    type="button"
                    className="btn btn-compact btn-secondary"
                    onClick={() => setOpen(false)}
                  >
                    {t("desktop.help.close")}
                  </button>
                </header>
                <ul className="screen-help-list">
                  {tips.map((tip) => (
                    <li key={tip}>{tip}</li>
                  ))}
                </ul>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
