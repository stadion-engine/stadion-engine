// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPackGraphicsEntry, DataPack } from "@stadion-engine/data";
import { generateFootballUniverse } from "@stadion-engine/football";
import {
  resolveClubGraphics,
  type ClubGraphicsOverride,
  type CrestAsset,
} from "@stadion-engine/graphics";
import { createRng } from "@stadion-engine/kernel";
import type { ClubCrestView } from "../worker/messages";

export interface LobbyClubOption {
  id: string;
  name: string;
  shortName?: string;
  code?: string;
  crest: ClubCrestView;
}

function toCrestView(crest: CrestAsset): ClubCrestView {
  return crest.kind === "image"
    ? { kind: "image", src: crest.src }
    : { kind: "svg", markup: crest.markup };
}

function packGraphicsToOverrides(
  entries: readonly DataPackGraphicsEntry[] | undefined,
): Map<string, ClubGraphicsOverride> {
  const map = new Map<string, ClubGraphicsOverride>();
  for (const entry of entries ?? []) {
    const override: ClubGraphicsOverride = { teamId: entry.teamId };
    if (entry.colors) override.colors = entry.colors;
    if (entry.crest?.kind === "svg" && entry.crest.markup) {
      override.crest = { kind: "svg", markup: entry.crest.markup };
    } else if (entry.crest?.kind === "image" && entry.crest.src) {
      override.crest = { kind: "image", src: entry.crest.src };
    }
    if (entry.kits) override.kits = entry.kits;
    map.set(entry.teamId, override);
  }
  return map;
}

function optionFor(
  id: string,
  name: string,
  override?: ClubGraphicsOverride | null,
  shortName?: string,
  code?: string,
): LobbyClubOption {
  const resolved = resolveClubGraphics({ id, name }, override ?? null);
  return {
    id,
    name,
    ...(shortName !== undefined ? { shortName } : {}),
    ...(code !== undefined ? { code } : {}),
    crest: toCrestView(resolved.crest),
  };
}

function sortByName(options: LobbyClubOption[]): LobbyClubOption[] {
  return [...options].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
}

/** Club picker rows for a datapack (pack logos when present, else procedural). */
export function clubOptionsFromDataPack(pack: DataPack): LobbyClubOption[] {
  const overrides = packGraphicsToOverrides(pack.graphics);
  return sortByName(
    pack.teams.map((team) =>
      optionFor(team.id, team.name, overrides.get(team.id) ?? null, team.shortName, team.code),
    ),
  );
}

/** Club picker rows for a generated universe (deterministic crests from id + name). */
export function clubOptionsFromGenerated(seed: number, teamCount: number): LobbyClubOption[] {
  const universe = generateFootballUniverse(createRng(seed), {
    teamCount,
    seasonYear: 2026,
  });
  return sortByName(
    universe.participants.map((participant) => optionFor(participant.id, participant.name)),
  );
}
