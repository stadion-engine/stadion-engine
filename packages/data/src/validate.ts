// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  DATA_PACK_SCHEMA_VERSION,
  type DataPackAthleteRow,
  type DataPackCompetitionV1,
  type DataPackCrestAsset,
  type DataPackGraphicsColors,
  type DataPackGraphicsEntry,
  type DataPackKitOverride,
  type DataPackManifestV1,
  type DataPackTeamRow,
  type DataPackV1,
  type ValidateDataPackResult,
  type ValidationIssue,
} from "./schema.js";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const HEX_COLOR = /^#?[0-9A-Fa-f]{6}$/;
const KIT_STYLES = new Set(["solid", "stripes", "hoops", "sash"]);

function issue(path: string, code: string, message: string): ValidationIssue {
  return { path, code, message };
}

function requireString(value: unknown, path: string, errors: ValidationIssue[]): string | null {
  if (typeof value !== "string" || value.trim() === "") {
    errors.push(issue(path, "required_string", `Expected a non-empty string at ${path}`));
    return null;
  }
  return value.trim();
}

function requireNumber(
  value: unknown,
  path: string,
  errors: ValidationIssue[],
  options?: { min?: number },
): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) {
    errors.push(issue(path, "invalid_number", `Expected a number at ${path}`));
    return null;
  }
  if (options?.min !== undefined && parsed < options.min) {
    errors.push(
      issue(path, "number_too_small", `Expected ${path} >= ${options.min}, got ${parsed}`),
    );
    return null;
  }
  return parsed;
}

export function validateManifest(raw: unknown): {
  manifest?: DataPackManifestV1;
  errors: ValidationIssue[];
} {
  const errors: ValidationIssue[] = [];
  if (!raw || typeof raw !== "object") {
    return {
      errors: [issue("manifest", "invalid_object", "manifest.json must be an object")],
    };
  }
  const obj = raw as Record<string, unknown>;
  const schemaVersion = requireNumber(obj.schemaVersion, "manifest.schemaVersion", errors, {
    min: 1,
  });
  if (schemaVersion !== null && schemaVersion !== DATA_PACK_SCHEMA_VERSION) {
    errors.push(
      issue(
        "manifest.schemaVersion",
        "unsupported_schema",
        `Unsupported schemaVersion ${schemaVersion}; expected ${DATA_PACK_SCHEMA_VERSION}`,
      ),
    );
  }

  const id = requireString(obj.id, "manifest.id", errors);
  const name = requireString(obj.name, "manifest.name", errors);
  const sport = requireString(obj.sport, "manifest.sport", errors);
  const license = requireString(obj.license, "manifest.license", errors);
  const author = requireString(obj.author, "manifest.author", errors);

  if (id && !ID_PATTERN.test(id)) {
    errors.push(
      issue(
        "manifest.id",
        "invalid_id",
        "manifest.id must be 1-64 chars of letters, numbers, _ or -",
      ),
    );
  }

  const filesRaw = obj.files;
  if (!filesRaw || typeof filesRaw !== "object") {
    errors.push(issue("manifest.files", "required_object", "manifest.files must be an object"));
    return { errors };
  }
  const filesObj = filesRaw as Record<string, unknown>;
  const teams = requireString(filesObj.teams, "manifest.files.teams", errors);
  const athletes = requireString(filesObj.athletes, "manifest.files.athletes", errors);
  const competitions = requireString(filesObj.competitions, "manifest.files.competitions", errors);

  if (
    errors.length > 0 ||
    !id ||
    !name ||
    !sport ||
    !license ||
    !author ||
    !teams ||
    !athletes ||
    !competitions
  ) {
    return { errors };
  }

  const files: DataPackManifestV1["files"] = { teams, athletes, competitions };
  const graphicsPath = filesObj.graphics;
  if (typeof graphicsPath === "string" && graphicsPath.trim()) {
    files.graphics = graphicsPath.trim();
  }

  const manifest: DataPackManifestV1 = {
    schemaVersion: DATA_PACK_SCHEMA_VERSION,
    id,
    name,
    sport,
    license,
    author,
    files,
  };
  if (typeof obj.description === "string" && obj.description.trim()) {
    manifest.description = obj.description.trim();
  }
  return { manifest, errors };
}

function parseOptionalHex(
  value: unknown,
  path: string,
  errors: ValidationIssue[],
): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || !HEX_COLOR.test(value.trim())) {
    errors.push(issue(path, "invalid_hex", `Expected #RRGGBB color at ${path}`));
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.startsWith("#") ? trimmed.toUpperCase() : `#${trimmed.toUpperCase()}`;
}

function parseKitOverride(
  raw: unknown,
  path: string,
  errors: ValidationIssue[],
): DataPackKitOverride | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!raw || typeof raw !== "object") {
    errors.push(issue(path, "invalid_object", `${path} must be an object`));
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const kit: DataPackKitOverride = {};
  if (typeof obj.style === "string") {
    if (!KIT_STYLES.has(obj.style)) {
      errors.push(
        issue(`${path}.style`, "invalid_kit_style", `Kit style must be solid|stripes|hoops|sash`),
      );
    } else {
      kit.style = obj.style as NonNullable<DataPackKitOverride["style"]>;
    }
  }
  const shirt = parseOptionalHex(obj.shirt, `${path}.shirt`, errors);
  const shorts = parseOptionalHex(obj.shorts, `${path}.shorts`, errors);
  const socks = parseOptionalHex(obj.socks, `${path}.socks`, errors);
  const trim = parseOptionalHex(obj.trim, `${path}.trim`, errors);
  if (shirt !== undefined) kit.shirt = shirt;
  if (shorts !== undefined) kit.shorts = shorts;
  if (socks !== undefined) kit.socks = socks;
  if (trim !== undefined) kit.trim = trim;
  if (typeof obj.markup === "string" && obj.markup.trim()) {
    kit.markup = obj.markup;
  }
  return kit;
}

function parseCrest(
  raw: unknown,
  path: string,
  errors: ValidationIssue[],
): DataPackCrestAsset | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!raw || typeof raw !== "object") {
    errors.push(issue(path, "invalid_object", `${path} must be an object`));
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const kind = requireString(obj.kind, `${path}.kind`, errors);
  if (kind === "svg") {
    const markup = requireString(obj.markup, `${path}.markup`, errors);
    if (!markup) return undefined;
    return { kind: "svg", markup };
  }
  if (kind === "ref") {
    const crestPath = requireString(obj.path, `${path}.path`, errors);
    if (!crestPath) return undefined;
    return { kind: "ref", path: crestPath };
  }
  if (kind === "image") {
    const src = typeof obj.src === "string" && obj.src.trim() ? obj.src.trim() : undefined;
    const imagePath = typeof obj.path === "string" && obj.path.trim() ? obj.path.trim() : undefined;
    if (!src && !imagePath) {
      errors.push(issue(path, "invalid_image_crest", `${path} needs path or src for kind "image"`));
      return undefined;
    }
    if (src && imagePath) {
      return { kind: "image", path: imagePath, src };
    }
    if (src) return { kind: "image", src };
    return { kind: "image", path: imagePath! };
  }
  if (kind) {
    errors.push(
      issue(`${path}.kind`, "invalid_crest_kind", `Crest kind must be svg, image, or ref`),
    );
  }
  return undefined;
}

export function parseGraphics(raw: unknown): {
  graphics: DataPackGraphicsEntry[];
  errors: ValidationIssue[];
} {
  const errors: ValidationIssue[] = [];
  if (!Array.isArray(raw)) {
    return {
      graphics: [],
      errors: [issue("graphics", "invalid_array", "graphics.json must be an array")],
    };
  }

  const graphics: DataPackGraphicsEntry[] = [];
  const seen = new Set<string>();

  raw.forEach((entry, index) => {
    const path = `graphics[${index}]`;
    if (!entry || typeof entry !== "object") {
      errors.push(issue(path, "invalid_object", `${path} must be an object`));
      return;
    }
    const obj = entry as Record<string, unknown>;
    const teamId = requireString(obj.teamId, `${path}.teamId`, errors);
    if (!teamId) return;
    if (seen.has(teamId)) {
      errors.push(
        issue(`${path}.teamId`, "duplicate_team", `Duplicate graphics for team "${teamId}"`),
      );
      return;
    }
    seen.add(teamId);

    let colors: DataPackGraphicsColors | undefined;
    if (obj.colors !== undefined && obj.colors !== null) {
      if (typeof obj.colors !== "object") {
        errors.push(issue(`${path}.colors`, "invalid_object", `${path}.colors must be an object`));
      } else {
        const c = obj.colors as Record<string, unknown>;
        const primary = parseOptionalHex(c.primary, `${path}.colors.primary`, errors);
        const secondary = parseOptionalHex(c.secondary, `${path}.colors.secondary`, errors);
        const accent = parseOptionalHex(c.accent, `${path}.colors.accent`, errors);
        colors = {};
        if (primary !== undefined) colors.primary = primary;
        if (secondary !== undefined) colors.secondary = secondary;
        if (accent !== undefined) colors.accent = accent;
      }
    }

    const crest = parseCrest(obj.crest, `${path}.crest`, errors);

    let kits: DataPackGraphicsEntry["kits"];
    if (obj.kits !== undefined && obj.kits !== null) {
      if (typeof obj.kits !== "object") {
        errors.push(issue(`${path}.kits`, "invalid_object", `${path}.kits must be an object`));
      } else {
        const k = obj.kits as Record<string, unknown>;
        const home = parseKitOverride(k.home, `${path}.kits.home`, errors);
        const away = parseKitOverride(k.away, `${path}.kits.away`, errors);
        kits = {};
        if (home) kits.home = home;
        if (away) kits.away = away;
      }
    }

    const row: DataPackGraphicsEntry = { teamId };
    if (colors && Object.keys(colors).length > 0) row.colors = colors;
    if (crest) row.crest = crest;
    if (kits && (kits.home || kits.away)) row.kits = kits;
    graphics.push(row);
  });

  return { graphics, errors };
}

export function parseTeamRows(rows: Array<Record<string, string>>): {
  teams: DataPackTeamRow[];
  errors: ValidationIssue[];
} {
  const errors: ValidationIssue[] = [];
  const teams: DataPackTeamRow[] = [];
  const seen = new Set<string>();

  rows.forEach((row, index) => {
    const path = `teams[${index}]`;
    const id = requireString(row.id, `${path}.id`, errors);
    const name = requireString(row.name, `${path}.name`, errors);
    const reputation = requireNumber(row.reputation, `${path}.reputation`, errors, { min: 0 });
    const balance = requireNumber(row.balance, `${path}.balance`, errors);
    const transferBudget = requireNumber(row.transferBudget, `${path}.transferBudget`, errors, {
      min: 0,
    });
    const wageBudget = requireNumber(row.wageBudget, `${path}.wageBudget`, errors, { min: 0 });
    const strategyId = requireString(row.strategyId ?? "balanced", `${path}.strategyId`, errors);

    if (
      !id ||
      !name ||
      reputation === null ||
      balance === null ||
      transferBudget === null ||
      wageBudget === null ||
      !strategyId
    ) {
      return;
    }
    if (seen.has(id)) {
      errors.push(issue(`${path}.id`, "duplicate_id", `Duplicate team id "${id}"`));
      return;
    }
    seen.add(id);
    teams.push({
      id,
      name,
      reputation,
      balance,
      transferBudget,
      wageBudget,
      strategyId,
    });
  });

  return { teams, errors };
}

const CORE_ATHLETE_KEYS = new Set([
  "id",
  "teamId",
  "name",
  "birthDate",
  "positions",
  "currentAbility",
  "potentialAbility",
  "wage",
  "contractExpires",
]);

export function parseAthleteRows(rows: Array<Record<string, string>>): {
  athletes: DataPackAthleteRow[];
  errors: ValidationIssue[];
} {
  const errors: ValidationIssue[] = [];
  const athletes: DataPackAthleteRow[] = [];
  const seen = new Set<string>();

  rows.forEach((row, index) => {
    const path = `athletes[${index}]`;
    const id = requireString(row.id, `${path}.id`, errors);
    const teamId = requireString(row.teamId, `${path}.teamId`, errors);
    const name = requireString(row.name, `${path}.name`, errors);
    const birthDate = requireString(row.birthDate, `${path}.birthDate`, errors);
    const positionsRaw = requireString(row.positions, `${path}.positions`, errors);
    const currentAbility = requireNumber(row.currentAbility, `${path}.currentAbility`, errors, {
      min: 1,
    });
    const potentialAbility = requireNumber(
      row.potentialAbility,
      `${path}.potentialAbility`,
      errors,
      { min: 1 },
    );
    const wage = requireNumber(row.wage, `${path}.wage`, errors, { min: 0 });
    const contractExpires = requireString(row.contractExpires, `${path}.contractExpires`, errors);

    if (
      !id ||
      !teamId ||
      !name ||
      !birthDate ||
      !positionsRaw ||
      currentAbility === null ||
      potentialAbility === null ||
      wage === null ||
      !contractExpires
    ) {
      return;
    }

    if (!ISO_DATE.test(birthDate)) {
      errors.push(
        issue(`${path}.birthDate`, "invalid_date", `birthDate must be YYYY-MM-DD at ${path}`),
      );
    }
    if (!ISO_DATE.test(contractExpires)) {
      errors.push(
        issue(
          `${path}.contractExpires`,
          "invalid_date",
          `contractExpires must be YYYY-MM-DD at ${path}`,
        ),
      );
    }
    if (potentialAbility < currentAbility) {
      errors.push(
        issue(
          `${path}.potentialAbility`,
          "pa_below_ca",
          `potentialAbility (${potentialAbility}) must be >= currentAbility (${currentAbility})`,
        ),
      );
    }
    if (seen.has(id)) {
      errors.push(issue(`${path}.id`, "duplicate_id", `Duplicate athlete id "${id}"`));
      return;
    }
    seen.add(id);

    const attributes: Record<string, number> = {};
    for (const [key, value] of Object.entries(row)) {
      if (CORE_ATHLETE_KEYS.has(key) || value === "") continue;
      const num = Number(value);
      if (!Number.isFinite(num)) {
        errors.push(
          issue(`${path}.${key}`, "invalid_attribute", `Attribute ${key} must be numeric`),
        );
        continue;
      }
      attributes[key] = num;
    }

    athletes.push({
      id,
      teamId,
      name,
      birthDate,
      positions: positionsRaw
        .split("|")
        .map((part) => part.trim())
        .filter(Boolean),
      currentAbility,
      potentialAbility,
      wage,
      contractExpires,
      attributes,
    });
  });

  return { athletes, errors };
}

export function parseCompetitions(raw: unknown): {
  competitions: DataPackCompetitionV1[];
  errors: ValidationIssue[];
} {
  const errors: ValidationIssue[] = [];
  if (!Array.isArray(raw)) {
    return {
      competitions: [],
      errors: [issue("competitions", "invalid_array", "competitions.json must be an array")],
    };
  }

  const competitions: DataPackCompetitionV1[] = [];
  raw.forEach((entry, index) => {
    const path = `competitions[${index}]`;
    if (!entry || typeof entry !== "object") {
      errors.push(issue(path, "invalid_object", `Competition at ${path} must be an object`));
      return;
    }
    const obj = entry as Record<string, unknown>;
    const id = requireString(obj.id, `${path}.id`, errors);
    const name = requireString(obj.name, `${path}.name`, errors);
    const format = requireString(obj.format, `${path}.format`, errors);
    const legs = requireNumber(obj.legs, `${path}.legs`, errors, { min: 1 });
    if (!Array.isArray(obj.teamIds) || obj.teamIds.length < 2) {
      errors.push(
        issue(`${path}.teamIds`, "invalid_team_ids", `${path}.teamIds must list at least 2 teams`),
      );
      return;
    }
    const teamIds = obj.teamIds.map(String);
    const tieBreakers = Array.isArray(obj.tieBreakers)
      ? obj.tieBreakers.map(String)
      : ["points", "scoreDifference", "scoreFor", "headToHead", "participantName"];

    if (!id || !name || !format || legs === null) return;
    if (format !== "roundRobin" && format !== "knockout") {
      errors.push(
        issue(
          `${path}.format`,
          "unsupported_format",
          `format must be "roundRobin" or "knockout" (got "${format}")`,
        ),
      );
      return;
    }
    if (legs !== 1 && legs !== 2) {
      errors.push(issue(`${path}.legs`, "invalid_legs", `${path}.legs must be 1 or 2`));
      return;
    }

    const tierRaw = obj.tier;
    let tier: number | undefined;
    if (tierRaw !== undefined && tierRaw !== null && tierRaw !== "") {
      const parsedTier = requireNumber(tierRaw, `${path}.tier`, errors, { min: 1 });
      if (parsedTier !== null) tier = Math.floor(parsedTier);
    }

    const promotionSlotsRaw = obj.promotionSlots;
    let promotionSlots: number | undefined;
    if (promotionSlotsRaw !== undefined && promotionSlotsRaw !== null && promotionSlotsRaw !== "") {
      const parsed = requireNumber(promotionSlotsRaw, `${path}.promotionSlots`, errors, { min: 0 });
      if (parsed !== null) promotionSlots = Math.floor(parsed);
    }

    const relegationSlotsRaw = obj.relegationSlots;
    let relegationSlots: number | undefined;
    if (
      relegationSlotsRaw !== undefined &&
      relegationSlotsRaw !== null &&
      relegationSlotsRaw !== ""
    ) {
      const parsed = requireNumber(relegationSlotsRaw, `${path}.relegationSlots`, errors, {
        min: 0,
      });
      if (parsed !== null) relegationSlots = Math.floor(parsed);
    }

    const logo = parseCrest(obj.logo, `${path}.logo`, errors);

    if (format === "knockout" && (promotionSlots !== undefined || relegationSlots !== undefined)) {
      errors.push(
        issue(
          path,
          "knockout_promo_slots",
          `Competition ${id}: promotionSlots/relegationSlots apply only to roundRobin`,
        ),
      );
    }

    competitions.push({
      id,
      name,
      format,
      legs,
      teamIds,
      tieBreakers,
      ...(tier === undefined ? {} : { tier }),
      ...(promotionSlots === undefined ? {} : { promotionSlots }),
      ...(relegationSlots === undefined ? {} : { relegationSlots }),
      ...(logo === undefined ? {} : { logo }),
    });
  });

  return { competitions, errors };
}

export function validateDataPack(pack: DataPackV1): ValidateDataPackResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  const teamIds = new Set(pack.teams.map((team) => team.id));
  if (pack.teams.length < 2) {
    errors.push(issue("teams", "too_few_teams", "A Data Pack needs at least 2 teams"));
  }

  for (const athlete of pack.athletes) {
    if (!teamIds.has(athlete.teamId)) {
      errors.push(
        issue(
          `athletes.${athlete.id}.teamId`,
          "unknown_team",
          `Athlete ${athlete.id} references unknown team "${athlete.teamId}"`,
        ),
      );
    }
    if (athlete.positions.length === 0) {
      errors.push(
        issue(
          `athletes.${athlete.id}.positions`,
          "empty_positions",
          `Athlete ${athlete.id} needs at least one position`,
        ),
      );
    }
  }

  for (const team of pack.teams) {
    const count = pack.athletes.filter((athlete) => athlete.teamId === team.id).length;
    if (count < 11) {
      warnings.push(
        issue(
          `teams.${team.id}`,
          "small_squad",
          `Team ${team.id} has only ${count} athletes (recommended >= 11)`,
        ),
      );
    }
  }

  for (const competition of pack.competitions) {
    for (const teamId of competition.teamIds) {
      if (!teamIds.has(teamId)) {
        errors.push(
          issue(
            `competitions.${competition.id}.teamIds`,
            "unknown_team",
            `Competition ${competition.id} references unknown team "${teamId}"`,
          ),
        );
      }
    }
  }

  const leagues = pack.competitions.filter((competition) => competition.format === "roundRobin");
  if (leagues.length >= 2) {
    const tiers = new Map<number, DataPackCompetitionV1>();
    for (const league of leagues) {
      if (league.tier === undefined) {
        errors.push(
          issue(
            `competitions.${league.id}.tier`,
            "missing_tier",
            `Competition ${league.id}: tier is required when the pack has 2+ roundRobin leagues`,
          ),
        );
        continue;
      }
      const existing = tiers.get(league.tier);
      if (existing) {
        errors.push(
          issue(
            `competitions.${league.id}.tier`,
            "duplicate_tier",
            `Competition ${league.id}: tier ${league.tier} already used by ${existing.id}`,
          ),
        );
        continue;
      }
      tiers.set(league.tier, league);
    }

    const sortedTiers = [...tiers.keys()].sort((a, b) => a - b);
    for (let index = 0; index < sortedTiers.length - 1; index += 1) {
      const upperTier = sortedTiers[index]!;
      const lowerTier = sortedTiers[index + 1]!;
      if (lowerTier !== upperTier + 1) continue;
      const upper = tiers.get(upperTier)!;
      const lower = tiers.get(lowerTier)!;
      const relegated = upper.relegationSlots ?? 0;
      const promoted = lower.promotionSlots ?? 0;
      if (relegated !== promoted) {
        errors.push(
          issue(
            `competitions.${upper.id}`,
            "promo_relegation_mismatch",
            `relegationSlots of ${upper.id} (${relegated}) must match promotionSlots of ${lower.id} (${promoted})`,
          ),
        );
      }
    }
  }

  for (const entry of pack.graphics ?? []) {
    if (!teamIds.has(entry.teamId)) {
      warnings.push(
        issue(
          `graphics.${entry.teamId}`,
          "unknown_team",
          `Graphics entry references unknown team "${entry.teamId}"`,
        ),
      );
    }
  }

  // Validate competition logos
  for (const competition of pack.competitions) {
    if (competition.logo) {
      // Logo is already validated during parsing; here we just ensure it's a valid crest asset
      if (competition.logo.kind === "svg" && !competition.logo.markup) {
        errors.push(
          issue(
            `competitions.${competition.id}.logo`,
            "invalid_svg_logo",
            `Competition ${competition.id} has an SVG logo without markup`,
          ),
        );
      }
      if (competition.logo.kind === "image" && !competition.logo.src && !competition.logo.path) {
        errors.push(
          issue(
            `competitions.${competition.id}.logo`,
            "invalid_image_logo",
            `Competition ${competition.id} has an image logo without src or path`,
          ),
        );
      }
    }
  }

  const implemented = new Set(["football", "basketball"]);
  if (!implemented.has(pack.manifest.sport)) {
    warnings.push(
      issue(
        "manifest.sport",
        "unofficial_sport",
        `Sport "${pack.manifest.sport}" is accepted by the schema but no sport pack is wired yet`,
      ),
    );
  }

  if (errors.length > 0) {
    return { ok: false, errors, warnings };
  }
  return { ok: true, pack, warnings };
}
