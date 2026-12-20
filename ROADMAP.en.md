# Roadmap

> [Português](ROADMAP.md) | **English**

Estimates assume part-time solo development and are a reference, not a promise.

**Strategy:** build football first, with the `kernel` / `sports/*` boundary designed from day one. Only extract real abstractions when the second sport arrives (Milestone 6).

## Milestone 0: Foundation (week 1)

- [x] Monorepo (pnpm workspaces): `kernel`, `sports/football`, `data`, `cli`
- [x] Strict TypeScript, ESLint, Prettier, Vitest
- [x] GitHub Actions CI (lint, typecheck, tests)
- [x] `LICENSE` (AGPL-3.0), `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`
- [x] Reserve names: GitHub org, npm scope `@stadion-engine`, domain
- [x] Seeded PRNG (`mulberry32` or PCG) in the kernel + reproducibility tests
- [x] Agnostic kernel types: `Participant`, `Athlete`, `Fixture`, `Competition`
- [x] `SportPack` and `MatchEngine` interfaces (see `ARCHITECTURE.en.md`)

## Milestone 1: Football match engine, Level 1 (weeks 2–3)

- [x] Offensive/defensive strength derived from attributes and line-up
- [x] Expected goals with home adjustment, Poisson-style sampling
- [x] Events distributed across 90 minutes (chances, shots, goals, cards)
- [x] **Batch calibration** script (10k matches): average goals, home win %, scoreline distribution
- [x] `docs/football-match-model.md` with the formulas

**Done when:** ~2.6–2.8 goals/game on average, home wins ~42–46%, draws ~24–28%, without breaking determinism.

## Milestone 2: Universe and season (weeks 4–6)

- [x] Procedural generator for names, athletes (age curve, CA/PA, positions), and clubs
- [x] Round-robin calendar and table with tie-breakers (in the kernel)
- [x] Athlete development and decline, simple fatigue and injuries
- [x] CLI: `pnpm sim --sport football --seed 42` prints the final table

**Done when:** 20 seasons run in seconds with no attribute inflation or "immortal" clubs.

> **Open the repository to the public** when README, issues, and good first issues are ready (see `docs/open-source-checklist.en.md`).

## Milestone 3: Persistence and minimal UI

- [x] SQLite saves via a repository layer
- [x] Simple UI (Tauri + React): table, line-up, tactics, results
- [x] Core runs on a Worker Thread so the UI stays responsive

## Milestone 4: AI clubs, market, and finances

- [x] Contracts, budgets, transfer windows
- [x] Club decision AI (buy, sell, renew)

## Milestone 5: Data Packs v1

- [x] Versioned schema (JSON/CSV) and validator with clear messages
- [x] Import/export and documentation for creators
- [ ] Freeze the schema only after Milestones 2 and 3 are stable

## Milestone 6: Second sport (abstraction proof)

- [x] Pick a sport quite different from football (suggestion: basketball, for possession and high scores)
- [x] Implement `sports/basketball` using only the `SportPack` interface
- [x] Record in an ADR everything that had to change in the kernel
- [x] Refactor the kernel based on what the second sport revealed
- [x] Document the "How to create a sport pack" guide

## Milestone 7: Football tactical fidelity (optional)

- [x] Level 2: tactical modifiers (press, line, width, mentality)
- [x] Level 3: discrete ticks with 2D positions and a visualizer

## Manager mode v1 (post-M7)

- [x] Lobby Observer | Manager; `managedClubId` on campaign/save
- [x] Editable starting XI for the managed club (persisted sidecar)
- [x] Matchday loop: prepare lineup/tactics → play managed fixture day → pause
- [ ] Later: career/board objectives, contracts UI, training

## Multi-competition and multi-season

- [x] N round-robin leagues (tiered divisions) + knockout cup on one calendar
- [x] Scheduler without same-day club conflicts; cup round advancement
- [x] `startNextFootballSeason` with promotion/relegation
- [x] Desktop: competition picker + “New season” CTA
- [ ] Later: rich penalties, final schema freeze

## v0.9 — Modular Data Packs & World Builder

- [x] Modular v0.9 schema (mandatory 7-layer `type`, `scope`, `links`, `exports`, `territories.json`, `pyramidId`, `canonicalId`)
- [x] New `@stadion-engine/pack-resolver` package (Kahn DAG, topological entity merge, fallbacks, and link resolution)
- [x] Multi-layer scheduler with minimum rest preference and `pyramidId`-isolated promotion/relegation
- [x] Deterministic 100% fictional procedural scope generator (`generateScopePack`) for unloaded child scopes
- [x] World Builder UI (`WorldBuilderStep`) and arbitrary-depth adaptive Mac Finder-style setup columns
- [x] SHA-256 save pack snapshots (`CampaignWorldManifest`) with informational disk integrity checks
- [x] Geographic Default World (`@stadion-engine/default-world`): all countries + `country`/`region`/`local` pyramid, clubs = toponyms, CC BY-SA 4.0

## v0.10 — In-process Rust engine

- [x] `stadion-core` / `stadion-football` crates with dense IDs, rayon-by-nation days, postcard+zstd saves
- [x] Desktop cutover: Rust-only campaign; TS Worker resolves packs only
- [x] Multi-nation playable lobby + light SeasonView hydrate
- [x] Real-world calendar rules (league Saturdays / cup Wednesdays, rest gaps, weekly cap)
- [x] Automatic knockout round advance (Copa do Brasil and similar)

## v0.11 — World generation in Rust

- [x] Materialize the default world, resolve packs, and generate scopes inside `stadion-football`, on the same dense IDs as the sim
- [x] Pack crest overrides in the Rust SeasonView hydrate
- [x] Multi-phase league advance in Rust
- [x] Start a campaign with no TypeScript Worker, no `slimPackForRust`, and no athlete JSON across the bridge
- [x] Desktop sends the seed, playable nations, and user packs; Rust builds the universe once

## v0.12 — Query views

- [x] Replace the full SeasonView with slice commands: one competition’s table, one club’s squad, one day’s fixtures
- [x] After each advance, the UI asks only for the slice on screen

## v0.13 — CLI simulation

- [x] Simulate one match and a full season from the CLI, on the same Rust engine as the desktop, with a fixed seed, to validate results
- [x] Devlog-readable report: the match, the season’s scores, and the final table

## v0.14 — Calendar, cups, and match screens

- [x] Brazilian calendar with date anchors: Supercopa, Taça Brasil, divisions, and round shape
- [x] Cup draws on the calendar, a followable ceremony, and cascading pots
- [x] Match center, day advance, competition rules, logos, and flags
- [x] Saves on schema 12; earlier campaigns need to be started again

## v0.15 — Visual UI adjustments

- [ ] Apply the new palette and mark (Dark-Pitch, cream white, lime) across the desktop screens
- [ ] Bring the splash, lobby, and in-game screens onto the same visual language

## v0.16 — Match tick in Rust

- [ ] Level 3 beside the Rust match engine, so the pitch shows the match already simulated
- [ ] `PitchView` consumes frames over IPC; the pitch drawing stays in React

## Sustainability

- [ ] After Milestone 2/3: GitHub Sponsors / Open Collective with spending transparency
- [x] Public roadmap and decisions (ADRs under `docs/adr/`)
