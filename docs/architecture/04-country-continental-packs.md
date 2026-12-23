# Stadion Engine — Country Packs & Continental Packs Design

## Country Pack (Type: "country")

### Definition

A **Country Pack** contains a complete, playable national football pyramid:

- All league tiers (Série A, B, C, D... or primeira, segunda, terceira e quarta divisão...)
- Domestic cup(s) (Copa Nacional do Brasil, copa nacional...)
- Optional: Regional/state championships (Estaduais)
- All teams in those competitions
- All athletes for those teams
- Promotion/relegation rules between tiers
- Calendar configuration
- Continental qualification rules (how many vagas na copa continental, etc.)

### Key Characteristics

| Property                      | Value                                                            |
| ----------------------------- | ---------------------------------------------------------------- |
| **Standalone**                | Works without any other packs                                    |
| **One per country code**      | Launcher enforces: cannot load two packs with same `countryCode` |
| **Self-contained validation** | Intra-pack validation ensures pyramid consistency                |
| **Exports metadata**          | Provides qualification data for continental packs                |

### Required Manifest Fields

```json
{
  "type": "country",
  "countryCode": "BRA", // ISO-3, required
  "continentCode": "SA", // Required for continental integration
  "exports": {
    // Used by continental packs
    "qualificationRanking": "teams.csv",
    "cupWinner": "copa_nacional_vencedor",
    "leagueChampions": {
      "serie_a": "clube_norte",
      "serie_b": "clube_sul"
    }
  },
  "rulePrecedence": {
    "foreignPlayerLimit": "override",
    "youthPlayerRequirements": "override",
    "transferWindows": "extend"
  }
}
```

### Competition Structure Requirements

**Minimum viable country pack:**

- At least 2 league tiers (or 1 tier + cup)
- Promotion/relegation slots match between adjacent tiers
- Calendar with valid phases
- At least 8 teams per tier (for schedule generation)

**Full pyramid example (Brazil):**

```
Série A (20 teams) ← 4 promo / 4 releg → Série B (20 teams)
                                    ← 4 promo / 4 releg → Série C (20 teams)
                                    ← 4 promo / 4 releg → Série D (64 teams, groups)
Copa Nacional do Brasil (92 teams, knockout)
Estaduais (optional): competições regionais, etc.
```

### Continental Qualification Export

The country pack **exports** how teams qualify for continental competitions:

```json
{
  "exports": {
    "qualificationRanking": "teams.csv", // Final league positions in teams.csv
    "cupWinner": "copa_nacional_vencedor", // Team ID of cup winner
    "leagueChampions": {
      "serie_a": "clube_norte",
      "serie_b": "clube_sul"
    }
  }
}
```

**How continental pack uses this:**

1. Reads `teams.csv` from country pack (already sorted by final position)
2. Takes top N teams for vagas diretas na copa continental
3. Takes next M teams for preliminary slots
4. Uses `cupWinner` for direct slot if applicable
5. Uses `leagueChampions` for lower-tier champions if applicable

---

## Continental Pack (Type: "continental")

### Definition

A **Continental Pack** defines a continental club competition (or multiple) that draws teams from multiple country packs.

### Key Characteristics

| Property                        | Value                                                                            |
| ------------------------------- | -------------------------------------------------------------------------------- |
| **References, doesn't require** | Lists countries in `references.countries` but works without them                 |
| **Fallback teams**              | Provides `fallbackTeams` per country for when pack not loaded                    |
| **Slot allocation**             | `references.teamSlots` defines how many teams per country                        |
| **Multiple competitions**       | Can define copa continental + copa de clubes + supercopa continental in one pack |

### Required Manifest Fields

```json
{
  "type": "continental",
  "references": {
    "countries": ["BRA", "ARG", "URU", "PAR", "COL", "CHI", "BOL", "ECU", "PER", "VEN"],
    "teamSlots": {
      "BRA": 7,
      "ARG": 6,
      "URU": 2,
      "PAR": 2,
      "COL": 2,
      "CHI": 2,
      "BOL": 2,
      "ECU": 2,
      "PER": 2,
      "VEN": 2
    }
  },
  "fallbackTeams": {
    "BRA": [/* 7 generated teams */],
    "ARG": [/* 6 generated teams */]
    // ... one entry per country in references.countries
  }
}
```

### Fallback Teams Specification

Each fallback team is a full `TeamRow` + generated athletes:

```json
{
  "fallbackTeams": {
    "BRA": [
      {
        "id": "fallback_br_1",
        "name": "Brasil FC #1",
        "shortName": "BFC1",
        "reputation": 3500,
        "balance": 25000000,
        "transferBudget": 15000000,
        "wageBudget": 8000000,
        "strategyId": "balanced",
        "colors": { "primary": "#009933", "secondary": "#FFFF00", "accent": "#002776" },
        "crest": { "kind": "svg", "markup": "<svg>...</svg>" }
      }
      // ... 6 more
    ]
  }
}
```

**Generation guidelines for fallbacks:**

- Reputation calibrated to slot position (1st slot = highest rep)
- Names generic but country-flavored (e.g., "Brasil FC", "Argentina United")
- Crests procedural (green/yellow/blue for Brazil, light blue/white for Argentina)
- Athletes generated with `calibrateFromReputation(team.reputation)`

### Continental Competition Definition

```json
{
  "id": "sa_continental_cup",
  "name": "Copa Continental da América do Sul",
  "format": "group_knockout",
  "legs": 2,
  "teamIds": [
    // Filled by resolver at runtime:
    // - Real teams from loaded country packs (qualified via ranking)
    // - Fallback teams for missing countries
  ],
  "tieBreakers": ["points", "scoreDifference", "scoreFor", "headToHead"],
  "calendar": {
    "type": "calendar_year",
    "startMonth": 2,
    "endMonth": 11,
    "phases": [
      {
        "type": "group_stage",
        "name": "Fase de Grupos",
        "order": 1,
        "format": "groups",
        "groupStage": {
          "groupCount": 8,
          "teamsPerGroup": 4,
          "advancePerGroup": 2,
          "format": "round_robin"
        },
        "teamsQualify": 16,
        "pointsCarryOver": false,
        "tieBreakers": ["points", "scoreDifference", "scoreFor"]
      },
      {
        "type": "knockout",
        "name": "Oitavas",
        "order": 2,
        "format": "knockout",
        "knockoutRounds": [{ "round": "round_of_16", "teams": 16, "twoLegged": true }],
        "teamsQualify": 8,
        "pointsCarryOver": false
      },
      {
        "type": "knockout",
        "name": "Quartas",
        "order": 3,
        "format": "knockout",
        "knockoutRounds": [{ "round": "quarterfinals", "teams": 8, "twoLegged": true }],
        "teamsQualify": 4,
        "pointsCarryOver": false
      },
      {
        "type": "knockout",
        "name": "Semis",
        "order": 4,
        "format": "knockout",
        "knockoutRounds": [{ "round": "semifinals", "teams": 4, "twoLegged": true }],
        "teamsQualify": 2,
        "pointsCarryOver": false
      },
      {
        "type": "single_match_final",
        "name": "Final",
        "order": 5,
        "format": "single_match",
        "teamsQualify": 1,
        "pointsCarryOver": false
      }
    ]
  },
  "isCup": true,
  "maxSquadSize": 30,
  "foreignPlayerLimit": 5
}
```

**Note**: `teamIds` array is **empty in the pack file** — the resolver populates it at runtime based on loaded countries + fallbacks.

---

## World Pack (Type: "world")

### Definition

Built-in pack providing global rules and competitions. Always loaded.

### Contents

```json
{
  "type": "world",
  "id": "world.rules",
  "name": "World Rules",
  "sport": "football",
  "license": "Procedural",
  "files": {
    "teams": "teams.csv", // National teams (for World Cup)
    "athletes": "athletes.csv", // National team players
    "competitions": "competitions.json" // Mundial de Clubes, Copa do Mundo, torneio de seleções entre continentes
  }
}
```

### World Rules Provided

| Rule                     | Description                                             |
| ------------------------ | ------------------------------------------------------- |
| `internationalCalendar`  | international windows (dates for national team matches) |
| `clubWorldCup`           | Mundial de Clubes format & qualification                |
| `worldCup`               | World Cup format, qualifiers per continent              |
| `transferWindowDefaults` | Default transfer window periods                         |
| `agentRegulations`       | Agent fee caps, contract rules                          |
| `trainingCompensation`   | mecanismo de compensação de formação e solidariedade    |

### Rule Precedence

World rules are **defaults**. Country packs can override (see `rulePrecedence` in country manifest). Competition rules in country packs always win for that competition.

---

## Interaction Matrix

| Scenario            | Country Pack Loaded | Continental Pack Loaded | Result                                             |
| ------------------- | ------------------- | ----------------------- | -------------------------------------------------- |
| Domestic only       | ✅ Yes              | ❌ No                   | Country pyramid plays normally                     |
| Continental only    | ❌ No               | ✅ Yes                  | Continental uses **all fallbacks**                 |
| Full (ideal)        | ✅ Yes              | ✅ Yes                  | Continental uses **real teams** from country       |
| Partial             | ✅ Some             | ✅ Yes                  | Loaded countries = real teams; missing = fallbacks |
| Multiple continents | ✅ Yes              | ✅ Multiple             | Each continent resolves independently              |

---

## Validation Rules Specific to This Architecture

### Country Pack Intra-Validation

- All `teamIds` in competitions exist in `teams.csv`
- Promotion/relegation slots match between adjacent tiers
- Calendar phases cover full season without gaps
- Continental qualification slots ≤ teams in top tier

### Continental Pack Intra-Validation

- `fallbackTeams` exists for every country in `references.countries`
- `fallbackTeams[country].length` ≥ `teamSlots[country]`
- Competition `teamIds` references only fallback team IDs (resolver replaces)

### Cross-Pack Validation (Resolver)

- No duplicate `countryCode` across loaded country packs
- For loaded countries: `teamSlots[country]` ≤ teams in country pack top tier
- Continental competition `teamIds` resolvable (real or fallback)

---

## Example: South America Pack Structure

```
Packs/sa/
├── manifest.json
├── teams.csv              # Only fallback teams (all 10 countries × slots)
├── athletes.csv           # Athletes for fallback teams
├── competitions.json      # copa continental, copa de clubes, supercopa continental
└── assets/
    └── crests/
        ├── fallback_br_1.svg
        ├── fallback_br_2.svg
        ├── fallback_arg_1.svg
        └── ...
```

**Total fallback teams**: 7+6+2+2+2+2+2+2+2+2 = **29 teams**

---

## Future: Continental Pack Variants

| Variant                         | Description                                                           |
| ------------------------------- | --------------------------------------------------------------------- |
| `sa.continental_cup`            | Main pack (copa continental + copa de clubes + supercopa continental) |
| `sa.continental_cup_historical` | 1990s format, different slots                                         |
| `eu.continental_cup`            | copa continental nível 1 + nível 2 + nível 3                          |
| `na.continental_cup`            | Copa Continental da América do Norte                                  |
| `as.continental_cup`            | Asian Copa Continental                                                |
| `af.continental_cup`            | African Copa Continental                                              |
| `oc.continental_cup`            | Oceania Copa Continental                                              |

Each is independent — user can load any combination.
