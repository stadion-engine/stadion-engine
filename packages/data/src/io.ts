// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { bytesToDataUrl, isImageAssetPath, mimeForAssetPath } from "./assets.js";
import { toCsv } from "./csv.js";
import { formatValidationIssues } from "./format.js";
import { loadDataPackFromContents } from "./load-contents.js";
import { validateManifest } from "./validate.js";
import type {
  DataPack,
  DataPackTeamRow,
  DataPackAthleteRow,
  ValidateDataPackResult,
  ValidationIssue,
} from "./schema.js";

export { formatValidationIssues };

/** Loads and validates a Data Pack from a directory containing manifest.json. */
export function loadDataPackFromDirectory(directory: string): ValidateDataPackResult {
  const warnings: ValidationIssue[] = [];

  let manifestRaw: unknown;
  try {
    manifestRaw = JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8"));
  } catch (error) {
    return {
      ok: false,
      errors: [
        {
          path: "manifest.json",
          code: "read_failed",
          message: `Could not read manifest.json (${error instanceof Error ? error.message : String(error)})`,
        },
      ],
      warnings,
    };
  }

  const manifestResult = validateManifest(manifestRaw);
  if (!manifestResult.manifest) {
    return { ok: false, errors: [...manifestResult.errors], warnings };
  }
  const manifest = manifestResult.manifest;

  const isAtlas = manifest.type === "atlas" || manifest.playable === false;
  let teamsCsv: string | undefined;
  let athletesCsv: string | undefined;
  let competitionsRaw: unknown | undefined;
  try {
    if (manifest.files.teams) {
      teamsCsv = readFileSync(join(directory, manifest.files.teams), "utf8");
    } else if (!isAtlas) {
      throw new Error("Missing manifest.files.teams");
    }
    if (manifest.files.athletes) {
      athletesCsv = readFileSync(join(directory, manifest.files.athletes), "utf8");
    } else if (!isAtlas) {
      throw new Error("Missing manifest.files.athletes");
    }
    if (manifest.files.competitions) {
      competitionsRaw = JSON.parse(
        readFileSync(join(directory, manifest.files.competitions), "utf8"),
      );
    } else if (!isAtlas) {
      throw new Error("Missing manifest.files.competitions");
    }
  } catch (error) {
    return {
      ok: false,
      errors: [
        ...manifestResult.errors,
        {
          path: "files",
          code: "read_failed",
          message: `Could not read pack files (${error instanceof Error ? error.message : String(error)})`,
        },
      ],
      warnings,
    };
  }

  const graphicsResult = readOptionalJsonFile(
    directory,
    manifest.files.graphics,
    "graphics.json",
    "graphics",
  );
  if (graphicsResult.error) {
    return { ok: false, errors: [graphicsResult.error], warnings };
  }

  const countriesResult = readOptionalJsonFile(
    directory,
    manifest.files.countries,
    "countries.json",
    "countries",
  );
  if (countriesResult.error) {
    return { ok: false, errors: [countriesResult.error], warnings };
  }

  const territoriesResult = readOptionalJsonFile(
    directory,
    manifest.files.territories,
    "territories.json",
    "territories",
  );
  if (territoriesResult.error) {
    return { ok: false, errors: [territoriesResult.error], warnings };
  }

  const regionsResult = readOptionalJsonFile(
    directory,
    manifest.files.regions,
    "regions.json",
    "regions",
  );
  if (regionsResult.error) {
    return { ok: false, errors: [regionsResult.error], warnings };
  }

  return loadDataPackFromContents({
    manifestRaw,
    ...(teamsCsv === undefined ? {} : { teamsCsv }),
    ...(athletesCsv === undefined ? {} : { athletesCsv }),
    ...(competitionsRaw === undefined ? {} : { competitionsRaw }),
    ...(countriesResult.value === undefined ? {} : { countriesRaw: countriesResult.value }),
    ...(territoriesResult.value === undefined ? {} : { territoriesRaw: territoriesResult.value }),
    ...(regionsResult.value === undefined ? {} : { regionsRaw: regionsResult.value }),
    ...(graphicsResult.value === undefined ? {} : { graphicsRaw: graphicsResult.value }),
    readRelative: (relativePath) => {
      try {
        const absolute = join(directory, relativePath);
        if (isImageAssetPath(relativePath)) {
          const mime = mimeForAssetPath(relativePath) ?? "application/octet-stream";
          const bytes = new Uint8Array(readFileSync(absolute));
          return bytesToDataUrl(bytes, mime);
        }
        return readFileSync(absolute, "utf8");
      } catch {
        return undefined;
      }
    },
  });
}

function readOptionalJsonFile(
  directory: string,
  explicitPath: string | undefined,
  defaultFilename: string,
  label: string,
): { value?: unknown; error?: ValidationIssue } {
  const relative =
    explicitPath ?? (existsDefaultJson(directory, defaultFilename) ? defaultFilename : undefined);
  if (relative === undefined) return {};
  try {
    return { value: JSON.parse(readFileSync(join(directory, relative), "utf8")) };
  } catch (error) {
    if (explicitPath !== undefined) {
      return {
        error: {
          path: relative,
          code: "read_failed",
          message: `Could not read ${label} file (${error instanceof Error ? error.message : String(error)})`,
        },
      };
    }
    return {};
  }
}

function existsDefaultJson(directory: string, filename: string): boolean {
  try {
    readFileSync(join(directory, filename), "utf8");
    return true;
  } catch {
    return false;
  }
}

/** Writes a validated Data Pack directory (manifest + CSV/JSON files). */
export function exportDataPackToDirectory(pack: DataPack, directory: string): void {
  mkdirSync(directory, { recursive: true });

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

  writeFileSync(join(directory, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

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
    const teamsPath = join(directory, pack.manifest.files.teams);
    mkdirSync(dirname(teamsPath), { recursive: true });
    writeFileSync(
      teamsPath,
      toCsv(
        teamHeaders,
        pack.teams.map((team: DataPackTeamRow) => ({ ...team })),
      ),
      "utf8",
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
    const athletesPath = join(directory, pack.manifest.files.athletes);
    mkdirSync(dirname(athletesPath), { recursive: true });
    writeFileSync(
      athletesPath,
      toCsv(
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
      ),
      "utf8",
    );
  }

  if (pack.manifest.files.competitions) {
    const competitionsPath = join(directory, pack.manifest.files.competitions);
    mkdirSync(dirname(competitionsPath), { recursive: true });
    writeFileSync(competitionsPath, `${JSON.stringify(pack.competitions, null, 2)}\n`, "utf8");
  }

  if (pack.countries && pack.countries.length > 0) {
    const countriesPath = join(directory, manifest.files.countries ?? "countries.json");
    mkdirSync(dirname(countriesPath), { recursive: true });
    writeFileSync(countriesPath, `${JSON.stringify(pack.countries, null, 2)}\n`, "utf8");
  }

  if (pack.territories && pack.territories.length > 0) {
    const territoriesPath = join(directory, manifest.files.territories ?? "territories.json");
    mkdirSync(dirname(territoriesPath), { recursive: true });
    writeFileSync(territoriesPath, `${JSON.stringify(pack.territories, null, 2)}\n`, "utf8");
  }

  if (pack.regions && pack.regions.length > 0) {
    const regionsPath = join(directory, manifest.files.regions ?? "regions.json");
    mkdirSync(dirname(regionsPath), { recursive: true });
    writeFileSync(regionsPath, `${JSON.stringify(pack.regions, null, 2)}\n`, "utf8");
  }

  if (pack.graphics && pack.graphics.length > 0) {
    const graphicsPath = join(directory, manifest.files.graphics ?? "graphics.json");
    mkdirSync(dirname(graphicsPath), { recursive: true });
    writeFileSync(graphicsPath, `${JSON.stringify(pack.graphics, null, 2)}\n`, "utf8");
  }
}
