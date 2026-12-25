# Camada 0 — Calendário Mundial (`data/world_calendar.json`)

Esta camada é a **raiz imutável** da calendarização. Todas as datas abaixo são **presets canônicos recorrentes do motor** (MM-DD fixos ou regra `year % 4`) inspirados no calendário internacional real, garantindo determinismo entre temporadas.

## 1. Data-Base Mundial vs. Virada de Temporada Mundial

Um dos erros mais comuns em simuladores globais é misturar três eventos distintos na mesma data. No Stadion Engine eles são **estritamente separados**:

| Evento                                                  |    Data     | O que FAZ                                                                                                                                     | O que NÃO FAZ                                                                                                |
| :------------------------------------------------------ | :---------: | :-------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------- |
| **`globalCalendarYearTick`**                            | **`01-01`** | Avança o ano gregoriano `Y -> Y+1`, aloca o próximo bitset anual (`nextYear`), checa ano bissexto (`365` vs `366`).                           | **NÃO** reinicia ligas, **NÃO** encerra contratos, **NÃO** promove/rebaixa clubes.                           |
| **`worldFootballSeasonRollover`**                       | **`07-01`** | Fecha rótulo global `Y-1/Y`, tira snapshot de ranking mundial, atualiza ciclos quadrienais e fornece data-âncora contratual padrão (`06-30`). | **NÃO** dispara virada de elenco/base dos 199 países (cada país usa seu próprio `rolloverDate` distribuído). |
| **`continentalRolloverDate` / `national rolloverDate`** | Escalonado  | Executa promoção/rebaixamento, pagamento de prêmios, geração de base, aposentadorias e sorteio de tabela daquele continente/país.             | Nunca bloqueia o tick global nem reinicia outro país.                                                        |

### Regra de Horizonte Duplo (Cross-Year Safe)

O motor mantém **sempre 2 máscaras anuais ativas** em memória (`currYear` e `nextYear`), mais cauda de leitura de `prevYear`. Assim, uma temporada `2026/27` (`08-08` até `05-24`) ou um torneio que cruza `07-01` (como Copa do Mundo) funciona sem resetar arrays no meio.

## 2. Hierarquia de Precedência (`0` vence tudo)

| Prioridade | Camada                             | Escopo                                                                                                                                                                                  |
| :--------: | :--------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|    `0`     | Torneios Mundiais Quadrienais      | Copa do Mundo de Seleções e Mundial de Clubes (32 clubes)                                                                                                                               |
|    `1`     | Janelas Internacionais Anuais      | 5 janelas obrigatórias com buffer de liberação (`-2d`) e recuperação (`+1d`)                                                                                                            |
|    `2`     | Copa Intercontinental              | Reserva rígida para participantes; macia global (evita finais continentais em dez)                                                                                                      |
|    `3`     | Torneios Continentais de Seleções  | Copa de Seleções da Europa, Copa de Seleções da América do Sul, Copa de Seleções da Ásia, Copa de Seleções da África, Copa de Seleções da América do Norte, Copa de Seleções da Oceania |
|    `4`     | Competições Continentais de Clubes | Europa (3 tiers), América do Sul (2), Ásia (3), África (2), América do Norte (1+3 sub-reg), Oceania (1)                                                                                 |
|    `5`     | Ligas Nacionais Principais         | Séries / divisões nacionais (evitam `0..4`, salvo exceção de não-participantes)                                                                                                         |
|    `6`     | Copas Nacionais e Estaduais        | Encaixadas nos buracos restantes                                                                                                                                                        |

## 3. Janelas Reservadas Mundiais (Presets Base)

### Recorrentes Anuais

| ID                                  |    Janela Base    | Buffer (`rel`/`rec`) | Faixa Efetiva Bloqueada | Tipo                                          |
| :---------------------------------- | :---------------: | :------------------: | :---------------------: | :-------------------------------------------- |
| `WORLD_INTL_MAR`                    | `03-20` → `03-31` |     `-2d / +1d`      |    `03-18` → `04-01`    | Bloqueio rígido global                        |
| `WORLD_INTL_JUN`                    | `06-01` → `06-12` |     `-2d / +1d`      |    `05-30` → `06-13`    | Bloqueio rígido global                        |
| `WORLD_INTL_SEP`                    | `09-01` → `09-11` |     `-2d / +1d`      |    `08-30` → `09-12`    | Bloqueio rígido global                        |
| `WORLD_INTL_OCT`                    | `10-06` → `10-16` |     `-2d / +1d`      |    `10-04` → `10-17`    | Bloqueio rígido global                        |
| `WORLD_INTL_NOV`                    | `11-10` → `11-20` |     `-2d / +1d`      |    `11-08` → `11-21`    | Bloqueio rígido global                        |
| `WORLD_INTERCONTINENTAL_FINAL_SLOT` | `12-10` → `12-19` |     `-1d / +2d`      |    `12-10` → `12-19`    | Rígido p/ participantes / reserva continental |

> **Flag opcional:** `optionalAlternativeModes.enabledMergedSepOct = true` troca `WORLD_INTL_SEP` + `WORLD_INTL_OCT` por uma única janela `WORLD_INTL_SEP_OCT_MERGED` (`09-21` → `10-06`). Caso ative essa flag, rode o validador para checar impacto nas rodadas continentais MD1–MD2.

### Quadrienais (`crossRolloverTournament: true`)

| ID                        |           Regra de Ano            |    Janela Base    | Tratamento na Virada `07-01`                                    |
| :------------------------ | :-------------------------------: | :---------------: | :-------------------------------------------------------------- |
| `WORLD_CLUB_WORLD_CUP`    | `year % 4 == 1` (ex.: 2025, 2029) | `06-14` → `07-13` | Contratos/registros de clubes ativos adiados até eliminação/fim |
| `WORLD_NATIONS_WORLD_CUP` | `year % 4 == 2` (ex.: 2026, 2030) | `06-11` → `07-19` | Absorve `WORLD_INTL_JUN`; ligas de ano civil pausam via overlay |

## 4. Restrições Impostas para as Camadas Abaixo

- `forbiddenNationalRolloverDates`: `["01-01", "07-01"]` (+ todas as 6 datas de virada continental).
- `maxCountriesPerRolloverDay`: **`5`** países/dia (alvo recomendado: `2–4`).
- `minPreSeasonDays`: **`14`** dias entre `rolloverDate` e `seasonWindow.start`.
- `minOffSeasonDays`: **`14`** dias entre `seasonWindow.end` e `rolloverDate`.
