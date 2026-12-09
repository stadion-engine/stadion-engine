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
  });
});

describe("isSupportedLocale", () => {
  it("accepts known locales only", () => {
    expect(isSupportedLocale("en")).toBe(true);
    expect(isSupportedLocale("pt")).toBe(true);
    expect(isSupportedLocale("pt-BR")).toBe(true);
    expect(isSupportedLocale("ja")).toBe(true);
    expect(isSupportedLocale("ja-JP")).toBe(true);
    expect(isSupportedLocale("de")).toBe(false);
  });
});
