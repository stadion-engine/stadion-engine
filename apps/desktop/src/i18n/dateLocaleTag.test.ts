// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { dateLocaleTag } from "./dateLocaleTag.js";

describe("dateLocaleTag", () => {
  it("maps supported locales to regional BCP 47 tags", () => {
    expect(dateLocaleTag("en")).toBe("en-US");
    expect(dateLocaleTag("pt")).toBe("pt-BR");
    expect(dateLocaleTag("ja")).toBe("ja-JP");
  });

  it("falls back to en-US for unknown codes", () => {
    expect(dateLocaleTag("de")).toBe("en-US");
    expect(dateLocaleTag("xx")).toBe("en-US");
    expect(dateLocaleTag("")).toBe("en-US");
  });
});
