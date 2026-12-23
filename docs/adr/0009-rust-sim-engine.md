# ADR 0009: Motor de simulação nativo em Rust (v0.10)

> **Português** | [English](0009-rust-sim-engine.en.md)

**Status:** aceito  
**Data:** 2026-12-17

## Contexto

Até à v0.9 a simulação de futebol corre num Web Worker TypeScript. Em mundos grandes (dezenas/centenas de países, ~200k atletas) o custo de serialização JSON e o modelo de objectos JS limitam o avanço de dia e o paralelismo.

## Decisão

1. Reescrever o motor de **futebol** em Rust (`crates/stadion-core`, `crates/stadion-football`), servido por **comandos Tauri** (não WASM-in-Worker).
2. O Rust **carrega o universo completo em memória** uma vez; o TS só chama comandos grossos (`advance_days`, `get_standings`, `get_team_detail`, …) e recebe **recortes de vista**.
3. IDs de datapack (`"bra-porto-alegre-fc"`) são **internados uma vez** para `u32` densos que indexam `Vec`s contíguos — sem `HashMap<String, …>` no hot path.
4. Dias domésticos paralelizam por país com **rayon**; transferências / datas internacionais / continentais ficam sequenciais.
5. Saves em **`postcard` + `zstd`** (magic + `schema_version`), não JSON de mundo inteiro.
6. Âmbito jogável: `playableNationIds` (MVP = nação do clube gerido; depois multi-select e toggle in-save). O resto do mundo continua simulado.

## Consequências

- O Worker TS deixa de ser a fonte de verdade no desktop (ver ADR 0004 actualizado).
- Pack-resolver / default-world / UI permanecem em TypeScript no primeiro corte.
- Contribuição ao motor exige Rust; CI passa a correr `cargo test` / `clippy` nos crates.
- Saves legados JSON do Worker não são carregados no primeiro corte (`engineBackend: "rust"`).

## Pendências

- [x] Cutover desktop: sim só Rust; Worker TS só resolve packs
- [x] UI multi-país jogável (lobby + in-save)
- [x] Avanço de mata-mata + calendarização (liga fim de semana / copa meio de semana, descanso)
- [x] v0.11: overrides de crest do pack no hydrate Rust da SeasonView
- [x] v0.11: fases de liga multi-etapa no Rust
- [ ] Paridade residual de market (edge cases)
