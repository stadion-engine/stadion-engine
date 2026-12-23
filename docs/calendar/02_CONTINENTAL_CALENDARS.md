# Camada 1 — Calendários Continentais (`data/continental_calendars.json`)

As 6 continentes operam imediatamente abaixo da Camada 0. Todas foram desenhadas e validadas pelo script `scripts/validate_calendar_stack.py` com **zero colisões** entre suas janelas de clubes e as datas internacionais (+ buffers) e Intercontinental no período **2026–2030**.

## 1. Resumo dos 6 Continentes (Viradas Distintas)

Nenhum continente divide a data de virada com outra nem com `01-01` ou `07-01`:

| Continente           | Ciclo Padrão    | Virada Continental |    Janela Base    | Tiers | Torneio de Seleções                                   |
| :------------------- | :-------------- | :----------------: | :---------------: | :---: | :---------------------------------------------------- |
| **América do Sul**   | `calendar_year` |    **`01-05`**     | `02-01` → `12-05` |   2   | Copa de Seleções da América do Sul: `06-15`→`07-14`   |
| **Oceania**          | `calendar_year` |    **`01-10`**     | `01-20` → `12-10` |   1   | Copa de Seleções da Oceania: `06-15`→`06-30`          |
| **América do Norte** | `cross_year`    |    **`06-16`**     | `07-20` → `05-29` |   1   | Copa de Seleções da América do Norte: `06-14`→`07-06` |
| **Europa**           | `cross_year`    |    **`06-20`**     | `07-07` → `05-29` |   3   | Copa de Seleções da Europa: `06-14`→`07-14`           |
| **Ásia**             | `cross_year`    |    **`06-25`**     | `08-01` → `05-24` |   3   | Copa de Seleções da Ásia: `01-07`→`02-08`             |
| **África**           | `cross_year`    |    **`06-28`**     | `08-15` → `05-29` |   2   | Copa de Seleções da África: `01-10`→`02-10`           |

_(Observação validada para 2029: a `Copa de Seleções da América do Norte` (`year % 2 == 1`, `06-14`→`07-06`) coincide com o `Mundial de Clubes` (`year % 4 == 1`, `06-14`→`07-13`). O motor resolve via prioridade `0` ou convocação/shift opcional conforme regra do torneio.)_

## 2. Regras de Não-Colisão e Zonas

- **Assert obrigatório:** no boot/carregamento, `world_club_block_mask & continent_club_mask == 0`.
- **Divisão geográfica da Ásia:** `geographicZones: ["west", "east"]` — clubes da zona Leste e Oeste não se cruzam antes das fases finais centralizadas.
- **Árvore sub-regional da América do Norte:** `Copa Sub-regional do Norte` (norte), `Copa Sub-regional Central` (centro), `Copa Sub-regional do Caribe` e `Escudo Sub-regional do Caribe` (caribe) atuam em verão/outono e alimentam a `Copa Continental` (fev–mai, mata-mata puro).
- **Exceções nacionais de ciclo:** um país pode ter `cycleType` diferente do padrão do seu continente (ex.: `USA`, `CAN`, `SWE`, `NOR`, `FIN`, `ISL`, `IRL`, `KOR`, `CHN`, `MOZ` usam `calendar_year` dentro de continentes `cross_year`; `AUS` e `IND` usam `southern_hemisphere`). Mesmo assim, o país **continua obrigado** a evitar as janelas reservadas de clubes da seu continente para os clubes classificados!
- **Pausa continental de inverno:** `EU` bloqueia jogos de clubes de `12-15` a `01-18`; `AS` bloqueia de `12-10` a `01-31`.
- **Não-participantes:** `allowDomesticOnContinentalMidweekForNonParticipants: true` permite que ligas cheias (ex.: segunda divisão inglesa com 46 rodadas) encaixem jogos de clubes fora de torneios continentais em meio de semana continental.

## 3. Detalhamento de Janelas Reservadas por Continente

### América do Sul (`SA`)

| ID da Janela   | Início  |   Fim   | Tipo de Slot      | Descrição                                                             |
| :------------- | :-----: | :-----: | :---------------- | :-------------------------------------------------------------------- |
| `SA_PRE_F1_F3` | `02-03` | `03-13` | `midweek_tue_thu` | Fases preliminares Copa Continental (nível 1) + Supercopa Continental |
| `SA_GS_1_3`    | `04-02` | `04-24` | `midweek_tue_thu` | Fase de grupos MD1-MD3                                                |
| `SA_GS_4_6`    | `04-28` | `05-28` | `midweek_tue_thu` | Fase de grupos MD4-MD6 (antes da janela internacional jun)            |
| `SA_KO_PO_R16` | `07-15` | `08-22` | `midweek_tue_thu` | Playoffs Copa Continental (nível 2) + Oitavas                         |
| `SA_KO_QF`     | `09-15` | `09-26` | `midweek_tue_thu` | Quartas de final                                                      |
| `SA_KO_SF`     | `10-20` | `10-31` | `midweek_tue_thu` | Semifinais                                                            |
| `SA_FINALS`    | `11-22` | `11-30` | `weekend_final`   | Finais únicas Copa Continental (nível 2) e Copa Continental (nível 1) |

### Oceania (`OC`)

| ID da Janela         | Início  |   Fim   | Tipo de Slot        | Descrição                           |
| :------------------- | :-----: | :-----: | :------------------ | :---------------------------------- |
| `OC_PRELIM`          | `01-24` | `02-08` | `centralized_block` | Fase preliminar Copa Continental    |
| `OC_MAIN_TOURNAMENT` | `04-10` | `05-24` | `centralized_block` | Grupos + Mata-mata Copa Continental |

### América do Norte, Central e Caribe (`NA`)

| ID da Janela       | Início  |   Fim   | Tipo de Slot        | Descrição                                                                                |
| :----------------- | :-----: | :-----: | :------------------ | :--------------------------------------------------------------------------------------- |
| `NA_SUBREG_SUMMER` | `07-24` | `08-26` | `midweek_and_block` | Copa Sub-regional do Norte / início Sub-regional Central & Escudo Sub-regional do Caribe |
| `NA_SUBREG_FALL_1` | `09-16` | `10-02` | `midweek_tue_thu`   | Sub-regional Central / Copas Sub-regionais do Caribe QF                                  |
| `NA_SUBREG_FALL_2` | `10-21` | `11-05` | `midweek_tue_thu`   | Sub-regionais SF                                                                         |
| `NA_SUBREG_FINALS` | `11-24` | `12-06` | `midweek_tue_thu`   | Finais regionais (Sub-regional Central / Caribbean)                                      |
| `NA_CUP_R1`        | `02-03` | `02-28` | `midweek_tue_thu`   | Copa Continental Round 1                                                                 |
| `NA_CUP_R16`       | `03-03` | `03-14` | `midweek_tue_thu`   | Copa Continental Oitavas (antes da janela internacional de março)                        |
| `NA_CUP_QF`        | `04-02` | `04-14` | `midweek_tue_thu`   | Copa Continental Quartas                                                                 |
| `NA_CUP_SF`        | `04-22` | `05-06` | `midweek_tue_thu`   | Copa Continental Semifinais                                                              |
| `NA_CUP_FINAL`     | `05-24` | `05-29` | `single_final`      | Final Copa Continental (antes da janela internacional de junho)                          |

### Europa (`EU`)

| ID da Janela    | Início  |   Fim   | Tipo de Slot           | Descrição                                                           |
| :-------------- | :-----: | :-----: | :--------------------- | :------------------------------------------------------------------ |
| `EU_QUALIFIERS` | `07-08` | `08-28` | `midweek_tue_thu`      | QR1-PO + Supercopa Continental (~ago 12-15)                         |
| `EU_LP_MD1`     | `09-15` | `09-25` | `midweek_tue_thu`      | Fase de Liga MD1 (níveis 1 e 2)                                     |
| `EU_LP_MD2`     | `09-29` | `10-03` | `midweek_tue_thu`      | Fase de Liga MD2 (antes do buffer internacional de outubro)         |
| `EU_LP_MD3_4`   | `10-20` | `11-06` | `midweek_tue_thu`      | Fase de Liga MD3-MD4                                                |
| `EU_LP_MD5_6`   | `11-24` | `12-09` | `midweek_tue_thu`      | Fase de Liga MD5-MD6 (antes Intercontinental)                       |
| `EU_LP_MD7_8`   | `01-19` | `01-30` | `midweek_tue_thu`      | Fase de Liga MD7-MD8 (níveis 1 e 2)                                 |
| `EU_KO_PO`      | `02-10` | `02-26` | `midweek_tue_thu`      | Playoffs de mata-mata                                               |
| `EU_KO_R16`     | `03-03` | `03-14` | `midweek_tue_thu`      | Oitavas de final (antes da janela internacional de março)           |
| `EU_KO_QF`      | `04-06` | `04-17` | `midweek_tue_thu`      | Quartas de final                                                    |
| `EU_KO_SF`      | `04-27` | `05-08` | `midweek_tue_thu`      | Semifinais                                                          |
| `EU_FINALS`     | `05-19` | `05-29` | `midweek_or_sat_final` | Finais dos níveis 3, 2 e 1 (antes do buffer internacional de junho) |

### Ásia (`AS`)

| ID da Janela         | Início  |   Fim   | Tipo de Slot              | Descrição                                                                  |
| :------------------- | :-----: | :-----: | :------------------------ | :------------------------------------------------------------------------- |
| `AS_PRELIM`          | `08-04` | `08-22` | `midweek_tue_thu`         | Preliminares e playoffs (Leste/Oeste)                                      |
| `AS_GS_1`            | `09-15` | `10-02` | `midweek_tue_thu`         | MD1-MD2                                                                    |
| `AS_GS_2`            | `10-20` | `11-06` | `midweek_tue_thu`         | MD3-MD4                                                                    |
| `AS_GS_3`            | `11-24` | `12-08` | `midweek_tue_thu`         | MD5-MD6 (antes Intercontinental)                                           |
| `AS_GS_L1_7_8`       | `02-02` | `02-19` | `midweek_tue_thu`         | MD7-MD8 nível 1 + Oitavas nível 2                                          |
| `AS_KO_R16`          | `03-02` | `03-14` | `midweek_tue_thu`         | Oitavas nível 1 / Quartas nível 2 (antes da janela internacional de março) |
| `AS_KO_FINALS_STAGE` | `04-14` | `05-23` | `centralized_and_midweek` | Fase final concentrada nível 1 + SF/Final níveis 2 e 3                     |

### África (`AF`)

| ID da Janela  | Início  |   Fim   | Tipo de Slot         | Descrição                                                                     |
| :------------ | :-----: | :-----: | :------------------- | :---------------------------------------------------------------------------- |
| `AF_PRELIM_1` | `08-15` | `08-28` | `weekend_or_midweek` | 1ª fase preliminar níveis 1 e 2                                               |
| `AF_PRELIM_2` | `09-14` | `09-29` | `weekend_or_midweek` | 2ª fase preliminar + Supercopa Continental                                    |
| `AF_GS_1_2`   | `10-20` | `11-06` | `midweek_or_weekend` | Fase de grupos MD1-MD2                                                        |
| `AF_GS_3_4`   | `11-24` | `12-08` | `midweek_or_weekend` | Fase de grupos MD3-MD4                                                        |
| `AF_GS_5_6`   | `01-22` | `02-14` | `midweek_or_weekend` | Fase de grupos MD5-MD6                                                        |
| `AF_KO_QF`    | `03-03` | `03-14` | `midweek_or_weekend` | Quartas de final (antes da janela internacional de março)                     |
| `AF_KO_SF`    | `04-14` | `04-28` | `midweek_or_weekend` | Semifinais                                                                    |
| `AF_FINALS`   | `05-16` | `05-29` | `weekend_final`      | Finais dos níveis 2 e 1 (ida e volta, antes do buffer internacional de junho) |

## 4. Rodada → Janela (como o motor agenda cada competição)

Cada rodada de cada competição continental é jogada **dentro de uma janela reservada**. O mapa abaixo é o mesmo de `competition_windows` em `crates/stadion-football/src/continental_calendar.rs`; um teste percorre 20 edições (2026–2045) e falha se alguma rodada sair da sua janela.

| Competição                          | Fase de grupos / fase de liga                                                                 | Mata-mata                                                                                                            |
| :---------------------------------- | :-------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------- |
| `sa_continental_cup`, `sa_club_cup` | R1–R3 em `SA_GS_1_3`; R4–R6 em `SA_GS_4_6`                                                    | Oitavas `SA_KO_PO_R16`, quartas `SA_KO_QF`, semifinais `SA_KO_SF`, final `SA_FINALS`                                 |
| `eu_continental_cup`, `eu_club_cup` | R1 `EU_LP_MD1`; R2 `EU_LP_MD2`; R3–R4 `EU_LP_MD3_4`; R5–R6 `EU_LP_MD5_6`; R7–R8 `EU_LP_MD7_8` | Repescagem `EU_KO_PO`; oitavas `EU_KO_R16`, quartas `EU_KO_QF`, semifinais `EU_KO_SF`, final `EU_FINALS`             |
| `eu_continental_trophy`             | R1–R6 nas mesmas janelas até `EU_LP_MD5_6` (termina em dezembro)                              | Igual aos níveis 1 e 2                                                                                               |
| `na_continental_cup`                | —                                                                                             | Primeira rodada `NA_CUP_R1`; oitavas `NA_CUP_R16`, quartas `NA_CUP_QF`, semifinais `NA_CUP_SF`, final `NA_CUP_FINAL` |
| `as_continental_cup`                | R1–R2 `AS_GS_1`; R3–R4 `AS_GS_2`; R5–R6 `AS_GS_3`; R7–R8 `AS_GS_L1_7_8`                       | Oitavas `AS_KO_R16`; quartas, semifinais e final em `AS_KO_FINALS_STAGE`                                             |
| `as_club_cup`                       | R1–R2 `AS_GS_1`; R3–R4 `AS_GS_2`; R5–R6 `AS_GS_3`                                             | Oitavas `AS_GS_L1_7_8`, quartas `AS_KO_R16`, semifinais e final em `AS_KO_FINALS_STAGE`                              |
| `as_continental_trophy`             | R1 `AS_GS_1`; R2 `AS_GS_2`; R3 `AS_GS_3`                                                      | Quartas `AS_KO_R16`; semifinais e final em `AS_KO_FINALS_STAGE`                                                      |
| `af_continental_cup`, `af_club_cup` | R1–R2 `AF_GS_1_2`; R3–R4 `AF_GS_3_4`; R5–R6 `AF_GS_5_6`                                       | Quartas `AF_KO_QF`, semifinais `AF_KO_SF`, final `AF_FINALS`                                                         |
| `oc_continental_cup`                | R1–R3 em `OC_MAIN_TOURNAMENT`                                                                 | Semifinais e final em `OC_MAIN_TOURNAMENT`                                                                           |

### Regras de escolha do dia dentro da janela

- **Dias válidos:** os dias da semana do `slotType`, fora das datas mundiais de clubes e fora do torneio de seleções do próprio continente.
- **Rodadas que dividem a mesma janela:** a janela é repartida em partes iguais na ordem das rodadas (ex.: na Oceania, os grupos usam os primeiros 3/5 do bloco, a semifinal o 4º quinto e a final o último).
- **Dia da semana:** quarta-feira; o 2º e o 3º níveis da Europa jogam na quinta-feira. As rodadas de grupos são espalhadas da primeira à última quarta da sua parte da janela.
- **Ida e volta:** a volta no último dia da semana preferido da janela e a ida exatamente 7 dias antes. Se a janela não tiver esse par, ida e volta ficam 7 dias separadas em outro dia da semana válido; em último caso, nos dias mais próximos disso, nunca com menos de 3 dias.
- **Final única:** nível 1 no último sábado da janela; cada nível abaixo na quarta-feira anterior ou, se a janela só tiver fim de semana, no sábado anterior.
- **Campo menor que o previsto:** as rodadas existentes ocupam as últimas janelas da fase, para a final continuar na janela da final.

### Torneio de seleções sobre janela de clubes

Quando o torneio de seleções do continente é disputado no ano e cobre dias de uma janela de clubes, a janela **termina mais tarde pelo número de dias que perdeu**, parando na véspera da próxima janela de clubes do continente ou da próxima data mundial. Nenhum jogo de clubes é marcado durante o torneio.

| Ano  | Janela         | Datas do arquivo  |                  Datas no ano                  |
| :--- | :------------- | :---------------: | :--------------------------------------------: |
| 2027 | `AF_GS_5_6`    | `01-22` → `02-14` | `01-22` → `03-02` (jogos em `02-17` e `02-24`) |
| 2027 | `AS_GS_L1_7_8` | `02-02` → `02-19` | `02-02` → `02-26` (jogos em `02-10` e `02-24`) |

### Ajuste de dado

`EU_LP_MD7_8` começa em `01-19` (antes `01-20`). Com `01-20` a janela tinha uma única quarta-feira nos anos em que 20 de janeiro cai numa sexta (2034, 2040, 2045) e não comportava as duas rodadas. A pausa de inverno da Europa termina em `01-18`, então a janela continua fora dela.

### Edição definida antes da virada do ano da temporada

Uma edição definida em dezembro para o ano seguinte, ou que atravessa a virada, usa sempre as janelas **do ano da própria edição**, inclusive nas rodadas criadas depois (mata-mata que nasce ao fim da fase de grupos).
