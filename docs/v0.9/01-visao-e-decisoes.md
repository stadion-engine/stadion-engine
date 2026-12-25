# 01 — Visão, Regras de Ouro e Decisões Arquiteturais

## Visão: Módulos Independentes em Profundidade Livre

No **Stadion Engine v0.9**, um save não parte de um banco de dados monolítico, de um mundo pré-definido no código, nem de um limite fixo de camadas territoriais. O jogador monta o universo da sua campanha selecionando **módulos independentes de Data Pack** — onde **os próprios packs definem quais territórios (continentes, países, estados, cidades, bairros), competições, divisões internas, clubes, seleções e regras existem**.

Cada módulo declara um `type` semântico que ajuda a organizar a interface e os padrões de calendário, **sem impor limite artificial de profundidade ou de divisões internas**:

| Tipo (`type`) | Jogável? | Papel na pirâmide                                                                                          | Estrutura interna suportada                                                                     | Exemplos conceituais                                 |
| ------------- | -------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `atlas`       | Não      | Cataloga árvore recursiva de territórios (países, regiões, cidades) e bandeiras para "existência" no mundo | Apenas metadados geográficos (`countries.json` / `territories.json`)                            | Catálogo global de territórios                       |
| `world`       | Sim      | Competições mundiais/globais (seleções ou copas intercontinentais)                                         | Torneios fechados (`standalone`) ou multi-fase ligados abaixo                                   | Copa do Mundo, Mundial de Clubes                     |
| `continental` | Sim      | Competições continentais de clubes                                                                         | Copas / ligas continentais com vínculos opcionais abaixo                                        | Copa Continental, Liga dos Campeões                  |
| `country`     | Sim      | Pirâmide nacional                                                                                          | Quantas divisões forem configuradas (Séries A–D...) + copas nacionais                           | Ligas nacionais + Copa Nacional                      |
| `region`      | Sim      | Pirâmide estadual, provincial ou regional                                                                  | Múltiplas divisões próprias (A1, A2, A3...) + copas regionais + vínculos opcionais para `local` | Estadual Série A1/A2/A3 + Copa Regional de São Paulo |
| `local`       | Sim      | Pirâmide municipal, distrital, de cidade ou liga amadora                                                   | Múltiplas divisões locais + copas de cidade/bairro (isoladas ou ligadas acima)                  | Liga Municipal Div 1/Div 2, Copa da Cidade           |
| `custom`      | Sim      | Qualquer recorte especial (universitário, corporativo, liga alternativa, sub-distrito)                     | Estrutura livre de ligas/copas, isolada ou conectada ao DAG                                     | Liga Amadora Customizada                             |

---

## Regras de Ouro (Invariantes)

| Regra                                                        | Definição                                                                                                                                          | Consequência prática                                                                                                                            |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Zero IP de clubes no motor**                            | O motor (`kernel`, sport packs) e fixtures de teste são 100% fictícios; topônimos geográficos oficiais vivem só em `@stadion-engine/default-world` | Nenhuma marca de clube/liga real no core. O Mundo Padrão pode usar países/cidades reais (CC BY-SA), nunca escudos ou nomes de clubes comerciais |
| **2. Independência e divisões próprias por módulo**          | Todo módulo jogável (`world`, `continental`, `country`, `region`, `local`, `custom`) funciona sozinho e pode ter sua própria pirâmide de divisões  | Um estadual pode ter Séries A1, A2 e A3 com acesso/rebaixamento próprios; uma cidade pode ter 1ª e 2ª divisão amadora                           |
| **3. Referência em DAG (topo → base, sem limite de níveis)** | Níveis acima podem referenciar qualquer nível abaixo (`world -> ... -> region -> local -> custom`)                                                 | O motor valida apenas ausência de ciclos (DAG). Módulos inferiores **nunca** dependem dos superiores e decidem se conectam ou não               |
| **4. Quebra limpa (Single Version)**                         | Sem legado ou migração de packs antigos                                                                                                            | `manifest.type` é obrigatório; qualquer pack sem `type` falha na validação (zero fallback implícito)                                            |
| **5. Degradação elegante**                                   | Vínculo para módulo ausente nunca quebra o jogo                                                                                                    | Se um nível inferior referenciado não estiver carregado, o resolver usa `fallbackTeams` do pack superior ou gera um módulo 100% fictício        |
| **6. Auto-geração sempre fictícia**                          | Preenchimento automático nunca tenta emular IP real                                                                                                | Quando o jogador ativa auto-geração de escopos ausentes, nomes, escudos, ligas e atletas gerados são puramente procedurais/fictícios            |
| **7. Licença explícita no manifesto**                        | Todo pack declara `license`                                                                                                                        | O launcher exibe avisos claros quando a licença indicar uso de dados/marcas de terceiros (`Fair use`, `Proprietary`, etc.)                      |

---

## Como a Direção das Referências Funciona

```text
  world            ──(links opcionais)──▶  continental / country
    │
  continental      ──(links opcionais)──▶  country
    │
  country          ──(links opcionais)──▶  region / local / custom
    │
  region           ──(links opcionais)──▶  local / custom (ou sub-região)
    │
  local / custom   (ou qualquer módulo folha sem links abaixo — apenas exports neutros ou 100% isolado)
```

- **De baixo para cima só existem `exports` neutros** (ex.: "campeão da copa", "ranking final da A1", "classificação da 1ª divisão municipal"). Um módulo municipal ou regional não precisa saber se há um pack acima lendo seus classificados — ele funciona tanto sozinho quanto conectado.
- **De cima para baixo existem `links` opcionais** (ex.: o módulo estadual pode pedir 2 vagas do campeonato da cidade; o módulo nacional pode pedir 4 vagas da A1 estadual; ou um torneio amador de cidade simplesmente não é linkado por ninguém e vive sua própria pirâmide fechada).
- Essa separação forma um **Grafo Acíclico Direcionado (DAG) de profundidade arbitrária**: a única restrição estrutural é não haver ciclos (`A -> B -> A`). Cada módulo também preserva sua própria pirâmide interna isolada via `pyramidId`, de forma que acesso/rebaixamento de uma liga estadual ou municipal nunca se mistura com as divisões nacionais.

---

## Baseline do Mundo Padrão (`default-world`)

Quando **não há Data Packs personalizados**, o universo oficial é **nacional limpo**:

- Inclui `atlas` + `world` + continentais + **todos os países** (divisões nacionais + copas).
- **Não** inclui packs `region` / `local`, nem `links` país→região, nem `fallbackTeams` injetando classificatórios regionais na Div1.
- Regionais (estados, provincias, ligas locais) existem **somente** via Data Packs do usuário.

Papel dos Data Packs personalizados neste modelo:

1. **Sobrescrever** estrutura de universo / mundo / continentes / nações.
2. **Reescrever ou criar** nações e continentes.
3. **Adicionar** regionais a países (e opcionalmente declarar `links` no pack nacional correspondente).

Builders geo de região (ex.: RS) podem continuar no código como tooling para exportar packs customizados; **não** entram no catálogo embutido nem na seleção padrão.

---

## Cenários de Uso Suportados na v0.9

### Cenário 1 — Torneio Único Isolado (`world` standalone)

- O usuário seleciona apenas um pack `type: "world"` marcado com `standalone: true` (ex.: um torneio de seleções como Copa do Mundo).
- Não carrega países, continentes nem regiões; o jogo inicia diretamente no torneio selecionado.

### Cenário 2 — Estadual ou Regional Multi-Divisão Isolado (`region`)

- O usuário joga apenas a pirâmide de um estado (ex.: Séries A1, A2 e A3 + Copa Estadual) sem ligas nacionais nem continentais.
- O acesso e rebaixamento ocorrem normalmente entre A1 ↔ A2 ↔ A3 dentro da pirâmide do módulo `region`.

### Cenário 3 — País Completo com Estaduais Multi-Divisão (`country` + múltiplos `region`)

- O usuário carrega o pack `country` de um país (com Séries A, B, C, D e Copa Nacional) e seleciona os packs `region` dos estados desejados (cada um podendo ter suas próprias divisões A1/A2/A3 + copas).
- Clubes que aparecem tanto no módulo `region` quanto no módulo `country` são unificados em uma **única identidade canônica** (mesmo elenco, mesmas finanças, calendário sem conflito de datas), mantendo suas divisões independentes por `pyramidId` (um clube pode ser rebaixado na A1 estadual e continuar na Série B nacional, ou vice-versa).
- Na temporada 1, o pack `country` usa os `exports` iniciais dos estaduais (ou `teamIds` iniciais) e, a partir da temporada 2, as vagas dos `links` passam a refletir os resultados reais encerrados nas primeiras divisões/copas dos estaduais da temporada anterior.

### Cenário 4 — Pirâmide Completa Mundial (`world` + `continental` + `country` + `region` + `local`)

- O usuário combina quantas camadas quiser (`world`, `continental`, `country`, `region`, `local`, `custom`).
- Todos os vínculos disponíveis são resolvidos em ordem topológica; módulos não carregados usam `fallbackTeams` ou auto-geração fictícia.

### Cenário 5 — Mundo com `atlas` + Packs Parciais + Auto-geração Fictícia

- O usuário carrega um módulo `atlas` (não-jogável) para dar existência a vários países/regiões/cidades do mapa (bandeiras, nacionalidades de atletas gerados, referências de escopo) + poucos packs jogáveis de seu interesse.
- Caso o usuário ative **"Gerar escopos ausentes (fictícios)"**, os níveis inferiores referenciados pelos módulos superiores e não carregados são sintetizados deterministicamente a partir da seed do save.

### Cenário 6 — Universo Amador / Municipal (`local` / `custom`, isolado ou conectado acima)

- Um criador monta um universo começando da base: ligas de cidade, distrito ou amadoras (`type: "local"` ou `"custom"`), com 1ª, 2ª e 3ª divisões municipais + copa da cidade.
- Esse módulo funciona **100% fechado** (se nenhum módulo superior o referenciar) **ou conectado** (se um módulo `region`/`country` declarar um `link` puxando o campeão da cidade para a divisão/copa regional acima).

---

## Fronteira de Escopo: v0.9 vs. v0.10+

| Item / Capacidade                                                                                                  | Na v0.9                              | Fica para v0.10+                                     |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------ | ---------------------------------------------------- |
| Novo `manifest.json` único (`atlas`, `world`, `continental`, `country`, `region`, `local`, `custom`)               | Sim (obrigatório `type`, sem legado) | —                                                    |
| Pacote `@stadion-engine/pack-resolver` (merge, DAG topológico sem limite de níveis, `links`, validação cross-pack) | Sim                                  | —                                                    |
| Pirâmides independentes por módulo (`pyramidId`: múltiplas divisões em países, estaduais e ligas locais)           | Sim                                  | —                                                    |
| Identidade canônica de clubes compartilhados entre `region` e `country`                                            | Sim                                  | —                                                    |
| Calendário multi-camada (`region` + `country` + `continental` + `world`)                                           | Sim                                  | —                                                    |
| Qualificação dinâmica entre temporadas via `links` (`startNextFootballSeason`)                                     | Sim                                  | —                                                    |
| Auto-geração procedural 100% fictícia (modo rápido `basic`)                                                        | Sim                                  | Simulação histórica `full` (5–10 temporadas prévias) |
| UX de Montagem do Mundo no Lobby + integração com `CampaignSetupWizard`                                            | Sim                                  | —                                                    |
| Save Snapshots (`packManifests` + hashes + seeds geradas)                                                          | Sim                                  | Migração inter-versões complexa                      |
| Mini-Editor in-game de Data Packs                                                                                  | Não                                  | Sim                                                  |
| Editor Standalone para modders                                                                                     | Não                                  | Sim                                                  |
| Integração nativa com Steam Workshop                                                                               | Não                                  | Sim                                                  |
