// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { allocatePackFolderName, sanitizePackFolderName } from "./exportPackFolderName";

describe("sanitizePackFolderName", () => {
  it("lowercases and strips unsafe characters", () => {
    expect(sanitizePackFolderName("Default Country BR")).toBe("default-country-br");
    expect(sanitizePackFolderName("  Foo/Bar\\Baz  ")).toBe("foo-bar-baz");
  });

  it("falls back when empty after sanitize", () => {
    expect(sanitizePackFolderName("!!!")).toBe("pack");
  });
});

describe("allocatePackFolderName", () => {
  it("uses base id when free", () => {
    expect(allocatePackFolderName("default-country-br", new Set())).toBe("default-country-br");
  });

  it("appends -modelo then -modelo-N on collisions", () => {
    const existing = new Set(["default-country-br"]);
    expect(allocatePackFolderName("default-country-br", existing)).toBe(
      "default-country-br-modelo",
    );
    existing.add("default-country-br-modelo");
    expect(allocatePackFolderName("default-country-br", existing)).toBe(
      "default-country-br-modelo-2",
    );
    existing.add("default-country-br-modelo-2");
    expect(allocatePackFolderName("default-country-br", existing)).toBe(
      "default-country-br-modelo-3",
    );
  });
});
