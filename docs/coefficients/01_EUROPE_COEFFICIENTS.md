# Coeficientes da Europa (`EU`) — Especificação Técnica Detalhada

Este documento aproxima ao máximo o funcionamento moderno do ranking europeu de clubes (3 níveis continentais com fase de liga de 36 clubes), utilizando exclusivamente **nomenclatura genérica sem direitos de marca** e os IDs de competição do **Stadion Engine**:

- **`eu_continental_cup`** — Copa Continental da Europa (nível 1, 8 rodadas na fase de liga até `EU_LP_MD7_8`)
- **`eu_club_cup`** — Copa de Clubes da Europa (nível 2, 8 rodadas na fase de liga até `EU_LP_MD7_8`)
- **`eu_continental_trophy`** — Troféu Continental da Europa (nível 3, 6 rodadas na fase de liga até `EU_LP_MD5_6`)

## 1. Os 3 Rankings Independentes da Europa

| Ranking                        |    Janela     |               Defasagem                |       Piso do País       | Uso no Jogo                                                                                          |
| :----------------------------- | :-----------: | :------------------------------------: | :----------------------: | :--------------------------------------------------------------------------------------------------- |
| **`countryRanking`** (país)    | 5 temporadas  | **1 temporada** (`T` usa `T-6 .. T-2`) |            —             | Define quantas vagas cada um dos 55 países recebe na lista de acesso e em qual fase cada clube entra |
| **`clubSportRanking`** (clube) | 5 temporadas  |        0 (`T` usa `T-5 .. T-1`)        | **20%** do total do país | Define potes de sorteio, cabeças de chave e qual clube herda vaga rebalanceada                       |
| **`clubPrizeRanking`** (clube) | 10 temporadas |       0 (`T` usa `T-10 .. T-1`)        |            —             | Apenas distribuição financeira/receita continental (não altera vagas nem potes)                      |

### Por que existe defasagem de 1 temporada?

Para que cada liga nacional saiba, **antes de a bola rolar**, quais posições da tabela darão vaga nos torneios continentais da temporada seguinte. Exemplo: na temporada `2027/28`, a lista de acesso base olha o acumulado de `2021/22` até `2025/26`. A única exceção são as **2 vagas extras de desempenho sazonal**, que olham apenas `T - 1` (sem defasagem).

## 2. Fórmula do Coeficiente Anual do País

$$\text{coef\_pais\_milli}(t) = \left\lfloor \frac{\sum_{c \in \text{clubes}} (\text{pontos\_jogo\_milli}_c + \text{bonus\_milli}_c)}{N_{\text{clubes}}} \right\rfloor$$

- **Aritmética inteira:** `1,000` equivale a `1000` (`u32`). Toda divisão é inteira com **truncamento para baixo** (nunca arredonda para cima).
- **Exemplos numéricos conferidos:**
  - `258125 / 9 = 28680` (`28,680`, descartando a fração `0,555...`).
  - `176750 / 8 = 22093` (`22,093`, descartando a fração `0,75`).
- **Divisor `N`:** inclui todos os clubes classificados do país naquela temporada. Um clube desistente ou excluído sem substituto do mesmo país **permanece no divisor `N`**.
- **Desempate entre países empatados no total de 5 anos:**
  1. Maior coeficiente anual na temporada mais recente da janela;
  2. Persistindo o empate, recua 1 temporada por vez dentro da janela;
  3. Último critério determinístico: `countryCode` em ordem alfabética crescente.

## 3. Pontos por Partida (`matchPointsMilli`)

| Fase                                         | Vitória | Empate | Derrota | Observação                                                                             |
| :------------------------------------------- | :-----: | :----: | :-----: | :------------------------------------------------------------------------------------- |
| Prévias e play-off inicial (`qualifying`)    | `1000`  | `500`  |   `0`   | Vale metade da fase principal                                                          |
| Fase de liga e mata-mata (`mainAndKnockout`) | `2000`  | `1000` |   `0`   | Mesmo peso nos 3 níveis (`eu_continental_cup`, `eu_club_cup`, `eu_continental_trophy`) |
| Exceção de jogo único (prévias)              | `1500`  | `1000` |  `500`  | Quando uma eliminatória ida/volta vira partida única (exceto finais)                   |
| Exceção de jogo único (principal)            | `3000`  | `2000` | `1000`  | Idem                                                                                   |

- **Disputa de pênaltis não pontua:** vale apenas o placar oficial após tempo regulamentar/prorrogação.
- **Diferença crítica para o clube:** no `clubSportRanking`, partidas do **play-off de repescagem do mata-mata** (entre 9º e 24º na fase de liga) **não** rendem pontos de jogo individuais ao clube, embora contem normalmente para o `countryRanking`.

## 4. Tabela de Bônus (`eu_continental_cup`, `eu_club_cup`, `eu_continental_trophy`)

Os 3 níveis usam uma **escala linear por posição final na fase de liga de 36 clubes** somada a um bônus fixo por rodada alcançada no mata-mata:

| Origem do Bônus                   | Nível 1 (`eu_continental_cup`) | Nível 2 (`eu_club_cup`) | Nível 3 (`eu_continental_trophy`) |
| :-------------------------------- | :----------------------------: | :---------------------: | :-------------------------------: |
| Base na fase de liga (25º ao 36º) |        `6000` (`6,000`)        |           `0`           |                `0`                |
| Passo por posição (24º ao 9º)     |    `+250` (`6250`→`10000`)     |  `+250` (`250`→`4000`)  |       `+125` (`125`→`2000`)       |
| Passo por posição (8º ao 1º)      |    `+250` (`10250`→`12000`)    | `+250` (`4250`→`6000`)  |      `+250` (`2250`→`4000`)       |
| Máximo na fase de liga (1º lugar) |          **`12000`**           |       **`6000`**        |            **`4000`**             |
| Oitavas (`r16`)                   |            `+1500`             |         `+1000`         |              `+500`               |
| Quartas (`qf`)                    |            `+1500`             |         `+1000`         |              `+500`               |
| Semifinais (`sf`)                 |            `+1500`             |         `+1000`         |              `+500`               |
| Final (`final`)                   |            `+1500`             |         `+1000`         |              `+500`               |
| Máximo de mata-mata               |          **`+6000`**           |       **`+4000`**       |            **`+2000`**            |

### Regras Exclusivas do `clubSportRanking` (nunca entram no país)

- **Piso mínimo garantido na fase de liga:** nível 2 = `3000`; nível 3 = `2500` (o clube recebe `max(pontos_reais_na_liga, piso)` apenas na própria conta).
- **Consolação por eliminação nas prévias do nível 3:** `qr1 = 1000`, `qr2 = 1500`, `qr3 = 2000`, `po = 2500`.
- **Piso de 20% do país:** ao fechar o total de 5 temporadas do clube, aplica-se `max(total_clube, floor(total_pais * 20 / 100))`.
- **Campo menor que 36 clubes em datapack custom:** `lookup_league_phase_bonus` mapeia linearmente a posição do clube para o índice `0..35` da tabela.

## 5. Lista de Acesso Base (`EU`, 55 países = 22 fixos + 33 fallback)

| Posição no Ranking | Nível 1 (Total / Direto) | Nível 2 | Nível 3 | Total Base | Entrada no Nível 1                               |
| :----------------: | :----------------------: | :-----: | :-----: | :--------: | :----------------------------------------------- |
|    **1º ao 4º**    |   **4** _(4 diretos)_    |    2    |    1    |   **7**    | Todos direto na fase de liga                     |
|       **5º**       |   **4** _(3 diretos)_    |    2    |    1    |   **7**    | 4º colocado na 3ª pré (caminho da liga)          |
|       **6º**       |   **3** _(2 diretos)_    |    2    |    1    |   **6**    | 3º colocado na 3ª pré (caminho da liga)          |
|    **7º ao 9º**    |    **2** _(1 direto)_    |    2    |    1    |   **5**    | Campeão direto; vice na 3ª pré (caminho da liga) |
|      **10º**       |    **2** _(1 direto)_    |    2    |    1    |   **5**    | Campeão direto; vice na 2ª pré (caminho da liga) |
|   **11º e 12º**    |   **2** _(0 diretos)_    |    2    |    1    |   **5**    | Campeão no play-off; vice na 2ª pré              |
|   **13º e 14º**    |   **2** _(0 diretos)_    |    1    |    2    |   **5**    | Campeão no play-off; vice na 2ª pré              |
|      **15º**       |   **2** _(0 diretos)_    |    1    |    2    |   **5**    | Ambos na 2ª pré                                  |
|   **16º ao 22º**   |   **1** _(0 diretos)_    |    1    |    2    |   **4**    | Campeão na 2ª pré                                |
|   **23º ao 33º**   |   **1** _(0 diretos)_    |    1    |    2    |   **4**    | Campeão na 1ª pré                                |
|   **34º ao 50º**   |   **1** _(0 diretos)_    |    0    |    3    |   **4**    | Campeão na 1ª pré (sem vaga direta no nível 2)   |
|   **51º ao 55º**   |   **1** _(0 diretos)_    |    0    |    2    |   **3**    | Campeão na 1ª pré + 2 no nível 3                 |

- **Balancete de vagas diretas no nível 1:** `16 + 3 + 2 + 3 + 1 = 25` base + `2` vagas de desempenho sazonal + `2` detentores de título (nível 1 e nível 2) = `29` + `7` vindos das prévias (`5` caminho dos campeões + `2` caminho da liga) = **`36` clubes**.
- **País sem liga nacional própria:** suportado pela regra `no_domestic_league_association` em `access_list_bands.json` (1 representante vencedor da copa nacional entrando na 2ª pré do nível 3).
- **País inativo/excluído:** se um país acima da posição 23 estiver marcado como inativo no save, os países abaixo sobem automaticamente na fila da lista de acesso.

## 6. Ordem Fixa do Rebalanceamento na Virada `EU` (`06-20`)

1. **Congelar lista base** usando `countryRanking` de `[T-6 .. T-2]`.
2. **Conceder 2 vagas de desempenho sazonal:** os 2 países com maior `seasonCoeffMilli` em `T-1` ganham `+1` vaga direta no nível 1 para o clube melhor colocado na liga logo atrás dos classificados diretos (detentor de título não pode ocupar esta vaga).
3. **Resolver detentores de título (`eu_continental_cup` → nível 1; `eu_club_cup` → nível 1; `eu_continental_trophy` → nível 2):**
   - Se o detentor **não** tiver vaga direta pela própria liga, ele ganha vaga extra (o país pode ficar com 5, 6 ou mais clubes).
   - Se o detentor **já** estiver classificado diretamente pela liga, a vaga é repassada ao clube elegível de maior `clubSportRanking` na prévia correspondente (caminho dos campeões para título do nível 1; caminho da liga para título do nível 2).
4. **Cascata doméstica:** quando um clube já classificado ao nível 1 vence a copa nacional (ou uma vaga de desempenho sazonal desloca a tabela), as vagas de nível 2 e nível 3 descem para os próximos clubes elegíveis da liga nacional.
5. **Fechar `divisorClubs`:** gravar o número final `N` de clubes inscritos por país para a temporada que está começando.
