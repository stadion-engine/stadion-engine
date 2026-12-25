# Stadion Engine — Architecture Documentation Index

This folder contains the complete architectural documentation from the brainstorming session, organized for consumption by a code agent.

---

## Document List

| #   | File                                                                        | Description                                                                                                                                                      |
| --- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01  | [core-principles.md](./01-core-principles.md)                               | **Core principles & constraints** — Golden rules, legal strategy, data flow, tech stack                                                                          |
| 02  | [datapack-manifest-schema.md](./02-datapack-manifest-schema.md)             | **Manifest & schema (single version)** — Manifest structure, license types, pack types, data files, validation rules, rule precedence                            |
| 03  | [pack-resolver-cross-validation.md](./03-pack-resolver-cross-validation.md) | **Pack resolver & cross-pack validation** — 2-pass resolution algorithm, merge strategies, continental resolution, validation levels, rule precedence resolution |
| 04  | [country-continental-packs.md](./04-country-continental-packs.md)           | **Country & continental packs design** — Country pack structure, exports, continental pack with fallbacks, world pack, interaction matrix                        |
| 05  | [auto-generation-system.md](./05-auto-generation-system.md)                 | **Auto-generation system** — Procedural country generation API, detail levels, calibration by slots, seed system, integration with resolver                      |
| 06  | [in-game-mini-editor.md](./06-in-game-mini-editor.md)                       | **In-game mini-editor** — Manual configuration wizard, team editing, crest handling (file/URL), structure presets, athlete generation, save flow                 |
| 07  | [standalone-editor.md](./07-standalone-editor.md)                           | **Standalone editor (modder tool)** — Feature comparison, architecture, views (explorer, inspector, database view), asset pipeline, publishing                   |
| 08  | [launcher-ux.md](./08-launcher-ux.md)                                       | **Launcher UX & pack management** — Pack selection UI, completeness indicators, license warnings, auto-generate options, validation feedback                     |
| 09  | [save-system.md](./09-save-system.md)                                       | **Save system & pack snapshots** — Snapshot structure, file hashing, save loading with verification, migration, sharing                                          |
| 10  | [steam-workshop-integration.md](./10-steam-workshop-integration.md)         | **Steam Workshop integration** — Workshop metadata, publishing flow, subscribing, updates, versioning, moderation, API usage                                     |

---

## Quick Reference: Key Architectural Decisions

### Pack Types & Relationships

```
WORLD (builtin, always loaded)
    │
    ├── COUNTRY PACKS (standalone, one per countryCode)
    │     ├── brasil (BRA, SA)
    │     ├── argentina (ARG, SA)
    │     └── england (ENG, EU)
    │
    └── CONTINENTAL PACKS (reference countries, optional)
          ├── sa.continental_cup (references BRA, ARG, URU... + fallbacks)
          └── eu.continental_cup (references ENG, ESP, ITA... + fallbacks)
```

### Resolution Order

1. **Pass 1**: World + Countries (independent, merge-by-id)
2. **Auto-generate**: Missing countries referenced by continentals
3. **Pass 2**: Continental packs (resolve teams from loaded countries or fallbacks)

### Rule Precedence

```
Competition (in country pack) > Country Pack > World Pack
```

### Golden Rules

1. **Core = Fictional only** — Zero real-world data in codebase
2. **Real data = Community packs only** — Workshop, GitHub, manual
3. **Single version** — No schema versioning/migration for now
4. **Country standalone** — Works without continentals
5. **Continental resilient** — Works without countries (fallbacks)
6. **Auto-generate optional** — User choice, always fictional
7. **License field mandatory** — Shown in launcher with warnings

---

## Implementation Priority (Suggested)

| Phase                    | Components                                                                     | Docs   |
| ------------------------ | ------------------------------------------------------------------------------ | ------ |
| **1. Core Resolver**     | Pack resolver 2-pass, cross-validation, merge strategies                       | 03, 02 |
| **2. Manifest V3**       | Add `type`, `countryCode`, `references`, `exports`, `fallbackTeams`, `license` | 02, 04 |
| **3. Auto-Generation**   | `generateCountryPack()` API, seed system, calibration                          | 05     |
| **4. Launcher UX**       | Pack list, completeness, validation UI, auto-generate panel                    | 08     |
| **5. Mini-Editor**       | Manual config wizard, team/crest editing, structure presets                    | 06     |
| **6. Save System**       | Snapshot, file hashing, verification, migration                                | 09     |
| **7. Standalone Editor** | Full modder tool, database view, Workshop publish                              | 07     |
| **8. Workshop**          | Metadata, dependency resolution, publishing, updates                           | 10     |

---

## For Code Agent Usage

When implementing, read documents in this order:

1. **01-core-principles.md** — Understand constraints first
2. **02-datapack-manifest-schema.md** — Data structures
3. **03-pack-resolver-cross-validation.md** — Core algorithm
4. **04-country-continental-packs.md** — Pack type specifics
5. **05-auto-generation-system.md** — Generation feature
6. **06-in-game-mini-editor.md** / **07-standalone-editor.md** — Editor features
7. **08-launcher-ux.md** — UI flow
8. **09-save-system.md** — Persistence
9. **10-steam-workshop-integration.md** — Distribution

Each document is self-contained but references others. Cross-references use relative paths.

---

## Existing Code References

Key packages to extend/modify:

- `packages/data/src/schema.ts` — Manifest & data types (add new fields)
- `packages/data/src/validate.ts` — Intra-pack validation
- `packages/data/src/load-contents.ts` — Loading logic
- `packages/sports/football/src/generate.ts` — Procedural generation (extend for countries)
- `packages/sports/football/src/calibrate.ts` — Reputation → CA/PA
- `packages/sports/football/src/names.ts` — Fictional names
- `packages/graphics/src/generate.ts` — Crests, kits, colors
- `packages/pack-resolver/` — **NEW** package for resolver + cross-validation
- `packages/persist/` — Save snapshots
- `apps/desktop/src/pack/` — Tauri pack loading
- `apps/desktop/src/userData/` — Pack listing, launcher data
- `apps/desktop/src/` — Launcher UI, mini-editor UI

---

## Version

Documentation version: **1.0** (Brainstorming session 2026-12-11)
Single version policy applies to docs too — update in place.
