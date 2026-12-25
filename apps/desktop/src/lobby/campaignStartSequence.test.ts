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
    expect(events.map((event) => event.phase)).toEqual([...CAMPAIGN_START_HISTORY_PHASES]);
    expect(events.map((event) => event.current)).toEqual([0, 1, 2, 3, 5]);
  });

  it("keeps the history step visible until the history simulation finishes", async () => {
    const events: CampaignInitProgressEvent[] = [];
    let finish: () => void = () => {};
    const work = new Promise<void>((resolve) => {
      finish = resolve;
    });
    let month = 1;
    const sequence = presentCampaignStart(
      (event) => events.push(event),
      () => work,
      undefined,
      true,
      {
        historyProgress: () => ({ historyMonth: month, historyYear: 2020 + month }),
      },
    );

    await new Promise((resolve) => setTimeout(resolve, CAMPAIGN_START_PHASE_MS * 3 + 150));
    expect(events.at(-1)?.phase).toBe("simulating_history");
    month = 3;
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(events.at(-1)?.phase).toBe("simulating_history");
    expect(events.at(-1)?.historyMonth).toBe(3);

    finish();
    await sequence;
    expect(events.at(-1)?.phase).toBe("finalizing");
    const historyStart = events.findIndex((event) => event.phase === "simulating_history");
    expect(
      events.slice(historyStart, -1).every((event) => event.phase === "simulating_history"),
    ).toBe(true);
  });
});
