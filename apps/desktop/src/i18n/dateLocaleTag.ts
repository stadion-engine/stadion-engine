// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Map an internal locale code to a BCP 47 tag used for date/number formatting
 * and `document.documentElement.lang`. Regional variants map to their region so
 * dates render with the expected conventions (e.g. `pt` → `pt-BR`).
 */
export function dateLocaleTag(locale: string): string {
  switch (locale) {
    case "pt":
      return "pt-BR";
    case "ja":
      return "ja-JP";
    default:
      return "en-US";
  }
}
