// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPack, DataPackCrestAsset } from "@stadion-engine/data";
import type { ClubCrestView } from "../worker/messages";

export interface PlayableNationOption {
  /** Nation slug used by the Rust sim / pack country codes. */
  slug: string;
  name: string;
  code?: string;
  flag?: ClubCrestView;
}

function normalizeSlug(raw: string): string {
  return raw.trim();
}

function toFlagView(flag: DataPackCrestAsset | undefined): ClubCrestView | undefined {
  if (!flag) return undefined;
  if (flag.kind === "image") {
    const src = flag.src ?? flag.path;
    if (src) return { kind: "image", src };
  }
  if (flag.kind === "svg" && flag.markup) {
    return { kind: "svg", markup: flag.markup };
  }
  return undefined;
}

function countryMeta(
  pack: DataPack,
  slug: string,
): { name: string; code?: string; flag?: ClubCrestView } {
  const lower = slug.toLowerCase();
  const hit = (pack.countries ?? []).find(
    (c) => c.id.toLowerCase() === lower || (c.code !== undefined && c.code.toLowerCase() === lower),
  );
  if (hit) {
    const flag = toFlagView(hit.flag);
    return {
      name: hit.shortName ?? hit.name,
      ...(hit.code !== undefined ? { code: hit.code } : { code: slug }),
      ...(flag ? { flag } : {}),
    };
  }
  return { name: slug, code: slug };
}

/** Prefer ISO-like country codes; drop continental region labels (e.g. state names). */
function looksLikeNationSlug(slug: string): boolean {
  return /^[A-Za-z]{2,4}$/.test(slug.trim());
}

/** Distinct nation slugs present on teams in the active pack. */
export function playableNationsFromPack(pack: DataPack | null | undefined): PlayableNationOption[] {
  if (!pack) return [];
  const bySlug = new Map<string, PlayableNationOption>();
  const fallback =
    pack.manifest.scope?.countryCode?.trim() ||
    pack.manifest.countryId?.trim() ||
    pack.manifest.country?.trim() ||
    undefined;

  for (const team of pack.teams) {
    const raw = team.countryId?.trim() || fallback;
    if (!raw) continue;
    const slug = normalizeSlug(raw);
    if (!looksLikeNationSlug(slug)) continue;
    if (bySlug.has(slug)) continue;
    const meta = countryMeta(pack, slug);
    bySlug.set(slug, {
      slug,
      name: meta.name,
      ...(meta.code !== undefined ? { code: meta.code } : {}),
      ...(meta.flag ? { flag: meta.flag } : {}),
    });
  }

  if (bySlug.size === 0 && fallback) {
    const slug = normalizeSlug(fallback);
    const meta = countryMeta(pack, slug);
    bySlug.set(slug, {
      slug,
      name: meta.name,
      ...(meta.code !== undefined ? { code: meta.code } : {}),
      ...(meta.flag ? { flag: meta.flag } : {}),
    });
  }

  return [...bySlug.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
}

/** Nation slug for a club id in the pack, if known. */
export function nationSlugForClub(
  pack: DataPack | null | undefined,
  clubId: string | null | undefined,
): string | null {
  if (!pack || !clubId) return null;
  const team = pack.teams.find((t) => t.id === clubId);
  const raw =
    team?.countryId?.trim() ||
    pack.manifest.scope?.countryCode?.trim() ||
    pack.manifest.countryId?.trim() ||
    pack.manifest.country?.trim();
  return raw ? normalizeSlug(raw) : null;
}

/** Ensure managed-club nation stays selected; drop unknown slugs. */
export function syncPlayableNations(options: {
  available: readonly PlayableNationOption[];
  selected: readonly string[];
  lockedSlug: string | null;
}): string[] {
  const allowed = new Set(options.available.map((n) => n.slug));
  const next = new Set<string>();
  for (const slug of options.selected) {
    if (allowed.has(slug)) next.add(slug);
  }
  if (options.lockedSlug && allowed.has(options.lockedSlug)) {
    next.add(options.lockedSlug);
  }
  if (next.size === 0 && options.lockedSlug && allowed.has(options.lockedSlug)) {
    next.add(options.lockedSlug);
  }
  return options.available.map((n) => n.slug).filter((slug) => next.has(slug));
}
