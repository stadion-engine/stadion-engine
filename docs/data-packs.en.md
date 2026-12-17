# Modular Data Packs (v0.9 · schema v2)

> [Português](data-packs.md) | **English**

In **v0.9**, Data Packs act as **independent, DAG-composable modules** of arbitrary territorial depth. The **engine** (`kernel`, sport packs) does not embed real club trademarks. Campaigns are shaped by selected modules — including the official **geographic Default World** (`@stadion-engine/default-world`), user packs, or 100% fictional generation.

> Full v0.9 architecture docs: [docs/v0.9/README.md](v0.9/README.md).
> Default World (geographic, CC BY-SA 4.0): [`packages/default-world`](../packages/default-world) — real countries, clubs = toponyms (cities/regions/municipalities), full `country` + `region` + `local` pyramid.
> Official 100% fictional fixtures: [packages/data/fixtures/sample-fictional](../packages/data/fixtures/sample-fictional) (`country`), [packages/data/fixtures/sample-fictional-region](../packages/data/fixtures/sample-fictional-region) (`region`), and [packages/data/fixtures/sample-basketball](../packages/data/fixtures/sample-basketball).

## Module Types (`manifest.type`)

**Every Data Pack must explicitly declare `manifest.type`** (packs without `type` are rejected with `missing_pack_type`, with no legacy fallback):

| `type`        | Playable | Role in the pyramid                                              |
| :------------ | :------- | :--------------------------------------------------------------- |
| `atlas`       | No       | Non-playable geography catalog (continents, countries, flags)    |
| `world`       | Yes      | Global / national-team tournaments (supports `standalone: true`) |
| `continental` | Yes      | Continental cups linking lower `country` modules                 |
| `country`     | Yes      | National leagues and domestic cups                               |
| `region`      | Yes      | State / provincial leagues with 1..N divisions (`A1/A2`)         |
| `local`       | Yes      | Municipal / district / amateur leagues of any depth              |
| `custom`      | Yes      | Custom fictional structures                                      |

## Directory Layout

```text
my-pack/
  manifest.json        # required (type, scope, license, files)
  teams.csv            # required for playable modules
  athletes.csv         # required for playable modules
  competitions.json    # required for playable modules
  territories.json     # optional recursive territory tree (free parentId depth)
  countries.json       # optional country metadata & flags
  regions.json         # optional region entries linked to countryId
  graphics.json        # optional club colors / crests / kits
```

## `manifest.json` (v0.9)

| Field                      | Required | Notes                                                                             |
| :------------------------- | :------- | :-------------------------------------------------------------------------------- |
| `schemaVersion`            | yes      | `2` (recommended) or `1`                                                          |
| `id`                       | yes      | stable slug (`[a-zA-Z0-9_-]{1,64}`)                                               |
| `name` / `shortName`       | yes / no | full and compact display names                                                    |
| `type`                     | yes      | `atlas \| world \| continental \| country \| region \| local \| custom`           |
| `scope`                    | yes      | `{ code, parentScope?, territoryId?, countryCode?, regionCode?, continentCode? }` |
| `playable`                 | no       | defaults to `false` for `atlas`, `true` otherwise                                 |
| `standalone`               | no       | `true` enables the "Play this tournament only" shortcut                           |
| `sport`                    | yes      | e.g. `football`, `basketball`                                                     |
| `license`                  | yes      | required (e.g. `CC-BY-SA-4.0`, `Fair use`)                                        |
| `author` / `version`       | yes / no | author and semantic version                                                       |
| `links`                    | no       | top-down module links (forbidden on `atlas` and self-links)                       |
| `exports`                  | no       | `ranking`, `champions`, `cupWinners`, `rankingsByCompetition`                     |
| `fallbackTeams`            | no       | fallback teams per `targetScope` when child module is unloaded                    |
| `rulePrecedence`           | no       | `{ foreignPlayerLimit?, youthPlayerRequirements?, transferWindows? }`             |
| `files`                    | yes      | relative paths to CSV/JSON files inside the directory                             |
| `competitionSchemaVersion` | no       | `2`                                                                               |

## Cross-Module Links (`links` & `canonicalId`)

- **Top-down DAG:** upper modules declare `links` (`targetType`, `targetScope`, `slots`, `source: { kind: "ranking" | "champion" | "cupWinner", competitionId?, offset? }`). Cyclic graphs are rejected by `@stadion-engine/pack-resolver`.
- **Canonical club identity (`canonicalId`):** a club participating in both a `region` and a `country` module shares a single squad and finance record when both rows share the same `canonicalId` in `teams.csv`. Upper modules override club metadata in leaves-to-roots topological order.
- **100% fictional auto-generation:** when a linked `targetScope` is unloaded and `autoGenerateMissing` is enabled in the World Builder, missing scopes are deterministically generated with procedural names, players, and `@stadion-engine/graphics` assets from the save seed.

## `teams.csv` and `athletes.csv`

- **`teams.csv` required:** `id,name,reputation,balance,transferBudget,wageBudget,strategyId`
- **`teams.csv` optional:** `shortName,code,countryId,regionId,territoryId,canonicalId`
- **`athletes.csv` fixed:** `id,teamId,name,birthDate,positions,currentAbility,potentialAbility,wage,contractExpires`
- **`athletes.csv` optional + attributes:** `nationalityCountryId` and numeric sport attributes (`finishing`, `shooting`, `passing`, `tackling`, `positioning`, `pace`, `stamina`).

## `competitions.json` (schema v2)

Supports `id`, `name`, `shortName`, `code`, `format` (`league_round_robin`, `league_with_playoffs`, `group_knockout`, `pure_knockout`, `state_championship`, `super_cup`, etc.), `legs`, `teamIds`, `tieBreakers`, `tier`, `promotionSlots`, `relegationSlots`, `isCup`, `countryId`, `regionId`, `territoryId`, `pyramidId`, and phased `calendar` definitions.

- **`pyramidId`:** scopes promotion and relegation independently per pyramid (e.g. `country:FIC`, `region:FIC-NTH`) so national, regional, and local league ladders evolve in parallel without fixture or table collisions.

## `graphics.json` (optional)

Per-`teamId` branding overrides (`colors`, `crest` via inline `svg`, `image`, or `ref`, and `kits.home/away`). Unmatched clubs receive deterministic procedural colors, crests, and kits from `@stadion-engine/graphics`.

## CLI Validation

```bash
# validate a pack folder
pnpm sim --validate-pack packages/data/fixtures/sample-fictional
pnpm sim --validate-pack packages/data/fixtures/sample-fictional-region

# simulate a season directly from a pack
pnpm sim --sport football --pack packages/data/fixtures/sample-fictional --seed 42
```

## Official Pack Licensing

Per [ADR 0002](adr/0002-licenciamento-e-data-packs.en.md), official 100% fictional sample packs use **CC BY-SA 4.0**. Community packs must declare their own `license` in `manifest.json`.
