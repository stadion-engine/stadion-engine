// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import {
  createI18n,
  defaultLocale,
  isSupportedLocale,
  localeDisplayNames,
  resolveLocale,
  supportedLocales,
} from "./index.js";

describe("createI18n", () => {
  it("defaults to English", async () => {
    const i18n = await createI18n();
    expect(i18n.language).toBe(defaultLocale);
    expect(i18n.t("cli.banner")).toContain("pre-alpha");
  });

  it("loads Brazilian Portuguese strings via pt and pt-BR", async () => {
    const pt = await createI18n({ locale: "pt" });
    expect(pt.t("cli.banner")).toContain("pré-alfa");
    expect(pt.t("locale.pt")).toContain("Brasil");

    const ptBr = await createI18n({ locale: "pt-BR" });
    expect(ptBr.language).toBe("pt");
    expect(ptBr.t("desktop.continue")).toBe("Avançar dia");
  });

  it("loads Japanese strings via ja and ja-JP", async () => {
    const ja = await createI18n({ locale: "ja" });
    expect(ja.t("cli.banner")).toContain("プレアルファ");
    expect(ja.t("locale.ja")).toBe("日本語");

    const jaJp = await createI18n({ locale: "ja-JP" });
    expect(jaJp.language).toBe("ja");
    expect(jaJp.t("desktop.continue")).toBe("翌日へ進む");
  });

  it("loads every added locale via its code and regional tag", async () => {
    const cases: [string, string, string][] = [
      ["ar", "ar-SA", "ar"],
      ["zh-Hans", "zh-CN", "zh-Hans"],
      ["ko", "ko-KR", "ko"],
      ["it", "it-IT", "it"],
      ["de", "de-DE", "de"],
      ["fr", "fr-FR", "fr"],
      ["es", "es-ES", "es"],
    ];
    for (const [code, tag, expected] of cases) {
      const direct = await createI18n({ locale: code });
      expect(direct.language).toBe(expected);
      expect(direct.t("cli.noSaves")).not.toBe("No saves found.");
      const regional = await createI18n({ locale: tag });
      expect(regional.language).toBe(expected);
    }
  });

  it("falls back to English for unknown locales", async () => {
    const i18n = await createI18n({ locale: "xx" });
    expect(i18n.language).toBe(defaultLocale);
  });

  it("keeps language names as endonyms in every locale file", async () => {
    for (const uiLocale of supportedLocales) {
      const i18n = await createI18n({ locale: uiLocale });
      for (const code of supportedLocales) {
        expect(i18n.t(`locale.${code}`)).toBe(localeDisplayNames[code]);
      }
      expect(i18n.t("locale.label").trim().length).toBeGreaterThan(0);
    }
  });

  it("maintains key, array length, and placeholder parity with en across all locales", async () => {
    const collectLeaves = (obj: unknown, prefix = ""): Record<string, string> => {
      if (Array.isArray(obj)) {
        return obj.reduce<Record<string, string>>(
          (acc, item, idx) => Object.assign(acc, collectLeaves(item, `${prefix}[${idx}]`)),
          {},
        );
      }
      if (obj && typeof obj === "object") {
        return Object.entries(obj).reduce<Record<string, string>>(
          (acc, [key, value]) =>
            Object.assign(acc, collectLeaves(value, prefix ? `${prefix}.${key}` : key)),
          {},
        );
      }
      return { [prefix]: String(obj) };
    };
    const placeholders = (text: string): string[] =>
      (text.match(/\{\{[^}]+\}\}/g) ?? []).slice().sort();

    const enI18n = await createI18n({ locale: defaultLocale });
    const enLeaves = collectLeaves(enI18n.getResourceBundle(defaultLocale, "common"));
    const enKeys = Object.keys(enLeaves).sort();

    for (const code of supportedLocales) {
      const instance = await createI18n({ locale: code });
      const leaves = collectLeaves(instance.getResourceBundle(code, "common"));
      expect(Object.keys(leaves).sort(), `keys for ${code}`).toEqual(enKeys);
      for (const key of enKeys) {
        expect(placeholders(leaves[key] ?? ""), `placeholders for ${code}:${key}`).toEqual(
          placeholders(enLeaves[key] ?? ""),
        );
      }
    }
  });
});

describe("resolveLocale", () => {
  it("maps regional tags to supported codes", () => {
    expect(resolveLocale("pt-BR")).toBe("pt");
    expect(resolveLocale("pt_br")).toBe("pt");
    expect(resolveLocale("en-US")).toBe("en");
    expect(resolveLocale("ja-JP")).toBe("ja");
    expect(resolveLocale("ja_jp")).toBe("ja");
    expect(resolveLocale("ar")).toBe("ar");
    expect(resolveLocale("ar-SA")).toBe("ar");
    expect(resolveLocale("zh-Hans")).toBe("zh-Hans");
    expect(resolveLocale("zh-CN")).toBe("zh-Hans");
    expect(resolveLocale("zh")).toBe("zh-Hans");
    expect(resolveLocale("ko")).toBe("ko");
    expect(resolveLocale("ko-KR")).toBe("ko");
    expect(resolveLocale("it")).toBe("it");
    expect(resolveLocale("it-IT")).toBe("it");
    expect(resolveLocale("de")).toBe("de");
    expect(resolveLocale("de-DE")).toBe("de");
    expect(resolveLocale("fr")).toBe("fr");
    expect(resolveLocale("fr-FR")).toBe("fr");
    expect(resolveLocale("es")).toBe("es");
    expect(resolveLocale("es-ES")).toBe("es");
    expect(resolveLocale("es-MX")).toBe("es");
  });
});

describe("isSupportedLocale", () => {
  it("accepts known locales only", () => {
    expect(isSupportedLocale("en")).toBe(true);
    expect(isSupportedLocale("pt")).toBe(true);
    expect(isSupportedLocale("pt-BR")).toBe(true);
    expect(isSupportedLocale("ja")).toBe(true);
    expect(isSupportedLocale("ja-JP")).toBe(true);
    for (const tag of [
      "ar",
      "ar-SA",
      "zh-Hans",
      "zh-CN",
      "zh",
      "ko",
      "ko-KR",
      "it",
      "it-IT",
      "de",
      "de-DE",
      "fr",
      "fr-FR",
      "es",
      "es-ES",
    ]) {
      expect(isSupportedLocale(tag)).toBe(true);
    }
    expect(isSupportedLocale("xx")).toBe(false);
  });
});
