// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import { Select } from "../components/Select";
import { useLocale } from "../i18n/LocaleProvider";
import { isTauriRuntime } from "../pack/loadPackFolder";
import { applyDisplayMode, readStoredDisplayMode } from "./displayMode";
import {
  PRIMARY_MONITOR_ID,
  listDisplayMonitors,
  readStoredMonitorId,
  storeMonitorId,
  type DisplayMonitor,
} from "./monitor";

export function MonitorSelect({ id = "display-monitor" }: { id?: string }) {
  const { t } = useLocale();
  const [monitorId, setMonitorId] = useState(readStoredMonitorId);
  const [monitors, setMonitors] = useState<DisplayMonitor[]>([]);
  const [busy, setBusy] = useState(false);
  const available = isTauriRuntime();

  useEffect(() => {
    if (!available) return;
    let cancelled = false;
    void listDisplayMonitors()
      .then(({ monitors: next }) => {
        if (!cancelled) setMonitors(next);
      })
      .catch(() => {
        if (!cancelled) setMonitors([]);
      });
    return () => {
      cancelled = true;
    };
  }, [available]);

  async function onChange(value: string) {
    if (busy) return;
    setMonitorId(value);
    setBusy(true);
    try {
      storeMonitorId(value);
      await applyDisplayMode(readStoredDisplayMode());
    } finally {
      setBusy(false);
    }
  }

  const known = monitors.some((monitor) => monitor.id === monitorId);
  const options = [
    { value: PRIMARY_MONITOR_ID, label: t("desktop.settings.monitor.primary") },
    ...monitors.map((monitor, index) => ({
      value: monitor.id,
      label: monitor.name?.trim()
        ? t("desktop.settings.monitor.named", {
            name: monitor.name.trim(),
            width: monitor.size.width,
            height: monitor.size.height,
          })
        : t("desktop.settings.monitor.unnamed", {
            index: index + 1,
            width: monitor.size.width,
            height: monitor.size.height,
          }),
    })),
    ...(monitorId !== PRIMARY_MONITOR_ID && !known
      ? [{ value: monitorId, label: t("desktop.settings.monitor.missing") }]
      : []),
  ];

  return (
    <div className="field">
      <label htmlFor={id}>{t("desktop.settings.monitor.label")}</label>
      <Select
        id={id}
        value={monitorId}
        disabled={!available || busy}
        options={options}
        onChange={(value) => void onChange(value)}
      />
      {!available ? (
        <p className="muted settings-hint">{t("desktop.settings.monitor.desktopOnly")}</p>
      ) : null}
    </div>
  );
}
