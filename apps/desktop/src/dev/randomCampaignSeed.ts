// SPDX-License-Identifier: AGPL-3.0-or-later

/** Positive 32-bit seed for campaign RNG (never zero). */
export function randomCampaignSeed(): number {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return (bytes[0]! % 2_147_483_646) + 1;
}
