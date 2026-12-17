// SPDX-License-Identifier: AGPL-3.0-or-later
import { toCsv } from "./csv.js";
import type { DataPack, DataPackAthleteRow, DataPackTeamRow } from "./schema.js";

/**
 * Serializes a Data Pack to relative path → UTF-8 file contents.
 * Browser-safe (no Node fs); used by Node export and Tauri desktop writers.
 */
export function dataPackToFileContents(pack: DataPack): Record<string, string> {
  const manifest = { ...pack.manifest, files: { ...pack.manifest.files } };
  if (pack.graphics && pack.graphics.length > 0 && !manifest.files.graphics) {
    manifest.files.graphics = "graphics.json";
  }
  if (pack.countries && pack.countries.length > 0 && !manifest.files.countries) {
    manifest.files.countries = "countries.json";
  }
  if (pack.territories && pack.territories.length > 0 && !manifest.files.territories) {
    manifest.files.territories = "territories.json";
  }
  if (pack.regions && pack.regions.length > 0 && !manifest.files.regions) {
    manifest.files.regions = "regions.json";
  }

  const files: Record<string, string> = {
    "manifest.json": `${JSON.stringify(manifest, null, 2)}\n`,
  };

  if (pack.manifest.files.teams) {
    const hasShortName = pack.teams.some((t) => t.shortName !== undefined);
    const hasCode = pack.teams.some((t) => t.code !== undefined);
    const hasCountryId = pack.teams.some((t) => t.countryId !== undefined);
    const hasRegionId = pack.teams.some((t) => t.regionId !== undefined);
    const hasTerritoryId = pack.teams.some((t) => t.territoryId !== undefined);
    const hasCanonicalId = pack.teams.some((t) => t.canonicalId !== undefined);
    const teamHeaders = [
      "id",
      "name",
      ...(hasShortName ? ["shortName"] : []),
      ...(hasCode ? ["code"] : []),
      "reputation",
      "balance",
      "transferBudget",
      "wageBudget",
      "strategyId",
      ...(hasCountryId ? ["countryId"] : []),
      ...(hasRegionId ? ["regionId"] : []),
      ...(hasTerritoryId ? ["territoryId"] : []),
      ...(hasCanonicalId ? ["canonicalId"] : []),
    ];
    files[pack.manifest.files.teams] = toCsv(
      teamHeaders,
      pack.teams.map((team: DataPackTeamRow) => ({ ...team })),
    );
  }

  if (pack.manifest.files.athletes) {
    const attributeKeys = [
      ...new Set(
        pack.athletes.flatMap((athlete: DataPackAthleteRow) => Object.keys(athlete.attributes)),
      ),
    ].sort();
    const hasNationalityCountryId = pack.athletes.some((a) => a.nationalityCountryId !== undefined);
    const athleteHeaders = [
      "id",
      "teamId",
      "name",
      "birthDate",
      "positions",
      "currentAbility",
      "potentialAbility",
      "wage",
      "contractExpires",
      ...(hasNationalityCountryId ? ["nationalityCountryId"] : []),
      ...attributeKeys,
    ];
    files[pack.manifest.files.athletes] = toCsv(
      athleteHeaders,
      pack.athletes.map((athlete: DataPackAthleteRow) => ({
        id: athlete.id,
        teamId: athlete.teamId,
        name: athlete.name,
        birthDate: athlete.birthDate,
        positions: athlete.positions.join("|"),
        currentAbility: athlete.currentAbility,
        potentialAbility: athlete.potentialAbility,
        wage: athlete.wage,
        contractExpires: athlete.contractExpires,
        ...(athlete.nationalityCountryId !== undefined
          ? { nationalityCountryId: athlete.nationalityCountryId }
          : {}),
        ...athlete.attributes,
      })),
    );
  }

  if (pack.manifest.files.competitions) {
    files[pack.manifest.files.competitions] = `${JSON.stringify(pack.competitions, null, 2)}\n`;
  }

  if (pack.countries && pack.countries.length > 0) {
    files[manifest.files.countries ?? "countries.json"] =
      `${JSON.stringify(pack.countries, null, 2)}\n`;
  }

  if (pack.territories && pack.territories.length > 0) {
    files[manifest.files.territories ?? "territories.json"] =
      `${JSON.stringify(pack.territories, null, 2)}\n`;
  }

  if (pack.regions && pack.regions.length > 0) {
    files[manifest.files.regions ?? "regions.json"] = `${JSON.stringify(pack.regions, null, 2)}\n`;
  }

  if (pack.graphics && pack.graphics.length > 0) {
    files[manifest.files.graphics ?? "graphics.json"] =
      `${JSON.stringify(pack.graphics, null, 2)}\n`;
  }

  return files;
}
