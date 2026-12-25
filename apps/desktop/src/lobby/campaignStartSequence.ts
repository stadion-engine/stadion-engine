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

export interface CampaignStartSequenceOptions {
  simulateHistory?: boolean;
  /** Latest progress reported by the history simulation, if any. */
  historyProgress?: () => Partial<CampaignInitProgressEvent> | null;
}

/**
 * Plays the start sequence through to the last step.
 * A fast `work` does not skip steps. A failure stops the sequence.
 * If `work` is still running when the steps finish, the last step stays up until it settles.
 * When history is simulated, the history step stays up until the simulation finishes,
 * and only then does the sequence move to finalizing.
 */
export async function presentCampaignStart(
  report: (event: CampaignInitProgressEvent) => void,
  work: () => Promise<void>,
  sleep: (ms: number) => Promise<void> = delay,
  simulateHistory = false,
  options: CampaignStartSequenceOptions = {},
): Promise<void> {
  const phases = campaignStartPhases(simulateHistory);
  const total = phases.length;
  let failure: unknown;
  let finished = false;
  const settled = work().then(
    () => {
      finished = true;
      return "ok" as const;
    },
    (err: unknown) => {
      failure = err;
      finished = true;
      return "err" as const;
    },
  );

  const timedPhases = simulateHistory ? phases.slice(0, -1) : phases;
  for (let index = 0; index < timedPhases.length; index += 1) {
    if (failure !== undefined) throw failure;
    const phase = timedPhases[index]!;
    if (simulateHistory && phase === "simulating_history") {
      report({
        phase,
        current: index,
        total,
        ...(options.historyProgress?.() ?? {}),
      });
      while (!finished) {
        await sleep(200);
        report({
          phase,
          current: index,
          total,
          ...(options.historyProgress?.() ?? {}),
        });
      }
      break;
    }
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
