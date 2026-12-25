# Países Principais Obrigatórios (60) e Perfis de Fallback (139)

> **Total da cobertura mundial:** **60 países fixos** + **139 estimados em fallback** = **199 países**.
> **Convenção de códigos:** códigos ISO 3166-1 alpha-3 padrão, com exceção das nações britânicas de futebol (`ENG`, `SCO`, `WAL`, `NIR`), que usam código próprio.

## 1. Países Principais Obrigatórios (`data/national_overrides.json`)

Todos os 60 países abaixo possuem `rolloverDate` único (máximo 1 override por dia), pré-temporada `>= 14d` e entressafra `>= 14d`:

| Código | País                   |      Conf.       | Ciclo                     | Formato                |   Virada    | Janela da Temporada | Pausa/Blackout |
| :----- | :--------------------- | :--------------: | :------------------------ | :--------------------- | :---------: | :-----------------: | :------------: |
| `BRA`  | Brasil                 |  América do Sul  | `calendar_year`           | `league_round_robin`   | **`12-26`** |   `01-12`→`12-08`   |       —        |
| `ARG`  | Argentina              |  América do Sul  | `apertura_clausura_civil` | `apertura_clausura`    | **`01-03`** |   `01-22`→`12-14`   |       —        |
| `URY`  | Uruguai                |  América do Sul  | `calendar_year`           | `apertura_clausura`    | **`01-07`** |   `02-01`→`12-06`   |       —        |
| `COL`  | Colômbia               |  América do Sul  | `apertura_clausura_civil` | `apertura_clausura`    | **`01-08`** |   `01-24`→`12-12`   |       —        |
| `CHL`  | Chile                  |  América do Sul  | `calendar_year`           | `league_round_robin`   | **`01-12`** |   `02-06`→`12-04`   |       —        |
| `PRY`  | Paraguai               |  América do Sul  | `apertura_clausura_civil` | `apertura_clausura`    | **`01-04`** |   `01-20`→`12-05`   |       —        |
| `ECU`  | Equador                |  América do Sul  | `calendar_year`           | `league_split`         | **`01-14`** |   `02-14`→`12-10`   |       —        |
| `PER`  | Peru                   |  América do Sul  | `apertura_clausura_civil` | `apertura_clausura`    | **`01-16`** |   `01-30`→`11-28`   |       —        |
| `BOL`  | Bolívia                |  América do Sul  | `calendar_year`           | `group_knockout`       | **`01-18`** |   `02-15`→`12-12`   |       —        |
| `VEN`  | Venezuela              |  América do Sul  | `apertura_clausura_civil` | `apertura_clausura`    | **`01-06`** |   `01-28`→`12-01`   |       —        |
| `ENG`  | Inglaterra             |      Europa      | `cross_year`              | `league_round_robin`   | **`06-22`** |   `08-08`→`05-24`   |       —        |
| `ESP`  | Espanha                |      Europa      | `cross_year`              | `league_round_robin`   | **`06-23`** |   `08-14`→`05-25`   |  12-22→01-02   |
| `DEU`  | Alemanha               |      Europa      | `cross_year`              | `league_round_robin`   | **`06-24`** |   `08-21`→`05-16`   |  12-21→01-14   |
| `ITA`  | Itália                 |      Europa      | `cross_year`              | `league_round_robin`   | **`06-26`** |   `08-16`→`05-25`   |       —        |
| `FRA`  | França                 |      Europa      | `cross_year`              | `league_round_robin`   | **`06-27`** |   `08-15`→`05-17`   |  12-21→01-04   |
| `PRT`  | Portugal               |      Europa      | `cross_year`              | `league_round_robin`   | **`06-29`** |   `08-09`→`05-18`   |       —        |
| `NLD`  | Países Baixos          |      Europa      | `cross_year`              | `league_round_robin`   | **`06-30`** |   `08-08`→`05-18`   |  12-22→01-08   |
| `TUR`  | Turquia                |      Europa      | `cross_year`              | `league_round_robin`   | **`07-02`** |   `08-09`→`05-24`   |  12-26→01-05   |
| `BEL`  | Bélgica                |      Europa      | `cross_year`              | `league_round_robin`   | **`07-03`** |   `07-26`→`05-24`   |       —        |
| `SCO`  | Escócia                |      Europa      | `cross_year`              | `league_split`         | **`07-08`** |   `08-02`→`05-18`   |       —        |
| `DNK`  | Dinamarca              |      Europa      | `cross_year`              | `league_split`         | **`07-04`** |   `07-19`→`05-25`   |  12-08→02-12   |
| `AUT`  | Áustria                |      Europa      | `cross_year`              | `league_split`         | **`07-05`** |   `07-25`→`05-23`   |  12-10→02-07   |
| `CHE`  | Suíça                  |      Europa      | `cross_year`              | `league_split`         | **`06-15`** |   `07-19`→`05-24`   |  12-18→01-19   |
| `GRC`  | Grécia                 |      Europa      | `cross_year`              | `league_split`         | **`07-07`** |   `08-16`→`05-17`   |  12-23→01-03   |
| `POL`  | Polônia                |      Europa      | `cross_year`              | `league_round_robin`   | **`06-14`** |   `07-19`→`05-24`   |  12-10→01-30   |
| `RUS`  | Rússia                 |      Europa      | `cross_year`              | `league_round_robin`   | **`06-13`** |   `07-20`→`05-25`   |  12-08→03-01   |
| `UKR`  | Ucrânia                |      Europa      | `cross_year`              | `league_round_robin`   | **`07-10`** |   `07-27`→`05-25`   |  12-10→02-22   |
| `SWE`  | Suécia                 |      Europa      | `calendar_year`           | `league_round_robin`   | **`01-22`** |   `03-30`→`11-08`   |       —        |
| `NOR`  | Noruega                |      Europa      | `calendar_year`           | `league_round_robin`   | **`01-25`** |   `03-30`→`11-30`   |       —        |
| `FIN`  | Finlândia              |      Europa      | `calendar_year`           | `league_split`         | **`01-27`** |   `04-04`→`11-02`   |       —        |
| `ISL`  | Islândia               |      Europa      | `calendar_year`           | `league_split`         | **`01-29`** |   `04-12`→`10-25`   |       —        |
| `IRL`  | Irlanda                |      Europa      | `calendar_year`           | `league_round_robin`   | **`01-13`** |   `02-14`→`11-02`   |       —        |
| `MEX`  | México                 | América do Norte | `apertura_clausura_cross` | `apertura_clausura`    | **`06-17`** |   `07-05`→`05-26`   |  12-16→01-08   |
| `USA`  | Estados Unidos         | América do Norte | `calendar_year`           | `league_with_playoffs` | **`01-15`** |   `02-22`→`12-06`   |       —        |
| `CAN`  | Canadá                 | América do Norte | `calendar_year`           | `league_with_playoffs` | **`01-24`** |   `04-05`→`11-08`   |       —        |
| `CRI`  | Costa Rica             | América do Norte | `apertura_clausura_cross` | `apertura_clausura`    | **`06-18`** |   `07-20`→`05-25`   |  12-20→01-10   |
| `HND`  | Honduras               | América do Norte | `apertura_clausura_cross` | `apertura_clausura`    | **`06-19`** |   `07-26`→`05-24`   |  12-20→01-12   |
| `GTM`  | Guatemala              | América do Norte | `apertura_clausura_cross` | `apertura_clausura`    | **`06-21`** |   `07-20`→`05-24`   |  12-20→01-12   |
| `JAM`  | Jamaica                | América do Norte | `cross_year`              | `league_with_playoffs` | **`07-11`** |   `09-14`→`05-24`   |       —        |
| `JPN`  | Japão                  |       Ásia       | `cross_year`              | `league_round_robin`   | **`07-12`** |   `08-08`→`05-24`   |  12-14→02-14   |
| `KOR`  | Coreia do Sul          |       Ásia       | `calendar_year`           | `league_split`         | **`01-20`** |   `02-26`→`11-30`   |       —        |
| `CHN`  | China                  |       Ásia       | `calendar_year`           | `league_round_robin`   | **`01-23`** |   `02-28`→`11-08`   |       —        |
| `SAU`  | Arábia Saudita         |       Ásia       | `cross_year`              | `league_round_robin`   | **`07-13`** |   `08-15`→`05-25`   |       —        |
| `QAT`  | Catar                  |       Ásia       | `cross_year`              | `league_round_robin`   | **`07-14`** |   `08-10`→`05-15`   |       —        |
| `ARE`  | Emirados Árabes Unidos |       Ásia       | `cross_year`              | `league_round_robin`   | **`07-15`** |   `08-16`→`05-22`   |       —        |
| `IRN`  | Irã                    |       Ásia       | `cross_year`              | `league_round_robin`   | **`07-16`** |   `08-15`→`05-18`   |       —        |
| `THA`  | Tailândia              |       Ásia       | `cross_year`              | `league_round_robin`   | **`07-17`** |   `08-08`→`05-10`   |       —        |
| `IDN`  | Indonésia              |       Ásia       | `cross_year`              | `league_round_robin`   | **`07-18`** |   `08-09`→`05-22`   |       —        |
| `AUS`  | Austrália              |     Oceania      | `southern_hemisphere`     | `league_with_playoffs` | **`08-10`** |   `10-16`→`05-24`   |       —        |
| `IND`  | Índia                  |       Ásia       | `southern_hemisphere`     | `league_with_playoffs` | **`08-05`** |   `09-14`→`04-20`   |       —        |
| `NZL`  | Nova Zelândia          |     Oceania      | `calendar_year`           | `group_knockout`       | **`01-11`** |   `03-15`→`12-08`   |       —        |
| `EGY`  | Egito                  |      África      | `cross_year`              | `league_round_robin`   | **`07-19`** |   `08-15`→`05-30`   |       —        |
| `MAR`  | Marrocos               |      África      | `cross_year`              | `league_round_robin`   | **`07-20`** |   `08-22`→`05-28`   |       —        |
| `TUN`  | Tunísia                |      África      | `cross_year`              | `league_round_robin`   | **`07-21`** |   `08-20`→`05-25`   |       —        |
| `DZA`  | Argélia                |      África      | `cross_year`              | `league_round_robin`   | **`07-22`** |   `08-28`→`05-30`   |       —        |
| `ZAF`  | África do Sul          |      África      | `cross_year`              | `league_round_robin`   | **`07-23`** |   `08-08`→`05-24`   |       —        |
| `NGA`  | Nigéria                |      África      | `cross_year`              | `league_round_robin`   | **`07-24`** |   `08-25`→`05-28`   |       —        |
| `GHA`  | Gana                   |      África      | `cross_year`              | `league_round_robin`   | **`07-25`** |   `09-02`→`05-30`   |       —        |
| `MOZ`  | Moçambique             |      África      | `calendar_year`           | `league_round_robin`   | **`02-04`** |   `04-05`→`11-22`   |       —        |
| `AGO`  | Angola                 |      África      | `cross_year`              | `league_round_robin`   | **`07-26`** |   `08-28`→`05-25`   |       —        |

## 2. Perfis de Fallback (`data/national_fallback_ranges.json`)

Qualquer país ausente de `national_overrides.json` resolve sua agenda por um destes perfis, com `rolloverDate` distribuído via `fnv1a_32(countryCode)` respeitando o teto de `5` países/dia:

| ID do Perfil                |      Conf.       | Qtd. Alvo | Ciclo                     | Range de Virada | Offset Início |    Range Fim    | Blackout Padrão | Exemplos                        |
| :-------------------------- | :--------------: | :-------: | :------------------------ | :-------------: | :-----------: | :-------------: | :-------------: | :------------------------------ |
| `FB_EU_CENTRAL_EAST`        |      Europa      |    23     | `cross_year`              | `06-21`→`07-28` |  `+21..42d`   | `05-15`→`05-29` |   12-12→02-05   | CZE, SVK, HUN, ROU, BGR, SRB... |
| `FB_EU_SOUTH_MICRO`         |      Europa      |     5     | `cross_year`              | `07-02`→`07-31` |  `+28..45d`   | `05-05`→`05-22` |   12-22→01-05   | AND, SMR, MLT, GIB, CYP         |
| `FB_EU_NORDIC_BALTIC_CIVIL` |      Europa      |     5     | `calendar_year`           | `01-11`→`02-10` |  `+30..50d`   | `10-25`→`11-12` |        —        | EST, LVA, LTU, FRO, BLR         |
| `FB_SA_DEFAULT`             |  América do Sul  |     2     | `calendar_year`           | `01-06`→`01-28` |  `+20..35d`   | `11-25`→`12-10` |        —        | GUY, SUR                        |
| `FB_NA_CENTRAL`             | América do Norte |     4     | `apertura_clausura_cross` | `06-17`→`07-08` |  `+21..35d`   | `05-15`→`05-26` |   12-20→01-12   | SLV, NIC, PAN, BLZ              |
| `FB_NA_CARIBBEAN`           | América do Norte |    20     | `cross_year`              | `07-15`→`08-25` |  `+21..45d`   | `05-05`→`05-25` |        —        | DOM, HTI, TTO, CUB, BRB, GRD... |
| `FB_AS_WEST_ME`             |       Ásia       |    10     | `cross_year`              | `07-02`→`08-12` |  `+25..45d`   | `05-10`→`05-24` |        —        | IRQ, JOR, LBN, SYR, KWT, OMN... |
| `FB_AS_ASEAN_CROSS`         |       Ásia       |     9     | `cross_year`              | `06-26`→`07-28` |  `+21..35d`   | `05-05`→`05-22` |        —        | MYS, VNM, SGP, PHL, KHM, LAO... |
| `FB_AS_SOUTH_ASIA`          |       Ásia       |     7     | `southern_hemisphere`     | `08-01`→`08-29` |  `+25..42d`   | `04-15`→`05-15` |        —        | PAK, BGD, LKA, NPL, MDV, BTN... |
| `FB_AS_EAST_CENTRAL_CIVIL`  |       Ásia       |     8     | `calendar_year`           | `01-12`→`02-18` |  `+21..38d`   | `11-05`→`11-28` |        —        | UZB, KGZ, TJK, TKM, KAZ, MNG... |
| `FB_AF_NORTH_WEST_CENTRAL`  |      África      |    24     | `cross_year`              | `07-02`→`08-24` |  `+24..40d`   | `05-15`→`05-30` |        —        | LBY, SDN, MRT, CMR, CIV, SEN... |
| `FB_AF_EAST_SOUTH`          |      África      |    13     | `cross_year`              | `07-10`→`08-28` |  `+21..38d`   | `05-12`→`05-29` |        —        | KEN, UGA, TZA, ETH, RWA, BDI... |
| `FB_OC_ISLANDS`             |     Oceania      |     9     | `calendar_year`           | `01-12`→`02-22` |  `+21..35d`   | `11-01`→`12-05` |        —        | FIJ, PNG, SLB, VUT, NCL, TAH... |

## 3. Como Promover um País de Fallback para Override Obrigatório

1. Adicione o objeto no formato `NationalOverrideConfig` em `data/national_overrides.json`.
2. Escolha um `rolloverDate` livre (fora de `01-01`, `07-01`, das 6 viradas continentais e das janelas internacionais).
3. Decremente em `1` o campo `expectedCountries` do perfil de fallback correspondente para manter o total em `199`.
4. Rode `python3 scripts/validate_calendar_stack.py` e confirme `Errors: 0`.
