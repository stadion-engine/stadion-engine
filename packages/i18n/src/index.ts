// SPDX-License-Identifier: AGPL-3.0-or-later
import i18next, { type i18n as I18nInstance, type TFunction } from "i18next";
import enCommon from "./locales/en/common.json" with { type: "json" };
import ptCommon from "./locales/pt/common.json" with { type: "json" };
import jaCommon from "./locales/ja/common.json" with { type: "json" };
import arCommon from "./locales/ar/common.json" with { type: "json" };
import zhHansCommon from "./locales/zh-Hans/common.json" with { type: "json" };
import koCommon from "./locales/ko/common.json" with { type: "json" };
import itCommon from "./locales/it/common.json" with { type: "json" };
import deCommon from "./locales/de/common.json" with { type: "json" };
import frCommon from "./locales/fr/common.json" with { type: "json" };
import esCommon from "./locales/es/common.json" with { type: "json" };

export const defaultLocale = "en" as const;
/** Internal locale codes. `pt` is Brazilian Portuguese (`pt-BR`). */
export const supportedLocales = [
  "en",
  "pt",
  "ja",
  "ar",
  "zh-Hans",
  "ko",
  "it",
  "de",
  "fr",
  "es",
] as const;
export type SupportedLocale = (typeof supportedLocales)[number];

/** Endonyms for the language picker — always the language’s own name, not translated. */
export const localeDisplayNames: Record<SupportedLocale, string> = {
  en: "English",
  pt: "Português (Brasil)",
  ja: "日本語",
  ar: "العربية",
  "zh-Hans": "简体中文",
  ko: "한국어",
  it: "Italiano",
  de: "Deutsch",
  fr: "Français",
  es: "Español",
};

export type { I18nInstance, TFunction };

/** Locale catalogs bundled into each i18n instance. Identity changes when a catalog module reloads. */
export const localeResources = {
  en: { common: enCommon },
  pt: { common: ptCommon },
  ja: { common: jaCommon },
  ar: { common: arCommon },
  "zh-Hans": { common: zhHansCommon },
  ko: { common: koCommon },
  it: { common: itCommon },
  de: { common: deCommon },
  fr: { common: frCommon },
  es: { common: esCommon },
} as const;

export interface CreateI18nOptions {
  /** BCP 47 language tag (`en`, `pt`, `pt-BR`, `ja`, `ja-JP`, `ar`, `zh-CN`, `ko`, `it`, `de`, `fr`, `es`, …). Falls back to `en` when unsupported. */
  locale?: string;
}

/**
 * Normalize tags like `pt-BR` / `pt_BR` → `pt`, `ja-JP` → `ja`, `ar-*` → `ar`,
 * `zh-CN` / `zh` → `zh-Hans`, `ko-KR` → `ko`, `it-IT` → `it`, `de-DE` → `de`,
 * `fr-FR` → `fr`, `es-ES` → `es`, and `en-US` → `en`.
 */
export function resolveLocale(locale: string | undefined): SupportedLocale {
  if (!locale) return defaultLocale;
  const normalized = locale.trim().replaceAll("_", "-").toLowerCase();
  if (normalized === "pt" || normalized.startsWith("pt-")) return "pt";
  if (normalized === "ja" || normalized.startsWith("ja-")) return "ja";
  if (normalized === "ar" || normalized.startsWith("ar-")) return "ar";
  if (normalized === "ko" || normalized.startsWith("ko-")) return "ko";
  if (normalized === "it" || normalized.startsWith("it-")) return "it";
  if (normalized === "de" || normalized.startsWith("de-")) return "de";
  if (normalized === "fr" || normalized.startsWith("fr-")) return "fr";
  if (normalized === "es" || normalized.startsWith("es-")) return "es";
  if (normalized === "zh" || normalized.startsWith("zh-")) return "zh-Hans";
  if (normalized === "en" || normalized.startsWith("en-")) return "en";
  return defaultLocale;
}

/**
 * Creates a ready-to-use i18next instance for presentation layers (CLI, UI).
 * Keep kernel and sport packs free of user-facing strings.
 */
export async function createI18n(options: CreateI18nOptions = {}): Promise<I18nInstance> {
  const lng = resolveLocale(options.locale);
  const instance = i18next.createInstance();

  await instance.init({
    lng,
    fallbackLng: defaultLocale,
    defaultNS: "common",
    resources: localeResources,
    interpolation: { escapeValue: false },
    returnNull: false,
    showSupportNotice: false,
  });

  return instance;
}

export function isSupportedLocale(locale: string): boolean {
  if (!locale.trim()) return false;
  const normalized = locale.trim().replaceAll("_", "-").toLowerCase();
  return (
    normalized === "en" ||
    normalized.startsWith("en-") ||
    normalized === "pt" ||
    normalized.startsWith("pt-") ||
    normalized === "ja" ||
    normalized.startsWith("ja-") ||
    normalized === "ar" ||
    normalized.startsWith("ar-") ||
    normalized === "ko" ||
    normalized.startsWith("ko-") ||
    normalized === "it" ||
    normalized.startsWith("it-") ||
    normalized === "de" ||
    normalized.startsWith("de-") ||
    normalized === "fr" ||
    normalized.startsWith("fr-") ||
    normalized === "es" ||
    normalized.startsWith("es-") ||
    normalized === "zh" ||
    normalized.startsWith("zh-")
  );
}

export async function changeI18nLocale(
  instance: I18nInstance,
  locale: string,
): Promise<SupportedLocale> {
  const lng = resolveLocale(locale);
  await instance.changeLanguage(lng);
  return lng;
}
