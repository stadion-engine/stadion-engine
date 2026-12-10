# Data Packs (schema v1)

> [Português](data-packs.md) | **English**

Status: Milestone 5 — initial creator format. The schema **may still evolve** until it stabilizes.

Example fixtures: `packages/data/fixtures/sample-fictional` (football) and `packages/data/fixtures/sample-basketball` (basketball).

## What it is

A Data Pack is a directory (or extracted `.zip`) with clubs, athletes, and competitions. The engine validates the pack and, for football, converts it into a playable universe.

Official fictional sample: `packages/data/fixtures/sample-fictional/`.

## Layout

```text
my-pack/
  manifest.json
  teams.csv
  athletes.csv
  competitions.json
  graphics.json          # optional club colors / crests / kits
```

### `manifest.json`

| Field                | Required | Notes                                                       |
| :------------------- | :------- | :---------------------------------------------------------- |
| `schemaVersion`      | yes      | `1`                                                         |
| `id`                 | yes      | stable slug                                                 |
| `name`               | yes      | display name                                                |
| `sport`              | yes      | e.g. `football`                                             |
| `license`            | yes      | e.g. `CC-BY-SA-4.0` (official packs)                        |
| `author`             | yes      |                                                             |
| `description`        | no       |                                                             |
| `files.teams`        | yes      | CSV path                                                    |
| `files.athletes`     | yes      | CSV path                                                    |
| `files.competitions` | yes      | JSON path                                                   |
| `files.graphics`     | no       | JSON path (defaults to `graphics.json` if that file exists) |

### `teams.csv`

Columns: `id,name,reputation,balance,transferBudget,wageBudget,strategyId`

### `athletes.csv`

Fixed columns: `id,teamId,name,birthDate,positions,currentAbility,potentialAbility,wage,contractExpires`

- `positions`: pipe-separated (e.g. `mf|fw`)
- Extra numeric columns become sport-pack attributes (football: `finishing`, `shooting`, …)

### `competitions.json`

Array of objects. Common fields: `id`, `name`, `format` (`roundRobin` | `knockout`), `legs` (`1` or `2`), `teamIds`, `tieBreakers`.

Optional fields for multi-competition / multi-season:

| Field             | Notes                                                                                                      |
| :---------------- | :--------------------------------------------------------------------------------------------------------- |
| `tier`            | Division (1 = top). Required on every `roundRobin` when the pack has 2+ leagues.                           |
| `promotionSlots`  | Clubs promoted **into** this league from the lower division (`tier + 1`).                                  |
| `relegationSlots` | Clubs relegated **from** this league into the lower division. Must match the neighbour’s `promotionSlots`. |

The engine imports **all** competitions: leagues get a full round-robin calendar; cups (`knockout`) get an opening bracket that advances as ties complete. The `sample-fictional` pack includes tier-1, tier-2, and a cup.

### `graphics.json` (optional)

Array of per-team branding overrides. Clubs without an entry (or packs without this file) get **procedural** colors, crests, and kits from `@stadion-engine/graphics`.

| Field                             | Notes                                                                                                                                                                                              |
| :-------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `teamId`                          | must match a team id (unknown ids warn)                                                                                                                                                            |
| `colors.primary/secondary/accent` | optional `#RRGGBB`                                                                                                                                                                                 |
| `crest`                           | `{ "kind": "svg", "markup": "..." }`, `{ "kind": "image", "path": "logos/club.png" }` (png/jpg/webp/gif → data URL on load), or `{ "kind": "ref", "path": "…" }` (`.svg` → svg, image ext → image) |
| `kits.home` / `kits.away`         | optional `style` (`solid` \| `stripes` \| `hoops` \| `sash`), shirt/shorts/socks/trim hex, or full `markup` SVG                                                                                    |

See `packages/data/fixtures/sample-fictional/graphics.json` for a two-club example.

## Commands

```bash
# validate
pnpm sim --validate-pack packages/data/fixtures/sample-fictional

# simulate a season from the pack
pnpm sim --sport football --pack packages/data/fixtures/sample-fictional --seed 42
```

## Official pack license

ADR 0002 proposal: **CC BY-SA 4.0**. The manifest `license` field should reflect that.
