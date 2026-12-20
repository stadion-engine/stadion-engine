// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  ATLAS_COUNTRIES,
  flagAssetForCode,
  isBuiltinDefaultWorldPath,
  regionFlagSpec,
  renderFlagSvg,
} from "@stadion-engine/default-world";
import type { ClubCrestView } from "../worker/messages";
import type { UserDataPackEntry } from "../userData/listDataPacks";

const ATLAS_BY_CODE = new Map(ATLAS_COUNTRIES.map((c) => [c.code, c]));

function toFlagView(
  asset: { kind: string; markup?: string; src?: string } | null | undefined,
): ClubCrestView | null {
  if (!asset) return null;
  if (asset.kind === "image" && asset.src) return { kind: "image", src: asset.src };
  if (asset.kind === "svg" && asset.markup) return { kind: "svg", markup: asset.markup };
  return null;
}

/** Flag image or SVG for a pack entry scope, or null when unknown. */
export function flagViewForEntry(entry: UserDataPackEntry): ClubCrestView | null {
  const scopeCode = entry.scope?.code;
  if (scopeCode) {
    const shipped = toFlagView(flagAssetForCode(scopeCode));
    if (shipped) return shipped;
    const direct = ATLAS_BY_CODE.get(scopeCode);
    if (direct) return toFlagView(renderFlagSvg(direct.flag));
  }

  const countryCode = entry.scope?.countryCode;
  const regionKey = entry.scope?.code ?? entry.scope?.regionCode;
  if (countryCode && regionKey && regionKey !== countryCode) {
    const shipped = toFlagView(
      flagAssetForCode(regionKey) ?? flagAssetForCode(`${countryCode}-${regionKey}`),
    );
    if (shipped) return shipped;
    const parent = ATLAS_BY_CODE.get(countryCode);
    if (parent) return toFlagView(renderFlagSvg(regionFlagSpec(parent.flag, regionKey)));
  }

  if (countryCode) {
    const shipped = toFlagView(flagAssetForCode(countryCode));
    if (shipped) return shipped;
    const parent = ATLAS_BY_CODE.get(countryCode);
    if (parent) return toFlagView(renderFlagSvg(parent.flag));
  }

  return null;
}

/** Display title: regions keep the full place name; others prefer shortName. */
export function packEntryDisplayName(entry: UserDataPackEntry): string {
  if (entry.type === "region") return entry.name;
  return entry.shortName ?? entry.name;
}

export function isUserPackEntry(entry: UserDataPackEntry): boolean {
  return !isBuiltinDefaultWorldPath(entry.path);
}

export function partitionPackEntriesByOrigin(list: readonly UserDataPackEntry[]): {
  builtin: UserDataPackEntry[];
  custom: UserDataPackEntry[];
} {
  const builtin: UserDataPackEntry[] = [];
  const custom: UserDataPackEntry[] = [];
  for (const entry of list) {
    if (isUserPackEntry(entry)) custom.push(entry);
    else builtin.push(entry);
  }
  return { builtin, custom };
}

/** Case-insensitive filter across name, id, type, and scope code. */
export function filterPackEntries(
  entries: readonly UserDataPackEntry[],
  query: string,
): UserDataPackEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...entries];
  return entries.filter((entry) => {
    const hay =
      `${entry.name} ${entry.shortName ?? ""} ${entry.id} ${entry.type ?? ""} ${entry.scope?.code ?? ""}`.toLowerCase();
    return hay.includes(q);
  });
}
