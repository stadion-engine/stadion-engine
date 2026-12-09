// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  changeI18nLocale,
  createI18n,
  defaultLocale,
  localeDisplayNames,
  resolveLocale,
  supportedLocales,
  type I18nInstance,
  type SupportedLocale,
  type TFunction,
} from "@stadion-engine/i18n";
import { Select } from "../components/Select";
import { dateLocaleTag } from "./dateLocaleTag";

const STORAGE_KEY = "stadion.locale";

interface LocaleContextValue {
  ready: boolean;
  locale: SupportedLocale;
  t: TFunction;
  setLocale: (locale: string) => Promise<void>;
  locales: readonly SupportedLocale[];
  displayName: (locale: SupportedLocale) => string;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

function readStoredLocale(): string | undefined {
  if (typeof localStorage === "undefined") return undefined;
  return localStorage.getItem(STORAGE_KEY) ?? undefined;
}

function detectBrowserLocale(): string | undefined {
  if (typeof navigator === "undefined") return undefined;
  return navigator.language;
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [i18n, setI18n] = useState<I18nInstance | null>(null);
  const [locale, setLocaleState] = useState<SupportedLocale>(defaultLocale);
  const [, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const initial = resolveLocale(readStoredLocale() ?? detectBrowserLocale());
    void createI18n({ locale: initial }).then((instance) => {
      if (cancelled) return;
      setI18n(instance);
      setLocaleState(resolveLocale(instance.language));
      if (typeof document !== "undefined") {
        document.documentElement.lang = dateLocaleTag(resolveLocale(instance.language));
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setLocale = useCallback(
    async (next: string) => {
      if (!i18n) return;
      const lng = await changeI18nLocale(i18n, next);
      setLocaleState(lng);
      localStorage.setItem(STORAGE_KEY, lng);
      document.documentElement.lang = dateLocaleTag(lng);
      setTick((value) => value + 1);
    },
    [i18n],
  );

  const value = useMemo<LocaleContextValue>(() => {
    const t: TFunction = i18n
      ? (i18n.t.bind(i18n) as TFunction)
      : (((key: string) => key) as TFunction);
    return {
      ready: Boolean(i18n),
      locale,
      t,
      setLocale,
      locales: supportedLocales,
      displayName: (code) => localeDisplayNames[code] ?? code,
    };
  }, [i18n, locale, setLocale]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    throw new Error("useLocale must be used within LocaleProvider");
  }
  return ctx;
}

export function LanguageSelect({ id = "language" }: { id?: string }) {
  const { locale, locales, setLocale, t, displayName, ready } = useLocale();
  return (
    <div className="field">
      <label htmlFor={id}>{t("locale.label")}</label>
      <Select
        id={id}
        value={locale}
        disabled={!ready}
        options={locales.map((code) => ({ value: code, label: displayName(code) }))}
        onChange={(value) => void setLocale(value)}
      />
    </div>
  );
}
