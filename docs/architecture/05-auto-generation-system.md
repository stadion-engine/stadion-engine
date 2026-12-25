# Stadion Engine — Auto-Generation System (Procedural Countries)

## Overview

When a continental pack references a country that has no datapack loaded, the game can **procedurally generate** that country on-demand. This is an optional UI feature — user enables "Auto-generate missing countries" in New Game screen.

**Critical constraint**: Generated content is **always fictional**. No real-world names, logos, or data. Uses the game's existing procedural generators.

---

## Generation API

```typescript
interface GenerateCountryOptions {
  countryCode: string; // ISO-3: "URU", "PAR", "BOL", etc.
  continentCode: string; // "SA", "EU", etc.
  detailLevel: "basic" | "full"; // Basic = fast, minimal; Full = historical simulation
  seed: string; // For reproducibility (hash of save seed + countryCode)
  continentalSlots: number; // From continental pack's teamSlots (calibrates strength)
  useRealNames: false; // ALWAYS false - core never generates real names
}

interface GenerateCountryResult {
  pack: DataPackV2; // Complete country pack (in memory)
  generationTimeMs: number;
  warnings: string[]; // e.g., "Only basic generation available for this continent"
}
```

### Entry Point

```typescript
// packages/data/src/generate-country.ts
export async function generateCountryPack(
  options: GenerateCountryOptions,
): Promise<GenerateCountryResult> {
  const start = performance.now();
  const warnings: string[] = [];

  // 1. Generate competition structure (pyramid)
  const competitions = generateCompetitionStructure({
    countryCode: options.countryCode,
    continentCode: options.continentCode,
    detailLevel: options.detailLevel,
    continentalSlots: options.continentalSlots,
    seed: options.seed,
  });

  // 2. Generate teams for each competition
  const teams = generateTeamsForCompetitions({
    competitions,
    countryCode: options.countryCode,
    continentalSlots: options.continentalSlots,
    seed: options.seed,
  });

  // 3. Generate athletes for all teams
  const athletes = generateAthletesForTeams({
    teams,
    countryCode: options.countryCode,
    seed: options.seed,
  });

  // 4. Generate graphics (colors, crests, kits)
  const graphics = generateGraphicsForTeams({
    teams,
    countryCode: options.countryCode,
    seed: options.seed,
  });

  // 5. Build manifest
  const manifest = buildGeneratedManifest({
    countryCode: options.countryCode,
    continentCode: options.continentCode,
    competitions,
    teams,
    detailLevel: options.detailLevel,
    seed: options.seed,
  });

  const pack: DataPackV2 = {
    manifest,
    teams,
    athletes,
    competitions,
    graphics,
  };

  // 6. Validate (intra-pack)
  const validation = validateDataPack(pack);
  if (!validation.ok) {
    warnings.push(...validation.errors.map((e) => e.message));
  }

  return {
    pack,
    generationTimeMs: performance.now() - start,
    warnings,
  };
}
```

---

## Detail Levels

### Basic (Fast, < 2 seconds)

| Aspect                | Implementation                                        |
| --------------------- | ----------------------------------------------------- |
| **Competitions**      | 2 tiers + national cup + optional regional (1)        |
| **Teams per tier**    | Minimum for continental slots + 4-6 extra per tier    |
| **Athletes per team** | 18-22 (starters + bench)                              |
| **History**           | None — reputation/CA from heuristics only             |
| **Calendar**          | Standard European or Calendar Year based on continent |
| **Graphics**          | Procedural colors + SVG crests + basic kits           |

**Use case**: "I want to play now with a complete continental competition"

### Full (Realistic, 10-30 seconds)

| Aspect                | Implementation                                                      |
| --------------------- | ------------------------------------------------------------------- |
| **Competitions**      | Full calibrated pyramid (3-4 tiers + cup + regionals)               |
| **Teams per tier**    | Full pyramid with realistic team counts                             |
| **Athletes per team** | 25-30 (full squad + U23 + youth)                                    |
| **History**           | Simulates 5-10 past seasons for reputation, coefficients, rivalries |
| **Calendar**          | Continent-specific with regional variations                         |
| **Graphics**          | Procedural + variant crests per team                                |

**Use case**: "I want a realistic save with history"

**Runs in**: Web Worker / background thread (non-blocking UI)

---

## Calibration by Continental Slots

The `continentalSlots` parameter ensures generated countries have appropriate strength:

```typescript
function calibrateCountryStrength(continentalSlots: number): CountryStrengthProfile {
  // More slots = stronger league = higher reputation teams
  if (continentalSlots >= 7) {
    // Brazil, England, Spain
    return { topTierRep: 4500, avgRep: 3500, caMean: 155, paMean: 165 };
  }
  if (continentalSlots >= 4) {
    // Argentina, Italy, Germany, France
    return { topTierRep: 4000, avgRep: 3200, caMean: 145, paMean: 155 };
  }
  if (continentalSlots >= 2) {
    // Portugal, Netherlands, Mexico, etc.
    return { topTierRep: 3500, avgRep: 2800, caMean: 135, paMean: 145 };
  }
  // 1 slot or minimal
  return { topTierRep: 3000, avgRep: 2500, caMean: 125, paMean: 135 };
}
```

This ensures:

- Brazil (7 slots) generates teams with reputation ~4500
- Bolivia (2 slots) generates teams with reputation ~3500
- Continental competition balance maintained

---

## Seed System (Reproducibility)

```typescript
function getCountrySeed(saveSeed: string, countryCode: string): string {
  // Deterministic: same save + same country = same generation
  return hash(`${saveSeed}:country:${countryCode}`);
}

// Usage in resolver:
const generatedPack = await generateCountryPack({
  countryCode: "URU",
  continentCode: "SA",
  detailLevel: "basic",
  seed: getCountrySeed(saveSeed, "URU"),
  continentalSlots: 2,
  useRealNames: false,
});
```

**Save stores**: `generatedCountries: [{ countryCode, packId, seed, detailLevel }]`

On save load: re-generates exact same country from seed.

---

## Integration with Pack Resolver

```typescript
// In resolver Pass 1.5 (between country load and continental resolution)
async function autoGenerateMissingCountries(
  continentalPacks: DataPack[],
  loadedCountries: Map<string, DataPack>,
  saveSeed: string,
  options: { detailLevel: "basic" | "full" },
): Promise<Map<string, DataPack>> {
  const generated = new Map<string, DataPack>();

  // Collect all missing country codes from all continental packs
  const missingCodes = new Set<string>();
  for (const cont of continentalPacks) {
    for (const code of cont.manifest.references?.countries ?? []) {
      if (!loadedCountries.has(code)) {
        missingCodes.add(code);
      }
    }
  }

  // Generate each missing country
  for (const code of missingCodes) {
    // Find max slots across all continental packs for this country
    let maxSlots = 0;
    let continentCode = "UNKNOWN";
    for (const cont of continentalPacks) {
      const slots = cont.manifest.references?.teamSlots?.[code] ?? 0;
      if (slots > maxSlots) maxSlots = slots;
      if (cont.manifest.continentCode) continentCode = cont.manifest.continentCode;
    }

    const result = await generateCountryPack({
      countryCode: code,
      continentCode,
      detailLevel: options.detailLevel,
      seed: getCountrySeed(saveSeed, code),
      continentalSlots: maxSlots,
      useRealNames: false,
    });

    // Use generated pack ID that won't conflict
    const genPackId = `generated.${code.toLowerCase()}.${result.pack.manifest.version}`;
    result.pack.manifest.id = genPackId;
    result.pack.manifest.license = "Procedural";

    generated.set(code, result.pack);
  }

  return generated;
}
```

---

## UI: Auto-Generate Option

```
┌─────────────────────────────────────────────────────────────┐
│ NOVO JOGO                                                   │
├─────────────────────────────────────────────────────────────┤
│ Continentes:                                                │
│ ☑ América do Sul  [v2.1]  ⚠ 4/10 países                           │
│    ├─ ☑ Brasil         [v3.0]  ✓ Real                      │
│    ├─ ☑ Argentina      [v1.2]  ✓ Real                      │
│    ├─ ☐ Uruguai        (ausente)  [Gerar automático]        │
│    ├─ ☐ Paraguai       (ausente)  [Gerar automático]        │
│    ├─ ☐ Chile          (ausente)  [Gerar automático]        │
│    └─ ... 6 mais                                            │
│                                                             │
│ ☑ Gerar países ausentes automaticamente                     │
│    Nível: [Básico (rápido) ▼]  →  Básico / Completo         │
│    Seed:  [aleatório ▼]  →  digitável para compartilhar     │
│                                                             │
│ [Iniciar Jogo]                                              │
└─────────────────────────────────────────────────────────────┘
```

---

## Generated Pack Manifest

```json
{
  "id": "generated.uru.abc123def",
  "name": "Uruguai (Gerado)",
  "type": "country",
  "sport": "football",
  "version": "1.0.0-generated",
  "author": "Stadion Engine (Procedural)",
  "license": "Procedural",
  "countryCode": "URU",
  "continentCode": "SA",
  "generated": {
    "seed": "saveSeed:country:URU",
    "detailLevel": "basic",
    "timestamp": "2026-12-11T14:30:00Z"
  },
  "files": {
    "teams": "teams.csv",
    "athletes": "athletes.csv",
    "competitions": "competitions.json",
    "graphics": "graphics.json"
  }
}
```

---

## Persistence

| Scenario                    | Behavior                                                          |
| --------------------------- | ----------------------------------------------------------------- |
| **In-memory only**          | Default — generated packs exist only during session               |
| **Save game**               | Seed + config stored in save; re-generated on load                |
| **User clicks "Save Pack"** | Writes full pack to `Packs/generated.uru.xxx/` (becomes editable) |
| **User shares save**        | Seed included → friend gets identical generated countries         |

---

## Risks & Mitigations

| Risk                                                  | Mitigation                                               |
| ----------------------------------------------------- | -------------------------------------------------------- |
| Generated teams too weak/strong for continental slots | Calibrate via `continentalSlots` parameter               |
| Name collisions with real teams                       | Prefix with `gen_` or use clearly fictional patterns     |
| Generation too slow for "Basic"                       | Target < 2s; cache generators; run in worker             |
| Save bloated with generated data                      | Only store seed + config; re-generate on load            |
| Determinism broken across versions                    | Pin generator version in save; document breaking changes |

---

## Existing Generators to Leverage

| Generator                                      | Location                                                        | Used For                       |
| ---------------------------------------------- | --------------------------------------------------------------- | ------------------------------ |
| `generateCompetitions`                         | `packages/sports/football/src/generate.ts`                      | Competition structure          |
| `generateTeams`                                | `packages/sports/football/src/generate.ts`                      | Team creation                  |
| `generateAthletes` / `calibrateFromReputation` | `packages/sports/football/src/athlete-model.ts`, `calibrate.ts` | Athlete generation             |
| `generateNames`                                | `packages/sports/football/src/names.ts`                         | Fictional names by nationality |
| `generateCrest` / `generateKit`                | `packages/graphics/src/generate.ts`                             | Visual identity                |
| `generateColors`                               | `packages/graphics/src/colors.ts`                               | Team color palettes            |
