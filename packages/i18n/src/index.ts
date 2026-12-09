// SPDX-License-Identifier: AGPL-3.0-or-later
import i18next, { type i18n as I18nInstance, type TFunction } from "i18next";
import enCommon from "./locales/en/common.json" with { type: "json" };
import ptCommon from "./locales/pt/common.json" with { type: "json" };
import jaCommon from "./locales/ja/common.json" with { type: "json" };

export const defaultLocale = "en" as const;
/** Internal locale codes. `pt` is Brazilian Portuguese (pt-BR), `ja` is Japanese. */
export const supportedLocales = ["en", "pt", "ja"] as const;
export type SupportedLocale = (typeof supportedLocales)[number];

/** Endonyms for the language picker — always the language’s own name, not translated. */
export const localeDisplayNames: Record<SupportedLocale, string> = {
  en: "English",
  pt: "Português (Brasil)",
  ja: "日本語",
};

export type { I18nInstance, TFunction };

export interface CreateI18nOptions {
  /** BCP 47 language tag (`en`, `pt`, `pt-BR`, `ja`, `ja-JP`, …). Falls back to `en` when unsupported. */
  locale?: string;
}

/**
 * Normalize tags like `pt-BR`, `pt_BR`, `pt-br` → `pt`, `ja-JP` → `ja`, `en-US` → `en`.
 */
export function resolveLocale(locale: string | undefined): SupportedLocale {
  if (!locale) return defaultLocale;
  const normalized = locale.trim().replaceAll("_", "-").toLowerCase();
  if (normalized === "pt" || normalized.startsWith("pt-")) return "pt";
  if (normalized === "ja" || normalized.startsWith("ja-")) return "ja";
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
    resources: {
      en: { common: enCommon },
      pt: { common: ptCommon },
      ja: { common: jaCommon },
    },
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
    normalized.startsWith("ja-")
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
