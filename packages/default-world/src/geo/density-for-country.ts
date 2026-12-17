// SPDX-License-Identifier: AGPL-3.0-or-later
import { southAmericaDensityFor } from "./population-scale.js";
import { densityTierFor, TIER_DENSITY, type TierDensitySpec } from "./tiers.js";

/**
 * National pyramid density for a country.
 * South America (incl. Brazil) uses the Brazil population coefficient;
 * other nations keep the A/B/C football-weight tiers.
 */
export function densityForCountry(countryCode: string): TierDensitySpec {
  const sa = southAmericaDensityFor(countryCode);
  if (sa) return sa;
  return TIER_DENSITY[densityTierFor(countryCode)];
}
