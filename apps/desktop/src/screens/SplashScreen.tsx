// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useState } from "react";
import { useLocale } from "../i18n/LocaleProvider";

/** Minimum time on splash so humorous lines can cycle. */
export const SPLASH_MIN_MS = 7500;
const SPLASH_LINE_MS = 2500;

export interface SplashScreenProps {
  /** True when async boot work finished (folder, saves, etc.). */
  bootReady: boolean;
  onFinished: () => void;
}

function readSplashLines(t: (key: string, options?: object) => string): string[] {
  const raw = t("desktop.splash.lines", { returnObjects: true }) as unknown;
  if (Array.isArray(raw) && raw.every((line) => typeof line === "string")) {
    return raw.length > 0 ? raw : [t("desktop.splash.loading")];
  }
  return [t("desktop.splash.loading")];
}

export function SplashScreen({ bootReady, onFinished }: SplashScreenProps) {
  const { t } = useLocale();
  const lines = useMemo(() => readSplashLines(t), [t]);
  const [lineIndex, setLineIndex] = useState(0);
  const [lineKey, setLineKey] = useState(0);
  const [minElapsed, setMinElapsed] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setMinElapsed(true), SPLASH_MIN_MS);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (lines.length <= 1) return;
    const timer = window.setInterval(() => {
      setLineIndex((current) => (current + 1) % lines.length);
      setLineKey((key) => key + 1);
    }, SPLASH_LINE_MS);
    return () => window.clearInterval(timer);
  }, [lines.length]);

  useEffect(() => {
    if (bootReady && minElapsed) onFinished();
  }, [bootReady, minElapsed, onFinished]);

  const status = lines[lineIndex] ?? lines[0] ?? "";

  return (
    <div className="app app-splash" aria-busy="true" aria-live="polite">
      <div className="splash-stage">
        <img className="splash-mark" src="/brand-mark.png" alt="" width={128} height={128} />
        <h1 className="splash-title">{t("desktop.brand")}</h1>
        <p key={lineKey} className="splash-status splash-status-swap">
          {status}
        </p>
        <div className="splash-bar" aria-hidden="true">
          <span className="splash-bar-fill" />
        </div>
      </div>
    </div>
  );
}
