// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { CampaignInitProgressEvent } from "../worker/messages";
import {
  CAMPAIGN_START_HISTORY_PHASES,
  CAMPAIGN_START_HOLD_MS,
  CAMPAIGN_START_PHASE_MS,
  CAMPAIGN_START_PHASES,
  presentCampaignStart,
} from "./campaignStartSequence";

describe("presentCampaignStart", () => {
  it("walks every phase even when the campaign is ready immediately", async () => {
    const events: CampaignInitProgressEvent[] = [];
    const sleeps: number[] = [];
    await presentCampaignStart(
      (event) => events.push(event),
      async () => {},
      async (ms) => {
        sleeps.push(ms);
      },
    );

    expect(events.map((event) => event.phase)).toEqual([...CAMPAIGN_START_PHASES, "finalizing"]);
    expect(events.map((event) => event.current)).toEqual([0, 1, 2, 3, 4]);
    expect(sleeps).toEqual([
      CAMPAIGN_START_PHASE_MS,
      CAMPAIGN_START_PHASE_MS,
      CAMPAIGN_START_PHASE_MS,
      CAMPAIGN_START_PHASE_MS,
      CAMPAIGN_START_HOLD_MS,
    ]);
  });

  it("stops the sequence when the campaign fails", async () => {
    const events: CampaignInitProgressEvent[] = [];
    await expect(
      presentCampaignStart(
        (event) => events.push(event),
        async () => {
          throw new Error("no nations");
        },
        async () => {},
      ),
    ).rejects.toThrow(/no nations/);
    expect(events).toHaveLength(1);
    expect(events[0]?.phase).toBe("building_universe");
  });

  it("adds the history phase when the save simulates earlier seasons", async () => {
    const events: CampaignInitProgressEvent[] = [];
    await presentCampaignStart(
      (event) => events.push(event),
      async () => {},
      async () => {},
      true,
    );
    expect(events.map((event) => event.phase)).toEqual([
      ...CAMPAIGN_START_HISTORY_PHASES,
      "finalizing",
    ]);
    expect(events.map((event) => event.current)).toEqual([0, 1, 2, 3, 4, 5]);
  });
});
