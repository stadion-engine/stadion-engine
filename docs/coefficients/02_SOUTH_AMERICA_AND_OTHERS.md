# Coeficientes da América do Sul (`SA`) e Demais Continentes (`AS`, `AF`, `NA`, `OC`)

Todos os 6 continentes rodam no **mesmo motor dirigido a dados**, mudando apenas janela, pesos anuais, uso ou não de divisor, divisão zonal/sub-regional e tabelas de bônus em `data/coefficients/coefficient_rules.json`.

## 1. Comparativo Geral dos 6 Continentes (199 países)

| Continente                | Países | Virada  | Janela País | Lag | Fórmula                           | Pesos Anuais (recente -> antigo)           |             Janela Clube             | Competições                                                  |
| :------------------------ | :----: | :-----: | :---------: | :-: | :-------------------------------- | :----------------------------------------- | :----------------------------------: | :----------------------------------------------------------- |
| **`EU`** Europa           |   55   | `06-20` |   5 anos    |  1  | Média (`÷ N`)                     | `[1, 1, 1, 1, 1]`                          | 5 anos (piso 20%) + 10 anos (prêmio) | `eu_continental_cup`, `eu_club_cup`, `eu_continental_trophy` |
| **`SA`** América do Sul   |   12   | `01-05` |   5 anos    |  1  | Média (`÷ N`)                     | `[1, 1, 1, 1, 1]`                          |      10 anos (linear, piso 10%)      | `sa_continental_cup`, `sa_club_cup`                          |
| **`AS`** Ásia             |   44   | `06-25` |   8 anos    |  1  | Média ponderada por nível (`÷ N`) | `[1.0, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3]` |          5 anos (piso 15%)           | `as_continental_cup`, `as_club_cup`, `as_continental_trophy` |
| **`AF`** África           |   46   | `06-28` |   5 anos    |  1  | **Fase máxima sem divisor**       | `[5, 4, 3, 2, 1]`                          |          5 anos (`[5..1]`)           | `af_continental_cup`, `af_club_cup`                          |
| **`NA`** América do Norte |   31   | `06-16` |   5 anos    |  1  | Média ponderada por nível (`÷ N`) | `[1, 1, 1, 1, 1]`                          |          5 anos (piso 15%)           | `na_continental_cup` + 4 sub-regionais                       |
| **`OC`** Oceania          |   11   | `01-10` |   4 anos    |  1  | Média (`÷ N`)                     | `[1, 1, 1, 1]`                             |          4 anos (piso 10%)           | `oc_continental_cup`                                         |

> **Observação geográfica obrigatória:** `GUY` e `SUR` estão em **`SA`**, `AUS` está em **`OC`**, e `KAZ` está em **`AS`** (zona `west`). Total: `55 + 12 + 44 + 46 + 31 + 11 = 199`.

---

## 2. América do Sul (`SA` — 12 países: 10 principais + `GUY` e `SUR`)

### Por que esse desenho?

Combina a **dinâmica de ranking de países em 5 anos** (permitindo que qualquer país que evolua no save conquiste mais vagas, em vez de congelar para sempre) com o **ranking de clubes de 10 anos com decaimento linear** (muito próximo do modelo real de potes da região).

- **Pontos de partida:** prévias `1000` / `500` / `0`; grupos e mata-mata `2000` / `1000` / `0`.
- **Peso por nível no país:** `sa_continental_cup = 1000` (`1,0x`), `sa_club_cup = 800` (`0,8x`).
- **Bônus por fase:**
  - `sa_continental_cup` (nível 1): grupos `4000`, oitavas `1500`, quartas `1500`, semi `1500`, final `1500`, campeão `+2000`.
  - `sa_club_cup` (nível 2): grupos `1000`, repescagem `500`, oitavas `750`, quartas `1000`, semi `1000`, final `1000`, campeão `+1000`.
- **Transferência de 3º colocado:** o 3º de cada grupo de `sa_continental_cup` desce para a repescagem de `sa_club_cup` e **não** entra duas vezes no divisor `N` do país.
- **Lista de Acesso (`SA` — chaves fechando em 32/32 exatos):**

|                    Posição                    | Nível 1 (`sa_continental_cup`)       | Nível 2 (`sa_club_cup`) |
| :-------------------------------------------: | :----------------------------------- | :---------------------- |
|                    **1º**                     | **7** (5 grupos + 2 `qr2`)           | **6** (6 diretos)       |
|                    **2º**                     | **6** (5 grupos + 1 `qr2`)           | **6** (6 diretos)       |
|                  **3º e 4º**                  | **4** (2 grupos + 2 `qr2`)           | **4** (4 `qr1`)         |
|                 **5º ao 7º**                  | **4** (2 grupos + 1 `qr2` + 1 `qr1`) | **4** (4 `qr1`)         |
|                    **8º**                     | **3** (2 grupos + 1 `qr1`)           | **4** (4 `qr1`)         |
|                 **9º e 10º**                  | **3** (2 grupos + 1 `qr1`)           | **3** (3 `qr1`)         |
| **11º e 12º** _(`GUY`/`SUR` no seed inicial)_ | **2** (1 `qr2` + 1 `qr1`)            | **1** (1 `qr1`)         |

- **Balancete exato:**
  - **Nível 1:** `26` diretos + `2` detentores de título (níveis 1 e 2) = `28` + `4` vencedores da 3ª prévia (`qr1` 8→4, `qr2` 16→8, `qr3` 8→4) = **`32` clubes** nos grupos. Perdedores da 1ª e 2ª prévias saem; os 4 perdedores da 3ª prévia descem aos grupos do nível 2.
  - **Nível 2:** `12` diretos (`1º–2º`) + `16` vencedores da `qr1` (`32` clubes → `16` avançam) + `4` perdedores da 3ª prévia do nível 1 = **`32` clubes** nos grupos.
- **Vagas extras:** sem vagas de desempenho sazonal (`0`); apenas os 2 detentores de título com cascata doméstica.

---

## 3. Ásia (`AS` — 44 países, incluindo `KAZ`, sem `AUS`)

- **Separação zonal (`west` = 22, `east` = 22):** o ranking de países é apurado **por zona** na hora de distribuir vagas (mantendo 12 clubes de cada lado no nível 1). A exibição unificada de 44 países fica apenas para a UI.
- **Janela de 8 anos ponderada:** `[1000, 900, 800, 700, 600, 500, 400, 300]` (`lagYears: 1`).
- **Pontos de partida (valoriza vitórias):** prévias `1500` / `500` / `0`; fase principal `3000` / `1000` / `0`.
- **Peso por competição (proporção aproximada `1 : 2/3 : 1/3`):** `as_continental_cup = 1000`, `as_club_cup = 667`, `as_continental_trophy = 333`.
- **Bônus por fase:**
  - Nível 1 (`as_continental_cup`): grupos `3000`, oitavas `3000`, quartas `1500`, semi `1500`, final `1500`, campeão `2000`.
  - Nível 2 (`as_club_cup`): grupos `2000`, oitavas `2000`, quartas `1000`, semi `1000`, final `1000`, campeão `1500`.
  - Nível 3 (`as_continental_trophy`): grupos `1000`, quartas `1000`, semi `500`, final `500`, campeão `1000`.
- **Lista de Acesso por zona (`west` e `east`, idênticas):**
  - `1º`: 3 nível 1 diretos + 1 nível 2 direto
  - `2º`: 2 nível 1 diretos (+1 playoff) + 1 nível 2 direto
  - `3º`: 2 nível 1 diretos + 1 nível 2 direto
  - `4º`: 1 nível 1 direto (+1 playoff) + 1 nível 2 direto
  - `5º–6º`: 1 nível 1 direto + 1 playoff N1 + 1 nível 2 direto
  - `7º–10º`: 1 nível 2 direto + 1 playoff N2
  - `11º–12º`: 1 playoff N2 + 1 nível 3 direto
  - `13º–14º`: 1 playoff N2
  - `15º–22º`: 1 preliminar N3

---

## 4. África (`AF` — 46 países)

Espelha fielmente o modelo africano de **pontuação pela fase máxima alcançada** multiplicada por peso anual decrescente, **sem divisor**:

- **Janela:** `5` temporadas com pesos **`[5000, 4000, 3000, 2000, 1000]`** (`5, 4, 3, 2, 1`), `lagYears: 1`.
- **Sem pontos por partida individual:** cada clube marca apenas os pontos da **fase mais alta alcançada** naquela edição:
  - `af_continental_cup` (nível 1): 4º do grupo `1000`, 3º `2000`, quartas `3000`, semi `4000`, vice `5000`, campeão `6000`.
  - `af_club_cup` (nível 2): 4º do grupo `500`, 3º `1000`, quartas `2000`, semi `3000`, vice `4000`, campeão `5000`.
- **Exemplo rápido:** se um clube ganha o nível 1 no ano mais recente (`6000 × 5 = 30000`) e outro cai nas quartas no ano anterior (`3000 × 4 = 12000`), a soma do país acumula `42000` (`42,000`).
- **Lista de Acesso (`AF`, 46 países):**
  - `1º–12º`: **2** clubes no nível 1 + **2** clubes no nível 2 (total `4` clubes/país).
  - `13º–46º`: **1** clube no nível 1 + **1** clube no nível 2 (total `2` clubes/país).
  - Todas as vagas começam nas preliminares 1 e 2 (com `bye` na preliminar 1 para os melhores do ranking de clubes) até restarem `16` clubes em cada fase de grupos. Limite máximo no nível 1: `3` clubes se o detentor de título vier de fora da zona.

---

## 5. América do Norte, Central e Caribe (`NA` — 31 países, sem `GUY`/`SUR`)

Modelo híbrido em árvore com **3 sub-regiões** (`north`: 3, `central`: 7, `caribbean`: 21):

- **Janela:** `5` temporadas, `lagYears: 1`, média por clube (`÷ N`) com peso por nível: `na_continental_cup = 1000`, copas sub-regionais nível 2 = `600`, escudo nível 3 = `300`.
- **Pontos de jogo:** prévias `1000`/`500`; principal `2000`/`1000`.
- **Bônus:** `na_continental_cup` (`r1: 500`, `r16: 1000`, `qf: 1500`, `sf: 2000`, `final: 2500`, `champion: +1500`).
- **Vagas na `na_continental_cup` (27 clubes exatos):**
  - **Norte (diretas pelas ligas):** `1º` = 6 (`1` oitavas + `5` R1), `2º` = 5 (`1` oitavas + `4` R1), `3º` = 4 (`4` R1) → `15` vagas.
  - **Copa Sub-regional do Norte:** `3` vagas (`1` oitavas + `2` R1).
  - **Copa Sub-regional Central:** `6` vagas (`1` oitavas + `5` R1). As vagas _dentro_ da Copa Central seguem o sub-ranking dos 7 países (`1º–6º`: 3, `7º`: 2), total `20` clubes.
  - **Copa Sub-regional do Caribe:** `3` vagas (`1` oitavas + `2` R1). Países `6º–21º` do Caribe disputam o Escudo Sub-regional do Caribe como degrau prévio.
  - **Chave fechada:** `5` direto nas oitavas + `22` na 1ª rodada (`11` vencedores) = **`16` clubes nas oitavas**.

---

## 6. Oceania (`OC` — 11 países, incluindo `AUS`)

- **Janela:** `4` temporadas, `lagYears: 1`, média simples (`÷ N`), sem zonas.
- **Pontos de jogo:** preliminar `1000`/`500`; grupos e mata-mata `2000`/`1000`.
- **Bônus:** grupos `500`, semi `1000`, final `1500`, campeão `+1000`.
- **Lista de Acesso (`OC`, 11 países, 8 clubes nos grupos):**
  - `1º–2º` _(seed inicial: `AUS`, `NZL`)_: **2** vagas diretas nos grupos = `4` clubes.
  - `3º–4º`: **1** vaga direta nos grupos = `2` clubes.
  - `5º–11º` (`7` países): **1** vaga na preliminar (`OC_PRELIM`) disputando **`2` vagas** para os grupos → **`8` clubes** (2 grupos de 4).
