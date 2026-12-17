// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * English-style geographic feeder bridges (National League North/South analogue):
 * - When feeder count === promotion slots, each feeder champion promotes.
 * - Otherwise champions play a deterministic knockout for the slots.
 * - Relegated upper clubs return to their home geographic feeder.
 * - Feeder sizes are rebalanced into [min, max] via reserves, then nearest neighbor.
 */
import type { DataPackFeederBridge } from "@stadion-engine/data";
import {
  createEmptyStandings,
  createRng,
  type Competition,
  type Fixture,
  type ParticipantId,
  type Rng,
  type StandingRow,
} from "@stadion-engine/kernel";
import type { FootballUniverse } from "./generate.js";

/** Minimal campaign shape needed for feeder bridges (avoids season.ts import cycle). */
export interface FeederBridgeCampaign {
  universe: FootballUniverse;
  fixtures: Fixture[];
  standingsByCompetitionId: Record<string, StandingRow[]>;
  seasonSeed: number;
  feederBridges?: DataPackFeederBridge[];
}

function primaryStandingsKey(
  competition: Competition,
  standingsByCompetitionId: Readonly<Record<string, StandingRow[]>>,
): string {
  const sortedPhases = competition.calendar?.phases
    ? [...competition.calendar.phases].sort((a, b) => a.order - b.order)
    : [];
  const firstPhase = sortedPhases[0];
  if (firstPhase && firstPhase.format !== "groups") {
    const phaseId = `${competition.id}__PHASE__${firstPhase.name}`;
    if (standingsByCompetitionId[phaseId] !== undefined) return phaseId;
  }
  return competition.id;
}

function sortedTable(campaign: FeederBridgeCampaign, competition: Competition): StandingRow[] {
  const key = primaryStandingsKey(competition, campaign.standingsByCompetitionId);
  const table =
    campaign.standingsByCompetitionId[key] ??
    campaign.standingsByCompetitionId[competition.id] ??
    createEmptyStandings(competition.participantIds);
  return [...table].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    const gdA = a.scoreFor - a.scoreAgainst;
    const gdB = b.scoreFor - b.scoreAgainst;
    if (gdB !== gdA) return gdB - gdA;
    if (b.scoreFor !== a.scoreFor) return b.scoreFor - a.scoreFor;
    return String(a.participantId).localeCompare(String(b.participantId));
  });
}

function findCompetition(campaign: FeederBridgeCampaign, id: string): Competition | undefined {
  return campaign.universe.competitions.find(
    (c) => c.id === id || c.id.endsWith(`:${id}`) || c.id.endsWith(`_${id}`),
  );
}

function championOf(
  campaign: FeederBridgeCampaign,
  competition: Competition,
): ParticipantId | undefined {
  return sortedTable(campaign, competition)[0]?.participantId;
}

function bottomN(
  campaign: FeederBridgeCampaign,
  competition: Competition,
  n: number,
): ParticipantId[] {
  const sorted = sortedTable(campaign, competition);
  return sorted.slice(-n).map((row) => row.participantId);
}

function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Seeded knockout among champions until `slots` remain.
 * Higher table seeds get byes; match outcomes use RNG (home/away strength ignored — coin flip).
 */
function playoffPromote(
  seeds: Array<{ id: ParticipantId; points: number; gd: number; gf: number }>,
  slots: number,
  rng: Rng,
): ParticipantId[] {
  let remaining = [...seeds].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.gd !== a.gd) return b.gd - a.gd;
    if (b.gf !== a.gf) return b.gf - a.gf;
    return String(a.id).localeCompare(String(b.id));
  });

  while (remaining.length > slots) {
    const next: typeof remaining = [];
    // Pair from outside in: 1 vs last, 2 vs last-1, …
    let i = 0;
    let j = remaining.length - 1;
    const odd = remaining.length % 2 === 1;
    if (odd) {
      // Best seed gets a bye.
      next.push(remaining[0]!);
      i = 1;
    }
    while (i < j) {
      const home = remaining[i]!;
      const away = remaining[j]!;
      const winner = rng.next() < 0.5 ? home : away;
      next.push(winner);
      i += 1;
      j -= 1;
    }
    remaining = next;
  }
  return remaining.slice(0, slots).map((r) => r.id);
}

function feederCodeForCompetition(
  bridge: DataPackFeederBridge,
  competitionId: string,
): string | undefined {
  // Prefer longest known feeder codes on this bridge (NORTH-EAST before NORTH).
  const normalized = competitionId.toUpperCase().replace(/_/g, "-");
  const known = [
    ...Object.keys(bridge.reserveTeamIdsByRf),
    ...Object.keys(bridge.adjacencyByRf ?? {}),
    ...Object.values(bridge.homeRfByTeamId),
  ];
  const unique = [...new Set(known)].sort((a, b) => b.length - a.length);
  for (const code of unique) {
    const needle = code.toUpperCase().replace(/_/g, "-");
    if (needle && normalized.includes(needle)) return code;
  }
  // Fallback: prefer longest geo tokens (…-NORTH-EAST before …-NORTH before NORTH).
  const m =
    /-(NORTH-EAST-NORTH-EAST|NORTH-EAST-NORTH-WEST|NORTH-EAST-SOUTH-EAST|NORTH-EAST-SOUTH-WEST|NORTH-WEST-NORTH-EAST|NORTH-WEST-NORTH-WEST|NORTH-WEST-SOUTH-EAST|NORTH-WEST-SOUTH-WEST|SOUTH-EAST-NORTH-EAST|SOUTH-EAST-NORTH-WEST|SOUTH-EAST-SOUTH-EAST|SOUTH-EAST-SOUTH-WEST|SOUTH-WEST-NORTH-EAST|SOUTH-WEST-NORTH-WEST|SOUTH-WEST-SOUTH-EAST|SOUTH-WEST-SOUTH-WEST|NORTH-EAST-NORTH|NORTH-EAST-SOUTH|NORTH-WEST-NORTH|NORTH-WEST-SOUTH|SOUTH-EAST-NORTH|SOUTH-EAST-SOUTH|SOUTH-WEST-NORTH|SOUTH-WEST-SOUTH|NORTH-EAST|NORTH-WEST|SOUTH-EAST|SOUTH-WEST|NORTH|SOUTH)(?:_|-|$)/i.exec(
      normalized,
    );
  if (m?.[1]) return m[1]!.toUpperCase();
  return undefined;
}

function rebalanceFeeders(
  bridge: DataPackFeederBridge,
  feeders: Competition[],
  reservePool: Map<string, string[]>,
): void {
  const coords = bridge.teamCoordsByTeamId ?? {};
  const codeOf = (comp: Competition): string =>
    feederCodeForCompetition(bridge, comp.id) ??
    bridge.homeRfByTeamId[String(comp.participantIds[0] ?? "")] ??
    comp.id;

  // Fill undersized from own reserves first.
  for (const feeder of feeders) {
    const code = codeOf(feeder);
    const reserves = reservePool.get(code) ?? [];
    while (feeder.participantIds.length < bridge.rfSizeMin && reserves.length > 0) {
      const next = reserves.shift()!;
      if (feeder.participantIds.some((id) => String(id) === next)) continue;
      // Skip if already in another feeder or the upper division — caller should have cleaned.
      feeder.participantIds = [...feeder.participantIds, next as ParticipantId];
    }
    reservePool.set(code, reserves);
  }

  // Still short: borrow nearest club from an oversized neighbor (by lat/lon).
  for (const feeder of feeders) {
    const code = codeOf(feeder);
    const neighbors = bridge.adjacencyByRf?.[code] ?? [];
    while (feeder.participantIds.length < bridge.rfSizeMin) {
      let borrowed: { teamId: string; from: Competition } | undefined;
      let bestDist = Number.POSITIVE_INFINITY;
      const targetCentroid = centroidOf(feeder.participantIds.map(String), coords);
      for (const neighborCode of neighbors) {
        const donor = feeders.find((f) => codeOf(f) === neighborCode);
        if (!donor || donor.participantIds.length <= bridge.rfSizeMin) continue;
        for (const pid of donor.participantIds) {
          const id = String(pid);
          const c = coords[id];
          if (!c || !targetCentroid) continue;
          const d = haversineKm(c, targetCentroid);
          if (d < bestDist) {
            bestDist = d;
            borrowed = { teamId: id, from: donor };
          }
        }
        // Fallback without coords: lowest reputation / last id.
        if (!borrowed && donor.participantIds.length > bridge.rfSizeMin) {
          const last = String(donor.participantIds[donor.participantIds.length - 1]!);
          borrowed = { teamId: last, from: donor };
        }
      }
      if (!borrowed) break;
      borrowed.from.participantIds = borrowed.from.participantIds.filter(
        (id) => String(id) !== borrowed!.teamId,
      ) as ParticipantId[];
      feeder.participantIds = [...feeder.participantIds, borrowed.teamId as ParticipantId];
    }
  }

  // Trim oversized into own reserve pool.
  for (const feeder of feeders) {
    const code = codeOf(feeder);
    const reserves = reservePool.get(code) ?? [];
    while (feeder.participantIds.length > bridge.rfSizeMax) {
      // Drop the geographically outermost / last participant into reserves.
      let dropIdx = feeder.participantIds.length - 1;
      const centroid = centroidOf(feeder.participantIds.map(String), coords);
      if (centroid) {
        let best = -1;
        for (let i = 0; i < feeder.participantIds.length; i += 1) {
          const c = coords[String(feeder.participantIds[i]!)];
          if (!c) continue;
          const d = haversineKm(c, centroid);
          if (d > best) {
            best = d;
            dropIdx = i;
          }
        }
      }
      const [dropped] = feeder.participantIds.splice(dropIdx, 1);
      if (dropped) reserves.push(String(dropped));
    }
    reservePool.set(code, reserves);
  }
}

function centroidOf(
  teamIds: readonly string[],
  coords: Record<string, { lat: number; lon: number }>,
): { lat: number; lon: number } | undefined {
  let n = 0;
  let lat = 0;
  let lon = 0;
  for (const id of teamIds) {
    const c = coords[id];
    if (!c) continue;
    lat += c.lat;
    lon += c.lon;
    n += 1;
  }
  if (n === 0) return undefined;
  return { lat: lat / n, lon: lon / n };
}

/** Apply one English-style feeder bridge after same-pyramid promotion/relegation. */
export function applyFeederBridge(
  campaign: FeederBridgeCampaign,
  bridge: DataPackFeederBridge,
): void {
  const target = findCompetition(campaign, bridge.targetCompetitionId);
  if (!target || target.format.kind !== "roundRobin") return;

  const feeders = bridge.feederCompetitionIds
    .map((id) => findCompetition(campaign, id))
    .filter((c): c is Competition => Boolean(c && c.format.kind === "roundRobin"));
  if (feeders.length < 2) return;

  const slots = bridge.promotionSlots;
  const championSeeds: Array<{
    id: ParticipantId;
    points: number;
    gd: number;
    gf: number;
    feeder: Competition;
  }> = [];

  for (const feeder of feeders) {
    const champ = championOf(campaign, feeder);
    if (!champ) continue;
    const row = sortedTable(campaign, feeder)[0];
    championSeeds.push({
      id: champ,
      points: row?.points ?? 0,
      gd: (row?.scoreFor ?? 0) - (row?.scoreAgainst ?? 0),
      gf: row?.scoreFor ?? 0,
      feeder,
    });
  }
  if (championSeeds.length === 0) return;

  const rng = createRng((campaign.seasonSeed ^ 0xfeedb10c) >>> 0);
  let promoted: ParticipantId[];
  if (championSeeds.length <= slots) {
    promoted = championSeeds.map((c) => c.id);
  } else if (feeders.length === slots) {
    // England North/South classic: each feeder champion goes up.
    promoted = championSeeds.map((c) => c.id).slice(0, slots);
  } else {
    promoted = playoffPromote(championSeeds, slots, rng);
  }

  const relegated = bottomN(campaign, target, bridge.relegationSlots);
  if (relegated.length === 0 || promoted.length === 0) return;

  // Swap into target.
  const targetSet = new Set(target.participantIds.map(String));
  for (const id of relegated) targetSet.delete(String(id));
  for (const id of promoted) targetSet.add(String(id));
  target.participantIds = [...targetSet] as ParticipantId[];

  // Remove promoted from their feeders; add relegated to home geo feeder.
  const reservePool = new Map<string, string[]>();
  for (const [code, ids] of Object.entries(bridge.reserveTeamIdsByRf)) {
    reservePool.set(code, [...ids]);
  }

  for (const seed of championSeeds) {
    if (!promoted.some((p) => String(p) === String(seed.id))) continue;
    seed.feeder.participantIds = seed.feeder.participantIds.filter(
      (id) => String(id) !== String(seed.id),
    ) as ParticipantId[];
  }

  for (const id of relegated) {
    const home = bridge.homeRfByTeamId[String(id)];
    const dest =
      (home && feeders.find((f) => feederCodeForCompetition(bridge, f.id) === home)) || feeders[0]!;
    if (!dest.participantIds.some((p) => String(p) === String(id))) {
      dest.participantIds = [...dest.participantIds, id];
    }
    // Ensure they are not sitting in a reserve list.
    if (home) {
      const reserves = reservePool.get(home) ?? [];
      reservePool.set(
        home,
        reserves.filter((r) => r !== String(id)),
      );
    }
  }

  // Clear any club that somehow remains in both target and a feeder.
  const upperIds = new Set(target.participantIds.map(String));
  for (const feeder of feeders) {
    feeder.participantIds = feeder.participantIds.filter(
      (id) => !upperIds.has(String(id)),
    ) as ParticipantId[];
  }

  rebalanceFeeders(bridge, feeders, reservePool);
}

/** Apply all feeder bridges declared on the campaign / pack. */
export function applyRegionalFeederBridges(campaign: FeederBridgeCampaign): void {
  const bridges = campaign.feederBridges;
  if (!bridges || bridges.length === 0) return;
  for (const bridge of bridges) {
    applyFeederBridge(campaign, bridge);
  }
}
