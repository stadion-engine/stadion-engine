// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  ATLAS_COUNTRIES,
  isBuiltinDefaultWorldPath,
  regionFlagSpec,
  renderFlagSvg,
} from "@stadion-engine/default-world";
import type { UserDataPackEntry } from "../userData/listDataPacks";

const ATLAS_BY_CODE = new Map(ATLAS_COUNTRIES.map((c) => [c.code, c]));

/** SVG flag markup for a pack entry scope, or null when unknown. */
export function flagMarkupForEntry(entry: UserDataPackEntry): string | null {
  const scopeCode = entry.scope?.code;
  if (scopeCode) {
    const direct = ATLAS_BY_CODE.get(scopeCode);
    if (direct) {
      const asset = renderFlagSvg(direct.flag);
      return asset.kind === "svg" ? asset.markup : null;
    }
  }

  const countryCode = entry.scope?.countryCode;
  const regionKey = entry.scope?.code ?? entry.scope?.regionCode;
  if (countryCode && regionKey && regionKey !== countryCode) {
    const parent = ATLAS_BY_CODE.get(countryCode);
    if (parent) {
      const asset = renderFlagSvg(regionFlagSpec(parent.flag, regionKey));
      return asset.kind === "svg" ? asset.markup : null;
    }
  }

  if (countryCode) {
    const parent = ATLAS_BY_CODE.get(countryCode);
    if (parent) {
      const asset = renderFlagSvg(parent.flag);
      return asset.kind === "svg" ? asset.markup : null;
    }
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
