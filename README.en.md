# Stadion Engine

> [Português](README.md) | **English**

Open-source **sports management simulation** engine: deterministic, headless, and extensible via _sport packs_. Football is the first sport; basketball validates the abstraction.

> **Status:** pre-alpha. Not a full playable product yet. Engine **Milestones 0–7** (kernel, football L1–L3, season, saves, Tauri UI, market, Data Packs, basketball) are already in the tree — see the [ROADMAP](ROADMAP.en.md).

## What it is

- A sport-agnostic **kernel** (seeded RNG, calendar, competitions, progression, finances, transfer market).
- **Sport packs**: sport-specific modules (match, attributes, tactics, positions). Includes `football` and `basketball`.
- A procedural **fictional universe** (clubs, athletes, and competitions generated from a _seed_).
- An open **Data Pack** format so the community can create and share databases.

## What it is NOT

- It does not contain code, assets, trademarks, or databases from any other game.
- It does not distribute real names, crests, or league licenses. That belongs to user-created Data Packs.
- It is not affiliated with any sports software game or company.

## Principles

1. **Determinism:** same _seed_ + same version = same result.
2. **Pure core:** functions take state and return new state, with no hidden I/O.
3. **Agnostic kernel:** no "goal" or "line-up" in the kernel; it speaks in participants, scores, and fixtures.
4. **Transparency:** model formulas are documented under `docs/`.
5. **Data-driven calibration:** every model change is validated by batch simulation.
6. **Clean-room:** code written from scratch, with no reverse engineering of third-party software.

## Getting started

```bash
git clone <repo-url>
cd "Stadion Engine"   # or your clone folder name
pnpm install

# Football (TypeScript engine)
pnpm sim --sport football --seed 42 --teams 20
pnpm sim --sport football --seed 42 --teams 10 --seasons 20
pnpm sim --sport football --seed 42 --teams 8 --save demo
pnpm sim --list-saves
pnpm sim --load demo

# Desktop Rust engine (`stadion` on PATH via scripts/stadion)
stadion sim match --seed 42 --nation BRA
stadion sim season --seed 42 --nation BRA
stadion sim season --seed 42 --nation BRA --competition bra_serie_a
stadion sim season --seed 42 --nation BRA --seasons 100
stadion sim season --seed 42 --nation BRA --markdown --out season.md

# Data Packs
pnpm sim --validate-pack packages/data/fixtures/sample-fictional
pnpm sim --sport football --pack packages/data/fixtures/sample-fictional --seed 42

# Basketball
pnpm sim --sport basketball --seed 42 --teams 10

# Calibration
pnpm calibrate:football
pnpm calibrate:basketball

# Desktop (browser)
pnpm desktop:dev
```

## Structure

```text
apps/
  desktop/              # Tauri 2 + React (table, line-up, tactics, L3 pitch)
packages/
  kernel/               # RNG, calendar, table, market (agnostic)
  sports/
    football/           # L1–L3, season, market AI
    basketball/         # SportPack proof + calibration
  data/                 # Data Pack schemas / validators / fixtures
  persist/              # SQLite (node:sqlite)
  i18n/                 # i18next (en, pt)
  cli/                  # pnpm sim
docs/                   # architecture, models, ADRs, guides
```

Useful docs: [architecture](docs/ARCHITECTURE.en.md), [design system](docs/design-system.en.md), [how to test](docs/testing.en.md), [Data Packs](docs/data-packs.en.md), [sport packs](docs/sport-packs.en.md), [football model](docs/football-match-model.en.md), [basketball model](docs/basketball-match-model.en.md), [open-source checklist](docs/open-source-checklist.en.md).

Native desktop:

```bash
pnpm desktop:tauri dev    # needs Rust + WebKitGTK 4.1 on Linux
```

System deps (Linux/macOS/Windows): [CONTRIBUTING.md](CONTRIBUTING.md#desktop-app-tauri).

Packages live under the `@stadion-engine/*` scope (pnpm workspaces).

## License

- **Code:** [GNU AGPL-3.0-or-later](LICENSE)
- **Official fictional universe and Data Packs:** [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

## Support the project

There is no donation campaign yet. When a playable milestone lands, the project will open GitHub Sponsors and/or Open Collective with public accountability. Donations support maintenance and **do not create obligations for deadlines or features**.
