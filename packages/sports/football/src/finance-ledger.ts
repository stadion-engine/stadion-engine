// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Participant } from "@stadion-engine/kernel";
import { addDaysIso } from "./dates.js";
import type { MarketEvent } from "./market-ai.js";

export type FinanceEntryKind =
  "opening" | "projected" | "matchday" | "wages" | "transfer_in" | "transfer_out";

export interface FinanceLedgerEntry {
  id: string;
  date: string;
  clubId: string;
  kind: FinanceEntryKind;
  /** Signed cash delta (+ income, − expense). Opening/projected anchors use 0. */
  amount: number;
  balanceAfter: number;
  label: string;
  counterpartyId?: string;
  athleteId?: string;
}

const MAX_LEDGER_ENTRIES = 4_000;
/** Weekly projected points before season start (chart backstory). */
const PROJECTED_WEEKS = 16;

let entrySeq = 0;

function nextEntryId(date: string, clubId: string): string {
  entrySeq += 1;
  return `${date}:${clubId}:${entrySeq}`;
}

function hashClub(clubId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < clubId.length; i += 1) {
    hash ^= clubId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Fictional weekly balances leading up to the true opening balance so new
 * campaigns already show a chart curve (not a single flat point).
 */
function projectedPastForClub(club: Participant, seasonStartDate: string): FinanceLedgerEntry[] {
  const end = Math.max(0, Math.round(club.finances.balance));
  const hash = hashClub(String(club.id));
  const startFactor = 0.68 + (hash % 40) / 100; // 0.68 … 1.07
  let balance = Math.max(0, Math.round(end * startFactor));
  const noiseScale = Math.max(12_000, Math.round(Math.abs(end) * 0.035));
  const entries: FinanceLedgerEntry[] = [];

  for (let week = 0; week < PROJECTED_WEEKS; week += 1) {
    const date = addDaysIso(seasonStartDate, -((PROJECTED_WEEKS - week) * 7));
    if (week > 0) {
      const remaining = PROJECTED_WEEKS - week;
      const pull = (end - balance) / Math.max(1, remaining);
      const jitter =
        ((((hash >>> (week % 16)) & 255) / 255) * 2 - 1) * noiseScale * (0.35 + (week % 3) * 0.15);
      const delta = Math.round(pull + jitter);
      balance = Math.max(0, balance + delta);
      entries.push({
        id: nextEntryId(date, club.id),
        date,
        clubId: club.id,
        kind: "projected",
        amount: delta,
        balanceAfter: balance,
        label: "Projected history",
      });
    } else {
      entries.push({
        id: nextEntryId(date, club.id),
        date,
        clubId: club.id,
        kind: "projected",
        amount: 0,
        balanceAfter: balance,
        label: "Projected history",
      });
    }
  }

  entries.push({
    id: nextEntryId(seasonStartDate, club.id),
    date: seasonStartDate,
    clubId: club.id,
    kind: "opening",
    amount: 0,
    balanceAfter: end,
    label: "Opening balance",
  });

  return entries;
}

/**
 * Opening snapshot plus a short projected past for every club after the
 * summer window settles — gives the finances chart an immediate history.
 */
export function seedOpeningFinanceLedger(
  participants: readonly Participant[],
  date: string,
): FinanceLedgerEntry[] {
  return participants.flatMap((club) => projectedPastForClub(club, date));
}

export function appendFinanceEntry(
  ledger: FinanceLedgerEntry[],
  entry: Omit<FinanceLedgerEntry, "id">,
): FinanceLedgerEntry {
  const full: FinanceLedgerEntry = {
    ...entry,
    id: nextEntryId(entry.date, entry.clubId),
  };
  ledger.push(full);
  if (ledger.length > MAX_LEDGER_ENTRIES) {
    ledger.splice(0, ledger.length - MAX_LEDGER_ENTRIES);
  }
  return full;
}

/** Record matchday gate/broadcast credit for the home club. */
export function recordMatchdayRevenue(
  ledger: FinanceLedgerEntry[],
  options: {
    date: string;
    home: Participant;
    awayName: string;
    amount: number;
  },
): void {
  if (options.amount <= 0) return;
  appendFinanceEntry(ledger, {
    date: options.date,
    clubId: options.home.id,
    kind: "matchday",
    amount: options.amount,
    balanceAfter: options.home.finances.balance,
    label: `Matchday vs ${options.awayName}`,
    counterpartyId: undefined,
  });
}

/** Record a matchday wage slice for a club. */
export function recordWagePayment(
  ledger: FinanceLedgerEntry[],
  options: {
    date: string;
    club: Participant;
    amount: number;
  },
): void {
  if (options.amount <= 0) return;
  appendFinanceEntry(ledger, {
    date: options.date,
    clubId: options.club.id,
    kind: "wages",
    amount: -options.amount,
    balanceAfter: options.club.finances.balance,
    label: "Squad wages",
  });
}

/** Record transfer fee cash movements for buyer and seller. */
export function recordTransferFees(
  ledger: FinanceLedgerEntry[],
  options: {
    date: string;
    buyer: Participant;
    seller: Participant;
    fee: number;
    athleteId: string;
    athleteName: string;
  },
): void {
  const { date, buyer, seller, fee, athleteId, athleteName } = options;
  if (fee <= 0) return;

  appendFinanceEntry(ledger, {
    date,
    clubId: buyer.id,
    kind: "transfer_out",
    amount: -fee,
    balanceAfter: buyer.finances.balance,
    label: `Signed ${athleteName}`,
    counterpartyId: seller.id,
    athleteId,
  });

  appendFinanceEntry(ledger, {
    date,
    clubId: seller.id,
    kind: "transfer_in",
    amount: fee,
    balanceAfter: seller.finances.balance,
    label: `Sold ${athleteName}`,
    counterpartyId: buyer.id,
    athleteId,
  });
}

/** Apply AI/manual market transfer events onto the ledger using current balances. */
export function recordMarketTransferEvents(
  ledger: FinanceLedgerEntry[],
  participants: readonly Participant[],
  events: readonly MarketEvent[],
  date: string,
): void {
  const byId = new Map(participants.map((club) => [String(club.id), club]));
  for (const event of events) {
    if (event.kind !== "transfer" || !event.fee || event.fee <= 0) continue;
    if (!event.fromId || !event.toId || !event.athleteId) continue;
    const seller = byId.get(String(event.fromId));
    const buyer = byId.get(String(event.toId));
    if (!seller || !buyer) continue;
    recordTransferFees(ledger, {
      date,
      buyer,
      seller,
      fee: event.fee,
      athleteId: event.athleteId,
      athleteName: event.athleteName,
    });
  }
}

export function financeEntriesForClub(
  ledger: readonly FinanceLedgerEntry[],
  clubId: string,
): FinanceLedgerEntry[] {
  return ledger.filter((entry) => entry.clubId === clubId);
}
