// SPDX-License-Identifier: AGPL-3.0-or-later

export const DEFAULT_AUTO_CONTINUE_SECONDS = 2;
export const AUTO_CONTINUE_SECOND_OPTIONS = [2, 5, 10] as const;

const STORAGE_KEY = "stadion.autoContinueSeconds";

export function clampAutoContinueSeconds(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_AUTO_CONTINUE_SECONDS;
  let best: number = AUTO_CONTINUE_SECOND_OPTIONS[0];
  let bestDistance = Math.abs(value - best);
  for (const option of AUTO_CONTINUE_SECOND_OPTIONS) {
    const distance = Math.abs(value - option);
    if (distance < bestDistance) {
      best = option;
      bestDistance = distance;
    }
  }
  return best;
}

export function readStoredAutoContinueSeconds(): number {
  if (typeof localStorage === "undefined") return DEFAULT_AUTO_CONTINUE_SECONDS;
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw == null || raw === "") return DEFAULT_AUTO_CONTINUE_SECONDS;
  return clampAutoContinueSeconds(Number(raw));
}

export function storeAutoContinueSeconds(seconds: number): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(STORAGE_KEY, String(clampAutoContinueSeconds(seconds)));
}

export function autoContinueDelayMs(seconds: number): number {
  return Math.round(clampAutoContinueSeconds(seconds) * 1000);
}

/** Auto Continue waits until the day can advance without a match-day decision. */
export function canAutoContinue(input: {
  enabled: boolean;
  busy: boolean;
  canContinue: boolean;
  isMatchDay: boolean;
  isDrawDay: boolean;
  dayAdvanceOpen: boolean;
  matchDayFlowOpen: boolean;
  cupDrawOpen: boolean;
  blocked: boolean;
  error: string | null;
}): boolean {
  return (
    input.enabled &&
    !input.busy &&
    input.canContinue &&
    !input.isMatchDay &&
    !input.isDrawDay &&
    !input.dayAdvanceOpen &&
    !input.matchDayFlowOpen &&
    !input.cupDrawOpen &&
    !input.blocked &&
    !input.error
  );
}
