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

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Cheap monogram crest for lobby lists — avoids procedural SVG for every club. */
function placeholderCrest(label: string): ClubCrestView {
  const text = escapeXml((label.trim().slice(0, 3) || "?").toUpperCase());
  return {
    kind: "svg",
    markup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img"><rect width="64" height="64" rx="10" fill="#1f2933"/><text x="32" y="40" text-anchor="middle" fill="#e5e7eb" font-size="20" font-family="system-ui,sans-serif" font-weight="700">${text}</text></svg>`,
  };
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
  /** When false, skip procedural crest generation (lobby performance). */
  generateProcedural = true,
): LobbyClubOption {
  if (override?.crest) {
    const resolved = resolveClubGraphics({ id, name }, override);
    return {
      id,
      name,
      ...(shortName !== undefined ? { shortName } : {}),
      ...(code !== undefined ? { code } : {}),
      crest: toCrestView(resolved.crest),
    };
  }
  if (generateProcedural) {
    const resolved = resolveClubGraphics({ id, name }, override ?? null);
    return {
      id,
      name,
      ...(shortName !== undefined ? { shortName } : {}),
      ...(code !== undefined ? { code } : {}),
      crest: toCrestView(resolved.crest),
    };
  }
  return {
    id,
    name,
    ...(shortName !== undefined ? { shortName } : {}),
    ...(code !== undefined ? { code } : {}),
    crest: placeholderCrest(code || shortName || name),
  };
}

function sortByName(options: LobbyClubOption[]): LobbyClubOption[] {
  return [...options].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
}

/**
 * Club picker rows for a datapack.
 * Uses pack crest overrides when present; otherwise a cheap monogram so large
 * worlds do not generate thousands of procedural SVGs on the main thread.
 */
export function clubOptionsFromDataPack(pack: DataPack): LobbyClubOption[] {
  const overrides = packGraphicsToOverrides(pack.graphics);
  return sortByName(
    pack.teams.map((team) =>
      optionFor(
        team.id,
        team.name,
        overrides.get(team.id) ?? null,
        team.shortName,
        team.code,
        false,
      ),
    ),
  );
}

/** Club picker rows for a generated universe (deterministic crests from id + name). */
export function clubOptionsFromGenerated(seed: number, teamCount: number): LobbyClubOption[] {
  const universe = generateFootballUniverse(createRng(seed), {
    teamCount,
  });
  return sortByName(
    universe.participants.map((p) => optionFor(p.id, p.name, null, undefined, undefined, true)),
  );
}
