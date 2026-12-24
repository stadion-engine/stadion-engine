# Vagas por Colocação no Ranking e Fases Prévias (Todos os 6 Continentes)

> **Arquivos extras (não modificam arquivos existentes):** gerados a partir de `data/coefficients/access_list_per_rank.json`, `data/coefficients/preliminary_flows.json` e `data/coefficients/preliminary_window_schedule_notes.json`.
> **Cobertura geográfica estrita:** `EU` (55) + `SA` (12, inclui `GUY` e `SUR`) + `AS` (44 = 22 `west` + 22 `east`, inclui `KAZ`) + `AF` (46) + `NA` (31 = 3 `north` + 7 `central` + 21 `caribbean`) + `OC` (11, inclui `AUS`) = **199 países**.
> **Sem nomes com direitos de marca.** Os códigos em _Seed inicial_ são apenas exemplos ilustrativos de Ano 0 (`initial_seed_coefficients.json`).

## 1. Resumo de Reconciliação com `access_list_bands.json` (Sem Editá-lo)

Para fechar todas as chaves eliminatórias com **número par exato de clubes** sem deixar vagas órfãs, três ajustes pontuais de paridade ficam registrados exclusivamente nestes arquivos extras:

| Continente | Ajuste Aplicado Apenas nos Arquivos Extras                                                                                                                      | Motivo Matemático                                                                                                                                 |
| :--------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| **`EU`**   | Pos. `16–17` em `eu_club_cup`: `qr1` → `qr2_main`; Pos. `23–29` em `eu_continental_trophy`: 1 vaga `qr1` → `qr2_main`; Pos. `34–50`: 1ª vaga `qr2` → `qr1_main` | Fecha `eu_t2_qr1_m` em `16→8`, `eu_t2_po` em `26→13`, `eu_t3_qr1_m` em `74→37`, `eu_t3_qr2_m` em `80→40` e os 3 níveis exatamente em **36/36/36** |
| **`AS`**   | Por zona: Pos. `5–6` ganham 1 vaga em `as_t1_po_zone`; Pos. `13–14` entram em `as_t2_po_zone` (em vez de preliminar N3)                                         | Fecha `as_t1_po_zone` em `4→2` (+10 dir. = **12/zona**), `as_t2_po_zone` em `8→4` (+10 dir. +2 descidas = **16/zona**) e **10/zona** no nível 3   |
| **`NA`**   | `na_subreg_central_cup`: pos. `1–6` com 3 vagas + pos. `7` com 2 vagas = **20 clubes** (em vez de 21)                                                           | Fecha exatamente **4 grupos de 5** sem rodada extra de desempate; as 27 vagas da `na_continental_cup` permanecem idênticas                        |

## 2. Europa (`EU` — 55 países, virada `06-20`)

```text
Nível 1 (eu_continental_cup) -> 36 na Fase de Liga:
  Caminho Campeões: QR1_C (32->16) -> QR2_C (16+8=24->12) -> QR3_C (12->6) -> PO_C (6+4=10->5 LP)
                         |L:16            |L:12                 |L:6           |L:5 -> N2 LP
                         v                v                     v
  Caminho Liga:     QR2_L (6->3) ---> QR3_L (3+5=8->4) ---> PO_L (4->2 LP)
                         |L:3             |L:4 -> N2 LP         |L:2 -> N2 LP
                         v
Nível 2 (eu_club_cup) -> 36 na Fase de Liga:
  QR1_M (16->8) -> QR2_M (8+8=16->8) -> QR3_M (8+3+3=14->7) --+
       |L:8             |L:8                 |L:7             +-> PO (7+6+6+7=26 -> 13 LP)
  QR3_C (12 descidos N1 QR2_C -> 6) --------------------------+       |L:13 -> N3 LP
       |L:6
       v
Nível 3 (eu_continental_trophy) -> 36 na Fase de Liga:
  Caminho Campeões: QR2_C (16->8) -> QR3_C (8->4) -> PO_C (4+6=10 -> 5 LP)
  Caminho Geral:    QR1_M (74->37) -> QR2_M (37+35+8=80->40) -> QR3_M (40+8=48->24) -> PO_M (24+5+7=36 -> 18 LP)
  Fecho N3 LP = 18 (PO_M) + 5 (PO_C) + 13 (descidos N2 PO) = 36 exatos!
  Fecho N2 LP = 11 (base) + 1 (DT N3) + 5 + 4 + 2 (descidos N1) + 13 (N2 PO) = 36 exatos!
  Fecho N1 LP = 25 (base) + 2 (desempenho sazonal) + 2 (DT N1/N2) + 5 (PO_C) + 2 (PO_L) = 36 exatos!
```

> **Nota sobre `pos. 55`:** o padrão usa `54` países com liga nacional + `pos. 55` apenas com copa (`no_domestic_league_association`). Se todos os 55 países tiverem liga nacional ativa no datapack, `pos. 55` entra em `qr1_champions` e `pos. 23` recebe _bye_ direto para `qr2_champions` (mantendo `32` clubes em `qr1_champions`).

### Tabela completa `EU` (posições 1 a 55)

| Pos. | Seed ilustrativo |   Total   | N1 (`eu_continental_cup`)       | N2 (`eu_club_cup`)    | N3 (`eu_continental_trophy`) |
| :--: | :--------------: | :-------: | :------------------------------ | :-------------------- | :--------------------------- |
|  1   |       ENG        | 7 (4+2+1) | 4×`league_phase`                | 2×`league_phase`      | `po`                         |
|  2   |       ITA        | 7 (4+2+1) | 4×`league_phase`                | 2×`league_phase`      | `po`                         |
|  3   |       ESP        | 7 (4+2+1) | 4×`league_phase`                | 2×`league_phase`      | `po`                         |
|  4   |       DEU        | 7 (4+2+1) | 4×`league_phase`                | 2×`league_phase`      | `po`                         |
|  5   |       FRA        | 7 (4+2+1) | 3×`league_phase` + `qr3_league` | 2×`league_phase`      | `po`                         |
|  6   |       PRT        | 6 (3+2+1) | 2×`league_phase` + `qr3_league` | `league_phase` + `po` | `qr2_main`                   |
|  7   |       BEL        | 5 (2+2+1) | `league_phase` + `qr3_league`   | `po` + `qr2_main`     | `qr2_main`                   |
|  8   |       NLD        | 5 (2+2+1) | `league_phase` + `qr3_league`   | `po` + `qr2_main`     | `qr2_main`                   |
|  9   |       TUR        | 5 (2+2+1) | `league_phase` + `qr3_league`   | `po` + `qr2_main`     | `qr2_main`                   |
|  10  |       GRC        | 5 (2+2+1) | `league_phase` + `qr2_league`   | `po` + `qr2_main`     | `qr2_main`                   |
|  11  |       CZE        | 5 (2+2+1) | `po_champions` + `qr2_league`   | `po` + `qr2_main`     | `qr2_main`                   |
|  12  |       AUT        | 5 (2+2+1) | `po_champions` + `qr2_league`   | `po` + `qr2_main`     | `qr2_main`                   |
|  13  |       NOR        | 5 (2+1+2) | `po_champions` + `qr2_league`   | `qr3_main`            | 2×`qr2_main`                 |
|  14  |       DNK        | 5 (2+1+2) | `po_champions` + `qr2_league`   | `qr3_main`            | 2×`qr2_main`                 |
|  15  |       CHE        | 5 (2+1+2) | `qr2_champions` + `qr2_league`  | `qr3_main`            | 2×`qr2_main`                 |
|  16  |       SCO        | 4 (1+1+2) | `qr2_champions`                 | `qr2_main`            | 2×`qr2_main`                 |
|  17  |       POL        | 4 (1+1+2) | `qr2_champions`                 | `qr2_main`            | 2×`qr2_main`                 |
|  18  |       UKR        | 4 (1+1+2) | `qr2_champions`                 | `qr1_main`            | 2×`qr2_main`                 |
|  19  |       SWE        | 4 (1+1+2) | `qr2_champions`                 | `qr1_main`            | 2×`qr2_main`                 |
|  20  |       RUS        | 4 (1+1+2) | `qr2_champions`                 | `qr1_main`            | 2×`qr2_main`                 |
|  21  |        —         | 4 (1+1+2) | `qr2_champions`                 | `qr1_main`            | 2×`qr2_main`                 |
|  22  |        —         | 4 (1+1+2) | `qr2_champions`                 | `qr1_main`            | 2×`qr2_main`                 |
|  23  |        —         | 4 (1+1+2) | `qr1_champions`                 | `qr1_main`            | `qr2_main` + `qr1_main`      |
|  24  |        —         | 4 (1+1+2) | `qr1_champions`                 | `qr1_main`            | `qr2_main` + `qr1_main`      |
|  25  |        —         | 4 (1+1+2) | `qr1_champions`                 | `qr1_main`            | `qr2_main` + `qr1_main`      |
|  26  |        —         | 4 (1+1+2) | `qr1_champions`                 | `qr1_main`            | `qr2_main` + `qr1_main`      |
|  27  |        —         | 4 (1+1+2) | `qr1_champions`                 | `qr1_main`            | `qr2_main` + `qr1_main`      |
|  28  |        —         | 4 (1+1+2) | `qr1_champions`                 | `qr1_main`            | `qr2_main` + `qr1_main`      |
|  29  |        —         | 4 (1+1+2) | `qr1_champions`                 | `qr1_main`            | `qr2_main` + `qr1_main`      |
|  30  |        —         | 4 (1+1+2) | `qr1_champions`                 | `qr1_main`            | 2×`qr1_main`                 |
|  31  |        —         | 4 (1+1+2) | `qr1_champions`                 | `qr1_main`            | 2×`qr1_main`                 |
|  32  |        —         | 4 (1+1+2) | `qr1_champions`                 | `qr1_main`            | 2×`qr1_main`                 |
|  33  |        —         | 4 (1+1+2) | `qr1_champions`                 | `qr1_main`            | 2×`qr1_main`                 |
|  34  |        —         | 4 (1+0+3) | `qr1_champions`                 | —                     | 3×`qr1_main`                 |
|  35  |        —         | 4 (1+0+3) | `qr1_champions`                 | —                     | 3×`qr1_main`                 |
|  36  |        —         | 4 (1+0+3) | `qr1_champions`                 | —                     | 3×`qr1_main`                 |
|  37  |        —         | 4 (1+0+3) | `qr1_champions`                 | —                     | 3×`qr1_main`                 |
|  38  |        —         | 4 (1+0+3) | `qr1_champions`                 | —                     | 3×`qr1_main`                 |
|  39  |        —         | 4 (1+0+3) | `qr1_champions`                 | —                     | 3×`qr1_main`                 |
|  40  |        —         | 4 (1+0+3) | `qr1_champions`                 | —                     | 3×`qr1_main`                 |
|  41  |        —         | 4 (1+0+3) | `qr1_champions`                 | —                     | 3×`qr1_main`                 |
|  42  |        —         | 4 (1+0+3) | `qr1_champions`                 | —                     | 3×`qr1_main`                 |
|  43  |        —         | 4 (1+0+3) | `qr1_champions`                 | —                     | 3×`qr1_main`                 |
|  44  |        —         | 4 (1+0+3) | `qr1_champions`                 | —                     | 3×`qr1_main`                 |
|  45  |        —         | 4 (1+0+3) | `qr1_champions`                 | —                     | 3×`qr1_main`                 |
|  46  |        —         | 4 (1+0+3) | `qr1_champions`                 | —                     | 3×`qr1_main`                 |
|  47  |        —         | 4 (1+0+3) | `qr1_champions`                 | —                     | 3×`qr1_main`                 |
|  48  |        —         | 4 (1+0+3) | `qr1_champions`                 | —                     | 3×`qr1_main`                 |
|  49  |        —         | 4 (1+0+3) | `qr1_champions`                 | —                     | 3×`qr1_main`                 |
|  50  |        —         | 4 (1+0+3) | `qr1_champions`                 | —                     | 3×`qr1_main`                 |
|  51  |        —         | 3 (1+0+2) | `qr1_champions`                 | —                     | 2×`qr1_main`                 |
|  52  |        —         | 3 (1+0+2) | `qr1_champions`                 | —                     | 2×`qr1_main`                 |
|  53  |        —         | 3 (1+0+2) | `qr1_champions`                 | —                     | 2×`qr1_main`                 |
|  54  |        —         | 3 (1+0+2) | `qr1_champions`                 | —                     | 2×`qr1_main`                 |
|  55  |        —         | 1 (0+0+1) | —                               | —                     | `qr2_main`                   |

## 3. América do Sul (`SA` — 12 países, inclui `GUY` e `SUR`, virada `01-05`)

```text
Nível 1 (sa_continental_cup): 26 diretos + 2 DT (N1/N2) + qr1 (8->4) + qr2 (16->8) + qr3 (8->4) = 32 nos grupos
                                                              |L:4 da qr3 descem p/ grupos N2
                                                              v
Nível 2 (sa_club_cup):        12 diretos + 4 descidos qr3 + qr1 (32->16) = 32 nos grupos
Pós-grupos: 8 terceiros de N1 -> repescagem (16 clubes -> 8) vs 8 segundos de N2 -> oitavas N2!
```

| Pos. | Seed ilustrativo |  Total   | N1 (`sa_continental_cup`)       | N2 (`sa_club_cup`) |
| :--: | :--------------: | :------: | :------------------------------ | :----------------- |
|  1   |       BRA        | 13 (7+6) | 5×`group_stage` + 2×`qr2`       | 6×`group_stage`    |
|  2   |       ARG        | 12 (6+6) | 5×`group_stage` + `qr2`         | 6×`group_stage`    |
|  3   |       ECU        | 8 (4+4)  | 2×`group_stage` + 2×`qr2`       | 4×`qr1`            |
|  4   |       COL        | 8 (4+4)  | 2×`group_stage` + 2×`qr2`       | 4×`qr1`            |
|  5   |       URY        | 8 (4+4)  | 2×`group_stage` + `qr2` + `qr1` | 4×`qr1`            |
|  6   |       PRY        | 8 (4+4)  | 2×`group_stage` + `qr2` + `qr1` | 4×`qr1`            |
|  7   |       CHL        | 8 (4+4)  | 2×`group_stage` + `qr2` + `qr1` | 4×`qr1`            |
|  8   |       PER        | 7 (3+4)  | 2×`group_stage` + `qr1`         | 4×`qr1`            |
|  9   |       BOL        | 6 (3+3)  | 2×`group_stage` + `qr1`         | 3×`qr1`            |
|  10  |       VEN        | 6 (3+3)  | 2×`group_stage` + `qr1`         | 3×`qr1`            |
|  11  |       SUR        | 3 (2+1)  | `qr2` + `qr1`                   | `qr1`              |
|  12  |       GUY        | 3 (2+1)  | `qr2` + `qr1`                   | `qr1`              |

## 4. Ásia (`AS` — 44 países: 22 `west` + 22 `east`, inclui `KAZ` em `west`, exclui `AUS`, virada `06-25`)

```text
POR ZONA (west e east idênticas, todas as prévias rodam em paralelo em AS_PRELIM):
  N1 (as_continental_cup):    10 diretos + po_zone (4->2) = 12/zona (24 totais)
                                             |L:2 descem p/ grupos N2
  N2 (as_club_cup):           10 diretos + 2 descidos + po_zone (8->4) = 16/zona (32 totais)
                                                          |L:4 descem p/ grupos N3
  N3 (as_continental_trophy):  2 diretos + 4 descidos + prelim_zone (8->4) = 10/zona (20 totais)
```

### Tabela completa por zona (`west` 1–22 e `east` 1–22)

| Pos. na Zona | Seed `west` | Seed `east` |   Total   | N1 (`as_continental_cup`)    | N2 (`as_club_cup`)        | N3 (`as_continental_trophy`) |
| :----------: | :---------: | :---------: | :-------: | :--------------------------- | :------------------------ | :--------------------------- |
|      1       |     SAU     |     JPN     | 4 (3+1+0) | 3×`league_phase`             | `group_stage`             | —                            |
|      2       |     ARE     |     KOR     | 4 (3+1+0) | 2×`league_phase` + `po_zone` | `group_stage`             | —                            |
|      3       |     QAT     |     THA     | 3 (2+1+0) | 2×`league_phase`             | `group_stage`             | —                            |
|      4       |     IRN     |     CHN     | 3 (2+1+0) | `league_phase` + `po_zone`   | `group_stage`             | —                            |
|      5       |     UZB     |     MYS     | 3 (2+1+0) | `league_phase` + `po_zone`   | `group_stage`             | —                            |
|      6       |     IRQ     |     VNM     | 3 (2+1+0) | `league_phase` + `po_zone`   | `group_stage`             | —                            |
|      7       |     JOR     |     IDN     | 2 (0+2+0) | —                            | `group_stage` + `po_zone` | —                            |
|      8       |     KAZ     |      —      | 2 (0+2+0) | —                            | `group_stage` + `po_zone` | —                            |
|      9       |      —      |      —      | 2 (0+2+0) | —                            | `group_stage` + `po_zone` | —                            |
|      10      |      —      |      —      | 2 (0+2+0) | —                            | `group_stage` + `po_zone` | —                            |
|      11      |      —      |      —      | 2 (0+1+1) | —                            | `po_zone`                 | `group_stage`                |
|      12      |      —      |      —      | 2 (0+1+1) | —                            | `po_zone`                 | `group_stage`                |
|      13      |      —      |      —      | 1 (0+1+0) | —                            | `po_zone`                 | —                            |
|      14      |      —      |      —      | 1 (0+1+0) | —                            | `po_zone`                 | —                            |
|      15      |      —      |      —      | 1 (0+0+1) | —                            | —                         | `prelim_zone`                |
|      16      |      —      |      —      | 1 (0+0+1) | —                            | —                         | `prelim_zone`                |
|      17      |      —      |      —      | 1 (0+0+1) | —                            | —                         | `prelim_zone`                |
|      18      |      —      |      —      | 1 (0+0+1) | —                            | —                         | `prelim_zone`                |
|      19      |      —      |      —      | 1 (0+0+1) | —                            | —                         | `prelim_zone`                |
|      20      |      —      |      —      | 1 (0+0+1) | —                            | —                         | `prelim_zone`                |
|      21      |      —      |      —      | 1 (0+0+1) | —                            | —                         | `prelim_zone`                |
|      22      |      —      |      —      | 1 (0+0+1) | —                            | —                         | `prelim_zone`                |

## 5. África (`AF` — 46 países, virada `06-28`)

```text
N1 (af_continental_cup): 58 inscritos -> 52 em prelim_1 (26 W) + 6 byes (pos. 1–6 #1) = 32 em prelim_2 -> 16 nos grupos
N2 (af_club_cup):        58 inscritos -> 52 em prelim_1 (26 W) + 6 byes (pos. 1–6 #1) = 32 em prelim_2 -> 16 nos grupos
```

| Pos. | Seed ilustrativo |  Total  | N1 (`af_continental_cup`) | N2 (`af_club_cup`)      |
| :--: | :--------------: | :-----: | :------------------------ | :---------------------- |
|  1   |       EGY        | 4 (2+2) | `prelim_2` + `prelim_1`   | `prelim_2` + `prelim_1` |
|  2   |       MAR        | 4 (2+2) | `prelim_2` + `prelim_1`   | `prelim_2` + `prelim_1` |
|  3   |       DZA        | 4 (2+2) | `prelim_2` + `prelim_1`   | `prelim_2` + `prelim_1` |
|  4   |       ZAF        | 4 (2+2) | `prelim_2` + `prelim_1`   | `prelim_2` + `prelim_1` |
|  5   |       TUN        | 4 (2+2) | `prelim_2` + `prelim_1`   | `prelim_2` + `prelim_1` |
|  6   |       TZA        | 4 (2+2) | `prelim_2` + `prelim_1`   | `prelim_2` + `prelim_1` |
|  7   |       COD        | 4 (2+2) | 2×`prelim_1`              | 2×`prelim_1`            |
|  8   |       AGO        | 4 (2+2) | 2×`prelim_1`              | 2×`prelim_1`            |
|  9   |       SDN        | 4 (2+2) | 2×`prelim_1`              | 2×`prelim_1`            |
|  10  |       NGA        | 4 (2+2) | 2×`prelim_1`              | 2×`prelim_1`            |
|  11  |       CIV        | 4 (2+2) | 2×`prelim_1`              | 2×`prelim_1`            |
|  12  |       GHA        | 4 (2+2) | 2×`prelim_1`              | 2×`prelim_1`            |
|  13  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  14  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  15  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  16  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  17  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  18  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  19  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  20  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  21  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  22  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  23  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  24  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  25  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  26  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  27  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  28  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  29  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  30  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  31  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  32  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  33  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  34  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  35  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  36  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  37  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  38  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  39  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  40  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  41  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  42  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  43  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  44  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  45  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |
|  46  |        —         | 2 (1+1) | `prelim_1`                | `prelim_1`              |

## 6. América do Norte, Central e Caribe (`NA` — 31 países, exclui `GUY` e `SUR`, virada `06-16`)

```text
Norte (diretas):     15 vagas (2 direto Oitavas + 13 em R1)
Copa do Norte:        3 vagas (1 direto Oitavas +  2 em R1)
Copa Central (20):    4 grupos de 5 -> QF/SF/repescagem -> 6 vagas (1 Oitavas + 5 R1)
Escudo Caribe (16):   4 grupos de 4 -> Finalistas (2) sobem à Copa do Caribe
Copa do Caribe (10):  8 diretos + 2 Escudo -> 2 grupos de 5 -> 3 vagas (1 Oitavas + 2 R1)
TOTAL na_continental_cup = 27 clubes (5 direto Oitavas + 22 em R1 -> 11 W -> 16 Oitavas)
```

### Sub-região `north` (pos. 1–3)

| Pos. | Seed ilustrativo | Diretas N1 | Oitavas Dir. | R1 Dir. | Copa Alimentadora     |
| :--: | :--------------: | :--------: | :----------: | :-----: | :-------------------- |
|  1   |       MEX        |     6      |      1       |    5    | `na_subreg_north_cup` |
|  2   |       USA        |     5      |      1       |    4    | `na_subreg_north_cup` |
|  3   |       CAN        |     4      |      0       |    4    | `na_subreg_north_cup` |

### Sub-região `central` (pos. 1–7)

| Pos. | Seed ilustrativo | Competição              |    Entrada    | Vagas na Sub-copa |
| :--: | :--------------: | :---------------------- | :-----------: | :---------------: |
|  1   |       CRI        | `na_subreg_central_cup` | `group_stage` |         3         |
|  2   |       HND        | `na_subreg_central_cup` | `group_stage` |         3         |
|  3   |       GTM        | `na_subreg_central_cup` | `group_stage` |         3         |
|  4   |       PAN        | `na_subreg_central_cup` | `group_stage` |         3         |
|  5   |       SLV        | `na_subreg_central_cup` | `group_stage` |         3         |
|  6   |       NIC        | `na_subreg_central_cup` | `group_stage` |         3         |
|  7   |       BLZ        | `na_subreg_central_cup` | `group_stage` |         2         |

### Sub-região `caribbean` (pos. 1–21)

| Pos. | Seed ilustrativo | Competição                   |    Entrada    | Vagas |
| :--: | :--------------: | :--------------------------- | :-----------: | :---: |
|  1   |       JAM        | `na_subreg_caribbean_cup`    | `group_stage` |   2   |
|  2   |       DOM        | `na_subreg_caribbean_cup`    | `group_stage` |   2   |
|  3   |       TTO        | `na_subreg_caribbean_cup`    | `group_stage` |   2   |
|  4   |       HTI        | `na_subreg_caribbean_cup`    | `group_stage` |   1   |
|  5   |       CUB        | `na_subreg_caribbean_cup`    | `group_stage` |   1   |
|  6   |        —         | `na_subreg_caribbean_shield` | `group_stage` |   1   |
|  7   |        —         | `na_subreg_caribbean_shield` | `group_stage` |   1   |
|  8   |        —         | `na_subreg_caribbean_shield` | `group_stage` |   1   |
|  9   |        —         | `na_subreg_caribbean_shield` | `group_stage` |   1   |
|  10  |        —         | `na_subreg_caribbean_shield` | `group_stage` |   1   |
|  11  |        —         | `na_subreg_caribbean_shield` | `group_stage` |   1   |
|  12  |        —         | `na_subreg_caribbean_shield` | `group_stage` |   1   |
|  13  |        —         | `na_subreg_caribbean_shield` | `group_stage` |   1   |
|  14  |        —         | `na_subreg_caribbean_shield` | `group_stage` |   1   |
|  15  |        —         | `na_subreg_caribbean_shield` | `group_stage` |   1   |
|  16  |        —         | `na_subreg_caribbean_shield` | `group_stage` |   1   |
|  17  |        —         | `na_subreg_caribbean_shield` | `group_stage` |   1   |
|  18  |        —         | `na_subreg_caribbean_shield` | `group_stage` |   1   |
|  19  |        —         | `na_subreg_caribbean_shield` | `group_stage` |   1   |
|  20  |        —         | `na_subreg_caribbean_shield` | `group_stage` |   1   |
|  21  |        —         | `na_subreg_caribbean_shield` | `group_stage` |   1   |

## 7. Oceania (`OC` — 11 países, inclui `AUS`, virada `01-10`)

```text
Pos. 1–4: 6 clubes diretos nos grupos
Pos. 5–11: 7 clubes em preliminar centralizada (OC_PRELIM, Grupo A=4 / Grupo B=3) -> 2 avançam
TOTAL oc_continental_cup: 8 clubes nos grupos (2 grupos de 4)
```

| Pos. | Seed ilustrativo | Total N1 | Entrada              |
| :--: | :--------------: | :------: | :------------------- |
|  1   |       AUS        |    2     | 2×`group_stage`      |
|  2   |       NZL        |    2     | 2×`group_stage`      |
|  3   |       NCL        |    1     | `group_stage`        |
|  4   |       FIJ        |    1     | `group_stage`        |
|  5   |       TAH        |    1     | `prelim_centralized` |
|  6   |       PNG        |    1     | `prelim_centralized` |
|  7   |       SLB        |    1     | `prelim_centralized` |
|  8   |       VUT        |    1     | `prelim_centralized` |
|  9   |        —         |    1     | `prelim_centralized` |
|  10  |        —         |    1     | `prelim_centralized` |
|  11  |        —         |    1     | `prelim_centralized` |

## 8. Auditoria de Encaixe nas Janelas de Prévias (2026–2045)

| Janela          | Cont. |  Datas Atuais   | Tipo                 | Datas Necessárias | Resultado (20 edições)                     |
| :-------------- | :---: | :-------------: | :------------------- | :---------------: | :----------------------------------------- |
| `EU_QUALIFIERS` | `EU`  | `07-08`→`08-28` | `midweek_tue_thu`    |         8         | `tight_in_6_of_20_years_for_7d_gap`        |
| `SA_PRE_F1_F3`  | `SA`  | `01-27`→`03-13` | `midweek_tue_thu`    |         6         | `fits_with_7d_gap_after_start_01_27`       |
| `AS_PRELIM`     | `AS`  | `08-04`→`08-22` | `midweek_tue_thu`    |         2         | `fits_comfortably_min_gap_14d`             |
| `AF_PRELIM_1`   | `AF`  | `08-15`→`08-28` | `weekend_or_midweek` |         2         | `fits_min_gap_9d_midweek_or_7d_weekend`    |
| `AF_PRELIM_2`   | `AF`  | `09-14`→`09-29` | `weekend_or_midweek` |         2         | `fits_min_gap_9d_midweek_or_7d_weekend`    |
| `NA_CUP_R1`     | `NA`  | `02-03`→`02-28` | `midweek_tue_thu`    |         2         | `fits_comfortably_min_gap_14d`             |
| `OC_PRELIM`     | `OC`  | `01-24`→`02-08` | `centralized_block`  |      3 rod.       | `fits_comfortably_centralized_3_matchdays` |

- **Atenção `EU_QUALIFIERS` (`07-08`→`08-28`):** em 6 de 20 anos (ex.: 2028, 2033, 2034) só cabem 7 quartas-feiras com folga de 7 dias. Opção sem editar `continental_calendars.json`: rodar `QR1` em **jogo único** (7 datas, gap >= 7d nos 20 anos). Alternativa para manter 4 fases ida e volta com folga de 7 dias em 100% dos anos: antecipar opcionalmente `EU_QUALIFIERS` para `07-02`.
- **Atenção `AS_PRELIM` (`08-04`→`08-22`):** as 3 prévias (`as_t1_po_zone`, `as_t2_po_zone`, `as_t3_pre_zone`) rodam **em paralelo** sem cascata entre si, cabendo com folga de 14 dias em 2 datas.
