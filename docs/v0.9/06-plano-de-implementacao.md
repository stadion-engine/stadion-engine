# 06 — Plano de Implementação em Tarefas (v0.9)

Este plano divide a reconstrução modular dos Data Packs na **v0.9** em **7 fases** e **35 pequenas tarefas atômicas** (`1.1` a `7.4`). Cada tarefa foi desenhada para ser pequena, testável e fechada em um único commit revisável, mantendo `typecheck`, `pnpm test` e `pnpm lint` sempre verdes ao fim de cada fase.

---

## Resumo por Fase

| Fase       | Escopo principal                                                                                    | Tarefas                   |
| ---------- | --------------------------------------------------------------------------------------------------- | ------------------------- |
| **Fase 1** | Schema, Manifest e Validação Intra-Pack (`@stadion-engine/kernel`, `@stadion-engine/data`)          | `1.1` – `1.6` (6 tarefas) |
| **Fase 2** | Novo Pacote `@stadion-engine/pack-resolver` (DAG, merge, `links`, fallbacks)                        | `2.1` – `2.7` (7 tarefas) |
| **Fase 3** | Motor de Futebol Multi-Camada, `pyramidId` e Vínculos Entre Temporadas (`@stadion-engine/football`) | `3.1` – `3.5` (5 tarefas) |
| **Fase 4** | Auto-Geração Procedural 100% Fictícia (`@stadion-engine/football` + `pack-resolver`)                | `4.1` – `4.4` (4 tarefas) |
| **Fase 5** | UX de Montagem do Mundo e Colunas Adaptativas (`apps/desktop`, `@stadion-engine/i18n`)              | `5.1` – `5.5` (5 tarefas) |
| **Fase 6** | Save Snapshots e Verificação de Integridade (`@stadion-engine/persist`, `apps/desktop`)             | `6.1` – `6.4` (4 tarefas) |
| **Fase 7** | Migração de Fixtures, Templates, Docs e Packs Locais + Validação Final                              | `7.1` – `7.4` (4 tarefas) |

---

## Fase 1 — Novo Schema, Manifest e Validação Intra-Pack

**Pacotes:** `@stadion-engine/kernel`, `@stadion-engine/data`

- [x] **1.1 — Estender tipos do Kernel** (`packages/kernel/src/types.ts`, `index.ts`)
  - Adicionar interface `Territory` (árvore recursiva com `id`, `parentId?`, `kind`, `name`, `shortName?`, `fullName?`, `code`, `flag?`).
  - Adicionar `pyramidId?: string` e `territoryId?: string` / `regionId?: string` em `Competition`, além de `territoryId?: string` / `canonicalId?: string` opcionais em `Participant`.
- [x] **1.2 — Definir novos tipos de Data Pack** (`packages/data/src/schema.ts`, `index.ts`)
  - Adicionar `DataPackType` (`"atlas" | "world" | "continental" | "country" | "region" | "local" | "custom"`), `DataPackScope`, `DataPackSlotLink`, `DataPackExports`, `DataPackTerritory`, `DataPackRegion` e campos `playable`, `standalone`, `links`, `exports`, `fallbackTeams`, `rulePrecedence` no `DataPackManifest`.
  - Adicionar `pyramidId?: string` e `regionId?: string` / `territoryId?: string` em `DataPackCompetition`, e colunas opcionais `countryId`, `regionId`, `territoryId`, `canonicalId` em `DataPackTeamRow`.
- [x] **1.3 — Atualizar parsing e leitura de arquivos opcionais** (`packages/data/src/load-contents.ts`, `io.ts`, `validate.ts`)
  - Suportar leitura opcional de `territories.json` e `regions.json` (além de `countries.json`).
  - Suportar colunas opcionais em `teams.csv` (`countryId`, `regionId`, `territoryId`, `canonicalId`) e `athletes.csv` (`nationalityCountryId`).
- [x] **1.4 — Implementar validação estrita de manifesto e DAG intra-pack** (`packages/data/src/validate.ts`)
  - Rejeitar com erro `missing_pack_type` qualquer pack sem `type` válido (sem fallback legado).
  - Validar `missing_license`, `missing_scope`, proibição de `links` em `atlas` (`invalid_links_on_atlas`), proibição de auto-link (`self_link_forbidden`), existência de `link.competitionId` (`invalid_link_competition`) e obrigatoriedade condicional de arquivos (`teams`/`athletes`/`competitions` apenas para módulos jogáveis).
- [x] **1.5 — Atualizar `sample-fictional` e `datapack-template` mínimos para manter a suíte verde** (`packages/data/fixtures/sample-fictional/manifest.json`)
  - Adicionar `type`, `license`, `scope` ao fixture/template para que os testes existentes de `validateDataPack` não quebrem na Fase 1.
- [x] **1.6 — Testes unitários do schema v0.9** (`packages/data/src/datapack.test.ts`)
  - Testar todos os 7 tipos (`atlas`..`custom`), rejeição de pack sem `type`, rejeição de `links` em `atlas` e de auto-link, múltiplas divisões em módulo `region`/`local`, e parsing de `territories.json` / `regions.json`.
  - **Gate da Fase 1:** `pnpm -r typecheck && pnpm test && pnpm lint` com exit code `0`.

---

## Fase 2 — Novo Pacote `@stadion-engine/pack-resolver`

**Pacote:** `@stadion-engine/pack-resolver` _(novo em `packages/pack-resolver`)_

- [x] **2.1 — Criar estrutura inicial do pacote `@stadion-engine/pack-resolver`** (`packages/pack-resolver/{package.json,tsconfig.json,src/index.ts}`)
  - Configurar workspace dependencies (`@stadion-engine/kernel`, `@stadion-engine/data`) e scripts `typecheck`/`test`.
- [x] **2.2 — Implementar Passe 0 (Árvore Territorial Unificada)** (`packages/pack-resolver/src/territories.ts`)
  - Mesclar `territories.json`, `countries.json` e `regions.json` de todos os packs `atlas` e jogáveis em ordem determinística por `manifest.id`, preservando flags e hierarquia `parentId` de profundidade livre.
- [x] **2.3 — Implementar grafo DAG e ordenação topológica (Kahn)** (`packages/pack-resolver/src/dag.ts`)
  - Construir arestas `packSuperior -> link.targetScope`, detectar escopos jogáveis duplicados (`DUPLICATE_PLAYABLE_SCOPE`) e ciclos (`CYCLE_DETECTED`), retornando a ordem topológica folhas → raízes.
- [x] **2.4 — Implementar Passe 1 (Merge de Entidades e Identidade Canônica)** (`packages/pack-resolver/src/merge.ts`)
  - Calcular `canonicalId` para clubes compartilhados e mesclar em ordem topológica (folhas → raízes, módulo superior vence atributos de clube/orçamento).
  - Deduplicar atletas por `athlete.id`, mesclar `graphics` por `canonicalTeamId`, atribuir `pyramidId` padrão (`${pack.type}:${pack.scope.code}`) às ligas e aplicar precedência de regras (`Competition > Folha > ... > World`).
- [x] **2.5 — Implementar resolvedor de `fallbackTeams` e geração básica de atletas fallback** (`packages/pack-resolver/src/fallbacks.ts`)
  - Converter `fallbackTeams[targetScope]` em clubes completos com atletas procedurais calibrados por reputação quando o escopo filho não estiver carregado.
- [x] **2.6 — Implementar Passe 2 e Passe 3 (`resolveDataPacks` e Validação Cross-Pack)** (`packages/pack-resolver/src/resolve.ts`, `validate-cross.ts`)
  - Resolver `links` em ordem topológica (base → topo) usando `exports` do módulo filho, `seedTeamIds` ou `fallbackTeams`, gerando `LinkBinding[]`.
  - Emitir `errors` bloqueantes, `warnings` (`MISSING_LINKED_SCOPE`, `FALLBACK_TEAMS_USED`, `SLOTS_EXCEED_CHILD_TEAMS`) e `infos` (`CLUB_MERGED_ACROSS_LEVELS`, `GENERATED_FICTIONAL_SCOPE`).
- [x] **2.7 — Suíte completa de testes unitários do resolver** (`packages/pack-resolver/src/resolve.test.ts`)
  - Cobrir todos os 6 cenários do doc `01` (`world` standalone, `region` multi-divisão standalone, `country + region`, `country + region + local`, `continental + country` com fallback parcial, `atlas + packs`) além de detecção de ciclo e duplicidade de escopo.
  - **Gate da Fase 2:** `pnpm -r typecheck && pnpm test && pnpm lint` com exit code `0`.

---

## Fase 3 — Motor de Futebol Multi-Camada, `pyramidId` e Vínculos

**Pacote:** `@stadion-engine/football`

- [x] **3.1 — Propagar territórios, `pyramidId` e `linkBindings` no conversor** (`packages/sports/football/src/from-datapack.ts`, `season.ts`)
  - Carregar árvore territorial/regiões em `FootballUniverse` e propagar `pyramidId` para cada `Competition`.
  - Guardar `linkBindings?: LinkBinding[]` na estrutura da campanha (`FootballCampaign`).
- [x] **3.2 — Isolar promoção e rebaixamento por `pyramidId`** (`packages/sports/football/src/season.ts`)
  - Refatorar `applyPromotionRelegation` e `startNextFootballSeason` para agrupar ligas estritamente por `pyramidId`, permitindo múltiplas pirâmides nacionais, estaduais (`A1/A2/A3`) e municipais/amadoras evoluírem em paralelo sem misturar divisões.
- [x] **3.3 — Implementar recálculo topológico de `LinkBinding[]` na virada de temporada** (`packages/sports/football/src/season.ts`)
  - Ao iniciar temporada `N + 1`, ler os classificados reais (`cupWinner`, `champion`, `ranking` com `offset`) das competições filhas concluídas em `N` (em ordem topológica base → topo) e atualizar os `participantIds` das competições superiores.
- [x] **3.4 — Adaptar `schedule.ts` para múltiplas camadas e torneio único `world`** (`packages/sports/football/src/schedule.ts`)
  - Ordenar alocação por camada/profundidade e janela configurada (`world`, `local`/`region` em paralelo, copas nacionais, continentais, ligas nacionais), respeitando intervalo mínimo preferencial de descanso sem colisões no mesmo dia.
  - Ajustar `seasonStart..seasonEnd` estritamente para a janela das competições quando apenas torneios curtos (`world` `standalone`) estiverem ativos.
- [x] **3.5 — Testes multi-temporada e multi-camada** (`packages/sports/football/src/from-datapack.test.ts`, `season.test.ts`)
  - Testar clube participando de `region` (`A1/A2`) + `country` (`Série A/B`) + `continental` com promoção/rebaixamento independente, zero jogos no mesmo dia, e renovação real de vagas via `linkBindings` entre Temporada 1 e Temporada 2.
  - **Gate da Fase 3:** `pnpm -r typecheck && pnpm test && pnpm lint` com exit code `0`.

---

## Fase 4 — Auto-Geração Procedural 100% Fictícia

**Pacotes:** `@stadion-engine/football`, `@stadion-engine/pack-resolver`, `@stadion-engine/graphics`

- [x] **4.1 — Utilitário de seed determinística e calibração por vagas** (`packages/sports/football/src/generate-scope.ts`)
  - Implementar `deriveScopeSeed(saveSeed, scopeType, scopeCode)` e curva de reputação calibrada por `requestedSlots`.
- [x] **4.2 — Implementar `generateScopePack` (modo `basic`, 100% fictício)** (`packages/sports/football/src/generate-scope.ts`)
  - Gerar módulos `local`/`custom`, `region` (1–2 divisões + copa opcional) e `country` (2 divisões com acesso/rebaixamento + copa nacional), com clubes, atletas e escudos/cores 100% procedurais e `exports` populados.
- [x] **4.3 — Conectar gerador injetável ao Passe 1.5 do `@stadion-engine/pack-resolver`** (`packages/pack-resolver/src/resolve.ts`)
  - Adicionar hook opcional `scopeGenerator?: (opts) => DataPack` para manter `@stadion-engine/pack-resolver` desacoplado de esporte específico.
- [x] **4.4 — Testes de determinismo e integridade do pack gerado** (`packages/sports/football/src/generate-scope.test.ts`, `packages/pack-resolver/src/resolve.test.ts`)
  - Verificar que a mesma seed produz saída byte-a-byte equivalente, passa em `validateDataPack` sem erros e alimenta corretamente links superiores.
  - **Gate da Fase 4:** `pnpm -r typecheck && pnpm test && pnpm lint` com exit code `0`.

---

## Fase 5 — UX de Montagem do Mundo e Colunas Adaptativas no Wizard

**Pacotes:** `apps/desktop`, `@stadion-engine/i18n`

- [ ] **5.1 — Leitura leve de manifestos e carregamento multi-pack** (`apps/desktop/src/userData/listDataPacks.ts`, `apps/desktop/src/pack/loadPackFolder.ts`)
  - Expor `type`, `scope`, `links`, `license`, `playable`, `standalone` na listagem sem carregar CSVs pesados antecipadamente; carregar em lote os packs marcados.
- [ ] **5.2 — Protocolo do Worker para resolver packs e reportar progresso** (`apps/desktop/src/worker/messages.ts`, `apps/desktop/src/worker/seasonWorker.ts`)
  - Executar `resolveDataPacks` (incluindo auto-geração fictícia no Passe 1.5) em background no worker, enviando progresso por escopo para a UI.
- [ ] **5.3 — Criar etapa `WorldBuilderStep.tsx` (Montagem do Mundo)** (`apps/desktop/src/lobby/WorldBuilderStep.tsx`, `LobbyScreen.tsx`, `styles.css`)
  - Renderizar árvore recursiva por `parentScope` / `links`, atalho "Jogar apenas este torneio" em `standalone: true`, barras/indicadores de completude dos links, bloqueio de conflitos/packs sem `type`, aviso modal de licença, toggle de auto-geração fictícia + seed.
- [ ] **5.4 — Adaptar `campaignHierarchy.ts` e `CampaignSetupWizard.tsx` para profundidade variável** (`apps/desktop/src/lobby/campaignHierarchy.ts`, `CampaignSetupWizard.tsx`)
  - Consumir `ResolvedPacksResult` em vez de `DataPack` único; navegar árvore territorial de profundidade variável nas colunas estilo Mac Finder (pulando níveis vazios) e agrupar ligas por `pyramidId` (ex.: `SP — Série A1`, `SP — Série A2`).
- [ ] **5.5 — Traduções i18n e testes de hierarquia adaptativa** (`packages/i18n/src/locales/{pt,en,ja}/common.json`, `apps/desktop/src/lobby/campaignHierarchy.test.ts`)
  - Cobrir todas as chaves novas em português, inglês e japonês e testar navegação de árvore com níveis variados (`world` standalone, `country + region A1/A2`, `country + region + local`).
  - **Gate da Fase 5:** `pnpm -r typecheck && pnpm test && pnpm lint` com exit code `0`.

---

## Fase 6 — Save Snapshots e Verificação de Packs

**Pacotes:** `@stadion-engine/football`, `@stadion-engine/persist`, `apps/desktop`

- [ ] **6.1 — Estender schema de save com `CampaignWorldManifest`** (`packages/sports/football/src/save.ts`, `packages/persist/src/...`)
  - Persistir `packSnapshots`, `generatedScopes`, `linkBindings` e `worldSeed` no payload salvo e garantir preservação na desserialização.
- [ ] **6.2 — Computar hash SHA-256 dos packs ao criar campanha** (`apps/desktop/src/save/...`, `apps/desktop/src/pack/loadPackFolder.ts`)
  - Calcular SHA-256 sobre manifesto, CSVs/JSONs e assets de gráficos de cada pack selecionado e gravar no snapshot.
- [ ] **6.3 — Exibir status informativo dos packs na tela de Carregar Campanha** (`apps/desktop/src/screens/LobbyScreen.tsx`)
  - Comparar snapshot com packs atualmente no disco (`Inalterado`, `Atualizado`, `Pack removido do disco`) mantendo o carregamento sempre funcional mesmo se o pack tiver mudado.
- [ ] **6.4 — Testes de round-trip e virada de temporada sem arquivos externos** (`packages/sports/football/src/save.test.ts`, `apps/desktop/src/save/...`)
  - Garantir que `linkBindings` persistidos no save conduzam novas temporadas normalmente mesmo sem acesso à pasta original dos packs.
  - **Gate da Fase 6:** `pnpm -r typecheck && pnpm test && pnpm lint` com exit code `0`.

---

## Fase 7 — Migração de Fixtures, Documentação e Packs Locais

- [ ] **7.1 — Migrar fixtures fictícios e templates do repositório** (`packages/data/fixtures/sample-fictional/`, `apps/desktop/public/datapack-template/`)
  - Atualizar `sample-fictional` (100% fictício) para demonstrar módulos `country` + `region` (ou `continental`) no novo formato v0.9, e atualizar o `datapack-template` distribuído no app.
- [ ] **7.2 — Atualizar guias públicos de Data Packs** (`docs/data-packs.md`, `docs/data-packs.en.md`, `ROADMAP.md`, `ROADMAP.en.md`)
  - Documentar o novo modelo modular v0.9 (`type` obrigatório, `scope`, `links`, `exports`, `territories.json`, `pyramidId`, zero fallback legado).
- [ ] **7.3 — Migrar packs locais em `~/Documents/Stadion Engine/Data Packs/`** _(fora do repositório git)_
  - Migrar `copa-do-mundo-2026` para `type: "world"`, `standalone: true` (schema v2).
  - Migrar `brasileirao-2026` para `type: "country"` (`scope.code: "BRA"`) e validar em conjunto com módulos `region` de exemplo (ex.: `BR-SP` com múltiplas divisões) ligados via `links`.
- [ ] **7.4 — Bateria final de verificação e release readiness**
  - Executar `pnpm -r typecheck`, `pnpm test`, `pnpm lint`, `pnpm --filter @stadion-engine/desktop build` e build Tauri (`pnpm desktop:tauri:build` quando aplicável), todos com exit code `0`.
