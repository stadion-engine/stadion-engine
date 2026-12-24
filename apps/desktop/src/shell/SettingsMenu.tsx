// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LanguageSelect } from "../i18n/LocaleProvider";
import { useLocale } from "../i18n/useLocale";
import { PlayableNationsPicker } from "../lobby/PlayableNationsPicker";
import { resolvePlayableContinent, type PlayableNationOption } from "../lobby/playableNations";
import { DisplayModeSelect } from "../window/DisplayModeSelect";
import { MonitorSelect } from "../window/MonitorSelect";
import type { CountryView } from "../worker/messages";

interface SettingsMenuProps {
  busy: boolean;
  onSave: () => void;
  onExport: () => void;
  onLobby: () => void;
  /** Available nations in the loaded world (Rust path). */
  countries?: readonly CountryView[];
  playableNationIds?: readonly string[];
  lockedPlayableNationId?: string | null;
  onPlayableNationsChange?: (slugs: string[]) => void;
}

export function SettingsMenu({
  busy,
  onSave,
  onExport,
  onLobby,
  countries = [],
  playableNationIds = [],
  lockedPlayableNationId = null,
  onPlayableNationsChange,
}: SettingsMenuProps) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const menuId = useId();
  const titleId = useId();
  const nationOptions = useMemo<PlayableNationOption[]>(
    () =>
      countries.map((country) => {
        const continent = resolvePlayableContinent(country.id, country.code, country.region);
        return {
          slug: country.id,
          name: country.shortName ?? country.name,
          code: country.code,
          ...(continent ? { continent } : {}),
          ...(country.flag
            ? {
                flag:
                  country.flag.kind === "image"
                    ? {
                        kind: "image" as const,
                        src:
                          country.flag.src ??
                          ("path" in country.flag ? country.flag.path : undefined) ??
                          "",
                      }
                    : { kind: "svg" as const, markup: country.flag.markup },
              }
            : {}),
        };
      }),
    [countries],
  );
  const showPlayable =
    Boolean(onPlayableNationsChange) && nationOptions.length > 1 && playableNationIds.length > 0;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (document.querySelector(".select-panel--portal")) return;
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      previous?.focus();
    };
  }, [open]);

  return (
    <div className="title-bar-settings">
      <button
        type="button"
        className="btn btn-secondary btn-compact settings-menu-trigger"
        aria-expanded={open}
        aria-controls={menuId}
        aria-haspopup="dialog"
        aria-label={t("desktop.settings.title")}
        title={t("desktop.settings.title")}
        onClick={() => setOpen((value) => !value)}
      >
        <svg className="settings-gear" viewBox="0 0 16 16" aria-hidden focusable="false">
          <path
            fill="currentColor"
            d="M6.4 1.3h3.2l.3 1.6a5.2 5.2 0 0 1 1.3.7l1.5-.6 1.6 2.8-1.2 1.1c.1.4.1.7.1 1.1s0 .7-.1 1.1l1.2 1.1-1.6 2.8-1.5-.6a5.2 5.2 0 0 1-1.3.7l-.3 1.6H6.4l-.3-1.6a5.2 5.2 0 0 1-1.3-.7l-1.5.6L1.7 10l1.2-1.1A5.6 5.6 0 0 1 2.8 8c0-.4 0-.7.1-1.1L1.7 5.8l1.6-2.8 1.5.6a5.2 5.2 0 0 1 1.3-.7zm1.6 4.2A2.5 2.5 0 1 0 10.5 8 2.5 2.5 0 0 0 8 5.5z"
          />
        </svg>
      </button>
      {open
        ? createPortal(
            <div
              className="cs-modal-backdrop settings-modal-backdrop"
              role="presentation"
              onClick={(event) => {
                if (event.target === event.currentTarget) setOpen(false);
              }}
            >
              <div
                ref={dialogRef}
                className="cs-modal cs-modal--sm settings-menu settings-modal"
                id={menuId}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                tabIndex={-1}
              >
                <header className="cs-modal-head">
                  <h3 id={titleId}>{t("desktop.settings.title")}</h3>
                  <button
                    type="button"
                    className="btn btn-secondary btn-compact"
                    aria-label={t("desktop.close")}
                    onClick={() => setOpen(false)}
                  >
                    ×
                  </button>
                </header>
                <div className="cs-modal-body settings-modal-body">
                  <LanguageSelect id="settings-language" />
                  <DisplayModeSelect id="settings-display-mode" />
                  <MonitorSelect id="settings-monitor" />
                  {showPlayable && onPlayableNationsChange ? (
                    <PlayableNationsPicker
                      compact
                      options={nationOptions}
                      selectedSlugs={playableNationIds}
                      lockedSlug={lockedPlayableNationId}
                      busy={busy}
                      onChange={onPlayableNationsChange}
                    />
                  ) : null}
                  <div className="settings-menu-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-compact"
                      disabled={busy}
                      onClick={() => {
                        onSave();
                        setOpen(false);
                      }}
                    >
                      {t("desktop.save")}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-compact"
                      disabled={busy}
                      onClick={() => {
                        void onExport();
                        setOpen(false);
                      }}
                    >
                      {t("desktop.export")}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-compact"
                      disabled={busy}
                      onClick={() => {
                        onLobby();
                        setOpen(false);
                      }}
                    >
                      {t("desktop.lobby")}
                    </button>
                  </div>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
