// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { createFootballCampaign, advanceFootballMatchday } from "./season.js";
import { financeEntriesForClub } from "./finance-ledger.js";

describe("finance ledger", () => {
  it("seeds projected past + opening balances and records matchday cashflow", () => {
    const campaign = createFootballCampaign({ seed: 17, teams: 4 });
    const clubId = campaign.universe.participants[0]!.id;
    const seeded = financeEntriesForClub(campaign.financeLedger, clubId);
    expect(seeded.length).toBeGreaterThan(1);
    expect(seeded.some((entry) => entry.kind === "projected")).toBe(true);
    expect(seeded.at(-1)?.kind).toBe("opening");
    expect(seeded.at(-1)?.balanceAfter).toBe(
      campaign.universe.participants.find((club) => club.id === clubId)?.finances.balance,
    );

    advanceFootballMatchday(campaign);

    const entries = financeEntriesForClub(campaign.financeLedger, clubId);
    expect(entries.some((entry) => entry.kind === "matchday" || entry.kind === "wages")).toBe(true);
    const last = entries.at(-1);
    expect(last?.balanceAfter).toBe(
      campaign.universe.participants.find((club) => club.id === clubId)?.finances.balance,
    );
  });
});
