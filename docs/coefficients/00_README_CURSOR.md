# Guia Mestre de Coeficientes Continentais — Stadion Engine (Referência para Cursor)

Este pacote especifica o sistema de **ranking de países, ranking esportivo de clubes, ranking de premiação e lista de acesso** dos **199 países** nos **6 continentes geográficos** (`SA`, `EU`, `NA`, `AS`, `AF`, `OC`), **100% livre de nomes com direitos de marca** e alinhado às regras já definidas no pacote de calendarização.

```text
Partidas Continentais Concluídas (por edição / competição)
   │
   ▼
Acúmulo em Milésimos inteiros (u32, 1,000 = 1000)
   ├── countryRanking (por país; com ou sem divisor N; janela de 4, 5 ou 8 anos)
   ├── clubSportRanking (por clube; potes, cabeças de chave e rebalanceamento)
   └── clubPrizeRanking (opcional; apenas Europa, janela de 10 anos, só financeiro)
   │
   ▼
Snapshot na Virada Continental (SA 01-05 · OC 01-10 · NA 06-16 · EU 06-20 · AS 06-25 · AF 06-28)
   │
   ▼
Lista de Acesso com Defasagem (lagYears: 1 -> temporada T lê snapshot até T-2)
   │
   ▼
Pipeline de Rebalanceamento (vagas de desempenho sazonal na EU + detentores de título + cascata)
   │
   ▼
Inscrições passadas ao Agendador (competition_windows em crates/stadion-football/src/continental_calendar.rs)
```

## Mapa de Arquivos deste Pacote

| Arquivo                                                      | Papel no Repositório                                                             |
| :----------------------------------------------------------- | :------------------------------------------------------------------------------- |
| `.cursor/rules/continental-coefficients.mdc`                 | Regra direta para o Cursor travar nomenclatura, aritmética e invariantes         |
| `docs/coefficients/00_README_CURSOR.md`                      | Este índice, checklist de integração e prompt pronto para o Cursor               |
| `docs/coefficients/01_EUROPE_COEFFICIENTS.md`                | Especificação completa do modelo da Europa (`EU`, 55 países, 3 níveis)           |
| `docs/coefficients/02_SOUTH_AMERICA_AND_OTHERS.md`           | Modelos de `SA` (12), `AS` (44), `AF` (46), `NA` (31) e `OC` (11)                |
| `docs/coefficients/03_ENGINE_ARCHITECTURE_AND_EDGE_CASES.md` | Arquitetura dirigida a dados em Rust, bootstrap, casos de borda e testes         |
| `data/coefficients/coefficient_rules.json`                   | Regras declarativas de pontuação, bônus, janelas e pesos dos 6 continentes       |
| `data/coefficients/access_list_bands.json`                   | Faixas de vagas por posição no ranking (soma = 199 países)                       |
| `data/coefficients/continent_membership_rules.json`          | Alocação geográfica (`GUY`/`SUR`->`SA`, `AUS`->`OC`, `KAZ`->`AS`) e zonas        |
| `data/coefficients/initial_seed_coefficients.json`           | Pesos relativos ilustrativos para o ano inicial de um save novo                  |
| `data/coefficients/types/coefficient_schema.ts`              | Contratos TypeScript estritos (sem `any`, com `export type`)                     |
| `data/coefficients/rust/coefficients_ref.rs`                 | Referência Rust de `MilliPoints(u32)`, truncamento, piso e desempates            |
| `data/coefficients/scripts/validate_coefficients.py`         | Validador de contas, marcas proibidas, 199 países e simulação de rebalanceamento |

## Ordem de Implementação (Checklist)

1. Copiar `.cursor/rules/continental-coefficients.mdc`, `docs/coefficients/` e `data/coefficients/` (incluindo `data/coefficients/types/coefficient_schema.ts`, `data/coefficients/rust/coefficients_ref.rs` e `data/coefficients/scripts/validate_coefficients.py`) para o repositório.
2. Integrar `data/coefficients/rust/coefficients_ref.rs` como módulo `crates/stadion-football/src/coefficients.rs` (sem criar ramos _hardcoded_ por continente fora dos JSONs).
3. Persistir no save o buffer histórico de `country_season_coeff` e `club_season_coeff` (mantendo no máximo `max(windowYears)` temporadas + 1 temporada de defasagem; 10 temporadas para `clubPrizeRanking` na `EU`).
4. Acionar `snapshot_and_rebalance(continent_id, season_year)` na data de virada de cada continente definida em `continental_calendars.json`.
5. Alimentar o montador de chaves e potes das competições continentais (`competition_windows`) com as vagas resolvidas e o `clubSportRanking`.
6. Executar `python3 data/coefficients/scripts/validate_coefficients.py` e o teste existente de 20 edições de `continental_calendar.rs`.

## Prompt Completo Pronto para Colar no Cursor

```text
Leia .cursor/rules/continental-coefficients.mdc, docs/coefficients/00_README_CURSOR.md,
docs/coefficients/01_EUROPE_COEFFICIENTS.md, docs/coefficients/02_SOUTH_AMERICA_AND_OTHERS.md
e os arquivos em data/coefficients/.

Implemente o sistema de coeficientes continentais e lista de acesso em
crates/stadion-football/src/coefficients.rs seguindo estritamente estas diretrizes:
1) Respeite 100% da nomenclatura geográfica (SA, EU, NA, AS, AF, OC) e os IDs de
   competições já usados em crates/stadion-football/src/continental_calendar.rs.
   NÃO introduza nomes com direitos de marca em código, testes, JSON ou UI.
2) Use aritmética inteira em milésimos (u32, 1,000 = 1000) com truncamento para baixo
   (baseado em data/coefficients/rust/coefficients_ref.rs). Proibido usar float no ranking final.
3) Torne o motor dirigido a dados lendo data/coefficients/coefficient_rules.json,
   data/coefficients/access_list_bands.json e data/coefficients/continent_membership_rules.json
   (incluindo GUY/SUR em SA, AUS em OC e KAZ em AS/west).
4) Separe os 3 rankings da EU (país 5 anos com lag 1; clube esportivo 5 anos com piso
   de 20% do país e sem pontos de repescagem do mata-mata; clube premiação 10 anos).
5) Suporte pesos anuais decrescentes (AS 8 anos [1.0..0.3], AF 5 anos [5..1] por fase
   máxima sem divisor), divisão zonal Oeste/Leste em AS e árvore sub-regional em NA.
6) Dispare snapshot e rebalanceamento exclusivamente na virada de cada continente
   (SA 01-05, OC 01-10, NA 06-16, EU 06-20, AS 06-25, AF 06-28).
7) Respeite os tipos estritos de data/coefficients/types/coefficient_schema.ts (sem any, com import type).
8) Não quebre nenhuma janela de competition_windows nem o teste das 20 edições (2026-2045).
9) Ao terminar, rode os testes Rust e valide os dados com python3 data/coefficients/scripts/validate_coefficients.py.
```
