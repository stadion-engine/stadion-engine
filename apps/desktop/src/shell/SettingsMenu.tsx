// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { LanguageSelect, useLocale } from "../i18n/LocaleProvider";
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
  const rootRef = useRef<HTMLDivElement | null>(null);
  const menuId = useId();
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
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="title-bar-settings" ref={rootRef}>
      <button
        type="button"
        className="btn btn-secondary btn-compact settings-menu-trigger"
        aria-expanded={open}
        aria-controls={menuId}
        aria-haspopup="menu"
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
      {open ? (
        <div
          className="settings-menu"
          id={menuId}
          role="menu"
          aria-label={t("desktop.settings.title")}
        >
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
              role="menuitem"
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
              role="menuitem"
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
              role="menuitem"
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
      ) : null}
    </div>
  );
}
