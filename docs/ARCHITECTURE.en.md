# Architecture

> [Português](ARCHITECTURE.md) | **English**

## Layers

```text
Presentation (Tauri/Electron + React)          <- Milestone 3
        | IPC / async messages
Sport packs (football, then others)
        | implement the SportPack interface
Kernel (agnostic, headless, TypeScript)
        | Repositories
Persistence (SQLite) + Data Packs (JSON/CSV)
```

Dependency rules:

- `sports/*` depends on `kernel`; **the kernel never imports a sport pack**.
- No core package imports UI or touches the disk directly. Persistence enters through repository interfaces.

## What lives where

| Kernel (agnostic)                              | Sport pack (specific)                 |
| :--------------------------------------------- | :------------------------------------ |
| Seeded RNG                                     | Athlete attributes                    |
| Calendar, competitions, tie-breakers           | Positions and line-ups                |
| Entities: participant, athlete, fixture        | Tactics                               |
| Development, decline, injuries (parameterized) | Match model (`MatchEngine`)           |
| Contracts, finances, market                    | Sport calibration and statistics      |
| Procedural generation (structure)              | Sport distributions (names, profiles) |
| Persistence and Data Packs                     | Extra sport schema in Data Packs      |

Kernel vocabulary: _participant_, _athlete_, _fixture_, _score_, _round_. Terms like "goal", "line-up", and "regulation time" exist only inside the sport pack.

Desktop UI: identity and tokens in [`design-system.en.md`](design-system.en.md) (ADR [`0006`](adr/0006-design-system.en.md)).

## Core conventions

- Pure functions: `(state, input, rng) => newState`.
- All randomness comes from an injected `Rng`, never `Math.random()`.
- State is JSON-serializable (no classes with hidden behavior).
- Engine and sport pack versions are recorded in the save for reproducibility.

## Central interfaces (draft)

```ts
export interface SportPack<TSheet = unknown, TResult extends MatchOutcome = MatchOutcome> {
  readonly id: string; // "football"
  readonly version: string;
  readonly matchEngine: MatchEngine<TSheet, TResult>;
  readonly competitionRules: CompetitionRules; // points per win, tie-breakers, etc.
  readonly athleteModel: AthleteModel; // attributes, development, positions
  generators: SportGenerators; // sport procedural generation
}

export interface MatchEngine<TSheet, TResult extends MatchOutcome> {
  readonly id: string;
  readonly version: string;
  simulate(input: MatchInput<TSheet>, rng: Rng): TResult;
}

// The kernel only needs enough to build tables and calendars.
export interface MatchOutcome {
  scores: Record<ParticipantId, number>;
  winner?: ParticipantId | "draw";
}
```

New fidelity levels (Level 2, 3) are new `MatchEngine` implementations. New sports are new `SportPack`s.

> Interfaces validated in Milestone 6 with `sports/basketball`. Guide: [`sport-packs.en.md`](sport-packs.en.md). ADR: [`adr/0005-second-sport.en.md`](adr/0005-second-sport.en.md).

## Football model, Level 1 (draft)

1. For each team, compute `atk` and `def` as weighted averages of starters' attributes by sector.
2. Expected goals:

```text
λ_home = G_base * exp(k * (atk_home - def_away)) * H
λ_away = G_base * exp(k * (atk_away - def_home)) / H
```

- `G_base` ≈ 1.3 goals per team (calibratable)
- `k` controls sensitivity to strength difference
- `H` ≈ 1.10 to 1.15 (home advantage)

3. Sample goals from Poisson using `Rng`.
4. Distribute goals and other events (shots, cards) across minutes with realistic weights.
5. Calibrate `G_base`, `k`, and `H` with the batch script until Milestone 1 metrics are met.

Details live in [`football-match-model.en.md`](football-match-model.en.md).

## Minimal data model

| Entity             | Main fields                                                                                                       |
| :----------------- | :---------------------------------------------------------------------------------------------------------------- |
| Athlete            | id, name, birth date, positions, attributes (sport pack), CA, PA, contract, form, fatigue, consistency?, bigGame? |
| Participant (club) | id, name, reputation, squad, default strategy, finances                                                           |
| Competition        | id, format (`roundRobin` \| `knockout`), participants, tie-breaks, optional `tier` / promo-relegation slots       |
| Fixture            | id, competition, round, participants, result, optional `scheduledOn`                                              |

In football the universe holds `competitions[]`; the campaign keeps a flat `fixtures` list (with `competitionId`) and `standingsByCompetitionId`. The daily calendar is global: leagues on weekend slots, cups midweek, never double-booking a club on the same day. End of season → `startNextFootballSeason` applies promotion/relegation and rebuilds the schedule.

Hidden athlete traits: `consistency` and `bigGame` (0–100, optional; default 50). In football, consistency dampens form drift; big-game temperament scales readiness with match “occasion” (reputation + table places).

## Data Packs (sketch)

- A directory or `.zip` with `manifest.json` (name, schema version, sport, license, author) and files such as `athletes.csv`, `teams.csv`, `competitions.json`.
- The manifest `sport` field selects which sport pack interprets the attributes.
- Validator in the `data` package with readable errors.
- Schema v1 is documented in [`data-packs.en.md`](data-packs.en.md). It may still evolve.
