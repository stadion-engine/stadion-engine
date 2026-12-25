// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Club reputation from city population.
 *
 * Population grows on a logarithmic scale so the largest cities stay ahead
 * without leaving the rest of the league far behind. Squad ability follows
 * reputation, and a linear scale made São Paulo much stronger than every rival.
 * The position in the population ranking lowers reputation slightly.
 */
export function reputationFromPopulation(population: number, index: number): number {
  const size = Math.max(population, 10_000);
  const value = 4200 + 700 * Math.log10(size / 100_000) - index * 4;
  return Math.min(6200, Math.max(3600, Math.round(value)));
}
