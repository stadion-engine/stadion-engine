// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "../i18n/LocaleProvider";
import { filterCommands, type CommandId } from "./registry";

interface CustomPaletteScreen {
  id: string;
  name: string;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onRun: (id: CommandId) => void;
  customScreens?: readonly CustomPaletteScreen[];
  onOpenCustomScreen?: (screenId: string) => void;
  onCreateScreen?: () => void;
}

type PaletteEntry =
  | { kind: "builtin"; id: CommandId; label: string; shortcutHint?: string }
  | { kind: "customScreen"; id: string; label: string }
  | { kind: "createScreen"; label: string };

export function CommandPalette({
  open,
  onClose,
  onRun,
  customScreens = [],
  onOpenCustomScreen,
  onCreateScreen,
}: CommandPaletteProps) {
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const items = useMemo<PaletteEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const builtin: PaletteEntry[] = filterCommands(query).map((cmd) => ({
      kind: "builtin",
      id: cmd.id,
      label: t(cmd.labelKey),
      ...(cmd.shortcutHint ? { shortcutHint: cmd.shortcutHint } : {}),
    }));
    const custom: PaletteEntry[] = customScreens
      .filter((screen) => !q || screen.name.toLowerCase().includes(q))
      .map((screen) => ({
        kind: "customScreen",
        id: screen.id,
        label: screen.name,
      }));
    const createLabel = t("desktop.customScreens.buildScreen");
    const extra: PaletteEntry[] =
      onCreateScreen && (!q || createLabel.toLowerCase().includes(q))
        ? [{ kind: "createScreen", label: `+ ${createLabel}` }]
        : [];
    return [...builtin, ...custom, ...extra];
  }, [customScreens, onCreateScreen, query, t]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  if (!open) return null;

  function runAt(index: number) {
    const entry = items[index];
    if (!entry) return;
    if (entry.kind === "builtin") {
      onRun(entry.id);
    } else if (entry.kind === "customScreen") {
      onOpenCustomScreen?.(entry.id);
    } else if (entry.kind === "createScreen") {
      onCreateScreen?.();
    }
    onClose();
  }

  return (
    <div
      className="command-palette-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="command-palette"
        role="dialog"
        aria-modal="true"
        aria-label={t("desktop.palette.title")}
      >
        <input
          ref={inputRef}
          value={query}
          placeholder={t("desktop.palette.placeholder")}
          aria-label={t("desktop.palette.placeholder")}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              onClose();
              return;
            }
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActive((i) => Math.min(i + 1, Math.max(items.length - 1, 0)));
              return;
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((i) => Math.max(i - 1, 0));
              return;
            }
            if (event.key === "Enter") {
              event.preventDefault();
              runAt(active);
            }
          }}
        />
        <ul className="command-palette-list">
          {items.length === 0 ? (
            <li className="muted">{t("desktop.palette.empty")}</li>
          ) : (
            items.map((entry, index) => (
              <li
                key={
                  entry.kind === "builtin"
                    ? entry.id
                    : entry.kind === "customScreen"
                      ? `custom:${entry.id}`
                      : "create-screen"
                }
              >
                <button
                  type="button"
                  className={`command-palette-item${index === active ? " is-active" : ""}`}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => runAt(index)}
                >
                  <span>{entry.label}</span>
                  {entry.kind === "builtin" && entry.shortcutHint ? (
                    <span className="command-palette-hint">{entry.shortcutHint}</span>
                  ) : null}
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
