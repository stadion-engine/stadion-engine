// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPack, DataPackCompetition, DataPackCountry } from "@stadion-engine/data";
import type { ClubCrestView } from "../worker/messages";
import type { LobbyClubOption } from "./clubOptions";

export interface WizardDivisionNode {
  id: string;
  name: string;
  shortName?: string;
  code?: string;
  tier?: number;
  clubs: LobbyClubOption[];
}

export interface WizardCountryNode {
  id: string;
  name: string;
  fullName?: string;
  shortName?: string;
  code?: string;
  flag?: ClubCrestView;
  divisions: WizardDivisionNode[];
}

export interface BuildCampaignHierarchyParams {
  dataPack: DataPack | null;
  clubOptions: readonly LobbyClubOption[];
  fallbackCountryLabel: string;
  fallbackDivisionLabel: string;
  otherClubsDivisionLabel: string;
}

const CUP_FORMATS = new Set<string>(["pure_knockout", "super_cup", "knockout"]);

function isCupCompetition(comp: DataPackCompetition): boolean {
  return comp.isCup === true || CUP_FORMATS.has(comp.format);
}

function sortClubsByName(clubs: readonly LobbyClubOption[]): LobbyClubOption[] {
  return [...clubs].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
}

function sortDivisions(divisions: readonly WizardDivisionNode[]): WizardDivisionNode[] {
  return [...divisions].sort((a, b) => {
    const tierDiff = (a.tier ?? 999) - (b.tier ?? 999);
    if (tierDiff !== 0) return tierDiff;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });
}

function toFlagView(flag: DataPackCountry["flag"]): ClubCrestView | undefined {
  if (!flag) return undefined;
  if (flag.kind === "svg") return { kind: "svg", markup: flag.markup };
  if (flag.kind === "image" && flag.src) return { kind: "image", src: flag.src };
  return undefined;
}

interface CountryMeta {
  id: string;
  name: string;
  fullName?: string;
  shortName?: string;
  code?: string;
  flag?: ClubCrestView;
}

function metaFromPackCountry(country: DataPackCountry): CountryMeta {
  const flag = toFlagView(country.flag);
  return {
    id: country.id,
    name: country.name,
    code: country.code,
    ...(country.fullName !== undefined ? { fullName: country.fullName } : {}),
    ...(country.shortName !== undefined ? { shortName: country.shortName } : {}),
    ...(flag !== undefined ? { flag } : {}),
  };
}

function buildCountryResolver(pack: DataPack, fallbackCountryLabel: string) {
  const metas = (pack.countries ?? []).map(metaFromPackCountry);
  const byKey = new Map<string, CountryMeta>();
  const register = (meta: CountryMeta) => {
    byKey.set(meta.id.toLowerCase(), meta);
    if (meta.code) byKey.set(meta.code.toLowerCase(), meta);
    byKey.set(meta.name.toLowerCase(), meta);
    if (meta.shortName) byKey.set(meta.shortName.toLowerCase(), meta);
    if (meta.fullName) byKey.set(meta.fullName.toLowerCase(), meta);
  };
  for (const meta of metas) register(meta);

  const ensureInline = (ref: string): CountryMeta => {
    const hit = byKey.get(ref.toLowerCase());
    if (hit) return hit;
    const slug =
      ref
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "country";
    const created: CountryMeta = {
      id: slug,
      name: ref,
      code:
        ref
          .replace(/[^a-zA-Z0-9]/g, "")
          .slice(0, 3)
          .toUpperCase() || undefined,
    };
    register(created);
    return created;
  };

  const singlePackCountry = metas.length === 1 ? metas[0] : undefined;
  const manifestRef = pack.manifest.countryId?.trim() || pack.manifest.country?.trim();
  const defaultCountry: CountryMeta = manifestRef
    ? ensureInline(manifestRef)
    : (singlePackCountry ?? { id: "default-country", name: fallbackCountryLabel });

  const resolveForCompetition = (comp: DataPackCompetition): CountryMeta => {
    const ref = comp.countryId?.trim() || comp.country?.trim();
    return ref ? ensureInline(ref) : defaultCountry;
  };

  return { defaultCountry, resolveForCompetition };
}

/**
 * Builds the Country -> Division -> Club tree for the campaign setup wizard.
 */
export function buildCampaignHierarchy({
  dataPack,
  clubOptions,
  fallbackCountryLabel,
  fallbackDivisionLabel,
  otherClubsDivisionLabel,
}: BuildCampaignHierarchyParams): WizardCountryNode[] {
  if (!dataPack) {
    return [
      {
        id: "generated-world",
        name: fallbackCountryLabel,
        divisions: [
          {
            id: "generated-division-1",
            name: fallbackDivisionLabel,
            tier: 1,
            clubs: sortClubsByName(clubOptions),
          },
        ],
      },
    ];
  }

  const clubById = new Map(clubOptions.map((club) => [club.id, club]));
  const nonCup = dataPack.competitions.filter((comp) => !isCupCompetition(comp));
  const primaryLeagues = nonCup.filter((comp) => comp.format !== "state_championship");
  const eligibleDivisions =
    primaryLeagues.length > 0 ? primaryLeagues : nonCup.length > 0 ? nonCup : dataPack.competitions;

  const { defaultCountry, resolveForCompetition } = buildCountryResolver(
    dataPack,
    fallbackCountryLabel,
  );

  const countryBuckets = new Map<string, { meta: CountryMeta; divisions: WizardDivisionNode[] }>();
  const ensureBucket = (meta: CountryMeta) => {
    let bucket = countryBuckets.get(meta.id);
    if (!bucket) {
      bucket = { meta, divisions: [] };
      countryBuckets.set(meta.id, bucket);
    }
    return bucket;
  };

  const assignedClubIds = new Set<string>();

  for (const comp of eligibleDivisions) {
    const meta = resolveForCompetition(comp);
    const seenInDivision = new Set<string>();
    const clubs: LobbyClubOption[] = [];

    for (const teamId of comp.teamIds) {
      if (seenInDivision.has(teamId)) continue;
      const club = clubById.get(teamId);
      if (!club) continue;
      seenInDivision.add(teamId);
      assignedClubIds.add(teamId);
      clubs.push(club);
    }

    if (clubs.length === 0) continue;

    ensureBucket(meta).divisions.push({
      id: comp.id,
      name: comp.name,
      ...(comp.shortName !== undefined ? { shortName: comp.shortName } : {}),
      ...(comp.code !== undefined ? { code: comp.code } : {}),
      ...(comp.tier !== undefined ? { tier: comp.tier } : {}),
      clubs: sortClubsByName(clubs),
    });
  }

  const unassignedClubs = sortClubsByName(
    clubOptions.filter((club) => !assignedClubIds.has(club.id)),
  );
  if (unassignedClubs.length > 0) {
    ensureBucket(defaultCountry).divisions.push({
      id: "other-clubs",
      name: otherClubsDivisionLabel,
      clubs: unassignedClubs,
    });
  }

  return [...countryBuckets.values()]
    .sort((a, b) =>
      (a.meta.shortName ?? a.meta.name).localeCompare(b.meta.shortName ?? b.meta.name, undefined, {
        sensitivity: "base",
      }),
    )
    .map(({ meta, divisions }) => ({
      ...meta,
      divisions: sortDivisions(divisions),
    }));
}
