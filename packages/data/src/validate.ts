// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  DATA_PACK_TYPES,
  type DataPackAthleteRow,
  type DataPackCompetition,
  type DataPackCountry,
  type DataPackCrestAsset,
  type DataPackExports,
  type DataPackFeederBridge,
  type DataPackGraphicsColors,
  type DataPackGraphicsEntry,
  type DataPackGroupDefinition,
  type DataPackKitOverride,
  type DataPackManifest,
  type DataPackRegion,
  type DataPackRulePrecedence,
  type DataPackScope,
  type DataPackSlotLink,
  type DataPackSlotLinkSource,
  type DataPackTeamRow,
  type DataPackTerritory,
  type DataPackType,
  type DataPack,
  type ValidateDataPackResult,
  type ValidationIssue,
  type CompetitionFormat,
  type CompetitionPhaseConfig,
  type CompetitionPhaseType,
  type PhaseMatchFormat,
  type CalendarType,
  type PromotionRelegationRule,
  type ContinentalQualification,
  type CalendarConfig,
  type GroupStageConfig,
  type KnockoutRoundConfig,
  type CupDrawConfig,
} from "./schema.js";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const HEX_COLOR = /^#?[0-9A-Fa-f]{6}$/;
const KIT_STYLES = new Set(["solid", "stripes", "hoops", "sash"]);

const COMPETITION_FORMATS: CompetitionFormat[] = [
  "league_round_robin",
  "league_split",
  "apertura_clausura",
  "league_with_playoffs",
  "group_knockout",
  "pure_knockout",
  "league_cup_hybrid",
  "state_championship",
  "super_cup",
];

const PHASE_TYPES: CompetitionPhaseType[] = [
  "regular_season",
  "championship_group",
  "relegation_group",
  "playoff_promotion",
  "playoff_relegation",
  "playoff_championship",
  "group_stage",
  "knockout",
  "final_four",
  "two_legged_final",
  "single_match_final",
];

const PHASE_FORMATS: PhaseMatchFormat[] = [
  "round_robin",
  "groups",
  "knockout",
  "single_match",
  "split_groups",
  "all_clubs",
  "all_groups",
  "league_phase",
  "playoff_range",
  "merge_knockout",
  "regional_leagues",
  "preliminary_knockout",
  "seeded_knockout",
];

const CALENDAR_TYPES: CalendarType[] = [
  "european",
  "calendar_year",
  "apertura_clausura",
  "split_season",
];

const PLAYOFF_FORMATS = ["two_legged", "single_match", "final_four"] as const;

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
  options?: { min?: number; max?: number },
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
  if (options?.max !== undefined && parsed > options.max) {
    errors.push(
      issue(path, "number_too_large", `Expected ${path} <= ${options.max}, got ${parsed}`),
    );
    return null;
  }
  return parsed;
}

const PACK_TYPE_SET = new Set<string>(DATA_PACK_TYPES);
const PLAYABLE_PACK_TYPES = new Set<string>(DATA_PACK_TYPES.filter((t) => t !== "atlas"));
const LINK_MODES = new Set(["qualification", "promotion_bridge"]);
const INITIAL_RESOLUTION_MODES = new Set(["exports", "seedTeamIds"]);

function optionalTrimmedString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function parseManifestScope(raw: unknown, errors: ValidationIssue[]): DataPackScope | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    errors.push(issue("manifest.scope", "missing_scope", "manifest.scope.code is required"));
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const code = optionalTrimmedString(obj.code);
  if (!code) {
    errors.push(issue("manifest.scope.code", "missing_scope", "manifest.scope.code is required"));
    return null;
  }
  const parentScope = optionalTrimmedString(obj.parentScope);
  const territoryId = optionalTrimmedString(obj.territoryId);
  const countryCode = optionalTrimmedString(obj.countryCode);
  const regionCode = optionalTrimmedString(obj.regionCode);
  const continentCode = optionalTrimmedString(obj.continentCode);
  return {
    code,
    ...(parentScope !== undefined ? { parentScope } : {}),
    ...(territoryId !== undefined ? { territoryId } : {}),
    ...(countryCode !== undefined ? { countryCode } : {}),
    ...(regionCode !== undefined ? { regionCode } : {}),
    ...(continentCode !== undefined ? { continentCode } : {}),
  };
}

function parseLinkSource(
  raw: unknown,
  path: string,
  errors: ValidationIssue[],
): DataPackSlotLinkSource | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    errors.push(issue(path, "invalid_object", `${path} must be an object`));
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const kind = requireString(obj.kind, `${path}.kind`, errors);
  if (!kind) return undefined;
  const competitionId = optionalTrimmedString(obj.competitionId);
  if (kind === "ranking") {
    const offset =
      obj.offset !== undefined
        ? (requireNumber(obj.offset, `${path}.offset`, errors, { min: 0 }) ?? undefined)
        : undefined;
    return {
      kind: "ranking",
      ...(competitionId !== undefined ? { competitionId } : {}),
      ...(offset !== undefined ? { offset } : {}),
    };
  }
  if (kind === "champion" || kind === "cupWinner") {
    return {
      kind,
      ...(competitionId !== undefined ? { competitionId } : {}),
    };
  }
  errors.push(
    issue(
      `${path}.kind`,
      "invalid_link_source",
      `Link source kind must be ranking|champion|cupWinner`,
    ),
  );
  return undefined;
}

function parseManifestLinks(
  raw: unknown,
  packType: DataPackType,
  playable: boolean,
  scope: DataPackScope | null,
  errors: ValidationIssue[],
): DataPackSlotLink[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw)) {
    errors.push(issue("manifest.links", "invalid_array", "manifest.links must be an array"));
    return undefined;
  }
  if ((packType === "atlas" || !playable) && raw.length > 0) {
    errors.push(
      issue(
        "manifest.links",
        "invalid_links_on_atlas",
        "Atlas or non-playable packs cannot declare links",
      ),
    );
    return undefined;
  }
  const links: DataPackSlotLink[] = [];
  raw.forEach((entry, index) => {
    const path = `manifest.links[${index}]`;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      errors.push(issue(path, "invalid_object", `${path} must be an object`));
      return;
    }
    const obj = entry as Record<string, unknown>;
    const competitionId = requireString(obj.competitionId, `${path}.competitionId`, errors);
    const targetScope = requireString(obj.targetScope, `${path}.targetScope`, errors);
    const slots = requireNumber(obj.slots, `${path}.slots`, errors, { min: 1 });
    const source = parseLinkSource(obj.source, `${path}.source`, errors);
    const phaseName = optionalTrimmedString(obj.phaseName);

    let targetType: Exclude<DataPackType, "atlas"> | undefined;
    if (obj.targetType !== undefined) {
      const rawTargetType = optionalTrimmedString(obj.targetType);
      if (!rawTargetType || !PLAYABLE_PACK_TYPES.has(rawTargetType)) {
        errors.push(
          issue(
            `${path}.targetType`,
            "invalid_target_type",
            `targetType must be a playable pack type (${[...PLAYABLE_PACK_TYPES].join("|")})`,
          ),
        );
      } else {
        targetType = rawTargetType as Exclude<DataPackType, "atlas">;
      }
    }

    let mode: DataPackSlotLink["mode"];
    if (obj.mode !== undefined) {
      const rawMode = optionalTrimmedString(obj.mode);
      if (!rawMode || !LINK_MODES.has(rawMode)) {
        errors.push(
          issue(
            `${path}.mode`,
            "invalid_link_mode",
            `Link mode must be qualification|promotion_bridge`,
          ),
        );
      } else {
        mode = rawMode as NonNullable<DataPackSlotLink["mode"]>;
      }
    }

    let initialResolution: DataPackSlotLink["initialResolution"];
    if (obj.initialResolution !== undefined) {
      const rawInitial = optionalTrimmedString(obj.initialResolution);
      if (!rawInitial || !INITIAL_RESOLUTION_MODES.has(rawInitial)) {
        errors.push(
          issue(
            `${path}.initialResolution`,
            "invalid_initial_resolution",
            `initialResolution must be exports|seedTeamIds`,
          ),
        );
      } else {
        initialResolution = rawInitial as NonNullable<DataPackSlotLink["initialResolution"]>;
      }
    }

    if (scope && targetScope === scope.code && (!targetType || targetType === packType)) {
      errors.push(
        issue(path, "self_link_forbidden", `Pack ${scope.code} cannot link to its own scope`),
      );
    }

    if (!competitionId || !targetScope || slots === null || !source) return;
    links.push({
      competitionId,
      ...(phaseName !== undefined ? { phaseName } : {}),
      ...(targetType !== undefined ? { targetType } : {}),
      targetScope,
      slots,
      ...(mode !== undefined ? { mode } : {}),
      source,
      ...(initialResolution !== undefined ? { initialResolution } : {}),
    });
  });
  return links;
}

function parseStringRecord(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "string" && v.trim()) out[k] = v.trim();
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function parseManifestExports(
  raw: unknown,
  errors: ValidationIssue[],
): DataPackExports | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    errors.push(issue("manifest.exports", "invalid_object", "manifest.exports must be an object"));
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const ranking = Array.isArray(obj.ranking)
    ? obj.ranking
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .map((x) => x.trim())
    : undefined;
  const champions = parseStringRecord(obj.champions);
  const cupWinners = parseStringRecord(obj.cupWinners);
  let rankingsByCompetition: Record<string, string[]> | undefined;
  if (
    obj.rankingsByCompetition &&
    typeof obj.rankingsByCompetition === "object" &&
    !Array.isArray(obj.rankingsByCompetition)
  ) {
    rankingsByCompetition = {};
    for (const [compId, list] of Object.entries(
      obj.rankingsByCompetition as Record<string, unknown>,
    )) {
      if (Array.isArray(list)) {
        rankingsByCompetition[compId] = list
          .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
          .map((x) => x.trim());
      }
    }
  }
  return {
    ...(ranking !== undefined ? { ranking } : {}),
    ...(champions !== undefined ? { champions } : {}),
    ...(cupWinners !== undefined ? { cupWinners } : {}),
    ...(rankingsByCompetition !== undefined ? { rankingsByCompetition } : {}),
  };
}

function parseTeamRecord(
  row: Record<string, unknown>,
  path: string,
  errors: ValidationIssue[],
): DataPackTeamRow | undefined {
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
    return undefined;
  }
  const shortName = optionalTrimmedString(row.shortName);
  const code = optionalTrimmedString(row.code)?.toUpperCase();
  const countryId = optionalTrimmedString(row.countryId);
  const regionId = optionalTrimmedString(row.regionId);
  const territoryId = optionalTrimmedString(row.territoryId);
  const canonicalId = optionalTrimmedString(row.canonicalId);
  return {
    id,
    name,
    ...(shortName !== undefined ? { shortName } : {}),
    ...(code !== undefined ? { code } : {}),
    reputation,
    balance,
    transferBudget,
    wageBudget,
    strategyId,
    ...(countryId !== undefined ? { countryId } : {}),
    ...(regionId !== undefined ? { regionId } : {}),
    ...(territoryId !== undefined ? { territoryId } : {}),
    ...(canonicalId !== undefined ? { canonicalId } : {}),
  };
}

function parseManifestFallbackTeams(
  raw: unknown,
  errors: ValidationIssue[],
): Record<string, DataPackTeamRow[]> | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    errors.push(
      issue("manifest.fallbackTeams", "invalid_object", "manifest.fallbackTeams must be an object"),
    );
    return undefined;
  }
  const out: Record<string, DataPackTeamRow[]> = {};
  for (const [scopeKey, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(list)) {
      errors.push(
        issue(
          `manifest.fallbackTeams.${scopeKey}`,
          "invalid_array",
          `manifest.fallbackTeams.${scopeKey} must be an array`,
        ),
      );
      continue;
    }
    const parsedTeams: DataPackTeamRow[] = [];
    list.forEach((entry, idx) => {
      const path = `manifest.fallbackTeams.${scopeKey}[${idx}]`;
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        errors.push(issue(path, "invalid_object", `${path} must be an object`));
        return;
      }
      const team = parseTeamRecord(entry as Record<string, unknown>, path, errors);
      if (team) parsedTeams.push(team);
    });
    out[scopeKey] = parsedTeams;
  }
  return out;
}

function parseFeederStringMap(
  raw: unknown,
  path: string,
  errors: ValidationIssue[],
): Record<string, string> | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    errors.push(issue(path, "invalid_object", `${path} must be an object`));
    return undefined;
  }
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value !== "string" || !value.trim()) {
      errors.push(issue(`${path}.${key}`, "invalid_string", `${path}.${key} must be a string`));
      continue;
    }
    out[key] = value.trim();
  }
  return out;
}

function parseFeederStringArrayMap(
  raw: unknown,
  path: string,
  errors: ValidationIssue[],
): Record<string, string[]> | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    errors.push(issue(path, "invalid_object", `${path} must be an object`));
    return undefined;
  }
  const out: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(value) || !value.every((v) => typeof v === "string")) {
      errors.push(
        issue(`${path}.${key}`, "invalid_array", `${path}.${key} must be a string array`),
      );
      continue;
    }
    out[key] = value.map((v) => String(v).trim()).filter(Boolean);
  }
  return out;
}

function parseManifestFeederBridges(
  raw: unknown,
  errors: ValidationIssue[],
): DataPackFeederBridge[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw)) {
    errors.push(
      issue("manifest.feederBridges", "invalid_array", "manifest.feederBridges must be an array"),
    );
    return undefined;
  }
  const bridges: DataPackFeederBridge[] = [];
  raw.forEach((entry, index) => {
    const path = `manifest.feederBridges[${index}]`;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      errors.push(issue(path, "invalid_object", `${path} must be an object`));
      return;
    }
    const obj = entry as Record<string, unknown>;
    const targetCompetitionId = requireString(
      obj.targetCompetitionId,
      `${path}.targetCompetitionId`,
      errors,
    );
    if (!Array.isArray(obj.feederCompetitionIds)) {
      errors.push(
        issue(
          `${path}.feederCompetitionIds`,
          "invalid_array",
          `${path}.feederCompetitionIds must be a string array`,
        ),
      );
      return;
    }
    const feederCompetitionIds = obj.feederCompetitionIds
      .filter((v): v is string => typeof v === "string" && Boolean(v.trim()))
      .map((v) => v.trim());
    if (feederCompetitionIds.length < 2) {
      errors.push(
        issue(
          `${path}.feederCompetitionIds`,
          "too_few_feeders",
          `${path}.feederCompetitionIds needs at least 2 feeder leagues`,
        ),
      );
    }
    const promotionSlots = requireNumber(obj.promotionSlots, `${path}.promotionSlots`, errors, {
      min: 1,
    });
    const relegationSlots = requireNumber(obj.relegationSlots, `${path}.relegationSlots`, errors, {
      min: 1,
    });
    const rfSizeMin = requireNumber(obj.rfSizeMin, `${path}.rfSizeMin`, errors, { min: 2 });
    const rfSizeMax = requireNumber(obj.rfSizeMax, `${path}.rfSizeMax`, errors, { min: 2 });
    const homeRfByTeamId = parseFeederStringMap(
      obj.homeRfByTeamId,
      `${path}.homeRfByTeamId`,
      errors,
    );
    const reserveTeamIdsByRf = parseFeederStringArrayMap(
      obj.reserveTeamIdsByRf,
      `${path}.reserveTeamIdsByRf`,
      errors,
    );
    const adjacencyByRf = parseFeederStringArrayMap(
      obj.adjacencyByRf,
      `${path}.adjacencyByRf`,
      errors,
    );
    let teamCoordsByTeamId: Record<string, { lat: number; lon: number }> | undefined;
    if (obj.teamCoordsByTeamId !== undefined && obj.teamCoordsByTeamId !== null) {
      if (typeof obj.teamCoordsByTeamId !== "object" || Array.isArray(obj.teamCoordsByTeamId)) {
        errors.push(
          issue(
            `${path}.teamCoordsByTeamId`,
            "invalid_object",
            `${path}.teamCoordsByTeamId must be an object`,
          ),
        );
      } else {
        teamCoordsByTeamId = {};
        for (const [teamId, rawCoord] of Object.entries(
          obj.teamCoordsByTeamId as Record<string, unknown>,
        )) {
          if (!rawCoord || typeof rawCoord !== "object" || Array.isArray(rawCoord)) {
            errors.push(
              issue(
                `${path}.teamCoordsByTeamId.${teamId}`,
                "invalid_object",
                `${path}.teamCoordsByTeamId.${teamId} must be { lat, lon }`,
              ),
            );
            continue;
          }
          const coord = rawCoord as Record<string, unknown>;
          const lat = requireNumber(coord.lat, `${path}.teamCoordsByTeamId.${teamId}.lat`, errors);
          const lon = requireNumber(coord.lon, `${path}.teamCoordsByTeamId.${teamId}.lon`, errors);
          if (lat == null || lon == null) continue;
          teamCoordsByTeamId[teamId] = { lat, lon };
        }
      }
    }
    if (
      !targetCompetitionId ||
      promotionSlots == null ||
      relegationSlots == null ||
      rfSizeMin == null ||
      rfSizeMax == null ||
      !homeRfByTeamId ||
      !reserveTeamIdsByRf
    ) {
      return;
    }
    if (rfSizeMax < rfSizeMin) {
      errors.push(
        issue(`${path}.rfSizeMax`, "invalid_size_band", `${path}.rfSizeMax must be >= rfSizeMin`),
      );
      return;
    }
    if (promotionSlots !== relegationSlots) {
      errors.push(
        issue(
          path,
          "feeder_slot_mismatch",
          `${path}: promotionSlots must equal relegationSlots for a balanced bridge`,
        ),
      );
      return;
    }
    bridges.push({
      targetCompetitionId,
      feederCompetitionIds,
      promotionSlots,
      relegationSlots,
      homeRfByTeamId,
      reserveTeamIdsByRf,
      ...(adjacencyByRf !== undefined ? { adjacencyByRf } : {}),
      ...(teamCoordsByTeamId !== undefined ? { teamCoordsByTeamId } : {}),
      rfSizeMin,
      rfSizeMax,
    });
  });
  return bridges;
}

function parseRulePrecedence(
  raw: unknown,
  errors: ValidationIssue[],
): DataPackRulePrecedence | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    errors.push(
      issue(
        "manifest.rulePrecedence",
        "invalid_object",
        "manifest.rulePrecedence must be an object",
      ),
    );
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const out: DataPackRulePrecedence = {};
  if (obj.foreignPlayerLimit === "override" || obj.foreignPlayerLimit === "inherit") {
    out.foreignPlayerLimit = obj.foreignPlayerLimit;
  }
  if (obj.youthPlayerRequirements === "override" || obj.youthPlayerRequirements === "inherit") {
    out.youthPlayerRequirements = obj.youthPlayerRequirements;
  }
  if (
    obj.transferWindows === "extend" ||
    obj.transferWindows === "override" ||
    obj.transferWindows === "inherit"
  ) {
    out.transferWindows = obj.transferWindows;
  }
  return out;
}

export function validateManifest(raw: unknown): {
  manifest?: DataPackManifest;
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
  if (schemaVersion !== null && schemaVersion !== 1 && schemaVersion !== 2) {
    errors.push(
      issue(
        "manifest.schemaVersion",
        "unsupported_schema",
        `Unsupported schemaVersion ${schemaVersion}; expected 1 or 2`,
      ),
    );
  }

  const rawType = optionalTrimmedString(obj.type);
  let packType: DataPackType | null = null;
  if (!rawType) {
    errors.push(
      issue(
        "manifest.type",
        "missing_pack_type",
        `manifest.type is required (${DATA_PACK_TYPES.join("|")})`,
      ),
    );
  } else if (!PACK_TYPE_SET.has(rawType)) {
    errors.push(
      issue(
        "manifest.type",
        "invalid_pack_type",
        `Unsupported pack type "${rawType}"; expected ${DATA_PACK_TYPES.join("|")}`,
      ),
    );
  } else {
    packType = rawType as DataPackType;
  }

  const id = requireString(obj.id, "manifest.id", errors);
  const name = requireString(obj.name, "manifest.name", errors);
  const sport = requireString(obj.sport, "manifest.sport", errors);
  const license = optionalTrimmedString(obj.license);
  if (!license) {
    errors.push(issue("manifest.license", "missing_license", "manifest.license is required"));
  }
  const author = requireString(obj.author, "manifest.author", errors);
  const scope = parseManifestScope(obj.scope, errors);

  if (id && !ID_PATTERN.test(id)) {
    errors.push(
      issue(
        "manifest.id",
        "invalid_id",
        "manifest.id must be 1-64 chars of letters, numbers, _ or -",
      ),
    );
  }

  const playable = typeof obj.playable === "boolean" ? obj.playable : packType !== "atlas";
  const standalone = typeof obj.standalone === "boolean" ? obj.standalone : undefined;

  const links = packType
    ? parseManifestLinks(obj.links, packType, playable, scope, errors)
    : undefined;
  const exportsBlock = parseManifestExports(obj.exports, errors);
  const fallbackTeams = parseManifestFallbackTeams(obj.fallbackTeams, errors);
  const feederBridges = parseManifestFeederBridges(obj.feederBridges, errors);
  const rulePrecedence = parseRulePrecedence(obj.rulePrecedence, errors);

  const filesRaw = obj.files;
  if (!filesRaw || typeof filesRaw !== "object") {
    errors.push(issue("manifest.files", "required_object", "manifest.files must be an object"));
    return { errors };
  }
  const filesObj = filesRaw as Record<string, unknown>;
  const teams = optionalTrimmedString(filesObj.teams);
  const athletes = optionalTrimmedString(filesObj.athletes);
  const competitions = optionalTrimmedString(filesObj.competitions);
  const graphics = optionalTrimmedString(filesObj.graphics);
  const countries = optionalTrimmedString(filesObj.countries);
  const territories = optionalTrimmedString(filesObj.territories);
  const regions = optionalTrimmedString(filesObj.regions);

  const isAtlas = packType === "atlas" || !playable;
  if (isAtlas) {
    if (!territories && !countries && !regions) {
      errors.push(
        issue(
          "manifest.files",
          "missing_required_files",
          "Atlas packs must define at least one of files.territories, files.countries, or files.regions",
        ),
      );
    }
  } else {
    if (!teams) {
      errors.push(
        issue(
          "manifest.files.teams",
          "missing_required_files",
          "Playable packs require manifest.files.teams",
        ),
      );
    }
    if (!athletes) {
      errors.push(
        issue(
          "manifest.files.athletes",
          "missing_required_files",
          "Playable packs require manifest.files.athletes",
        ),
      );
    }
    if (!competitions) {
      errors.push(
        issue(
          "manifest.files.competitions",
          "missing_required_files",
          "Playable packs require manifest.files.competitions",
        ),
      );
    }
  }

  if (errors.length > 0 || !id || !name || !sport || !license || !author || !packType || !scope) {
    return { errors };
  }

  const files: DataPackManifest["files"] = {
    ...(teams !== undefined ? { teams } : {}),
    ...(athletes !== undefined ? { athletes } : {}),
    ...(competitions !== undefined ? { competitions } : {}),
    ...(graphics !== undefined ? { graphics } : {}),
    ...(countries !== undefined ? { countries } : {}),
    ...(territories !== undefined ? { territories } : {}),
    ...(regions !== undefined ? { regions } : {}),
  };

  const manifest: DataPackManifest = {
    schemaVersion: schemaVersion === 2 ? 2 : 1,
    id,
    name,
    type: packType,
    scope,
    ...(typeof obj.playable === "boolean" ? { playable: obj.playable } : {}),
    ...(standalone !== undefined ? { standalone } : {}),
    sport,
    license,
    author,
    files,
    competitionSchemaVersion: schemaVersion === 2 ? 2 : 1,
    ...(links !== undefined ? { links } : {}),
    ...(exportsBlock !== undefined ? { exports: exportsBlock } : {}),
    ...(fallbackTeams !== undefined ? { fallbackTeams } : {}),
    ...(feederBridges !== undefined ? { feederBridges } : {}),
    ...(rulePrecedence !== undefined ? { rulePrecedence } : {}),
  };
  const shortName = optionalTrimmedString(obj.shortName);
  if (shortName !== undefined) manifest.shortName = shortName;
  const code = optionalTrimmedString(obj.code)?.toUpperCase();
  if (code !== undefined) manifest.code = code;
  const version = optionalTrimmedString(obj.version);
  if (version !== undefined) manifest.version = version;
  const description = optionalTrimmedString(obj.description);
  if (description !== undefined) manifest.description = description;
  const country = optionalTrimmedString(obj.country);
  if (country !== undefined) manifest.country = country;
  const countryId = optionalTrimmedString(obj.countryId);
  if (countryId !== undefined) manifest.countryId = countryId;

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

function parseGroupStageConfig(
  raw: unknown,
  path: string,
  errors: ValidationIssue[],
): GroupStageConfig | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!raw || typeof raw !== "object") {
    errors.push(issue(path, "invalid_object", `${path} must be an object`));
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const groupCount = requireNumber(obj.groupCount, `${path}.groupCount`, errors, { min: 1 });
  const teamsPerGroup = requireNumber(obj.teamsPerGroup, `${path}.teamsPerGroup`, errors, {
    min: 2,
  });
  const advancePerGroup = requireNumber(obj.advancePerGroup, `${path}.advancePerGroup`, errors, {
    min: 1,
  });
  const bestRunnersUp =
    obj.bestRunnersUp !== undefined
      ? (requireNumber(obj.bestRunnersUp, `${path}.bestRunnersUp`, errors, { min: 0 }) ?? 0)
      : 0;
  const format = requireString(obj.format, `${path}.format`, errors);
  if (format && !["round_robin", "single_round_robin"].includes(format)) {
    errors.push(
      issue(
        `${path}.format`,
        "invalid_group_format",
        `Group format must be "round_robin" or "single_round_robin"`,
      ),
    );
    return undefined;
  }
  let points: GroupStageConfig["points"] | undefined;
  if (obj.points !== undefined && obj.points !== null) {
    if (typeof obj.points !== "object") {
      errors.push(issue(`${path}.points`, "invalid_object", `${path}.points must be an object`));
    } else {
      const p = obj.points as Record<string, unknown>;
      const win = requireNumber(p.win, `${path}.points.win`, errors, { min: 0 });
      const draw = requireNumber(p.draw, `${path}.points.draw`, errors, { min: 0 });
      const loss = requireNumber(p.loss, `${path}.points.loss`, errors, { min: 0 });
      if (win !== null && draw !== null && loss !== null) {
        points = { win, draw, loss };
      }
    }
  }
  let groups: DataPackGroupDefinition[] | undefined;
  if (obj.groups !== undefined && obj.groups !== null) {
    if (!Array.isArray(obj.groups)) {
      errors.push(issue(`${path}.groups`, "invalid_array", `${path}.groups must be an array`));
    } else {
      const parsedGroups: DataPackGroupDefinition[] = [];
      obj.groups.forEach((rawGroup, gIdx) => {
        const gPath = `${path}.groups[${gIdx}]`;
        if (Array.isArray(rawGroup)) {
          const teamIds = rawGroup
            .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
            .map((id) => id.trim());
          if (teamIds.length === 0) {
            errors.push(issue(gPath, "empty_group", `${gPath} must contain at least one teamId`));
            return;
          }
          parsedGroups.push({ teamIds });
          return;
        }
        if (!rawGroup || typeof rawGroup !== "object") {
          errors.push(issue(gPath, "invalid_object", `${gPath} must be an object or teamId array`));
          return;
        }
        const gObj = rawGroup as Record<string, unknown>;
        const gName =
          typeof gObj.name === "string" && gObj.name.trim() ? gObj.name.trim() : undefined;
        const rawIds = gObj.teamIds;
        if (!Array.isArray(rawIds)) {
          errors.push(
            issue(`${gPath}.teamIds`, "required_array", `${gPath}.teamIds must be an array`),
          );
          return;
        }
        const teamIds = rawIds
          .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
          .map((id) => id.trim());
        if (teamIds.length === 0) {
          errors.push(issue(`${gPath}.teamIds`, "empty_group", `${gPath}.teamIds cannot be empty`));
          return;
        }
        parsedGroups.push({
          ...(gName !== undefined ? { name: gName } : {}),
          teamIds,
        });
      });
      if (parsedGroups.length > 0) {
        groups = parsedGroups;
      }
    }
  }
  if (groupCount === null || teamsPerGroup === null || advancePerGroup === null || !format)
    return undefined;
  const result: GroupStageConfig = {
    groupCount,
    teamsPerGroup,
    advancePerGroup,
    bestRunnersUp,
    format: format as "round_robin" | "single_round_robin",
  };
  if (points !== undefined) result.points = points;
  if (groups !== undefined) result.groups = groups;
  return result;
}

function parseCupDrawConfig(
  raw: unknown,
  path: string,
  errors: ValidationIssue[],
): CupDrawConfig | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!raw || typeof raw !== "object") {
    errors.push(issue(path, "invalid_object", `${path} must be an object`));
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const shuffle = typeof obj.shuffle === "boolean" ? obj.shuffle : undefined;
  const oppositeDivisions =
    typeof obj.oppositeDivisions === "boolean" ? obj.oppositeDivisions : undefined;
  const penaltiesOnDraw =
    typeof obj.penaltiesOnDraw === "boolean" ? obj.penaltiesOnDraw : undefined;
  const avoidSameRegionUntilTeams =
    obj.avoidSameRegionUntilTeams !== undefined
      ? (requireNumber(obj.avoidSameRegionUntilTeams, `${path}.avoidSameRegionUntilTeams`, errors, {
          min: 0,
        }) ?? undefined)
      : undefined;
  const avoidSameDivisionUntilTeams =
    obj.avoidSameDivisionUntilTeams !== undefined
      ? (requireNumber(
          obj.avoidSameDivisionUntilTeams,
          `${path}.avoidSameDivisionUntilTeams`,
          errors,
          { min: 0 },
        ) ?? undefined)
      : undefined;
  const drawDelayDays =
    obj.drawDelayDays !== undefined
      ? (requireNumber(obj.drawDelayDays, `${path}.drawDelayDays`, errors, { min: 0 }) ?? undefined)
      : undefined;
  return {
    ...(shuffle !== undefined ? { shuffle } : {}),
    ...(avoidSameRegionUntilTeams !== undefined ? { avoidSameRegionUntilTeams } : {}),
    ...(avoidSameDivisionUntilTeams !== undefined ? { avoidSameDivisionUntilTeams } : {}),
    ...(oppositeDivisions !== undefined ? { oppositeDivisions } : {}),
    ...(penaltiesOnDraw !== undefined ? { penaltiesOnDraw } : {}),
    ...(drawDelayDays !== undefined ? { drawDelayDays } : {}),
  };
}

function parseKnockoutRoundConfig(
  raw: unknown,
  path: string,
  errors: ValidationIssue[],
): KnockoutRoundConfig | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!raw || typeof raw !== "object") {
    errors.push(issue(path, "invalid_object", `${path} must be an object`));
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const round = requireString(obj.round, `${path}.round`, errors);
  const teams = requireNumber(obj.teams, `${path}.teams`, errors, { min: 2 });
  const twoLegged = typeof obj.twoLegged === "boolean" ? obj.twoLegged : false;
  const awayGoals = typeof obj.awayGoals === "boolean" ? obj.awayGoals : undefined;
  const extraTime = typeof obj.extraTime === "boolean" ? obj.extraTime : undefined;
  let qualifiedFrom: string[] | undefined;
  if (Array.isArray(obj.qualifiedFrom)) {
    qualifiedFrom = obj.qualifiedFrom.map(String);
  }
  if (!round || teams === null) return undefined;
  return {
    round,
    teams,
    twoLegged,
    ...(awayGoals !== undefined ? { awayGoals } : {}),
    ...(extraTime !== undefined ? { extraTime } : {}),
    ...(qualifiedFrom ? { qualifiedFrom } : {}),
  };
}

function parseCompetitionPhaseConfig(
  raw: unknown,
  path: string,
  errors: ValidationIssue[],
): CompetitionPhaseConfig | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!raw || typeof raw !== "object") {
    errors.push(issue(path, "invalid_object", `${path} must be an object`));
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const type = requireString(obj.type, `${path}.type`, errors);
  if (type && !PHASE_TYPES.includes(type as CompetitionPhaseType)) {
    errors.push(issue(`${path}.type`, "invalid_phase_type", `Invalid phase type: ${type}`));
    return undefined;
  }
  const name = requireString(obj.name, `${path}.name`, errors);
  const order = requireNumber(obj.order, `${path}.order`, errors, { min: 1 });
  const format = requireString(obj.format, `${path}.format`, errors);
  if (format && !PHASE_FORMATS.includes(format as PhaseMatchFormat)) {
    errors.push(
      issue(
        `${path}.format`,
        "invalid_phase_format",
        `Phase format must be one of: ${PHASE_FORMATS.join(", ")}`,
      ),
    );
    return undefined;
  }
  const matchesPerTeam =
    obj.matchesPerTeam !== undefined
      ? (requireNumber(obj.matchesPerTeam, `${path}.matchesPerTeam`, errors, { min: 1 }) ??
        undefined)
      : undefined;
  const groupStage = obj.groupStage
    ? parseGroupStageConfig(obj.groupStage, `${path}.groupStage`, errors)
    : undefined;
  const knockoutRounds = obj.knockoutRounds
    ? Array.isArray(obj.knockoutRounds)
      ? (obj.knockoutRounds
          .map((r, i) => parseKnockoutRoundConfig(r, `${path}.knockoutRounds[${i}]`, errors))
          .filter(Boolean) as KnockoutRoundConfig[])
      : []
    : undefined;
  const teamsQualify = requireNumber(obj.teamsQualify, `${path}.teamsQualify`, errors, { min: 1 });
  const pointsCarryOver = typeof obj.pointsCarryOver === "boolean" ? obj.pointsCarryOver : false;
  const pointsMultiplier =
    obj.pointsMultiplier !== undefined
      ? (requireNumber(obj.pointsMultiplier, `${path}.pointsMultiplier`, errors, { min: 0 }) ??
        undefined)
      : undefined;
  const participantTeamIds = Array.isArray(obj.participantTeamIds)
    ? obj.participantTeamIds.map(String)
    : undefined;
  const tieBreakers = Array.isArray(obj.tieBreakers)
    ? obj.tieBreakers.map(String)
    : ["points", "scoreDifference", "scoreFor", "headToHead", "participantName"];
  const minTeams =
    obj.minTeams !== undefined
      ? (requireNumber(obj.minTeams, `${path}.minTeams`, errors, { min: 2 }) ?? undefined)
      : undefined;
  if (!type || !name || order === null || !format || teamsQualify === null) return undefined;
  return {
    type: type as CompetitionPhaseType,
    name,
    order,
    format: format as PhaseMatchFormat,
    ...(matchesPerTeam !== undefined ? { matchesPerTeam } : {}),
    ...(groupStage ? { groupStage } : {}),
    ...(knockoutRounds && knockoutRounds.length > 0 ? { knockoutRounds } : {}),
    teamsQualify,
    pointsCarryOver,
    ...(pointsMultiplier !== undefined ? { pointsMultiplier } : {}),
    ...(participantTeamIds ? { participantTeamIds } : {}),
    tieBreakers,
    ...(minTeams !== undefined ? { minTeams } : {}),
  };
}

function parsePromotionRelegationRule(
  raw: unknown,
  path: string,
  errors: ValidationIssue[],
): PromotionRelegationRule | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!raw || typeof raw !== "object") {
    errors.push(issue(path, "invalid_object", `${path} must be an object`));
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const fromTier = requireString(obj.fromTier, `${path}.fromTier`, errors);
  const toTier = requireString(obj.toTier, `${path}.toTier`, errors);
  const directSpots = requireNumber(obj.directSpots, `${path}.directSpots`, errors, { min: 0 });
  const playoffSpots = requireNumber(obj.playoffSpots, `${path}.playoffSpots`, errors, { min: 0 });
  const playoffFormat = obj.playoffFormat
    ? requireString(obj.playoffFormat, `${path}.playoffFormat`, errors)
    : undefined;
  if (
    playoffFormat &&
    !PLAYOFF_FORMATS.includes(playoffFormat as (typeof PLAYOFF_FORMATS)[number])
  ) {
    errors.push(
      issue(
        `${path}.playoffFormat`,
        "invalid_playoff_format",
        `Playoff format must be one of: ${PLAYOFF_FORMATS.join(", ")}`,
      ),
    );
    return undefined;
  }
  const playoffParticipants = Array.isArray(obj.playoffParticipants)
    ? obj.playoffParticipants.map(String)
    : undefined;
  const isPromotion = typeof obj.isPromotion === "boolean" ? obj.isPromotion : true;
  if (!fromTier || !toTier || directSpots === null || playoffSpots === null) return undefined;
  return {
    fromTier,
    toTier,
    directSpots,
    playoffSpots,
    ...(playoffFormat
      ? { playoffFormat: playoffFormat as "two_legged" | "single_match" | "final_four" }
      : {}),
    ...(playoffParticipants ? { playoffParticipants } : {}),
    isPromotion,
  };
}

function parseContinentalQualification(
  raw: unknown,
  path: string,
  errors: ValidationIssue[],
): ContinentalQualification | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!raw || typeof raw !== "object") {
    errors.push(issue(path, "invalid_object", `${path} must be an object`));
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const directSpots = requireNumber(obj.directSpots, `${path}.directSpots`, errors, { min: 0 });
  const preliminarySpots =
    obj.preliminarySpots !== undefined
      ? (requireNumber(obj.preliminarySpots, `${path}.preliminarySpots`, errors, { min: 0 }) ??
        undefined)
      : undefined;
  const dropToSecondary =
    typeof obj.dropToSecondary === "boolean" ? obj.dropToSecondary : undefined;
  const secondaryCompetitionId = obj.secondaryCompetitionId
    ? requireString(obj.secondaryCompetitionId, `${path}.secondaryCompetitionId`, errors)
    : undefined;
  if (directSpots === null) return undefined;
  return {
    directSpots,
    ...(preliminarySpots !== undefined ? { preliminarySpots } : {}),
    ...(dropToSecondary !== undefined ? { dropToSecondary } : {}),
    ...(secondaryCompetitionId ? { secondaryCompetitionId } : {}),
  };
}

function parseCalendarConfig(
  raw: unknown,
  path: string,
  errors: ValidationIssue[],
): CalendarConfig | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!raw || typeof raw !== "object") {
    errors.push(issue(path, "invalid_object", `${path} must be an object`));
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const type = requireString(obj.type, `${path}.type`, errors);
  if (type && !CALENDAR_TYPES.includes(type as CalendarType)) {
    errors.push(
      issue(
        `${path}.type`,
        "invalid_calendar_type",
        `Calendar type must be one of: ${CALENDAR_TYPES.join(", ")}`,
      ),
    );
    return undefined;
  }
  const startMonth = requireNumber(obj.startMonth, `${path}.startMonth`, errors, {
    min: 1,
    max: 12,
  });
  const endMonth = requireNumber(obj.endMonth, `${path}.endMonth`, errors, { min: 1, max: 12 });
  const winterBreak = obj.winterBreak
    ? typeof obj.winterBreak === "object" && obj.winterBreak !== null
      ? {
          startMonth:
            requireNumber(
              (obj.winterBreak as Record<string, unknown>).startMonth,
              `${path}.winterBreak.startMonth`,
              errors,
              { min: 1, max: 12 },
            ) ?? 1,
          endMonth:
            requireNumber(
              (obj.winterBreak as Record<string, unknown>).endMonth,
              `${path}.winterBreak.endMonth`,
              errors,
              { min: 1, max: 12 },
            ) ?? 2,
        }
      : undefined
    : undefined;
  const phases = obj.phases
    ? Array.isArray(obj.phases)
      ? (obj.phases
          .map((p, i) => parseCompetitionPhaseConfig(p, `${path}.phases[${i}]`, errors))
          .filter(Boolean) as CompetitionPhaseConfig[])
      : []
    : [];
  if (!type || startMonth === null || endMonth === null) return undefined;
  const preferredWeekday = parsePreferredWeekday(
    obj.preferredWeekday,
    `${path}.preferredWeekday`,
    errors,
  );
  const weekdaySpread =
    obj.weekdaySpread !== undefined
      ? (requireNumber(obj.weekdaySpread, `${path}.weekdaySpread`, errors, { min: 0, max: 3 }) ??
        undefined)
      : undefined;
  const maxMatchesPerWeek =
    obj.maxMatchesPerWeek !== undefined
      ? (requireNumber(obj.maxMatchesPerWeek, `${path}.maxMatchesPerWeek`, errors, { min: 1 }) ??
        undefined)
      : undefined;
  const startDate =
    typeof obj.startDate === "string" && /^\d{2}-\d{2}$/.test(obj.startDate)
      ? obj.startDate
      : undefined;
  if (obj.startDate !== undefined && startDate === undefined) {
    errors.push(
      issue(`${path}.startDate`, "invalid_start_date", `${path}.startDate must be MM-DD`),
    );
  }
  const startWeekday = parsePreferredWeekday(obj.startWeekday, `${path}.startWeekday`, errors);
  const startAfter =
    typeof obj.startAfter === "string" && obj.startAfter.trim() ? obj.startAfter.trim() : undefined;
  const startOffsetDays =
    obj.startOffsetDays !== undefined
      ? (requireNumber(obj.startOffsetDays, `${path}.startOffsetDays`, errors, {
          min: 0,
          max: 60,
        }) ?? undefined)
      : undefined;
  const endWeek = obj.endWeek === "last" ? ("last" as const) : undefined;
  if (obj.endWeek !== undefined && endWeek === undefined) {
    errors.push(issue(`${path}.endWeek`, "invalid_end_week", `${path}.endWeek must be "last"`));
  }
  const endWeekday = parsePreferredWeekday(obj.endWeekday, `${path}.endWeekday`, errors);
  const endOffsetDays =
    obj.endOffsetDays !== undefined
      ? (requireNumber(obj.endOffsetDays, `${path}.endOffsetDays`, errors, {
          min: -60,
          max: 60,
        }) ?? undefined)
      : undefined;
  const roundMonths = Array.isArray(obj.roundMonths)
    ? obj.roundMonths
        .map((month, index) =>
          requireNumber(month, `${path}.roundMonths[${index}]`, errors, { min: 1, max: 12 }),
        )
        .filter((month): month is number => month !== null)
    : undefined;
  if (obj.roundMonths !== undefined && !Array.isArray(obj.roundMonths)) {
    errors.push(
      issue(`${path}.roundMonths`, "invalid_round_months", `${path}.roundMonths must be an array`),
    );
  }
  const mondayMatches =
    obj.mondayMatches !== undefined
      ? (requireNumber(obj.mondayMatches, `${path}.mondayMatches`, errors, { min: 0, max: 3 }) ??
        undefined)
      : undefined;
  const sundayLeadMin =
    obj.sundayLeadMin !== undefined
      ? (requireNumber(obj.sundayLeadMin, `${path}.sundayLeadMin`, errors, { min: 0, max: 3 }) ??
        undefined)
      : undefined;
  const sundayLeadMax =
    obj.sundayLeadMax !== undefined
      ? (requireNumber(obj.sundayLeadMax, `${path}.sundayLeadMax`, errors, { min: 0, max: 3 }) ??
        undefined)
      : undefined;
  const fridayOverflowMax =
    obj.fridayOverflowMax !== undefined
      ? (requireNumber(obj.fridayOverflowMax, `${path}.fridayOverflowMax`, errors, {
          min: 0,
          max: 3,
        }) ?? undefined)
      : undefined;
  const lastRoundSameDay =
    typeof obj.lastRoundSameDay === "boolean" ? obj.lastRoundSameDay : undefined;
  if (obj.lastRoundSameDay !== undefined && lastRoundSameDay === undefined) {
    errors.push(
      issue(
        `${path}.lastRoundSameDay`,
        "invalid_last_round_same_day",
        `${path}.lastRoundSameDay must be a boolean`,
      ),
    );
  }
  return {
    type: type as CalendarType,
    startMonth,
    endMonth,
    ...(winterBreak ? { winterBreak } : {}),
    ...(preferredWeekday !== undefined ? { preferredWeekday } : {}),
    ...(weekdaySpread !== undefined ? { weekdaySpread } : {}),
    ...(maxMatchesPerWeek !== undefined ? { maxMatchesPerWeek } : {}),
    ...(startDate ? { startDate } : {}),
    ...(startWeekday !== undefined ? { startWeekday } : {}),
    ...(startAfter ? { startAfter } : {}),
    ...(startOffsetDays !== undefined ? { startOffsetDays } : {}),
    ...(endWeek ? { endWeek } : {}),
    ...(endWeekday !== undefined ? { endWeekday } : {}),
    ...(endOffsetDays !== undefined ? { endOffsetDays } : {}),
    ...(roundMonths && roundMonths.length > 0 ? { roundMonths } : {}),
    ...(mondayMatches !== undefined ? { mondayMatches } : {}),
    ...(sundayLeadMin !== undefined ? { sundayLeadMin } : {}),
    ...(sundayLeadMax !== undefined ? { sundayLeadMax } : {}),
    ...(fridayOverflowMax !== undefined ? { fridayOverflowMax } : {}),
    ...(lastRoundSameDay !== undefined ? { lastRoundSameDay } : {}),
    phases,
  };
}

const WEEKDAY_NAMES = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;

function parsePreferredWeekday(
  raw: unknown,
  path: string,
  errors: ValidationIssue[],
): number | string | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw <= 6) return raw;
  if (typeof raw === "string") {
    const name = raw.trim().toLowerCase();
    if ((WEEKDAY_NAMES as readonly string[]).includes(name)) return name;
  }
  errors.push(issue(path, "invalid_preferred_weekday", `${path} must be 0–6 or sunday…saturday`));
  return undefined;
}

export function parseCountries(raw: unknown): {
  countries: DataPackCountry[];
  errors: ValidationIssue[];
} {
  const errors: ValidationIssue[] = [];
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray((raw as Record<string, unknown>).countries)
      ? ((raw as Record<string, unknown>).countries as unknown[])
      : null;

  if (!list) {
    return {
      countries: [],
      errors: [issue("countries", "invalid_array", "countries.json must be an array")],
    };
  }

  const countries: DataPackCountry[] = [];
  const seen = new Set<string>();

  list.forEach((entry, index) => {
    const path = `countries[${index}]`;
    if (!entry || typeof entry !== "object") {
      errors.push(issue(path, "invalid_object", `${path} must be an object`));
      return;
    }
    const obj = entry as Record<string, unknown>;
    const id = requireString(obj.id, `${path}.id`, errors);
    const name = requireString(obj.name, `${path}.name`, errors);
    if (!id || !name) return;

    if (seen.has(id)) {
      errors.push(issue(`${path}.id`, "duplicate_country", `Duplicate country id "${id}"`));
      return;
    }
    seen.add(id);

    const rawCode = typeof obj.code === "string" && obj.code.trim() ? obj.code.trim() : undefined;
    const code = (rawCode ?? id.slice(0, 3)).toUpperCase();
    const fullName =
      typeof obj.fullName === "string" && obj.fullName.trim() ? obj.fullName.trim() : undefined;
    const shortName =
      typeof obj.shortName === "string" && obj.shortName.trim() ? obj.shortName.trim() : undefined;
    const region =
      typeof obj.region === "string" && obj.region.trim() ? obj.region.trim() : undefined;
    const flag = parseCrest(obj.flag, `${path}.flag`, errors);

    countries.push({
      id,
      name,
      code,
      ...(fullName !== undefined ? { fullName } : {}),
      ...(shortName !== undefined ? { shortName } : {}),
      ...(region !== undefined ? { region } : {}),
      ...(flag !== undefined ? { flag } : {}),
    });
  });

  return { countries, errors };
}

/** Parses optional `territories.json` recursive nodes (`id`, `parentId`, `kind`, `name`, `code`). */
export function parseTerritories(raw: unknown): {
  territories: DataPackTerritory[];
  errors: ValidationIssue[];
} {
  const errors: ValidationIssue[] = [];
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray((raw as Record<string, unknown>).territories)
      ? ((raw as Record<string, unknown>).territories as unknown[])
      : null;

  if (!list) {
    return {
      territories: [],
      errors: [issue("territories", "invalid_array", "territories.json must be an array")],
    };
  }

  const territories: DataPackTerritory[] = [];
  const seen = new Set<string>();

  list.forEach((entry, index) => {
    const path = `territories[${index}]`;
    if (!entry || typeof entry !== "object") {
      errors.push(issue(path, "invalid_object", `${path} must be an object`));
      return;
    }
    const obj = entry as Record<string, unknown>;
    const id = requireString(obj.id, `${path}.id`, errors);
    const kind = requireString(obj.kind, `${path}.kind`, errors);
    const name = requireString(obj.name, `${path}.name`, errors);
    if (!id || !kind || !name) return;

    if (seen.has(id)) {
      errors.push(issue(`${path}.id`, "duplicate_territory", `Duplicate territory id "${id}"`));
      return;
    }
    seen.add(id);

    const parentId =
      typeof obj.parentId === "string" && obj.parentId.trim() ? obj.parentId.trim() : undefined;
    const rawCode = typeof obj.code === "string" && obj.code.trim() ? obj.code.trim() : undefined;
    const code = (rawCode ?? id.slice(0, 3)).toUpperCase();
    const fullName =
      typeof obj.fullName === "string" && obj.fullName.trim() ? obj.fullName.trim() : undefined;
    const shortName =
      typeof obj.shortName === "string" && obj.shortName.trim() ? obj.shortName.trim() : undefined;
    const flag = parseCrest(obj.flag, `${path}.flag`, errors);

    territories.push({
      id,
      ...(parentId !== undefined ? { parentId } : {}),
      kind,
      name,
      ...(shortName !== undefined ? { shortName } : {}),
      ...(fullName !== undefined ? { fullName } : {}),
      code,
      ...(flag !== undefined ? { flag } : {}),
    });
  });

  return { territories, errors };
}

/** Parses optional `regions.json` entries (`id`, `countryId`, `name`, `code`). */
export function parseRegions(raw: unknown): {
  regions: DataPackRegion[];
  errors: ValidationIssue[];
} {
  const errors: ValidationIssue[] = [];
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray((raw as Record<string, unknown>).regions)
      ? ((raw as Record<string, unknown>).regions as unknown[])
      : null;

  if (!list) {
    return {
      regions: [],
      errors: [issue("regions", "invalid_array", "regions.json must be an array")],
    };
  }

  const regions: DataPackRegion[] = [];
  const seen = new Set<string>();

  list.forEach((entry, index) => {
    const path = `regions[${index}]`;
    if (!entry || typeof entry !== "object") {
      errors.push(issue(path, "invalid_object", `${path} must be an object`));
      return;
    }
    const obj = entry as Record<string, unknown>;
    const id = requireString(obj.id, `${path}.id`, errors);
    const countryId = requireString(obj.countryId, `${path}.countryId`, errors);
    const name = requireString(obj.name, `${path}.name`, errors);
    if (!id || !countryId || !name) return;

    if (seen.has(id)) {
      errors.push(issue(`${path}.id`, "duplicate_region", `Duplicate region id "${id}"`));
      return;
    }
    seen.add(id);

    const rawCode = typeof obj.code === "string" && obj.code.trim() ? obj.code.trim() : undefined;
    const code = (rawCode ?? id.slice(0, 3)).toUpperCase();
    const shortName =
      typeof obj.shortName === "string" && obj.shortName.trim() ? obj.shortName.trim() : undefined;
    const flag = parseCrest(obj.flag, `${path}.flag`, errors);

    regions.push({
      id,
      countryId,
      name,
      ...(shortName !== undefined ? { shortName } : {}),
      code,
      ...(flag !== undefined ? { flag } : {}),
    });
  });

  return { regions, errors };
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
    const team = parseTeamRecord(row, path, errors);
    if (!team) return;
    if (seen.has(team.id)) {
      errors.push(issue(`${path}.id`, "duplicate_id", `Duplicate team id "${team.id}"`));
      return;
    }
    seen.add(team.id);
    teams.push(team);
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
  "nationalityCountryId",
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

    const nationalityCountryId = row.nationalityCountryId?.trim() || undefined;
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
      ...(nationalityCountryId !== undefined ? { nationalityCountryId } : {}),
      attributes,
    });
  });

  return { athletes, errors };
}

export function parseCompetitions(
  raw: unknown,
  options?: { linkedCompetitionIds?: ReadonlySet<string> },
): {
  competitions: DataPackCompetition[];
  errors: ValidationIssue[];
} {
  const errors: ValidationIssue[] = [];
  if (!Array.isArray(raw)) {
    return {
      competitions: [],
      errors: [issue("competitions", "invalid_array", "competitions.json must be an array")],
    };
  }

  const competitions: DataPackCompetition[] = [];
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
    const isLinkedCompetition = id ? Boolean(options?.linkedCompetitionIds?.has(id)) : false;
    if (!Array.isArray(obj.teamIds) || (!isLinkedCompetition && obj.teamIds.length < 2)) {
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

    // Support both legacy V1 formats and new V2 formats
    const isV1Format = format === "roundRobin" || format === "knockout";
    const isV2Format = COMPETITION_FORMATS.includes(format as CompetitionFormat);
    if (!isV1Format && !isV2Format) {
      errors.push(
        issue(
          `${path}.format`,
          "unsupported_format",
          `format must be one of: ${["roundRobin", "knockout", ...COMPETITION_FORMATS].join(", ")} (got "${format}")`,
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

    // V1 format validation
    if (
      isV1Format &&
      format === "knockout" &&
      (promotionSlots !== undefined || relegationSlots !== undefined)
    ) {
      errors.push(
        issue(
          path,
          "knockout_promo_slots",
          `Competition ${id}: promotionSlots/relegationSlots apply only to roundRobin`,
        ),
      );
    }

    // Parse V2 extensions
    const v2Format = isV2Format ? (format as CompetitionFormat) : undefined;
    const calendar = obj.calendar
      ? parseCalendarConfig(obj.calendar, `${path}.calendar`, errors)
      : undefined;
    const promotionRelegation = obj.promotionRelegation
      ? Array.isArray(obj.promotionRelegation)
        ? (obj.promotionRelegation
            .map((r, i) =>
              parsePromotionRelegationRule(r, `${path}.promotionRelegation[${i}]`, errors),
            )
            .filter(Boolean) as PromotionRelegationRule[])
        : []
      : undefined;
    const continentalQualification = obj.continentalQualification
      ? (Object.fromEntries(
          Object.entries(obj.continentalQualification as Record<string, unknown>)
            .map(([key, val]) => [
              key,
              parseContinentalQualification(val, `${path}.continentalQualification.${key}`, errors),
            ])
            .filter(([, v]) => v !== undefined),
        ) as Record<string, ContinentalQualification>)
      : undefined;
    const isCup = typeof obj.isCup === "boolean" ? obj.isCup : undefined;
    const shortName =
      typeof obj.shortName === "string" && obj.shortName.trim() ? obj.shortName.trim() : undefined;
    const code =
      typeof obj.code === "string" && obj.code.trim() ? obj.code.trim().toUpperCase() : undefined;
    const countryId =
      typeof obj.countryId === "string" && obj.countryId.trim() ? obj.countryId.trim() : undefined;
    const country =
      typeof obj.country === "string" && obj.country.trim() ? obj.country.trim() : undefined;
    const regionId =
      typeof obj.regionId === "string" && obj.regionId.trim() ? obj.regionId.trim() : undefined;
    const territoryId =
      typeof obj.territoryId === "string" && obj.territoryId.trim()
        ? obj.territoryId.trim()
        : undefined;
    const pyramidId =
      typeof obj.pyramidId === "string" && obj.pyramidId.trim() ? obj.pyramidId.trim() : undefined;
    const maxSquadSize =
      obj.maxSquadSize !== undefined
        ? (requireNumber(obj.maxSquadSize, `${path}.maxSquadSize`, errors, { min: 11 }) ??
          undefined)
        : undefined;
    const foreignPlayerLimit =
      obj.foreignPlayerLimit !== undefined
        ? (requireNumber(obj.foreignPlayerLimit, `${path}.foreignPlayerLimit`, errors, {
            min: 0,
          }) ?? undefined)
        : undefined;
    const youthPlayerRequirements = obj.youthPlayerRequirements
      ? typeof obj.youthPlayerRequirements === "object" && obj.youthPlayerRequirements !== null
        ? {
            minCount:
              requireNumber(
                (obj.youthPlayerRequirements as Record<string, unknown>).minCount,
                `${path}.youthPlayerRequirements.minCount`,
                errors,
                { min: 0 },
              ) ?? 0,
            ageLimit:
              requireNumber(
                (obj.youthPlayerRequirements as Record<string, unknown>).ageLimit,
                `${path}.youthPlayerRequirements.ageLimit`,
                errors,
                { min: 15, max: 30 },
              ) ?? 21,
          }
        : undefined
      : undefined;
    const rules =
      obj.rules && typeof obj.rules === "object"
        ? (obj.rules as Record<string, unknown>)
        : undefined;
    const cupDraw = parseCupDrawConfig(obj.cupDraw, `${path}.cupDraw`, errors);

    // Validate V2 format requires calendar with phases
    if (isV2Format && (!calendar || calendar.phases.length === 0)) {
      errors.push(
        issue(
          `${path}.calendar`,
          "missing_calendar_phases",
          `Competition ${id} with format "${format}" requires a calendar with at least one phase`,
        ),
      );
    }

    // Validate calendar phases reference correct number of teams (deferred for linked competitions)
    if (calendar && !isLinkedCompetition) {
      for (const phase of calendar.phases) {
        if (phase.minTeams && teamIds.length < phase.minTeams) {
          errors.push(
            issue(
              `${path}.calendar.phases.${phase.name}`,
              "insufficient_teams",
              `Phase "${phase.name}" requires at least ${phase.minTeams} teams, but competition has ${teamIds.length}`,
            ),
          );
        }
        // For group stages, validate group configuration
        if (phase.groupStage) {
          const totalGroupTeams = phase.groupStage.groupCount * phase.groupStage.teamsPerGroup;
          if (totalGroupTeams > teamIds.length) {
            errors.push(
              issue(
                `${path}.calendar.phases.${phase.name}.groupStage`,
                "group_teams_exceed",
                `Group stage requires ${totalGroupTeams} teams (${phase.groupStage.groupCount} groups × ${phase.groupStage.teamsPerGroup}), but competition has ${teamIds.length}`,
              ),
            );
          }
        }
        // For knockout rounds, validate team counts
        if (phase.knockoutRounds) {
          for (const round of phase.knockoutRounds) {
            if (round.teams > teamIds.length) {
              errors.push(
                issue(
                  `${path}.calendar.phases.${phase.name}.knockoutRounds.${round.round}`,
                  "knockout_teams_exceed",
                  `Knockout round "${round.round}" has ${round.teams} teams, but competition has ${teamIds.length}`,
                ),
              );
            }
          }
        }
      }
    }

    // Validate promotion/relegation rules reference valid tiers
    if (promotionRelegation) {
      for (const rule of promotionRelegation) {
        if (rule.fromTier === rule.toTier) {
          errors.push(
            issue(
              `${path}.promotionRelegation`,
              "same_tier_promo_relegation",
              `Promotion/relegation rule has same fromTier and toTier: ${rule.fromTier}`,
            ),
          );
        }
        if (rule.directSpots === 0 && rule.playoffSpots === 0) {
          errors.push(
            issue(
              `${path}.promotionRelegation`,
              "no_promo_relegation_spots",
              `Promotion/relegation rule has zero directSpots and playoffSpots`,
            ),
          );
        }
      }
    }

    competitions.push({
      id,
      name,
      ...(shortName !== undefined ? { shortName } : {}),
      ...(code !== undefined ? { code } : {}),
      format: isV2Format ? v2Format! : (format as CompetitionFormat),
      legs,
      teamIds,
      tieBreakers,
      ...(tier === undefined ? {} : { tier }),
      ...(promotionSlots === undefined ? {} : { promotionSlots }),
      ...(relegationSlots === undefined ? {} : { relegationSlots }),
      ...(logo === undefined ? {} : { logo }),
      ...(calendar ? { calendar } : {}),
      ...(promotionRelegation ? { promotionRelegation } : {}),
      ...(continentalQualification ? { continentalQualification } : {}),
      ...(isCup !== undefined ? { isCup } : {}),
      ...(countryId !== undefined ? { countryId } : {}),
      ...(country !== undefined ? { country } : {}),
      ...(regionId !== undefined ? { regionId } : {}),
      ...(territoryId !== undefined ? { territoryId } : {}),
      ...(pyramidId !== undefined ? { pyramidId } : {}),
      ...(maxSquadSize !== undefined ? { maxSquadSize } : {}),
      ...(foreignPlayerLimit !== undefined ? { foreignPlayerLimit } : {}),
      ...(youthPlayerRequirements !== undefined ? { youthPlayerRequirements } : {}),
      ...(rules !== undefined ? { rules } : {}),
      ...(cupDraw !== undefined ? { cupDraw } : {}),
    });
  });

  return { competitions, errors };
}

function validateManifestInvariants(pack: DataPack, errors: ValidationIssue[]): void {
  const { manifest } = pack;
  const rawType = optionalTrimmedString(manifest.type);
  if (!rawType) {
    errors.push(
      issue(
        "manifest.type",
        "missing_pack_type",
        `manifest.type is required (${DATA_PACK_TYPES.join("|")})`,
      ),
    );
  } else if (!PACK_TYPE_SET.has(rawType)) {
    errors.push(
      issue(
        "manifest.type",
        "invalid_pack_type",
        `Unsupported pack type "${rawType}"; expected ${DATA_PACK_TYPES.join("|")}`,
      ),
    );
  }
  if (!optionalTrimmedString(manifest.license)) {
    errors.push(issue("manifest.license", "missing_license", "manifest.license is required"));
  }
  if (!manifest.scope || !optionalTrimmedString(manifest.scope.code)) {
    errors.push(issue("manifest.scope.code", "missing_scope", "manifest.scope.code is required"));
  }

  const playable = manifest.playable ?? manifest.type !== "atlas";
  const links = manifest.links ?? [];
  if ((manifest.type === "atlas" || !playable) && links.length > 0) {
    errors.push(
      issue(
        "manifest.links",
        "invalid_links_on_atlas",
        "Atlas or non-playable packs cannot declare links",
      ),
    );
  }

  const competitionIds = new Set(pack.competitions.map((comp) => comp.id));
  links.forEach((link, index) => {
    const path = `manifest.links[${index}]`;
    if (
      manifest.scope?.code &&
      link.targetScope === manifest.scope.code &&
      (!link.targetType || link.targetType === manifest.type)
    ) {
      errors.push(
        issue(
          path,
          "self_link_forbidden",
          `Pack ${manifest.scope.code} cannot link to its own scope`,
        ),
      );
    }
    if (!competitionIds.has(link.competitionId)) {
      errors.push(
        issue(
          `${path}.competitionId`,
          "invalid_link_competition",
          `Link references unknown competition "${link.competitionId}"`,
        ),
      );
    }
  });
}

function validateTerritoryHierarchy(
  territories: DataPackTerritory[],
  errors: ValidationIssue[],
): void {
  const byId = new Map<string, DataPackTerritory>();
  for (const territory of territories) {
    byId.set(territory.id, territory);
  }

  for (const territory of territories) {
    if (territory.parentId === territory.id) {
      errors.push(
        issue(
          `territories.${territory.id}.parentId`,
          "self_parent_territory",
          `Territory "${territory.id}" cannot reference itself as parentId`,
        ),
      );
      continue;
    }
    const visited = new Set<string>([territory.id]);
    let cursor = territory.parentId;
    while (cursor) {
      if (visited.has(cursor)) {
        errors.push(
          issue(
            `territories.${territory.id}.parentId`,
            "territory_cycle",
            `Territory "${territory.id}" has a cycle in parentId references`,
          ),
        );
        break;
      }
      visited.add(cursor);
      cursor = byId.get(cursor)?.parentId;
    }
  }
}

export function validateDataPack(pack: DataPack): ValidateDataPackResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  validateManifestInvariants(pack, errors);

  const isAtlas = pack.manifest.type === "atlas" || pack.manifest.playable === false;
  const linkedCompIds = new Set((pack.manifest.links ?? []).map((link) => link.competitionId));
  const hasLinks = linkedCompIds.size > 0;
  const teamIds = new Set(pack.teams.map((team) => team.id));
  if (isAtlas) {
    const hasGeography =
      (pack.territories?.length ?? 0) > 0 ||
      (pack.countries?.length ?? 0) > 0 ||
      (pack.regions?.length ?? 0) > 0;
    if (!hasGeography) {
      errors.push(
        issue(
          "territories",
          "empty_atlas",
          "Atlas pack must include at least one territory, country, or region",
        ),
      );
    }
  } else if (!hasLinks && pack.teams.length < 2) {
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

  const countryKeys = new Set<string>();
  for (const c of pack.countries ?? []) {
    countryKeys.add(c.id.toLowerCase());
    countryKeys.add(c.code.toLowerCase());
  }

  if (pack.territories && pack.territories.length > 0) {
    validateTerritoryHierarchy(pack.territories, errors);
  }
  for (const region of pack.regions ?? []) {
    if (countryKeys.size > 0 && !countryKeys.has(region.countryId.toLowerCase())) {
      warnings.push(
        issue(
          `regions.${region.id}.countryId`,
          "unknown_country",
          `Region ${region.id} references unknown country "${region.countryId}"`,
        ),
      );
    }
  }

  for (const competition of pack.competitions) {
    if (
      countryKeys.size > 0 &&
      competition.countryId &&
      !countryKeys.has(competition.countryId.toLowerCase())
    ) {
      warnings.push(
        issue(
          `competitions.${competition.id}.countryId`,
          "unknown_country",
          `Competition ${competition.id} references unknown country "${competition.countryId}"`,
        ),
      );
    }
    const compTeamSet = new Set(competition.teamIds);
    for (const phase of competition.calendar?.phases ?? []) {
      const definedGroups = phase.groupStage?.groups;
      if (!definedGroups) continue;
      const seenInPhase = new Set<string>();
      definedGroups.forEach((group, gIdx) => {
        for (const id of group.teamIds) {
          if (!compTeamSet.has(id)) {
            errors.push(
              issue(
                `competitions.${competition.id}.calendar.phases.${phase.name}.groups[${gIdx}]`,
                "unknown_group_team",
                `Group references team "${id}" not listed in competition ${competition.id} teamIds`,
              ),
            );
          } else if (seenInPhase.has(id)) {
            errors.push(
              issue(
                `competitions.${competition.id}.calendar.phases.${phase.name}.groups[${gIdx}]`,
                "duplicate_group_team",
                `Team "${id}" appears in multiple groups in competition ${competition.id}`,
              ),
            );
          } else {
            seenInPhase.add(id);
          }
        }
      });
    }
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

  // Validate roundRobin leagues with tier info, scoped independently per pyramidId
  const leaguesByPyramid = new Map<string, DataPackCompetition[]>();
  for (const comp of pack.competitions) {
    if (comp.format !== "league_round_robin") continue;
    const key = comp.pyramidId ?? "__default__";
    const group = leaguesByPyramid.get(key) ?? [];
    group.push(comp);
    leaguesByPyramid.set(key, group);
  }
  for (const leagues of leaguesByPyramid.values()) {
    if (leagues.length < 2) continue;
    const tiers = new Map<number, DataPackCompetition>();
    for (const league of leagues) {
      if (league.tier === undefined) {
        errors.push(
          issue(
            `competitions.${league.id}.tier`,
            "missing_tier",
            `Competition ${league.id}: tier is required when a pyramid has 2+ roundRobin leagues`,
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

  // Validate competitions with promotionRelegation rules (scoped per pyramidId)
  const competitionsWithPromotionRelegation = pack.competitions.filter(
    (comp) => comp.promotionRelegation,
  );
  if (competitionsWithPromotionRelegation.length > 0) {
    const tierMapByPyramid = new Map<string, Map<number, DataPackCompetition>>();
    for (const comp of competitionsWithPromotionRelegation) {
      if (comp.tier === undefined) continue;
      const pyramidKey = comp.pyramidId ?? "__default__";
      let tierMap = tierMapByPyramid.get(pyramidKey);
      if (!tierMap) {
        tierMap = new Map<number, DataPackCompetition>();
        tierMapByPyramid.set(pyramidKey, tierMap);
      }
      const existing = tierMap.get(comp.tier);
      if (existing) {
        errors.push(
          issue(
            `competitions.${comp.id}.tier`,
            "duplicate_tier",
            `Competition ${comp.id}: tier ${comp.tier} already used by ${existing.id}`,
          ),
        );
        continue;
      }
      tierMap.set(comp.tier, comp);
    }

    // Validate promotion/relegation rules between tiers
    for (const comp of competitionsWithPromotionRelegation) {
      if (comp.promotionRelegation) {
        for (const rule of comp.promotionRelegation) {
          if (rule.isPromotion) {
            // Promotion: from lower tier to this competition's tier
            if (
              comp.tier !== undefined &&
              rule.toTier !== `tier_${comp.tier}` &&
              rule.toTier !== comp.id
            ) {
              warnings.push(
                issue(
                  `competitions.${comp.id}.promotionRelegation`,
                  "promo_tier_mismatch",
                  `Promotion rule toTier "${rule.toTier}" may not match competition tier ${comp.tier}`,
                ),
              );
            }
          } else {
            // Relegation: from this competition to lower tier
            if (
              comp.tier !== undefined &&
              rule.fromTier !== `tier_${comp.tier}` &&
              rule.fromTier !== comp.id
            ) {
              warnings.push(
                issue(
                  `competitions.${comp.id}.promotionRelegation`,
                  "relegation_tier_mismatch",
                  `Relegation rule fromTier "${rule.fromTier}" may not match competition tier ${comp.tier}`,
                ),
              );
            }
          }
        }
      }

      // Validate continental qualification references existing competitions
      if (comp.continentalQualification) {
        for (const [compId, qual] of Object.entries(comp.continentalQualification)) {
          if (qual.dropToSecondary && qual.secondaryCompetitionId) {
            const secondaryExists = pack.competitions.some(
              (c) => c.id === qual.secondaryCompetitionId,
            );
            if (!secondaryExists) {
              warnings.push(
                issue(
                  `competitions.${comp.id}.continentalQualification.${compId}`,
                  "secondary_competition_not_found",
                  `Secondary competition "${qual.secondaryCompetitionId}" not found in datapack`,
                ),
              );
            }
          }
        }
      }

      // Validate calendar phases
      if (comp.calendar) {
        const phaseNames = new Set<string>();
        for (const phase of comp.calendar.phases) {
          if (phaseNames.has(phase.name)) {
            errors.push(
              issue(
                `competitions.${comp.id}.calendar.phases`,
                "duplicate_phase_name",
                `Duplicate phase name "${phase.name}" in competition ${comp.id}`,
              ),
            );
          }
          phaseNames.add(phase.name);

          // Validate phase order is sequential
          if (phase.order <= 0) {
            errors.push(
              issue(
                `competitions.${comp.id}.calendar.phases.${phase.name}`,
                "invalid_phase_order",
                `Phase order must be >= 1`,
              ),
            );
          }

          // Validate group stage totals don't exceed competition teams (skip linked upper comps; resolver checks post-merge)
          if (phase.groupStage && !linkedCompIds.has(comp.id)) {
            const totalGroupTeams = phase.groupStage.groupCount * phase.groupStage.teamsPerGroup;
            if (totalGroupTeams > comp.teamIds.length) {
              errors.push(
                issue(
                  `competitions.${comp.id}.calendar.phases.${phase.name}.groupStage`,
                  "group_teams_exceed",
                  `Group stage requires ${totalGroupTeams} teams, but competition has ${comp.teamIds.length}`,
                ),
              );
            }
          }

          // Validate knockout rounds (skip linked upper comps; resolver checks post-merge)
          if (phase.knockoutRounds && !linkedCompIds.has(comp.id)) {
            for (const round of phase.knockoutRounds) {
              if (round.teams > comp.teamIds.length) {
                errors.push(
                  issue(
                    `competitions.${comp.id}.calendar.phases.${phase.name}.knockoutRounds.${round.round}`,
                    "knockout_teams_exceed",
                    `Knockout round "${round.round}" has ${round.teams} teams, but competition has ${comp.teamIds.length}`,
                  ),
                );
              }
            }
          }
        }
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
