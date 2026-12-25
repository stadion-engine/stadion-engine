# Guia Mestre de Competições Internacionais — Stadion Engine (Cursor)

Este pacote define as competições globais de clubes e seleções usando apenas nomenclatura geográfica (`SA`, `EU`, `NA`, `AS`, `AF`, `OC`) e IDs livres de direitos de marca, compatível com as camadas de calendarização e coeficientes já criadas.

## Mapa de Arquivos

| Arquivo                                             | Papel                                                                                              |
| :-------------------------------------------------- | :------------------------------------------------------------------------------------------------- |
| `.cursor/rules/world-competitions.mdc`              | Regras travadas para o Cursor                                                                      |
| `data/world/club_world_cup.json`                    | Mundial de Clubes (`32` padrão / `48` opcional), ranking de 4 anos e teto de 2/país                |
| `data/world/intercontinental_club_cup.json`         | Copa Intercontinental anual (`6` campeões, alternância par/ímpar `AS`/`AF`, 2 modos de calendário) |
| `data/world/nations_world_cup.json`                 | Copa do Mundo de Seleções (`48`, 104 jogos, cotas `2026` e `2030+`)                                |
| `data/world/nations_intercontinental_playoff.json`  | Repescagem Intercontinental (`playoff_6` e `playoff_8` em 2 chaves de 4)                           |
| `data/world/youth_and_series_competitions.json`     | Mundial Sub-17 anual (`48`), Série Global de Amistosos e Supercopa `EU`×`SA`                       |
| `data/world/fixed_groups_schema_example.json`       | Contrato de preservação estrita de grupos fixos no carregamento de datapacks                       |
| `data/world/types/world_competitions_schema.ts`     | Contratos TypeScript estritos (zero `any`, usar `import type`)                                     |
| `docs/world/types/world_competitions_schema.ts`     | Cópia de especificação do mesmo contrato                                                           |
| `docs/world/rust/world_competitions_ref.rs`         | Referência Rust: alternância par/ímpar, pontuação 4 anos, `playoff_8` e validador de grupos fixos  |
| `data/world/scripts/validate_world_competitions.py` | Validador independente (somas, jogos, marcas, colisões, zero `any`)                                |
| `scripts/validate_world_competitions.py`            | Atalho para o validador do pacote                                                                  |
| `packages/data/src/world-competitions-schema.ts`    | Cópia do contrato usada pelo parser TypeScript                                                     |
| `packages/data/src/world-competitions.ts`           | Parser estrito dos JSON de `data/world/`                                                           |
| `crates/stadion-football/src/world_competitions.rs` | Motor das copas mundiais de clubes                                                                 |
| `docs/world/01_CLUB_WORLD_CUP.md`                   | Especificação do Mundial de Clubes                                                                 |
| `docs/world/02_INTERCONTINENTAL_CUP.md`             | Especificação da Copa Intercontinental                                                             |
| `docs/world/03_NATIONS_WORLD_CUP_AND_PLAYOFF.md`    | Especificação da Copa do Mundo de Seleções e Repescagem                                            |
| `docs/world/04_FIXED_GROUPS_AND_YOUTH_SERIES.md`    | Preservação de grupos fixos, janela Set/Out unificada, Sub-17 e séries                             |
