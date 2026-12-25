# ADR 0009: Native Rust simulation engine (v0.10)

> [Português](0009-rust-sim-engine.md) | **English**

**Status:** accepted  
**Date:** 2026-12-17

## Context

Through v0.9 the football sim runs in a TypeScript Web Worker. Large worlds (tens/hundreds of countries, ~200k athletes) make JSON round-trips and JS object graphs the bottleneck for day advance and parallelism.

## Decision

1. Rewrite the **football** engine in Rust (`crates/stadion-core`, `crates/stadion-football`), served by **Tauri commands** (not WASM-in-Worker).
2. Rust **loads the full universe into memory once**; TS only invokes coarse commands (`advance_days`, `get_standings`, `get_team_detail`, …) and receives **view slices**.
3. Datapack string IDs are **interned once** to dense `u32` indices over contiguous `Vec`s — no `HashMap<String, …>` on the hot path.
4. Domestic matchdays parallelize by country with **rayon**; transfer / international-window / continental days stay sequential.
5. Saves use **`postcard` + `zstd`** (magic + `schema_version`), not full-world JSON.
6. Playable scope: `playableNationIds` (MVP = managed club’s nation; later multi-select and in-save toggle). The rest of the world still simulates.

## Consequences

- The TS Worker is no longer the source of truth on desktop (see updated ADR 0004).
- Pack-resolver / default-world / UI stay TypeScript for the first cut.
- Engine contributors need Rust; CI runs `cargo test` / `clippy` on the crates.
- Legacy Worker JSON saves are rejected in the first cut (`engineBackend: "rust"`).

## Open items

- [x] Desktop cutover: Rust-only sim; TS Worker kept for pack resolve only
- [x] Multi-nation playable UI (lobby + in-save)
- [x] Knockout advancement + calendar spacing (league weekends / cup midweeks, rest gaps)
- [x] v0.11: pack crest overrides in the Rust SeasonView hydrate
- [x] v0.11: multi-phase league advance in Rust
- [ ] Residual market parity (edge cases)
