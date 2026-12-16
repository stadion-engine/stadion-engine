// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  isImageAssetPath,
  isSvgAssetPath,
  looksLikeDataUrl,
  looksLikeSvgMarkup,
  mimeForAssetPath,
} from "./assets.js";
import { parseCsv } from "./csv.js";
import type {
  DataPackCrestAsset,
  DataPackCompetition,
  DataPackCountry,
  DataPackGraphicsEntry,
  DataPackRegion,
  DataPackTerritory,
  DataPack,
  ValidateDataPackResult,
  ValidationIssue,
} from "./schema.js";
import {
  parseAthleteRows,
  parseCompetitions,
  parseCountries,
  parseGraphics,
  parseRegions,
  parseTeamRows,
  parseTerritories,
  validateDataPack,
  validateManifest,
} from "./validate.js";

function issue(path: string, code: string, message: string): ValidationIssue {
  return { path, code, message };
}

function resolveCrestFile(
  relativePath: string,
  index: number,
  readRelative: (relativePath: string) => string | undefined,
  errors: ValidationIssue[],
): DataPackCrestAsset | undefined {
  const relative = normalizePath(relativePath);
  const content = readRelative(relative);
  if (content === undefined) {
    errors.push(
      issue(
        `graphics[${index}].crest.path`,
        "missing_file",
        `Crest file not found: ${relativePath}`,
      ),
    );
    return undefined;
  }

  if (looksLikeDataUrl(content) || isImageAssetPath(relative)) {
    if (!looksLikeDataUrl(content) && isImageAssetPath(relative)) {
      errors.push(
        issue(
          `graphics[${index}].crest.path`,
          "unresolved_image",
          `Image crest "${relativePath}" was not loaded as a data URL (binary read missing)`,
        ),
      );
      return undefined;
    }
    return { kind: "image", src: content, path: relativePath };
  }

  if (isSvgAssetPath(relative) || looksLikeSvgMarkup(content)) {
    return { kind: "svg", markup: content };
  }

  const mime = mimeForAssetPath(relative);
  if (mime?.startsWith("image/") && looksLikeDataUrl(content)) {
    return { kind: "image", src: content, path: relativePath };
  }

  errors.push(
    issue(
      `graphics[${index}].crest.path`,
      "unsupported_crest_file",
      `Unsupported crest file "${relativePath}" (use .svg or .png/.jpg/.webp/.gif)`,
    ),
  );
  return undefined;
}

function resolveGraphicsRefs(
  entries: DataPackGraphicsEntry[],
  readRelative: (relativePath: string) => string | undefined,
  errors: ValidationIssue[],
): DataPackGraphicsEntry[] {
  return entries.map((entry, index) => {
    if (!entry.crest) return entry;

    if (entry.crest.kind === "svg") return entry;
    if (entry.crest.kind === "image" && entry.crest.src) return entry;

    if (entry.crest.kind === "image" && entry.crest.path) {
      const resolved = resolveCrestFile(entry.crest.path, index, readRelative, errors);
      return resolved ? { ...entry, crest: resolved } : entry;
    }

    if (entry.crest.kind === "ref") {
      const resolved = resolveCrestFile(entry.crest.path, index, readRelative, errors);
      return resolved ? { ...entry, crest: resolved } : entry;
    }

    return entry;
  });
}

function resolveRelativeCrestAsset(
  relativePath: string,
  issuePath: string,
  label: string,
  unsupportedCode: string,
  readRelative: (relativePath: string) => string | undefined,
  errors: ValidationIssue[],
): DataPackCrestAsset | undefined {
  const relative = normalizePath(relativePath);
  const content = readRelative(relative);
  if (content === undefined) {
    errors.push(issue(issuePath, "missing_file", `${label} file not found: ${relativePath}`));
    return undefined;
  }

  if (looksLikeDataUrl(content)) {
    const dataUrlMatch = content.match(/^data:([^;]+);/);
    const mimeType = dataUrlMatch ? dataUrlMatch[1] : null;
    if (mimeType === "image/svg+xml") {
      const base64Index = content.indexOf(",");
      if (base64Index !== -1) {
        const base64 = content.slice(base64Index + 1);
        try {
          return { kind: "svg", markup: atob(base64) };
        } catch {
          // Fall through to image handling
        }
      }
    }
    return { kind: "image", src: content, path: relativePath };
  }

  if (isImageAssetPath(relative)) {
    errors.push(
      issue(
        issuePath,
        "unresolved_image",
        `Image ${label.toLowerCase()} "${relativePath}" was not loaded as a data URL (binary read missing)`,
      ),
    );
    return undefined;
  }

  if (isSvgAssetPath(relative) || looksLikeSvgMarkup(content)) {
    return { kind: "svg", markup: content };
  }

  const mime = mimeForAssetPath(relative);
  if (mime?.startsWith("image/") && looksLikeDataUrl(content)) {
    return { kind: "image", src: content, path: relativePath };
  }

  errors.push(
    issue(
      issuePath,
      unsupportedCode,
      `Unsupported ${label.toLowerCase()} file "${relativePath}" (use .svg or .png/.jpg/.webp/.gif)`,
    ),
  );
  return undefined;
}

function resolveCrestAssetRef(
  asset: DataPackCrestAsset,
  issuePath: string,
  label: string,
  unsupportedCode: string,
  readRelative: (relativePath: string) => string | undefined,
  errors: ValidationIssue[],
): DataPackCrestAsset {
  if (asset.kind === "svg") return asset;
  if (asset.kind === "image" && asset.src) return asset;
  if ((asset.kind === "image" || asset.kind === "ref") && asset.path) {
    return (
      resolveRelativeCrestAsset(
        asset.path,
        issuePath,
        label,
        unsupportedCode,
        readRelative,
        errors,
      ) ?? asset
    );
  }
  return asset;
}

function resolveCompetitionLogos(
  competitions: DataPackCompetition[],
  readRelative: (relativePath: string) => string | undefined,
  errors: ValidationIssue[],
): DataPackCompetition[] {
  return competitions.map((competition) => {
    if (!competition.logo) return competition;
    const logo = resolveCrestAssetRef(
      competition.logo,
      `competitions.${competition.id}.logo.path`,
      "Competition logo",
      "unsupported_logo_file",
      readRelative,
      errors,
    );
    return logo === competition.logo ? competition : { ...competition, logo };
  });
}

function resolveFlagAssets<T extends { id: string; flag?: DataPackCrestAsset }>(
  items: T[],
  collectionKey: string,
  label: string,
  readRelative: (relativePath: string) => string | undefined,
  errors: ValidationIssue[],
): T[] {
  return items.map((item) => {
    if (!item.flag) return item;
    const flag = resolveCrestAssetRef(
      item.flag,
      `${collectionKey}.${item.id}.flag.path`,
      label,
      "unsupported_flag_file",
      readRelative,
      errors,
    );
    return flag === item.flag ? item : { ...item, flag };
  });
}

function readOptionalJsonFromMap(
  normalized: ReadonlyMap<string, string>,
  explicitPath: string | undefined,
  defaultFilename: string,
  label: string,
): { value?: unknown; error?: ValidationIssue } {
  const targetPath =
    explicitPath !== undefined
      ? normalizePath(explicitPath)
      : normalized.has(defaultFilename)
        ? defaultFilename
        : undefined;
  if (targetPath === undefined) return {};

  const text = normalized.get(targetPath);
  if (text === undefined) {
    if (explicitPath !== undefined) {
      return {
        error: issue(
          targetPath,
          "missing_file",
          `${label} file listed in manifest but not found: ${targetPath}`,
        ),
      };
    }
    return {};
  }

  try {
    return { value: JSON.parse(text) };
  } catch (error) {
    return {
      error: issue(
        targetPath,
        "parse_failed",
        `Could not parse ${label.toLowerCase()} (${error instanceof Error ? error.message : String(error)})`,
      ),
    };
  }
}

/** Validates a Data Pack from already-read text/JSON contents (browser-safe). */
export function loadDataPackFromContents(input: {
  manifestRaw: unknown;
  teamsCsv?: string;
  athletesCsv?: string;
  competitionsRaw?: unknown;
  graphicsRaw?: unknown;
  countriesRaw?: unknown;
  territoriesRaw?: unknown;
  regionsRaw?: unknown;
  /**
   * Reader for crest paths relative to pack root.
   * Image files should already be data URLs; SVG/text files are raw text.
   */
  readRelative?: (relativePath: string) => string | undefined;
}): ValidateDataPackResult {
  const warnings: ValidationIssue[] = [];
  const manifestResult = validateManifest(input.manifestRaw);
  const errors: ValidationIssue[] = [...manifestResult.errors];
  if (!manifestResult.manifest) {
    return { ok: false, errors, warnings };
  }
  const manifest = manifestResult.manifest;
  const isAtlas = manifest.type === "atlas" || manifest.playable === false;

  const teamsParsed =
    input.teamsCsv !== undefined
      ? parseTeamRows(parseCsv(input.teamsCsv).rows)
      : { teams: [], errors: [] };
  const athletesParsed =
    input.athletesCsv !== undefined
      ? parseAthleteRows(parseCsv(input.athletesCsv).rows)
      : { athletes: [], errors: [] };
  const linkedCompetitionIds = new Set((manifest.links ?? []).map((link) => link.competitionId));
  const competitionsParsed =
    input.competitionsRaw !== undefined
      ? parseCompetitions(input.competitionsRaw, { linkedCompetitionIds })
      : { competitions: [], errors: [] };
  if (!isAtlas) {
    if (input.teamsCsv === undefined) {
      errors.push(issue("files.teams", "missing_file", "Playable pack requires teams.csv"));
    }
    if (input.athletesCsv === undefined) {
      errors.push(issue("files.athletes", "missing_file", "Playable pack requires athletes.csv"));
    }
    if (input.competitionsRaw === undefined) {
      errors.push(
        issue("files.competitions", "missing_file", "Playable pack requires competitions.json"),
      );
    }
  }
  errors.push(...teamsParsed.errors, ...athletesParsed.errors, ...competitionsParsed.errors);

  const readRelative = input.readRelative ?? (() => undefined);

  let countries: DataPackCountry[] | undefined;
  if (input.countriesRaw !== undefined) {
    const countriesParsed = parseCountries(input.countriesRaw);
    errors.push(...countriesParsed.errors);
    if (countriesParsed.errors.length === 0) {
      countries = resolveFlagAssets(
        countriesParsed.countries,
        "countries",
        "Country flag",
        readRelative,
        errors,
      );
    }
  }

  let territories: DataPackTerritory[] | undefined;
  if (input.territoriesRaw !== undefined) {
    const territoriesParsed = parseTerritories(input.territoriesRaw);
    errors.push(...territoriesParsed.errors);
    if (territoriesParsed.errors.length === 0) {
      territories = resolveFlagAssets(
        territoriesParsed.territories,
        "territories",
        "Territory flag",
        readRelative,
        errors,
      );
    }
  }

  let regions: DataPackRegion[] | undefined;
  if (input.regionsRaw !== undefined) {
    const regionsParsed = parseRegions(input.regionsRaw);
    errors.push(...regionsParsed.errors);
    if (regionsParsed.errors.length === 0) {
      regions = resolveFlagAssets(
        regionsParsed.regions,
        "regions",
        "Region flag",
        readRelative,
        errors,
      );
    }
  }

  let graphics: DataPackGraphicsEntry[] | undefined;
  if (input.graphicsRaw !== undefined) {
    const graphicsParsed = parseGraphics(input.graphicsRaw);
    errors.push(...graphicsParsed.errors);
    if (graphicsParsed.errors.length === 0) {
      graphics = resolveGraphicsRefs(graphicsParsed.graphics, readRelative, errors);
    }
  }

  // Resolve competition logo paths
  let competitions = competitionsParsed.competitions;
  if (competitions.length > 0) {
    competitions = resolveCompetitionLogos(competitions, readRelative, errors);
  }

  if (errors.length > 0) {
    return { ok: false, errors, warnings };
  }

  // Only schema version 2 is supported now
  const pack: DataPack = {
    manifest,
    teams: teamsParsed.teams,
    athletes: athletesParsed.athletes,
    competitions,
    ...(countries === undefined ? {} : { countries }),
    ...(territories === undefined ? {} : { territories }),
    ...(regions === undefined ? {} : { regions }),
    ...(graphics === undefined ? {} : { graphics }),
  };
  return validateDataPack(pack);
}

/**
 * Loads a pack from a map of relative paths → file text (or image data URLs).
 * Paths may include a single shared root folder (e.g. from a directory file picker).
 */
export function loadDataPackFromFileMap(
  files: ReadonlyMap<string, string>,
): ValidateDataPackResult {
  const warnings: ValidationIssue[] = [];
  const normalized = normalizeRelativePaths(files);

  const manifestText = normalized.get("manifest.json");
  if (manifestText === undefined) {
    return {
      ok: false,
      errors: [issue("manifest.json", "missing_file", "manifest.json not found in selected files")],
      warnings,
    };
  }

  let manifestRaw: unknown;
  try {
    manifestRaw = JSON.parse(manifestText);
  } catch (error) {
    return {
      ok: false,
      errors: [
        issue(
          "manifest.json",
          "parse_failed",
          `Could not parse manifest.json (${error instanceof Error ? error.message : String(error)})`,
        ),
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
  const teamsCsv = manifest.files.teams
    ? normalized.get(normalizePath(manifest.files.teams))
    : undefined;
  const athletesCsv = manifest.files.athletes
    ? normalized.get(normalizePath(manifest.files.athletes))
    : undefined;
  const competitionsText = manifest.files.competitions
    ? normalized.get(normalizePath(manifest.files.competitions))
    : undefined;

  if (
    !isAtlas &&
    (teamsCsv === undefined || athletesCsv === undefined || competitionsText === undefined)
  ) {
    const missing = [
      teamsCsv === undefined ? manifest.files.teams : null,
      athletesCsv === undefined ? manifest.files.athletes : null,
      competitionsText === undefined ? manifest.files.competitions : null,
    ].filter(Boolean);
    return {
      ok: false,
      errors: [
        ...manifestResult.errors,
        issue("files", "missing_file", `Missing pack files: ${missing.join(", ")}`),
      ],
      warnings,
    };
  }
  if (isAtlas) {
    const missingExplicit = [
      manifest.files.teams && teamsCsv === undefined ? manifest.files.teams : null,
      manifest.files.athletes && athletesCsv === undefined ? manifest.files.athletes : null,
      manifest.files.competitions && competitionsText === undefined
        ? manifest.files.competitions
        : null,
    ].filter(Boolean);
    if (missingExplicit.length > 0) {
      return {
        ok: false,
        errors: [
          ...manifestResult.errors,
          issue("files", "missing_file", `Missing pack files: ${missingExplicit.join(", ")}`),
        ],
        warnings,
      };
    }
  }

  let competitionsRaw: unknown | undefined;
  if (competitionsText !== undefined) {
    try {
      competitionsRaw = JSON.parse(competitionsText);
    } catch (error) {
      return {
        ok: false,
        errors: [
          issue(
            manifest.files.competitions ?? "competitions.json",
            "parse_failed",
            `Could not parse competitions (${error instanceof Error ? error.message : String(error)})`,
          ),
        ],
        warnings,
      };
    }
  }

  const graphicsResult = readOptionalJsonFromMap(
    normalized,
    manifest.files.graphics,
    "graphics.json",
    "Graphics",
  );
  if (graphicsResult.error) {
    return { ok: false, errors: [graphicsResult.error], warnings };
  }

  const countriesResult = readOptionalJsonFromMap(
    normalized,
    manifest.files.countries,
    "countries.json",
    "Countries",
  );
  if (countriesResult.error) {
    return { ok: false, errors: [countriesResult.error], warnings };
  }

  const territoriesResult = readOptionalJsonFromMap(
    normalized,
    manifest.files.territories,
    "territories.json",
    "Territories",
  );
  if (territoriesResult.error) {
    return { ok: false, errors: [territoriesResult.error], warnings };
  }

  const regionsResult = readOptionalJsonFromMap(
    normalized,
    manifest.files.regions,
    "regions.json",
    "Regions",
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
    readRelative: (relativePath) => normalized.get(normalizePath(relativePath)),
  });
}

function normalizePath(path: string): string {
  return path.replaceAll("\\", "/").replace(/^\.\//, "");
}

/** Strip a shared root folder so `Pack/manifest.json` becomes `manifest.json`. */
function normalizeRelativePaths(files: ReadonlyMap<string, string>): Map<string, string> {
  const entries = [...files.entries()].map(([path, text]) => [normalizePath(path), text] as const);
  if (entries.length === 0) return new Map();

  const segments = entries.map(([path]) => path.split("/").filter(Boolean));
  const first = segments[0]!;
  let shared = 0;
  while (first.length > shared + 1 && segments.every((parts) => parts[shared] === first[shared])) {
    shared += 1;
  }

  const out = new Map<string, string>();
  for (const [path, text] of entries) {
    const parts = path.split("/").filter(Boolean);
    const relative = parts.slice(shared).join("/");
    if (relative) out.set(relative, text);
  }
  return out;
}
