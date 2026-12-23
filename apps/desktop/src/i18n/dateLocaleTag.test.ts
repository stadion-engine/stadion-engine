// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { dateLocaleTag } from "./dateLocaleTag.js";

describe("dateLocaleTag", () => {
  it("maps supported locales to regional BCP 47 tags", () => {
    expect(dateLocaleTag("en")).toBe("en-US");
    expect(dateLocaleTag("pt")).toBe("pt-BR");
    expect(dateLocaleTag("ja")).toBe("ja-JP");
    expect(dateLocaleTag("ar")).toBe("ar");
    expect(dateLocaleTag("zh-Hans")).toBe("zh-CN");
    expect(dateLocaleTag("ko")).toBe("ko-KR");
    expect(dateLocaleTag("it")).toBe("it-IT");
    expect(dateLocaleTag("de")).toBe("de-DE");
    expect(dateLocaleTag("fr")).toBe("fr-FR");
    expect(dateLocaleTag("es")).toBe("es-ES");
  });

  it("falls back to en-US for unknown codes", () => {
    expect(dateLocaleTag("xx")).toBe("en-US");
    expect(dateLocaleTag("")).toBe("en-US");
  });
});
