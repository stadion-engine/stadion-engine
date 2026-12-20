// SPDX-License-Identifier: AGPL-3.0-or-later
import { formatMarketEventDetail } from "@stadion-engine/football";
import type { TFunction } from "@stadion-engine/i18n";
import {
  formatFixtureFirstLeg,
  formatFixturePens,
  formatFixtureScore,
} from "../fixtures/formatScore";
import type { SeasonView } from "../worker/messages";

export type InboxKind = "round" | "transfer" | "renewal" | "listed" | "season" | "window";

export interface InboxItem {
  id: string;
  kind: InboxKind;
  title: string;
  body: string;
  /** Higher = more recent within a derived snapshot. */
  sortKey: number;
}

/** Build a read-only inbox from the current season snapshot (no engine changes). */
export function deriveInbox(season: SeasonView, t: TFunction): InboxItem[] {
  const items: InboxItem[] = [];

  items.push({
    id: "season-start",
    kind: "season",
    title: season.packName
      ? t("desktop.inbox.seasonStartTitlePack", { packName: season.packName })
      : t("desktop.inbox.seasonStartTitleYear", { year: season.seasonYear }),
    body: t("desktop.inbox.seasonStartBody", {
      teams: season.teams,
      seed: season.seed,
    }),
    sortKey: 0,
  });

  const summerish = season.marketEvents.slice(0, Math.min(8, season.marketEvents.length));
  if (summerish.length > 0 && season.lastPlayedRound === 0) {
    items.push({
      id: "window-summer",
      kind: "window",
      title: t("desktop.inbox.windowTitle"),
      body: t("desktop.inbox.windowBody", { count: summerish.length }),
      sortKey: 1,
    });
  }

  for (let i = 0; i < season.marketEvents.length; i += 1) {
    const event = season.marketEvents[i]!;
    const kindLabel = t(`desktop.inbox.kind.${event.kind}`);
    items.push({
      id: `market-${i}-${event.athleteId}`,
      kind: event.kind,
      title: t("desktop.inbox.marketTitle", {
        kind: kindLabel,
        athleteName: event.athleteName,
      }),
      body: formatMarketEventDetail(event, t),
      sortKey: 1000 + i,
    });
  }

  if (season.lastPlayedRound > 0) {
    const round = season.lastPlayedRound;
    const fixtures = season.fixtures.filter((fixture) => fixture.round === round);
    const sep = t("desktop.inbox.roundScoreSep");
    const scores = fixtures
      .map((fixture) => {
        const played = formatFixtureScore(fixture) ?? "–";
        const pens = formatFixturePens(fixture);
        const firstLeg = formatFixtureFirstLeg(fixture);
        const score = [firstLeg ? `(${firstLeg})` : null, played, pens].filter(Boolean).join(" ");
        return t("desktop.inbox.roundScore", {
          home: fixture.homeName,
          score,
          away: fixture.awayName,
        });
      })
      .join(sep);
    items.push({
      id: `round-${round}`,
      kind: "round",
      title: t("desktop.inbox.roundTitle", { round }),
      body: scores || t("desktop.inbox.roundBodyFallback", { count: fixtures.length }),
      sortKey: 10_000 + round,
    });
  }

  if (season.phase === "ended") {
    const champion = season.standings[0];
    items.push({
      id: "season-end",
      kind: "season",
      title: t("desktop.inbox.seasonEndTitle"),
      body: champion
        ? t("desktop.inbox.seasonEndChampions", {
            name: champion.name,
            points: champion.points,
          })
        : t("desktop.inbox.seasonEndBody"),
      sortKey: 50_000,
    });
  }

  return items.sort((a, b) => b.sortKey - a.sortKey);
}
