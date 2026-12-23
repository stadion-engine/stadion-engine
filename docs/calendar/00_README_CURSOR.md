# Guia Mestre de Calendarização — Stadion Engine (Referência para Cursor)

Este pacote organiza a calendarização global dos **199 países** em **3 camadas estritas de cima para baixo**, eliminando dependências circulares, colisões de datas e picos de processamento (_stutter_) na virada de temporada.

```text
Layer 0: Mundial (world_calendar.json)
   │  Define relógio gregoriano, 01-01 (tick), 07-01 (rollover mundial)
   │  e reserva Datas Internacionais + Intercontinental + Copa do Mundo / Mundial de Clubes.
   ▼
Layer 1: Continental (continental_calendars.json)
   │  Cado continente (6) define sua própria virada distinta e reserva janelas
   │  continentais evitando 100% da Layer 0 (incluindo buffers de liberação).
   ▼
Layer 2: Nacional (national_overrides.json + national_fallback_ranges.json)
      60 países principais obrigatórios com datas fixas e viradas únicas.
      ~139 países restantes recebem virada distribuída via hash FNV-1a
      (teto máximo: 5 países/dia) evitando reservas continentais e mundiais.
```

## Mapa de Arquivos deste Pacote

| Arquivo                                           | Camada | Papel no Repositório                                                                             |
| :------------------------------------------------ | :----: | :----------------------------------------------------------------------------------------------- |
| `.cursor/rules/calendar-hierarchy.mdc`            |  Meta  | Regra direta para o Cursor não violar precedência nem invariantes                                |
| `docs/calendar/00_README_CURSOR.md`               |  Meta  | Este índice + ordem de implementação + prompt pronto para o Cursor                               |
| `docs/calendar/01_WORLD_CALENDAR.md`              |   0    | Data-base mundial, 01-01 vs 07-01, reservas internacionais e torneios quadrienais                |
| `docs/calendar/02_CONTINENTAL_CALENDARS.md`       |   1    | Viradas e janelas reservadas de Europa, América do Sul, Ásia, África, América do Norte e Oceania |
| `docs/calendar/03_NATIONAL_AND_ROLLOVER.md`       |   2    | Algoritmo de staggering, bitset `[u64; 6]` e resolução de conflitos                              |
| `docs/calendar/04_KEY_COUNTRIES_AND_FALLBACKS.md` |   2    | Tabela dos 60 países fixos + 13 perfis de fallback (soma = 199)                                  |
| `data/world_calendar.json`                        |   0    | Fonte única da verdade para camada mundial                                                       |
| `data/continental_calendars.json`                 |   1    | Fonte única da verdade para os 6 continentes                                                     |
| `data/national_overrides.json`                    |   2A   | 60 países obrigatórios com rollover e janelas travadas                                           |
| `data/national_fallback_ranges.json`              |   2B   | Ranges de fallback por continente/clima para países sem override                                 |
| `types/calendar_schema.ts`                        | Tipos  | Contratos TypeScript estritos (sem `any`, com `export type`)                                     |
| `rust/calendar_bitset.rs`                         | Núcleo | Implementação de referência de `YearMask([u64; 6])` e `assign_fallback_rollover`                 |
| `scripts/validate_calendar_stack.py`              |   QA   | Validador automatizado multi-ano (2026–2030)                                                     |

## Ordem Exata de Implementação (Checklist para o Cursor)

1. Copiar `data/*.json`, `types/calendar_schema.ts`, `rust/calendar_bitset.rs` e `.cursor/rules/calendar-hierarchy.mdc` para o repositório.
2. Carregar `world_calendar.json` e construir `world_mask: YearMask` para `currYear` e `nextYear`.
3. Carregar `continental_calendars.json`, construir `continent_mask[continent]` e fazer _assert_ `world_mask.intersects(continent_mask) == false` para janelas de clubes.
4. Para cada país em `datapack`:
   - Se existir em `national_overrides.json`, usar `rolloverDate`, `seasonWindow` e `blackoutWindows` diretamente.
   - Se não existir, selecionar seu perfil em `national_fallback_ranges.json` e rodar `assign_fallback_rollover(countryCode, validDays, &mut dayLoads, 5)`.
5. Agendar jogos domésticos dentro de `[seasonWindow.start, seasonWindow.end]` evitando `world_mask | continent_mask | blackout_mask`, respeitando a exceção para não-participantes em meio de semana continental.
6. Rodar `python3 scripts/validate_calendar_stack.py` sempre que qualquer data ou país for editado.

## Prompt Curto Pronto para Colar no Cursor

```text
Leia .cursor/rules/calendar-hierarchy.mdc, docs/calendar/00_README_CURSOR.md e os arquivos em data/.
Refatore o carregador de calendário seguindo estritamente a ordem Mundial -> Continental -> Nacional:
1) Separe tick gregoriano (01-01) do rollover mundial (07-01) e do rollover individual de cada país.
2) Construa máscaras [u64; 6] (baseadas em rust/calendar_bitset.rs) mantendo currYear e nextYear ativos.
3) Resolva países em national_overrides.json primeiro e use national_fallback_ranges.json com fnv1a_32 e cap=5 para os demais.
4) Garanta que nenhum fixture doméstico caia em datas internacionais/Copa/Mundial ou em janelas continentais de clubes participantes.
5) Ao final, valide mantendo os contratos de types/calendar_schema.ts (sem any, com import type).
```
