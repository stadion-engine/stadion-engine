// SPDX-License-Identifier: AGPL-3.0-or-later
import { createRng } from "@stadion-engine/kernel";

/** Fisher-Yates shuffle. */
export function shuffle<T>(array: T[], rng?: ReturnType<typeof createRng>): T[] {
  const effectiveRng = rng ?? createRng(Date.now());
  const result = [...array];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(effectiveRng.next() * (i + 1));
    const tmp = result[i] as T;
    result[i] = result[j] as T;
    result[j] = tmp;
  }
  return result;
}
