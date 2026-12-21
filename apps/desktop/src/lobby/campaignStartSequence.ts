// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CampaignInitProgressEvent, CampaignInitProgressPhase } from "../worker/messages";

export const CAMPAIGN_START_PHASES: readonly CampaignInitProgressPhase[] = [
  "building_universe",
  "transfer_window",
  "building_schedule",
  "finalizing",
];

export const CAMPAIGN_START_HISTORY_PHASES: readonly CampaignInitProgressPhase[] = [
  "building_universe",
  "transfer_window",
  "building_schedule",
  "simulating_history",
  "finalizing",
];

export function campaignStartPhases(
  simulateHistory: boolean,
): readonly CampaignInitProgressPhase[] {
  return simulateHistory ? CAMPAIGN_START_HISTORY_PHASES : CAMPAIGN_START_PHASES;
}

/** Long enough to read each step when the engine finishes immediately. */
export const CAMPAIGN_START_PHASE_MS = 850;
/** Beat after every step is marked done, before the modal closes. */
export const CAMPAIGN_START_HOLD_MS = 600;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Plays the start sequence through to the last step.
 * A fast `work` does not skip steps. A failure stops the sequence.
 * If `work` is still running when the steps finish, the last step stays up until it settles.
 */
export async function presentCampaignStart(
  report: (event: CampaignInitProgressEvent) => void,
  work: () => Promise<void>,
  sleep: (ms: number) => Promise<void> = delay,
  simulateHistory = false,
): Promise<void> {
  const phases = campaignStartPhases(simulateHistory);
  const total = phases.length;
  let failure: unknown;
  const settled = work().then(
    () => "ok" as const,
    (err: unknown) => {
      failure = err;
      return "err" as const;
    },
  );

  for (let index = 0; index < total; index += 1) {
    if (failure !== undefined) throw failure;
    const phase = phases[index]!;
    report({ phase, current: index, total });
    const step = sleep(CAMPAIGN_START_PHASE_MS);
    const raced = await Promise.race([
      step.then(() => "step" as const),
      settled.then((status) => (status === "err" ? ("err" as const) : ("ok" as const))),
    ]);
    if (raced === "err") throw failure;
    if (raced === "ok") await step;
  }

  const status = await settled;
  if (status === "err") throw failure;
  report({ phase: "finalizing", current: total, total });
  await sleep(CAMPAIGN_START_HOLD_MS);
}
