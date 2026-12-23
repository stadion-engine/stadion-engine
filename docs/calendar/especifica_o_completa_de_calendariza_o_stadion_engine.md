# Especificação Completa de Calendarização Top-Down — Stadion Engine

Este documento consolida toda a arquitetura, regras de precedência, tabelas de referência e validações da calendarização global dos **199 países** do **Stadion Engine** (`schemaVersion: 2`), estruturada rigorosamente de cima para baixo:

```text
Layer 0: Mundial (data/world_calendar.json)
   │  Define relógio gregoriano, 01-01 (tick), 07-01 (rollover mundial)
   │  e reserva Datas Internacionais + Intercontinental + Copa do Mundo / Mundial de Clubes.
   ▼
Layer 1: Continental (data/continental_calendars.json)
   │  Cado continente (6) define sua própria virada distinta e reserva janelas
   │  continentais evitando 100% da Layer 0 (incluindo buffers de liberação).
   ▼
Layer 2: Nacional (data/national_overrides.json + data/national_fallback_ranges.json)
      60 países principais obrigatórios com datas fixas e viradas únicas.
      139 países restantes recebem virada distribuída via hash FNV-1a
      (teto máximo: 5 países/dia) evitando reservas continentais e mundiais.
```

---

## 1. Camada 0 — Calendário Mundial (`data/world_calendar.json`)

Esta camada é a raiz imutável da calendarização. Todas as datas abaixo são presets canônicos recorrentes (`MM-DD` fixos ou regra `year % 4`).

### 1.1 Separação Obrigatória de Eventos de Virada

Um dos erros mais comuns em simuladores globais é misturar três eventos distintos na mesma data. No Stadion Engine eles são **estritamente separados**:

| Evento                                                  |    Data     | O que FAZ                                                                                                                                     | O que NÃO FAZ                                                                                                |
| :------------------------------------------------------ | :---------: | :-------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------- |
| **`globalCalendarYearTick`**                            | **`01-01`** | Avança o ano gregoriano `Y -> Y+1`, aloca o próximo bitset anual (`nextYear`) e checa ano bissexto (`365` vs `366`).                          | **NÃO** reinicia ligas, **NÃO** encerra contratos, **NÃO** promove/rebaixa clubes.                           |
| **`worldFootballSeasonRollover`**                       | **`07-01`** | Fecha rótulo global `Y-1/Y`, tira snapshot de ranking mundial, atualiza ciclos quadrienais e fornece data-âncora contratual padrão (`06-30`). | **NÃO** dispara virada de elenco/base dos 199 países (cada país usa seu próprio `rolloverDate` distribuído). |
| **`continentalRolloverDate` / `national rolloverDate`** | Escalonado  | Executa promoção/rebaixamento, prêmios, geração de base, aposentadorias e sorteio de tabela daquele continente/país.                          | Nunca bloqueia o tick global nem reinicia outro país.                                                        |

### 1.2 Hierarquia de Precedência (`0` vence tudo)

| Prioridade | Camada                             | Escopo                                                                                                                                                                                  |
| :--------: | :--------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|    `0`     | Torneios Mundiais Quadrienais      | Copa do Mundo de Seleções e Mundial de Clubes (32 clubes)                                                                                                                               |
|    `1`     | Janelas Internacionais Anuais      | 5 janelas obrigatórias com buffer de liberação (`-2d`) e recuperação (`+1d`)                                                                                                            |
|    `2`     | Copa Intercontinental              | Reserva rígida para participantes; macia global (evita finais continentais em dez)                                                                                                      |
|    `3`     | Torneios Continentais de Seleções  | Copa de Seleções da Europa, Copa de Seleções da América do Sul, Copa de Seleções da Ásia, Copa de Seleções da África, Copa de Seleções da América do Norte, Copa de Seleções da Oceania |
|    `4`     | Competições Continentais de Clubes | Europa (3 tiers), América do Sul (2), Ásia (3), África (2), América do Norte (1+3 sub-reg), Oceania (1)                                                                                 |
|    `5`     | Ligas Nacionais Principais         | Séries / divisões nacionais (evitam `0..4`, salvo exceção de não-participantes)                                                                                                         |
|    `6`     | Copas Nacionais e Estaduais        | Encaixadas nos buracos restantes                                                                                                                                                        |

### 1.3 Janelas Reservadas Mundiais

| ID                                  |    Janela Base    |         Regra / Buffer          | Escopo                                                           |
| :---------------------------------- | :---------------: | :-----------------------------: | :--------------------------------------------------------------- |
| `WORLD_INTL_MAR`                    | `03-20` → `03-31` |  `-2d / +1d` (`03-18`→`04-01`)  | Bloqueio rígido global                                           |
| `WORLD_INTL_JUN`                    | `06-01` → `06-12` |  `-2d / +1d` (`05-30`→`06-13`)  | Bloqueio rígido global                                           |
| `WORLD_INTL_SEP`                    | `09-01` → `09-11` |  `-2d / +1d` (`08-30`→`09-12`)  | Bloqueio rígido global                                           |
| `WORLD_INTL_OCT`                    | `10-06` → `10-16` |  `-2d / +1d` (`10-04`→`10-17`)  | Bloqueio rígido global                                           |
| `WORLD_INTL_NOV`                    | `11-10` → `11-20` |  `-2d / +1d` (`11-08`→`11-21`)  | Bloqueio rígido global                                           |
| `WORLD_INTERCONTINENTAL_FINAL_SLOT` | `12-10` → `12-19` |           `-1d / +2d`           | Rígido p/ participantes / reserva continental                    |
| `WORLD_CLUB_WORLD_CUP`              | `06-14` → `07-13` | `year % 4 == 1` (2025, 2029...) | `crossRolloverTournament: true` (adia rollover de clubes ativos) |
| `WORLD_NATIONS_WORLD_CUP`           | `06-11` → `07-19` | `year % 4 == 2` (2026, 2030...) | `crossRolloverTournament: true` (absorve `WORLD_INTL_JUN`)       |

### 1.4 Restrições Globais de Rollover Nacional

- `forbiddenNationalRolloverDates`: `["01-01", "07-01"]` (+ todas as 6 viradas continentais).
- `maxCountriesPerRolloverDay`: **`5`** países/dia (alvo recomendado: `2–4`).
- `minPreSeasonDays`: **`14`** dias entre `rolloverDate` e `seasonWindow.start`.
- `minOffSeasonDays`: **`14`** dias entre `seasonWindow.end` e `rolloverDate`.

---

## 2. Camada 1 — Calendários Continentais (`data/continental_calendars.json`)

Nenhum continente divide sua data de virada com outra nem com `01-01` ou `07-01`. Todas as janelas de clubes possuem **zero sobreposição** com as datas internacionais (+ buffers) e Intercontinental no período **2026–2030**.

| Continente           | Ciclo Padrão    | Virada Continental |    Janela Base    |      Tiers      | Pausa Continental | Torneio de Seleções                                               |
| :------------------- | :-------------- | :----------------: | :---------------: | :-------------: | :---------------: | :---------------------------------------------------------------- |
| **América do Sul**   | `calendar_year` |    **`01-05`**     | `02-01` → `12-05` |        2        |         —         | Copa de Seleções da América do Sul: `06-15`→`07-14` (`mod4==0`)   |
| **Oceania**          | `calendar_year` |    **`01-10`**     | `01-20` → `12-10` |        1        |         —         | Copa de Seleções da Oceania: `06-15`→`06-30` (`mod4==0`)          |
| **América do Norte** | `cross_year`    |    **`06-16`**     | `07-20` → `05-29` | 1 (+3 sub-reg)  |         —         | Copa de Seleções da América do Norte: `06-14`→`07-06` (`mod2==1`) |
| **Europa**           | `cross_year`    |    **`06-20`**     | `07-07` → `05-29` |        3        |  `12-15`→`01-18`  | Copa de Seleções: `06-14`→`07-14` (`mod4==0`)                     |
| **Ásia**             | `cross_year`    |    **`06-25`**     | `08-01` → `05-24` | 3 (Leste/Oeste) |  `12-10`→`01-31`  | Copa de Seleções da Ásia: `01-07`→`02-08` (`mod4==3`)             |
| **África**           | `cross_year`    |    **`06-28`**     | `08-15` → `05-29` |        2        |         —         | Copa de Seleções da África: `01-10`→`02-10` (`mod2==1`)           |

> **Nota (2029):** `NA_NATIONS_CUP` (`year % 2 == 1`) coincide 23 dias com `WORLD_CLUB_WORLD_CUP` (`year % 4 == 1`). O motor trata via prioridade `0` ou overlay de convocação.

---

### 2.1 Regras Aplicadas pelo Motor às Janelas de Clubes

- **Toda rodada tem janela:** fase de grupos, fase de liga e mata-mata de cada competição continental são jogados dentro de uma janela reservada, no mapa rodada → janela de `02_CONTINENTAL_CALENDARS.md` (seção 4). A Oceania joga grupos, semifinais e final dentro de `OC_MAIN_TOURNAMENT`.
- **Torneio de seleções sobre janela de clubes:** a janela termina mais tarde pelos dias que perdeu, até a véspera da próxima janela de clubes ou data mundial (2027: `AF_GS_5_6` e `AS_GS_L1_7_8`).
- **Edição de outro ano:** a edição definida antes da virada, ou que atravessa a virada, usa as janelas do ano da própria edição.

### 2.2 Final Continental e Calendário Nacional

A liga nacional termina na semana anterior à final continental, e a final da copa nacional é no domingo da semana seguinte, **somente quando a final continental fica a até 45 dias do fim natural** da competição nacional. Fora disso o país mantém o calendário próprio. Se o domingo da copa cair em data mundial, a final da copa é jogada antes da final continental. Detalhes em `03_NATIONAL_AND_ROLLOVER.md` (seção 5).

## 3. Camada 2 — Virada Nacional Distribuída & Fallback

### 3.1 Árvore de Decisão por País

1. Se `countryCode` existe em `data/national_overrides.json` → usa configuração fixa (`rolloverDate`, `seasonWindow`, `blackoutWindows`, `rules`).
2. Caso contrário → mapeia para um perfil em `data/national_fallback_ranges.json` e distribui `rolloverDate` via `fnv1a_32(countryCode)` com sondagem linear e suavização local (`+0..+3`), respeitando o teto de **`5` países/dia**.

### 3.2 Máscara Anual em `[u64; 6]` (384 bits)

Mantenha sempre `currYear` e `nextYear` ativos em memória:

```text
world_mask          = international_windows_with_buffers | quadrennial_active_mask | intercontinental_mask
continent_mask[C]      = union(reservedMatchWindows of continent C)
national_block[N]   = world_mask | continent_mask[N.continent] | blackout_masks[N]
club_busy[club]     = national_block[club.country] | existing_fixtures_with_rest_buffer
```

### 3.3 Os 60 Países Principais Obrigatórios (`data/national_overrides.json`)

| Código | País                   |      Conf.       | Ciclo                     | Formato                |   Virada    |     Janela      | Pausa/Blackout  |
| :----- | :--------------------- | :--------------: | :------------------------ | :--------------------- | :---------: | :-------------: | :-------------: |
| `BRA`  | Brasil                 |  América do Sul  | `calendar_year`           | `league_round_robin`   | **`12-26`** | `01-12`→`12-08` |        —        |
| `ARG`  | Argentina              |  América do Sul  | `apertura_clausura_civil` | `apertura_clausura`    | **`01-03`** | `01-22`→`12-14` |        —        |
| `URY`  | Uruguai                |  América do Sul  | `calendar_year`           | `apertura_clausura`    | **`01-07`** | `02-01`→`12-06` |        —        |
| `COL`  | Colômbia               |  América do Sul  | `apertura_clausura_civil` | `apertura_clausura`    | **`01-08`** | `01-24`→`12-12` |        —        |
| `CHL`  | Chile                  |  América do Sul  | `calendar_year`           | `league_round_robin`   | **`01-12`** | `02-06`→`12-04` |        —        |
| `PRY`  | Paraguai               |  América do Sul  | `apertura_clausura_civil` | `apertura_clausura`    | **`01-04`** | `01-20`→`12-05` |        —        |
| `ECU`  | Equador                |  América do Sul  | `calendar_year`           | `league_split`         | **`01-14`** | `02-14`→`12-10` |        —        |
| `PER`  | Peru                   |  América do Sul  | `apertura_clausura_civil` | `apertura_clausura`    | **`01-16`** | `01-30`→`11-28` |        —        |
| `BOL`  | Bolívia                |  América do Sul  | `calendar_year`           | `group_knockout`       | **`01-18`** | `02-15`→`12-12` |        —        |
| `VEN`  | Venezuela              |  América do Sul  | `apertura_clausura_civil` | `apertura_clausura`    | **`01-06`** | `01-28`→`12-01` |        —        |
| `ENG`  | Inglaterra             |      Europa      | `cross_year`              | `league_round_robin`   | **`06-22`** | `08-08`→`05-24` |        —        |
| `ESP`  | Espanha                |      Europa      | `cross_year`              | `league_round_robin`   | **`06-23`** | `08-14`→`05-25` | `12-22`→`01-02` |
| `DEU`  | Alemanha               |      Europa      | `cross_year`              | `league_round_robin`   | **`06-24`** | `08-21`→`05-16` | `12-21`→`01-14` |
| `ITA`  | Itália                 |      Europa      | `cross_year`              | `league_round_robin`   | **`06-26`** | `08-16`→`05-25` |        —        |
| `FRA`  | França                 |      Europa      | `cross_year`              | `league_round_robin`   | **`06-27`** | `08-15`→`05-17` | `12-21`→`01-04` |
| `PRT`  | Portugal               |      Europa      | `cross_year`              | `league_round_robin`   | **`06-29`** | `08-09`→`05-18` |        —        |
| `NLD`  | Países Baixos          |      Europa      | `cross_year`              | `league_round_robin`   | **`06-30`** | `08-08`→`05-18` | `12-22`→`01-08` |
| `TUR`  | Turquia                |      Europa      | `cross_year`              | `league_round_robin`   | **`07-02`** | `08-09`→`05-24` | `12-26`→`01-05` |
| `BEL`  | Bélgica                |      Europa      | `cross_year`              | `league_round_robin`   | **`07-03`** | `07-26`→`05-24` |        —        |
| `SCO`  | Escócia                |      Europa      | `cross_year`              | `league_split`         | **`07-08`** | `08-02`→`05-18` |        —        |
| `DNK`  | Dinamarca              |      Europa      | `cross_year`              | `league_split`         | **`07-04`** | `07-19`→`05-25` | `12-08`→`02-12` |
| `AUT`  | Áustria                |      Europa      | `cross_year`              | `league_split`         | **`07-05`** | `07-25`→`05-23` | `12-10`→`02-07` |
| `CHE`  | Suíça                  |      Europa      | `cross_year`              | `league_split`         | **`06-15`** | `07-19`→`05-24` | `12-18`→`01-19` |
| `GRC`  | Grécia                 |      Europa      | `cross_year`              | `league_split`         | **`07-07`** | `08-16`→`05-17` | `12-23`→`01-03` |
| `POL`  | Polônia                |      Europa      | `cross_year`              | `league_round_robin`   | **`06-14`** | `07-19`→`05-24` | `12-10`→`01-30` |
| `RUS`  | Rússia                 |      Europa      | `cross_year`              | `league_round_robin`   | **`06-13`** | `07-20`→`05-25` | `12-08`→`03-01` |
| `UKR`  | Ucrânia                |      Europa      | `cross_year`              | `league_round_robin`   | **`07-10`** | `07-27`→`05-25` | `12-10`→`02-22` |
| `SWE`  | Suécia                 |      Europa      | `calendar_year`           | `league_round_robin`   | **`01-22`** | `03-30`→`11-08` |        —        |
| `NOR`  | Noruega                |      Europa      | `calendar_year`           | `league_round_robin`   | **`01-25`** | `03-30`→`11-30` |        —        |
| `FIN`  | Finlândia              |      Europa      | `calendar_year`           | `league_split`         | **`01-27`** | `04-04`→`11-02` |        —        |
| `ISL`  | Islândia               |      Europa      | `calendar_year`           | `league_split`         | **`01-29`** | `04-12`→`10-25` |        —        |
| `IRL`  | Irlanda                |      Europa      | `calendar_year`           | `league_round_robin`   | **`01-13`** | `02-14`→`11-02` |        —        |
| `MEX`  | México                 | América do Norte | `apertura_clausura_cross` | `apertura_clausura`    | **`06-17`** | `07-05`→`05-26` | `12-16`→`01-08` |
| `USA`  | Estados Unidos         | América do Norte | `calendar_year`           | `league_with_playoffs` | **`01-15`** | `02-22`→`12-06` |        —        |
| `CAN`  | Canadá                 | América do Norte | `calendar_year`           | `league_with_playoffs` | **`01-24`** | `04-05`→`11-08` |        —        |
| `CRI`  | Costa Rica             | América do Norte | `apertura_clausura_cross` | `apertura_clausura`    | **`06-18`** | `07-20`→`05-25` | `12-20`→`01-10` |
| `HND`  | Honduras               | América do Norte | `apertura_clausura_cross` | `apertura_clausura`    | **`06-19`** | `07-26`→`05-24` | `12-20`→`01-12` |
| `GTM`  | Guatemala              | América do Norte | `apertura_clausura_cross` | `apertura_clausura`    | **`06-21`** | `07-20`→`05-24` | `12-20`→`01-12` |
| `JAM`  | Jamaica                | América do Norte | `cross_year`              | `league_with_playoffs` | **`07-11`** | `09-14`→`05-24` |        —        |
| `JPN`  | Japão                  |       Ásia       | `cross_year`              | `league_round_robin`   | **`07-12`** | `08-08`→`05-24` | `12-14`→`02-14` |
| `KOR`  | Coreia do Sul          |       Ásia       | `calendar_year`           | `league_split`         | **`01-20`** | `02-26`→`11-30` |        —        |
| `CHN`  | China                  |       Ásia       | `calendar_year`           | `league_round_robin`   | **`01-23`** | `02-28`→`11-08` |        —        |
| `SAU`  | Arábia Saudita         |       Ásia       | `cross_year`              | `league_round_robin`   | **`07-13`** | `08-15`→`05-25` |        —        |
| `QAT`  | Catar                  |       Ásia       | `cross_year`              | `league_round_robin`   | **`07-14`** | `08-10`→`05-15` |        —        |
| `ARE`  | Emirados Árabes Unidos |       Ásia       | `cross_year`              | `league_round_robin`   | **`07-15`** | `08-16`→`05-22` |        —        |
| `IRN`  | Irã                    |       Ásia       | `cross_year`              | `league_round_robin`   | **`07-16`** | `08-15`→`05-18` |        —        |
| `THA`  | Tailândia              |       Ásia       | `cross_year`              | `league_round_robin`   | **`07-17`** | `08-08`→`05-10` |        —        |
| `IDN`  | Indonésia              |       Ásia       | `cross_year`              | `league_round_robin`   | **`07-18`** | `08-09`→`05-22` |        —        |
| `AUS`  | Austrália              |     Oceania      | `southern_hemisphere`     | `league_with_playoffs` | **`08-10`** | `10-16`→`05-24` |        —        |
| `IND`  | Índia                  |       Ásia       | `southern_hemisphere`     | `league_with_playoffs` | **`08-05`** | `09-14`→`04-20` |        —        |
| `NZL`  | Nova Zelândia          |     Oceania      | `calendar_year`           | `group_knockout`       | **`01-11`** | `03-15`→`12-08` |        —        |
| `EGY`  | Egito                  |      África      | `cross_year`              | `league_round_robin`   | **`07-19`** | `08-15`→`05-30` |        —        |
| `MAR`  | Marrocos               |      África      | `cross_year`              | `league_round_robin`   | **`07-20`** | `08-22`→`05-28` |        —        |
| `TUN`  | Tunísia                |      África      | `cross_year`              | `league_round_robin`   | **`07-21`** | `08-20`→`05-25` |        —        |
| `DZA`  | Argélia                |      África      | `cross_year`              | `league_round_robin`   | **`07-22`** | `08-28`→`05-30` |        —        |
| `ZAF`  | África do Sul          |      África      | `cross_year`              | `league_round_robin`   | **`07-23`** | `08-08`→`05-24` |        —        |
| `NGA`  | Nigéria                |      África      | `cross_year`              | `league_round_robin`   | **`07-24`** | `08-25`→`05-28` |        —        |
| `GHA`  | Gana                   |      África      | `cross_year`              | `league_round_robin`   | **`07-25`** | `09-02`→`05-30` |        —        |
| `MOZ`  | Moçambique             |      África      | `calendar_year`           | `league_round_robin`   | **`02-04`** | `04-05`→`11-22` |        —        |
| `AGO`  | Angola                 |      África      | `cross_year`              | `league_round_robin`   | **`07-26`** | `08-28`→`05-25` |        —        |

### 3.4 Os 13 Perfis de Fallback (`data/national_fallback_ranges.json` — 139 países)

| ID do Perfil                |      Conf.       | Qtd. | Ciclo                     | Range de Virada | Offset Início |    Range Fim    |    Blackout     |
| :-------------------------- | :--------------: | :--: | :------------------------ | :-------------: | :-----------: | :-------------: | :-------------: |
| `FB_EU_CENTRAL_EAST`        |      Europa      |  23  | `cross_year`              | `06-21`→`07-28` |  `+21..42d`   | `05-15`→`05-29` | `12-12`→`02-05` |
| `FB_EU_SOUTH_MICRO`         |      Europa      |  5   | `cross_year`              | `07-02`→`07-31` |  `+28..45d`   | `05-05`→`05-22` | `12-22`→`01-05` |
| `FB_EU_NORDIC_BALTIC_CIVIL` |      Europa      |  5   | `calendar_year`           | `01-11`→`02-10` |  `+30..50d`   | `10-25`→`11-12` |        —        |
| `FB_SA_DEFAULT`             |  América do Sul  |  2   | `calendar_year`           | `01-06`→`01-28` |  `+20..35d`   | `11-25`→`12-10` |        —        |
| `FB_NA_CENTRAL`             | América do Norte |  4   | `apertura_clausura_cross` | `06-17`→`07-08` |  `+21..35d`   | `05-15`→`05-26` | `12-20`→`01-12` |
| `FB_NA_CARIBBEAN`           | América do Norte |  20  | `cross_year`              | `07-15`→`08-25` |  `+21..45d`   | `05-05`→`05-25` |        —        |
| `FB_AS_WEST_ME`             |       Ásia       |  10  | `cross_year`              | `07-02`→`08-12` |  `+25..45d`   | `05-10`→`05-24` |        —        |
| `FB_AS_ASEAN_CROSS`         |       Ásia       |  9   | `cross_year`              | `06-26`→`07-28` |  `+21..35d`   | `05-05`→`05-22` |        —        |
| `FB_AS_SOUTH_ASIA`          |       Ásia       |  7   | `southern_hemisphere`     | `08-01`→`08-29` |  `+25..42d`   | `04-15`→`05-15` |        —        |
| `FB_AS_EAST_CENTRAL_CIVIL`  |       Ásia       |  8   | `calendar_year`           | `01-12`→`02-18` |  `+21..38d`   | `11-05`→`11-28` |        —        |
| `FB_AF_NORTH_WEST_CENTRAL`  |      África      |  24  | `cross_year`              | `07-02`→`08-24` |  `+24..40d`   | `05-15`→`05-30` |        —        |
| `FB_AF_EAST_SOUTH`          |      África      |  13  | `cross_year`              | `07-10`→`08-28` |  `+21..38d`   | `05-12`→`05-29` |        —        |
| `FB_OC_ISLANDS`             |     Oceania      |  9   | `calendar_year`           | `01-12`→`02-22` |  `+21..35d`   | `11-01`→`12-05` |        —        |

---

## 4. Resultado da Validação (`scripts/validate_calendar_stack.py`)

| Métrica                                                |                         Valor Validado (2026–2030)                         |
| :----------------------------------------------------- | :------------------------------------------------------------------------: |
| Erros de sobreposição Camada 0 vs. Camada 1            |                                  **`0`**                                   |
| Avisos documentados (overlay)                          | **`1`** (`2029`: `NA_NATIONS_CUP` coincide 23d com `WORLD_CLUB_WORLD_CUP`) |
| Overrides obrigatórios (máx. por dia)                  |                   **`60` países** (máx. **`1`** por dia)                   |
| Cobertura simulada total (`60` fixos + `139` fallback) |                              **`199` países**                              |
| Dias distintos com rollover distribuídos no ano        |         **`109` dias** (`1d`: 47 · `2d`: 36 · `3d`: 24 · `4d`: 2)          |
| Pico máximo em um único dia                            |            **`4` países** em `07-23` _(abaixo do teto de `5`)_             |
| Distribuição mensal das viradas                        |       Jan `30` · Fev `11` · Jun `23` · Jul `85` · Ago `49` · Dez `1`       |

---

## 5. Checklist de Implementação (Prompt para o Cursor)

```text
Leia .cursor/rules/calendar-hierarchy.mdc, docs/calendar/ANALISE_COMPLETA_CALENDARIZACAO.md e os arquivos em data/.
Refatore o carregador de calendário seguindo estritamente a ordem Mundial -> Continental -> Nacional:
1) Separe tick gregoriano (01-01) do rollover mundial (07-01) e do rollover individual de cada país.
2) Construa máscaras [u64; 6] (baseadas em rust/calendar_bitset.rs) mantendo currYear e nextYear ativos.
3) Resolva países em national_overrides.json primeiro e use national_fallback_ranges.json com fnv1a_32 e cap=5 para os demais.
4) Garanta que nenhum fixture doméstico caia em datas internacionais/Copa/Mundial ou em janelas continentais de clubes participantes.
5) Ao final, valide mantendo os contratos de types/calendar_schema.ts (sem any, com import type).
```
