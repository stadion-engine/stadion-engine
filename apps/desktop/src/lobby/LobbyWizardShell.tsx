// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from "react";
import { LanguageSelect } from "../i18n/LocaleProvider";
import { useLocale } from "../i18n/useLocale";

export interface LobbyWizardShellProps {
  ariaLabel: string;
  className?: string;
  title: string;
  subtitle: string;
  languageSelectId: string;
  busy?: boolean;
  onBack: () => void;
  /** Stepper / nav content to the right of the title (locale select is appended). */
  nav?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

/** Shared fullscreen lobby wizard chrome: topbar, body, optional footer. */
export function LobbyWizardShell({
  ariaLabel,
  className,
  title,
  subtitle,
  languageSelectId,
  busy = false,
  onBack,
  nav,
  children,
  footer,
}: LobbyWizardShellProps) {
  const { t } = useLocale();

  return (
    <div className={`lobby-wizard${className ? ` ${className}` : ""}`} aria-label={ariaLabel}>
      <header className="wb-topbar">
        <div className="wb-topbar-left">
          <button
            className="btn btn-secondary btn-compact"
            type="button"
            disabled={busy}
            onClick={onBack}
          >
            {t("desktop.back")}
          </button>
          <div className="wb-topbar-copy">
            <h2 className="lobby-step-title">{title}</h2>
            <p className="muted lobby-wizard-subtitle" title={subtitle}>
              {subtitle}
            </p>
          </div>
        </div>

        <nav className="wb-stepper" aria-label={ariaLabel}>
          {nav}
          <div className="wb-topbar-locale">
            <LanguageSelect id={languageSelectId} />
          </div>
        </nav>
      </header>

      {children}

      {footer ? <footer className="wb-footer">{footer}</footer> : null}
    </div>
  );
}
