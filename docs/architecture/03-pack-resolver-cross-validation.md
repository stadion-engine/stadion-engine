# Stadion Engine — Pack Resolver & Cross-Pack Validation

## Resolver Overview

The **Pack Resolver** takes a set of selected datapacks and produces a merged, validated database ready for the simulation engine.

### Two-Pass Resolution Algorithm

```
┌─────────────────────────────────────────────────────────────────┐
│                    PACK RESOLVER                                │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│   INPUT: SelectedPacks[]                                       │
│                                                                 │
│   PASS 1: INDEPENDENT PACKS                                     │
│   ┌─────────────────────────────────────────────────────────┐   │
│   │ Filter: type === "world" OR type === "country"          │   │
│   │                                                         │   │
│   │ For each pack:                                          │   │
│   │   1. Load & validate (intra-pack)                       │   │
│   │   2. Add to merged DB                                   │   │
│   │       - Teams: merge-by-id (last wins)                  │   │
│   │       - Athletes: merge-by-id (last wins)               │   │
│   │       - Competitions: append (all kept)                 │   │
│   │       - Graphics: merge-by-teamId (last wins)           │   │
│   │       - Rules: apply precedence (see below)             │   │
│   │                                                         │   │
│   │ Result: BaseDB with World + all Countries               │   │
│   └─────────────────────────────────────────────────────────┘   │
│                              │                                  │
│                              ▼                                  │
│   PASS 2: CONTINENTAL PACKS                                     │
│   ┌─────────────────────────────────────────────────────────┐   │
│   │ Filter: type === "continental"                          │   │
│   │                                                         │   │
│   │ For each continental pack:                              │   │
│   │   1. Load & validate (intra-pack)                       │   │
│   │   2. Resolve teams for each referenced country:         │   │
│   │       IF country pack loaded:                           │   │
│   │         → Use real teams from BaseDB (qualified via     │   │
│   │           exports.qualificationRanking)                 │   │
│   │       ELSE:                                             │   │
│   │         → Use fallbackTeams from continental pack       │   │
│   │   3. Inject resolved competitions into BaseDB           │   │
│   │   4. Run cross-pack validation (warnings only)          │   │
│   │                                                         │   │
│   │ Result: FinalDB with Continental competitions           │   │
│   └─────────────────────────────────────────────────────────┘   │
│                              │                                  │
│                              ▼                                  │
│   OUTPUT: ResolvedDatabase + ValidationResult                  │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

---

## Pass 1: Independent Packs Merge Strategy

```typescript
interface MergeStrategies {
  teams: "merge-by-id"; // Same ID = override (last pack wins)
  athletes: "merge-by-id"; // Same ID = override
  competitions: "append"; // All competitions kept
  graphics: "merge-by-teamId"; // Same teamId = override
  rules: "precedence-based"; // See Rule Precedence table
}

function mergeIndependentPacks(packs: DataPack[]): BaseDatabase {
  const db = createEmptyDatabase();

  // Sort: world first, then countries (alphabetical for determinism)
  const sorted = packs
    .filter((p) => p.manifest.type === "world" || p.manifest.type === "country")
    .sort((a, b) => {
      if (a.manifest.type === "world" && b.manifest.type !== "world") return -1;
      if (b.manifest.type === "world" && a.manifest.type !== "world") return 1;
      return a.manifest.id.localeCompare(b.manifest.id);
    });

  for (const pack of sorted) {
    db.merge(pack, MergeStrategies);
  }

  return db;
}
```

**Key rule**: Only ONE country pack per `countryCode` allowed. Launcher enforces this.

---

## Pass 2: Continental Pack Resolution

```typescript
interface ContinentalResolutionResult {
  competitions: Competition[];
  warnings: ValidationIssue[];
  usedFallbacks: string[]; // Country codes where fallbacks were used
}

function resolveContinentalPack(
  continentalPack: DataPack,
  baseDB: BaseDatabase,
  options: { seed?: string },
): ContinentalResolutionResult {
  const warnings: ValidationIssue[] = [];
  const usedFallbacks: string[] = [];
  const resolvedCompetitions: Competition[] = [];

  for (const competition of continentalPack.competitions) {
    // For each country referenced in this competition's teamIds
    const countryTeams = new Map<string, Team[]>();

    for (const teamId of competition.teamIds) {
      const countryCode = extractCountryCode(teamId); // e.g., "BRA" from "BRA_clube_norte"

      if (!countryTeams.has(countryCode)) {
        countryTeams.set(countryCode, []);
      }

      // Try to find team in baseDB (loaded country pack)
      const realTeam = baseDB.teams.get(teamId);

      if (realTeam) {
        countryTeams.get(countryCode)!.push(realTeam);
      } else {
        // Team not found - will be filled from fallbacks later
        warnings.push({
          code: "MISSING_TEAM_REF",
          path: `competitions.${competition.id}.teamIds`,
          message: `Team ${teamId} referenced but not found in loaded packs`,
        });
      }
    }

    // Fill missing slots with fallbacks per country
    for (const [countryCode, teams] of countryTeams) {
      const requiredSlots = continentalPack.manifest.references?.teamSlots?.[countryCode] ?? 0;
      const missing = requiredSlots - teams.length;

      if (missing > 0) {
        const fallbacks = continentalPack.manifest.fallbackTeams?.[countryCode] ?? [];
        const selectedFallbacks = fallbacks.slice(0, missing);

        // Convert fallback TeamRow to full Team with generated athletes
        for (const fb of selectedFallbacks) {
          const team = convertFallbackToTeam(fb, countryCode, options.seed);
          teams.push(team);
          baseDB.teams.set(team.id, team); // Add to DB for athlete refs
        }
        usedFallbacks.push(countryCode);

        warnings.push({
          code: "FALLBACK_TEAMS_USED",
          path: `competitions.${competition.id}`,
          message: `${missing} fallback team(s) used for ${countryCode} (pack not loaded)`,
        });
      }
    }

    // Rebuild competition with resolved teams
    const allTeams = Array.from(countryTeams.values()).flat();
    resolvedCompetitions.push({
      ...competition,
      teamIds: allTeams.map((t) => t.id),
    });
  }

  return { competitions: resolvedCompetitions, warnings, usedFallbacks };
}
```

---

## Cross-Pack Validation (Warnings Only)

```typescript
interface CrossPackValidationResult {
  errors: ValidationIssue[]; // Blocking: duplicate IDs, schema invalid, cycles
  warnings: ValidationIssue[]; // Non-blocking: missing refs, slot mismatches
  infos: ValidationIssue[]; // Suggestions: "Load Brazil for real continental teams"
}

function validatePackSet(packs: DataPack[]): CrossPackValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const infos: ValidationIssue[] = [];

  // 1. Check for duplicate country codes
  const countryCodes = new Map<string, DataPack>();
  for (const pack of packs) {
    if (pack.manifest.type === "country" && pack.manifest.countryCode) {
      const existing = countryCodes.get(pack.manifest.countryCode);
      if (existing) {
        errors.push({
          code: "DUPLICATE_COUNTRY_CODE",
          path: `manifest.countryCode`,
          message: `Multiple country packs for ${pack.manifest.countryCode}: ${existing.manifest.id} and ${pack.manifest.id}`,
        });
      }
      countryCodes.set(pack.manifest.countryCode, pack);
    }
  }

  // 2. Continental pack references
  const continentalPacks = packs.filter((p) => p.manifest.type === "continental");
  const loadedCountries = new Set(countryCodes.keys());

  for (const cont of continentalPacks) {
    const refs = cont.manifest.references;
    if (!refs) continue;

    for (const countryCode of refs.countries) {
      if (!loadedCountries.has(countryCode)) {
        warnings.push({
          code: "MISSING_COUNTRY_REFERENCE",
          path: `manifest.references.countries`,
          message: `Continental pack ${cont.manifest.id} references ${countryCode} but no country pack loaded`,
        });
        infos.push({
          code: "SUGGEST_LOAD_COUNTRY",
          path: `manifest.references.countries`,
          message: `Load a ${countryCode} pack for real teams, or enable auto-generation`,
        });
      }
    }

    // 3. Slot count vs available teams (for loaded countries)
    for (const [countryCode, slots] of Object.entries(refs.teamSlots)) {
      if (!loadedCountries.has(countryCode)) continue;

      const countryPack = countryCodes.get(countryCode);
      const teamCount = countryPack?.teams.length ?? 0;

      if (slots > teamCount) {
        warnings.push({
          code: "SLOTS_EXCEED_TEAMS",
          path: `manifest.references.teamSlots.${countryCode}`,
          message: `${countryCode}: ${slots} continental slots but only ${teamCount} teams in country pack`,
        });
      }
    }

    // 4. Continental competition teamIds exist
    for (const comp of cont.competitions) {
      for (const teamId of comp.teamIds) {
        // Check if team exists in any loaded country pack
        let found = false;
        for (const countryPack of countryCodes.values()) {
          if (countryPack.teams.some((t) => t.id === teamId)) {
            found = true;
            break;
          }
        }
        if (!found) {
          // Could be a fallback team ID - check continental pack's own teams
          if (!cont.teams.some((t) => t.id === teamId)) {
            warnings.push({
              code: "CONTINENTAL_TEAM_NOT_FOUND",
              path: `competitions.${comp.id}.teamIds`,
              message: `Team ${teamId} in ${comp.id} not found in any loaded pack`,
            });
          }
        }
      }
    }
  }

  // 5. Rule precedence conflicts (info level)
  // Check if country pack overrides world rules in unexpected ways
  // ... implementation detail

  return { errors, warnings, infos };
}
```

---

## Rule Precedence Resolution

```typescript
type RulePrecedence = "override" | "extend" | "ignore";

interface CountryRulePrecedence {
  foreignPlayerLimit: RulePrecedence;
  youthPlayerRequirements: RulePrecedence;
  transferWindows: RulePrecedence;
}

function resolveRules(
  worldRules: WorldRules,
  countryPacks: Map<string, DataPack>,
  competitions: Competition[],
): ResolvedRules {
  const resolved = { ...worldRules };

  // Country packs apply their precedence
  for (const [countryCode, pack] of countryPacks) {
    const precedence = pack.manifest.rulePrecedence;
    if (!precedence) continue;

    if (precedence.foreignPlayerLimit === "override" && pack.rules.foreignPlayerLimit) {
      resolved.foreignPlayerLimit = pack.rules.foreignPlayerLimit;
    }
    if (precedence.youthPlayerRequirements === "override" && pack.rules.youthPlayerRequirements) {
      resolved.youthPlayerRequirements = pack.rules.youthPlayerRequirements;
    }
    if (precedence.transferWindows === "extend" && pack.rules.transferWindows) {
      resolved.transferWindows = [...resolved.transferWindows, ...pack.rules.transferWindows];
    }
  }

  // Competition-level rules always win for their competition
  for (const comp of competitions) {
    if (comp.rules) {
      comp.resolvedRules = {
        foreignPlayerLimit: comp.rules.foreignPlayerLimit ?? resolved.foreignPlayerLimit,
        youthPlayerRequirements:
          comp.rules.youthPlayerRequirements ?? resolved.youthPlayerRequirements,
        squadSize: comp.rules.maxSquadSize,
        // ...
      };
    }
  }

  return resolved;
}
```

---

## Output: ResolvedDatabase

```typescript
interface ResolvedDatabase {
  // Core entities (merged)
  teams: Map<string, Team>;
  athletes: Map<string, Athlete>;
  competitions: Competition[];
  graphics: Map<string, GraphicsEntry>;

  // Rules (resolved)
  rules: ResolvedRules;

  // Metadata
  packManifests: PackManifest[]; // All packs used (for save snapshot)
  generatedCountries: GeneratedCountryInfo[]; // For seed replay
  validation: CrossPackValidationResult;
}

interface GeneratedCountryInfo {
  countryCode: string;
  packId: string; // e.g., "generated.uru.abc123"
  seed: string; // For reproducible regeneration
  detailLevel: "basic" | "full";
  fallbackUsed: boolean; // True if continental used fallbacks for this
}
```

---

## Caching Strategy

```typescript
// Cache key: hash of all pack manifests (id + version + file hashes)
function computeCacheKey(packs: DataPack[]): string {
  const sorted = packs
    .sort((a, b) => a.manifest.id.localeCompare(b.manifest.id))
    .map((p) => `${p.manifest.id}@${p.manifest.version}:${p.fileHash}`);
  return hash(sorted.join("|"));
}

// On startup:
// 1. Compute cache key for selected packs
// 2. If cache exists and valid → load ResolvedDatabase from cache
// 3. Else → run resolver → save to cache
// 4. Cache invalidated when any pack file changes (file watcher)
```

---

## Error vs Warning vs Info

| Level       | Blocks Game Start? | Example                                                 |
| ----------- | ------------------ | ------------------------------------------------------- |
| **Error**   | YES                | Duplicate country codes, invalid schema, cyclic deps    |
| **Warning** | NO                 | Missing country ref, slots > teams, fallback used       |
| **Info**    | NO                 | "Load Brazil for real teams", "Auto-generate available" |

**Launcher UX**: Show errors as red (blocking), warnings as yellow, infos as blue. "Start Game" button disabled if errors exist.

---

## Integration Points

| Component                       | Function                                                      |
| ------------------------------- | ------------------------------------------------------------- |
| `packages/pack-resolver/`       | New package: resolver + cross-validation + merge              |
| `packages/data/src/validate.ts` | Intra-pack validation (unchanged)                             |
| `apps/desktop/src/userData/`    | Launcher calls resolver before "Start Game"                   |
| `packages/persist/`             | Save snapshot includes `packManifests` + `generatedCountries` |
| `apps/desktop/src/`             | UI displays validation results                                |
