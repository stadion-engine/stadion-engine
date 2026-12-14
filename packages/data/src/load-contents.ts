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
  DataPackGraphicsEntry,
  DataPack,
  ValidateDataPackResult,
  ValidationIssue,
} from "./schema.js";
import {
  parseAthleteRows,
  parseCompetitions,
  parseGraphics,
  parseTeamRows,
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

function resolveCompetitionLogoFile(
  relativePath: string,
  competitionId: string,
  readRelative: (relativePath: string) => string | undefined,
  errors: ValidationIssue[],
): DataPackCrestAsset | undefined {
  const relative = normalizePath(relativePath);
  const content = readRelative(relative);
  if (content === undefined) {
    errors.push(
      issue(
        `competitions.${competitionId}.logo.path`,
        "missing_file",
        `Competition logo file not found: ${relativePath}`,
      ),
    );
    return undefined;
  }

  // Check if it's an SVG data URL first
  if (looksLikeDataUrl(content)) {
    // Extract MIME type from data URL to determine if it's SVG
    const dataUrlMatch = content.match(/^data:([^;]+);/);
    const mimeType = dataUrlMatch ? dataUrlMatch[1] : null;
    if (mimeType === "image/svg+xml") {
      // For SVG data URLs, extract the SVG markup
      const base64Index = content.indexOf(",");
      if (base64Index !== -1) {
        const base64 = content.slice(base64Index + 1);
        try {
          const decoded = atob(base64);
          return { kind: "svg", markup: decoded };
        } catch {
          // If decoding fails, fall through to image handling
        }
      }
    }
    // For non-SVG data URLs (PNG, JPEG, etc.), treat as image
    return { kind: "image", src: content, path: relativePath };
  }

  if (isImageAssetPath(relative)) {
    errors.push(
      issue(
        `competitions.${competitionId}.logo.path`,
        "unresolved_image",
        `Image logo "${relativePath}" was not loaded as a data URL (binary read missing)`,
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
      `competitions.${competitionId}.logo.path`,
      "unsupported_logo_file",
      `Unsupported logo file "${relativePath}" (use .svg or .png/.jpg/.webp/.gif)`,
    ),
  );
  return undefined;
}

function resolveCompetitionLogos(
  competitions: DataPackCompetition[],
  readRelative: (relativePath: string) => string | undefined,
  errors: ValidationIssue[],
): DataPackCompetition[] {
  return competitions.map((competition) => {
    if (!competition.logo) return competition;

    if (competition.logo.kind === "svg") return competition;
    if (competition.logo.kind === "image" && competition.logo.src) return competition;

    if (competition.logo.kind === "image" && competition.logo.path) {
      const resolved = resolveCompetitionLogoFile(
        competition.logo.path,
        competition.id,
        readRelative,
        errors,
      );
      return resolved ? { ...competition, logo: resolved } : competition;
    }

    if (competition.logo.kind === "ref") {
      const resolved = resolveCompetitionLogoFile(
        competition.logo.path,
        competition.id,
        readRelative,
        errors,
      );
      return resolved ? { ...competition, logo: resolved } : competition;
    }

    return competition;
  });
}

/** Validates a Data Pack from already-read text/JSON contents (browser-safe). */
export function loadDataPackFromContents(input: {
  manifestRaw: unknown;
  teamsCsv: string;
  athletesCsv: string;
  competitionsRaw: unknown;
  graphicsRaw?: unknown;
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

  const teamsParsed = parseTeamRows(parseCsv(input.teamsCsv).rows);
  const athletesParsed = parseAthleteRows(parseCsv(input.athletesCsv).rows);
  const competitionsParsed = parseCompetitions(input.competitionsRaw);
  errors.push(...teamsParsed.errors, ...athletesParsed.errors, ...competitionsParsed.errors);

  let graphics: DataPackGraphicsEntry[] | undefined;
  if (input.graphicsRaw !== undefined) {
    const graphicsParsed = parseGraphics(input.graphicsRaw);
    errors.push(...graphicsParsed.errors);
    if (graphicsParsed.errors.length === 0) {
      graphics = resolveGraphicsRefs(
        graphicsParsed.graphics,
        input.readRelative ?? (() => undefined),
        errors,
      );
    }
  }

  // Resolve competition logo paths
  let competitions = competitionsParsed.competitions;
  if (competitions.length > 0) {
    competitions = resolveCompetitionLogos(
      competitions,
      input.readRelative ?? (() => undefined),
      errors,
    );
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

  const teamsCsv = normalized.get(normalizePath(manifest.files.teams));
  const athletesCsv = normalized.get(normalizePath(manifest.files.athletes));
  const competitionsText = normalized.get(normalizePath(manifest.files.competitions));

  if (teamsCsv === undefined || athletesCsv === undefined || competitionsText === undefined) {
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

  let competitionsRaw: unknown;
  try {
    competitionsRaw = JSON.parse(competitionsText);
  } catch (error) {
    return {
      ok: false,
      errors: [
        issue(
          manifest.files.competitions,
          "parse_failed",
          `Could not parse competitions (${error instanceof Error ? error.message : String(error)})`,
        ),
      ],
      warnings,
    };
  }

  let graphicsRaw: unknown | undefined;
  const graphicsPath =
    manifest.files.graphics !== undefined
      ? normalizePath(manifest.files.graphics)
      : normalized.has("graphics.json")
        ? "graphics.json"
        : undefined;

  if (graphicsPath !== undefined) {
    const graphicsText = normalized.get(graphicsPath);
    if (graphicsText === undefined) {
      if (manifest.files.graphics !== undefined) {
        return {
          ok: false,
          errors: [
            issue(
              graphicsPath,
              "missing_file",
              `Graphics file listed in manifest but not found: ${graphicsPath}`,
            ),
          ],
          warnings,
        };
      }
    } else {
      try {
        graphicsRaw = JSON.parse(graphicsText);
      } catch (error) {
        return {
          ok: false,
          errors: [
            issue(
              graphicsPath,
              "parse_failed",
              `Could not parse graphics (${error instanceof Error ? error.message : String(error)})`,
            ),
          ],
          warnings,
        };
      }
    }
  }

  return loadDataPackFromContents({
    manifestRaw,
    teamsCsv,
    athletesCsv,
    competitionsRaw,
    ...(graphicsRaw === undefined ? {} : { graphicsRaw }),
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
