// SPDX-License-Identifier: AGPL-3.0-or-later
import { ATLAS_COUNTRIES, flagSrcForCode } from "@stadion-engine/default-world";
import { countryNameForCode } from "./ClubCountryFlag";
import { currentFlagSrc } from "./flagSrc";
import { REGION_FLAG_NAMES } from "./regionFlagNames";

const COUNTRY_BY_FLAG_SRC = new Map<string, string>();
for (const country of ATLAS_COUNTRIES) {
  const src = flagSrcForCode(country.code);
  if (!src) continue;
  const path = currentFlagSrc(src);
  if (!COUNTRY_BY_FLAG_SRC.has(path)) {
    COUNTRY_BY_FLAG_SRC.set(path, countryNameForCode(country.code));
  }
}

/** Name of the country, state or region shown by a flag image, when the image is a flag. */
export function flagTooltipForSrc(src: string | undefined): string | undefined {
  if (!src) return undefined;
  const path = currentFlagSrc(src.split("?")[0] ?? src);
  const region = /\/flags\/regions\/[^/]+\/([^/]+)\.(?:webp|svg|png)$/.exec(path);
  if (region?.[1]) {
    const known = REGION_FLAG_NAMES[region[1]];
    if (known) return known;
    const raw = region[1].replace(/^[A-Z]{2,3}_/, "").replace(/-/g, " ");
    return raw.replace(/\b\p{L}/gu, (letter) => letter.toLocaleUpperCase());
  }
  if (path.includes("/flags/countries/")) {
    return COUNTRY_BY_FLAG_SRC.get(path);
  }
  return undefined;
}
