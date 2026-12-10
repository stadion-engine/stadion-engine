// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  executeTransfer,
  type AthleteId,
  type Fixture,
  type ParticipantId,
  type TransferDeal,
} from "@stadion-engine/kernel";
import { recordTransferFees, type FinanceLedgerEntry } from "./finance-ledger.js";
import type { FootballUniverse } from "./generate.js";
import { estimateFootballMarketValue, type MarketEvent } from "./market-ai.js";

/** Minimum squad size before a club may sell a player. */
export const MIN_SQUAD_FOR_SALE = 14;

/**
 * Fee for manual buy/sell — same as {@link estimateFootballMarketValue}
 * so AI and human deals share one price scale.
 */
export function manualFootballTransferFee(
  athlete: NonNullable<FootballUniverse["athletes"][string]>,
  seasonYear: number,
): number {
  return estimateFootballMarketValue(athlete, seasonYear);
}

/** Campaign fields required for manual transfers (avoids importing season.ts). */
export interface ManualTransferCampaign {
  phase: "playing" | "ended";
  fixtures: Fixture[];
  nextRound: number;
  winterRound: number;
  winterDone: boolean;
  /** Present on calendar-day campaigns. */
  currentDate?: string;
  seasonStartDate?: string;
  winterDate?: string;
  universe: FootballUniverse;
  marketEvents: MarketEvent[];
  financeLedger?: FinanceLedgerEntry[];
}

export type ManualTransferResult = { ok: true; event: MarketEvent } | { ok: false; reason: string };

function lastPlayedRound(fixtures: readonly Fixture[]): number {
  let max = 0;
  for (const fixture of fixtures) {
    if (fixture.result && fixture.round > max) max = fixture.round;
  }
  return max;
}

/**
 * Summer window: before any matchday is played.
 * Winter window: campaign is on the winter round and the AI window has not run yet.
 */
export function isFootballTransferWindowOpen(campaign: ManualTransferCampaign): boolean {
  if (campaign.phase !== "playing") return false;
  if (lastPlayedRound(campaign.fixtures) === 0) return true;
  if (
    campaign.currentDate !== undefined &&
    campaign.winterDate !== undefined &&
    campaign.currentDate === campaign.winterDate &&
    !campaign.winterDone
  ) {
    return true;
  }
  return campaign.nextRound === campaign.winterRound && !campaign.winterDone;
}

function suggestedWage(universe: FootballUniverse, athleteId: AthleteId): number {
  const athlete = universe.athletes[athleteId];
  if (!athlete) return 0;
  return Math.round((athlete.contract?.wage ?? athlete.currentAbility * 40) * 1.1);
}

function findClub(universe: FootballUniverse, clubId: ParticipantId) {
  return universe.participants.find((participant) => participant.id === clubId);
}

function asAthleteId(id: string): AthleteId {
  return id as AthleteId;
}

function asParticipantId(id: string): ParticipantId {
  return id as ParticipantId;
}

/**
 * Focus club buys an athlete from another club at estimated market value.
 * Mutates the campaign universe in place when successful.
 */
export function buyFootballAthlete(
  campaign: ManualTransferCampaign,
  options: { buyerId: string; athleteId: string },
): ManualTransferResult {
  if (!isFootballTransferWindowOpen(campaign)) {
    return { ok: false, reason: "transfer window is closed" };
  }

  const { universe } = campaign;
  const athleteId = asAthleteId(options.athleteId);
  const buyerId = asParticipantId(options.buyerId);
  const athlete = universe.athletes[athleteId];
  if (!athlete) return { ok: false, reason: "athlete not found" };

  const buyer = findClub(universe, buyerId);
  if (!buyer) return { ok: false, reason: "buyer not found" };

  const sellerId = athlete.contract?.participantId;
  if (!sellerId) return { ok: false, reason: "athlete has no club" };
  if (sellerId === buyerId) {
    return { ok: false, reason: "buyer already owns athlete" };
  }

  const seller = findClub(universe, sellerId);
  if (!seller) return { ok: false, reason: "seller not found" };
  if (!seller.squad.includes(athleteId)) {
    return { ok: false, reason: "seller does not own athlete" };
  }
  if (seller.squad.length <= MIN_SQUAD_FOR_SALE) {
    return { ok: false, reason: "seller squad too small" };
  }

  const fee = manualFootballTransferFee(athlete, universe.seasonYear);
  const wage = suggestedWage(universe, athleteId);
  const deal: TransferDeal = {
    athleteId,
    sellerId,
    buyerId,
    fee,
    wage,
    expiresOn: `${universe.seasonYear + 3}-06-30`,
  };

  const result = executeTransfer({
    participants: universe.participants,
    athletes: universe.athletes,
    deal,
  });
  if (!result.ok) return result;

  const event: MarketEvent = {
    kind: "transfer",
    athleteId: athlete.id,
    athleteName: athlete.name,
    fromId: sellerId,
    toId: buyerId,
    fee,
    wage,
    detail: `${buyer.name} signed ${athlete.name} from ${seller.name} for ${fee}`,
  };
  campaign.marketEvents.push(event);
  if (campaign.financeLedger) {
    recordTransferFees(campaign.financeLedger, {
      date: campaign.currentDate ?? campaign.seasonStartDate ?? `${universe.seasonYear}-07-01`,
      buyer,
      seller,
      fee,
      athleteId: athlete.id,
      athleteName: athlete.name,
    });
  }
  return { ok: true, event };
}

/**
 * Focus club sells an athlete to the richest other club that can afford the fee.
 * Mutates the campaign universe in place when successful.
 */
export function sellFootballAthlete(
  campaign: ManualTransferCampaign,
  options: { sellerId: string; athleteId: string },
): ManualTransferResult {
  if (!isFootballTransferWindowOpen(campaign)) {
    return { ok: false, reason: "transfer window is closed" };
  }

  const { universe } = campaign;
  const athleteId = asAthleteId(options.athleteId);
  const sellerId = asParticipantId(options.sellerId);
  const athlete = universe.athletes[athleteId];
  if (!athlete) return { ok: false, reason: "athlete not found" };

  const seller = findClub(universe, sellerId);
  if (!seller) return { ok: false, reason: "seller not found" };
  if (!seller.squad.includes(athleteId)) {
    return { ok: false, reason: "seller does not own athlete" };
  }
  if (seller.squad.length <= MIN_SQUAD_FOR_SALE) {
    return { ok: false, reason: "seller squad too small" };
  }

  const fee = manualFootballTransferFee(athlete, universe.seasonYear);
  const wage = suggestedWage(universe, athleteId);

  const buyers = [...universe.participants]
    .filter((participant) => participant.id !== sellerId)
    .filter(
      (participant) =>
        participant.finances.transferBudget >= fee && participant.finances.balance >= fee,
    )
    .sort(
      (a, b) =>
        b.finances.transferBudget - a.finances.transferBudget ||
        b.finances.balance - a.finances.balance ||
        a.id.localeCompare(b.id),
    );

  const buyer = buyers[0];
  if (!buyer) return { ok: false, reason: "no buyer can afford fee" };

  const deal: TransferDeal = {
    athleteId,
    sellerId,
    buyerId: buyer.id,
    fee,
    wage,
    expiresOn: `${universe.seasonYear + 3}-06-30`,
  };

  const result = executeTransfer({
    participants: universe.participants,
    athletes: universe.athletes,
    deal,
  });
  if (!result.ok) return result;

  const event: MarketEvent = {
    kind: "transfer",
    athleteId: athlete.id,
    athleteName: athlete.name,
    fromId: sellerId,
    toId: buyer.id,
    fee,
    wage,
    detail: `${buyer.name} signed ${athlete.name} from ${seller.name} for ${fee}`,
  };
  campaign.marketEvents.push(event);
  if (campaign.financeLedger) {
    recordTransferFees(campaign.financeLedger, {
      date: campaign.currentDate ?? campaign.seasonStartDate ?? `${universe.seasonYear}-07-01`,
      buyer,
      seller,
      fee,
      athleteId: athlete.id,
      athleteName: athlete.name,
    });
  }
  return { ok: true, event };
}
