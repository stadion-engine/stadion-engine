// SPDX-License-Identifier: AGPL-3.0-or-later
import { ATLAS_COUNTRIES, flagSrcForCode } from "@stadion-engine/default-world";
import type { SaveMeta, SavePackSnapshotMeta } from "@stadion-engine/kernel";

export interface SaveCountryChip {
  code: string;
  name: string;
  flagSrc: string | null;
}

const ATLAS_BY_CODE = new Map(ATLAS_COUNTRIES.map((country) => [country.code, country]));

function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase();
}

function countryName(code: string, snapshots: readonly SavePackSnapshotMeta[]): string {
  const snap = snapshots.find(
    (item) => item.type === "country" && normalizeCode(item.scopeCode) === code,
  );
  if (snap?.name) return snap.name;
  const atlas = ATLAS_BY_CODE.get(code);
  return atlas?.shortName ?? atlas?.name ?? code;
}

function chipFor(code: string, snapshots: readonly SavePackSnapshotMeta[]): SaveCountryChip {
  return {
    code,
    name: countryName(code, snapshots),
    flagSrc: flagSrcForCode(code),
  };
}

/** Countries to show on a save card: playable nations when stored, otherwise country packs. */
export function saveCountryChips(meta: SaveMeta): SaveCountryChip[] {
  const snapshots = meta.packSnapshots ?? [];
  const playable = (meta.playableNationSlugs ?? [])
    .map(normalizeCode)
    .filter((code, index, list) => code.length > 0 && list.indexOf(code) === index);
  const codes =
    playable.length > 0
      ? playable
      : snapshots
          .filter((snap) => snap.type === "country")
          .map((snap) => normalizeCode(snap.scopeCode))
          .filter((code, index, list) => code.length > 0 && list.indexOf(code) === index);

  return codes
    .map((code) => chipFor(code, snapshots))
    .sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: "base" }));
}
