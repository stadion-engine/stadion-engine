// SPDX-License-Identifier: AGPL-3.0-or-later
import { ATLAS_COUNTRIES, flagSrcForCode } from "@stadion-engine/default-world";
import { currentFlagSrc } from "./flagSrc";

const COUNTRY_NAMES = new Map(
  ATLAS_COUNTRIES.map((country) => [country.code.toUpperCase(), country.shortName ?? country.name]),
);

export function countryNameForCode(code: string): string {
  const upper = code.trim().toUpperCase();
  return COUNTRY_NAMES.get(upper) ?? upper;
}

/** Country flag shown beside a club in continental competitions. */
export function ClubCountryFlag({ code }: { code?: string | null }) {
  const normalized = code?.trim().toUpperCase();
  if (!normalized) return null;
  const name = countryNameForCode(normalized);
  const src = flagSrcForCode(normalized);
  if (!src) {
    return (
      <span className="club-country-flag club-country-flag--code" title={name}>
        {normalized}
      </span>
    );
  }
  return (
    <span className="club-country-flag" title={name}>
      <img
        src={currentFlagSrc(src)}
        alt={name}
        title={name}
        draggable={false}
        loading="lazy"
        decoding="async"
      />
    </span>
  );
}
