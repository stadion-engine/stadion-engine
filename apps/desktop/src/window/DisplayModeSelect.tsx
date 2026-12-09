// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import { Select } from "../components/Select";
import { useLocale } from "../i18n/LocaleProvider";
import { isTauriRuntime } from "../pack/loadPackFolder";
import {
  DISPLAY_MODES,
  type DisplayMode,
  persistAndApplyDisplayMode,
  readStoredDisplayMode,
} from "./displayMode";

export function DisplayModeSelect({ id = "display-mode" }: { id?: string }) {
  const { t } = useLocale();
  const [mode, setMode] = useState<DisplayMode>(() => readStoredDisplayMode());
  const [busy, setBusy] = useState(false);
  const available = isTauriRuntime();

  useEffect(() => {
    setMode(readStoredDisplayMode());
  }, []);

  async function onChange(value: string) {
    if (!isDisplayModeValue(value) || busy) return;
    setMode(value);
    setBusy(true);
    try {
      await persistAndApplyDisplayMode(value);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="field">
      <label htmlFor={id}>{t("desktop.settings.displayMode.label")}</label>
      <Select
        id={id}
        value={mode}
        disabled={!available || busy}
        options={DISPLAY_MODES.map((value) => ({
          value,
          label: t(`desktop.settings.displayMode.${value}`),
        }))}
        onChange={(value) => void onChange(value)}
      />
      {!available ? (
        <p className="muted settings-hint">{t("desktop.settings.displayMode.desktopOnly")}</p>
      ) : null}
    </div>
  );
}

function isDisplayModeValue(value: string): value is DisplayMode {
  return (DISPLAY_MODES as readonly string[]).includes(value);
}
