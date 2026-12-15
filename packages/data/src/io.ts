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

  let teamsCsv: string;
  let athletesCsv: string;
  let competitionsRaw: unknown;
  try {
    teamsCsv = readFileSync(join(directory, manifest.files.teams), "utf8");
    athletesCsv = readFileSync(join(directory, manifest.files.athletes), "utf8");
    competitionsRaw = JSON.parse(
      readFileSync(join(directory, manifest.files.competitions), "utf8"),
    );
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

  let graphicsRaw: unknown | undefined;
  const graphicsRelative =
    manifest.files.graphics ?? (existsGraphicsDefault(directory) ? "graphics.json" : undefined);

  if (graphicsRelative !== undefined) {
    try {
      graphicsRaw = JSON.parse(readFileSync(join(directory, graphicsRelative), "utf8"));
    } catch (error) {
      if (manifest.files.graphics !== undefined) {
        return {
          ok: false,
          errors: [
            {
              path: graphicsRelative,
              code: "read_failed",
              message: `Could not read graphics file (${error instanceof Error ? error.message : String(error)})`,
            },
          ],
          warnings,
        };
      }
      graphicsRaw = undefined;
    }
  }

  let countriesRaw: unknown | undefined;
  const countriesRelative =
    manifest.files.countries ??
    (existsDefaultJson(directory, "countries.json") ? "countries.json" : undefined);

  if (countriesRelative !== undefined) {
    try {
      countriesRaw = JSON.parse(readFileSync(join(directory, countriesRelative), "utf8"));
    } catch (error) {
      if (manifest.files.countries !== undefined) {
        return {
          ok: false,
          errors: [
            {
              path: countriesRelative,
              code: "read_failed",
              message: `Could not read countries file (${error instanceof Error ? error.message : String(error)})`,
            },
          ],
          warnings,
        };
      }
      countriesRaw = undefined;
    }
  }

  return loadDataPackFromContents({
    manifestRaw,
    teamsCsv,
    athletesCsv,
    competitionsRaw,
    ...(countriesRaw === undefined ? {} : { countriesRaw }),
    ...(graphicsRaw === undefined ? {} : { graphicsRaw }),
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

function existsGraphicsDefault(directory: string): boolean {
  return existsDefaultJson(directory, "graphics.json");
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

  writeFileSync(join(directory, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  const hasShortName = pack.teams.some((t) => t.shortName !== undefined);
  const hasCode = pack.teams.some((t) => t.code !== undefined);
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
  ];
  writeFileSync(
    join(directory, pack.manifest.files.teams),
    toCsv(
      teamHeaders,
      pack.teams.map((team: DataPackTeamRow) => ({ ...team })),
    ),
    "utf8",
  );

  const attributeKeys = [
    ...new Set(
      pack.athletes.flatMap((athlete: DataPackAthleteRow) => Object.keys(athlete.attributes)),
    ),
  ].sort();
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
    ...attributeKeys,
  ];
  writeFileSync(
    join(directory, pack.manifest.files.athletes),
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
        ...athlete.attributes,
      })),
    ),
    "utf8",
  );

  const competitionsPath = join(directory, pack.manifest.files.competitions);
  mkdirSync(dirname(competitionsPath), { recursive: true });
  writeFileSync(competitionsPath, `${JSON.stringify(pack.competitions, null, 2)}\n`, "utf8");

  if (pack.countries && pack.countries.length > 0) {
    const countriesPath = join(directory, manifest.files.countries ?? "countries.json");
    mkdirSync(dirname(countriesPath), { recursive: true });
    writeFileSync(countriesPath, `${JSON.stringify(pack.countries, null, 2)}\n`, "utf8");
  }

  if (pack.graphics && pack.graphics.length > 0) {
    const graphicsPath = join(directory, manifest.files.graphics ?? "graphics.json");
    mkdirSync(dirname(graphicsPath), { recursive: true });
    writeFileSync(graphicsPath, `${JSON.stringify(pack.graphics, null, 2)}\n`, "utf8");
  }
}
