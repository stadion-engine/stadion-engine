# 03 — Pack Resolver, Vínculos e Validação Cross-Pack

O novo pacote **`@stadion-engine/pack-resolver`** (`packages/pack-resolver`) recebe o conjunto de Data Packs selecionados pelo usuário e entrega um **universo unificado, validado e pronto para simulação**, resolvendo dependências em **ordem topológica de DAG (profundidade livre)** sem duplicar clubes, sem misturar pirâmides de divisões e sem quebrar quando algum nível estiver ausente.

---

## 1. Pipeline de Resolução Multi-Passe

```mermaid
flowchart TD
  IN["Entrada: Packs selecionados + Opções (autoGenerate, saveSeed)"]
  P0["Passe 0: Carregar árvore territorial atlas (existência não-jogável)"]
  DAG["Ordenação Topológica do DAG de links + Detecção de Ciclos"]
  P1["Passe 1: Merge de entidades jogáveis (folhas -> raízes) + atribuição de pyramidId"]
  P15["Passe 1.5: Auto-geração fictícia (opcional para escopos linkados ausentes)"]
  P2["Passe 2: Resolução de links em ordem topológica (base -> topo)"]
  P3["Passe 3: Validação Cross-Pack (erros bloqueantes, avisos, infos)"]
  OUT["Saída: ResolvedDatabase + ResolvedLinks + ValidationReport"]

  IN --> P0 --> DAG --> P1 --> P15 --> P2 --> P3 --> OUT
```

### Detalhamento dos Passes

#### Passe 0 — Catálogo Territorial (`atlas`)

- Lê `territories.json`, `countries.json` e `regions.json` de todos os módulos `atlas` (ordenados deterministicamente por `manifest.id`).
- Monta a árvore recursiva de territórios (`world -> continent -> country -> region -> city -> district...`) com nome, sigla, `shortName` e bandeira no catálogo base, sem limite de profundidade.
- Módulos `atlas` **não** inserem clubes ou competições jogáveis no banco.

#### Ordenação Topológica e Passe 1 — Merge de Entidades Jogáveis (folhas → raízes)

- Cada pack é validado individualmente (`validateDataPack`); packs inválidos (ex.: sem `type`) bloqueiam a resolução já aqui.
- Constrói o grafo direcionado das arestas `(packSuperior -> link.targetScope)` e executa ordenação topológica (algoritmo de Kahn): se houver qualquer ciclo ou auto-referência, interrompe imediatamente com `CYCLE_DETECTED`.
- Entidades geográficas (`territories`, `countries`, `regions`) declaradas por packs jogáveis enriquecem ou complementam o catálogo do `atlas`.
- **Clubes (`teams`)**:
  - Cada clube ganha um **ID canônico** (`canonicalId` explícito ou derivado via `(scope.countryCode ?? scope.code) + ":" + team.id`, ou direto para `world` standalone).
  - Ordem topológica (folhas primeiro, raízes depois — ex.: `local` → `region` → `country` → `continental` → `world`; em caso de empate, ordem determinística por `manifest.id`). O módulo mais alto prevalece em atributos de elenco/finanças quando um mesmo clube está definido em dois módulos.
  - Um clube presente simultaneamente em um torneio municipal (`local`), em um estadual (`region`) e em uma divisão nacional (`country`) vira **um único `Participant` no banco**, compartilhando elenco, finanças e calendário.
- **Atletas (`athletes`)** e **Gráficos (`graphics`)**:
  - Atletas são vinculados ao `canonicalTeamId` e deduplicados por `athlete.id`.
  - Gráficos (`colors`, `crest`, `kits`) seguem merge por `canonicalTeamId`.
- **Competições (`competitions`) e Isolamento de Pirâmide (`pyramidId`)**:
  - Todas as competições dos módulos jogáveis são preservadas com namespace seguro quando necessário e têm suas `teamIds` remapeadas para o `canonicalTeamId`.
  - Toda liga recebe um `pyramidId` (o declarado em `comp.pyramidId` ou `${pack.type}:${pack.scope.code}` por padrão). Isso garante que as divisões de `region:BR-SP` (A1/A2/A3), `country:BRA` (Séries A–D) e `local:BR-SP-CAMPINAS` (Div 1/Div 2) mantenham suas pirâmides **completamente isoladas**.
- **Regras esportivas (precedência)**:
  - Precedência efetiva: `Competition > Módulo mais específico (folha) > ... > Módulo raiz (World)`.

#### Passe 1.5 — Auto-geração Fictícia de Escopos Ausentes _(opcional)_

- Só executa se `autoGenerateMissing: true`.
- Inspeciona todos os `links` dos módulos carregados (em qualquer camada do grafo: `world`, `continental`, `country`, `region`, etc.).
- Para cada `(targetType, targetScope)` referenciado que não possua um módulo carregado:
  - Chama `generateScopePack({ scopeType: targetType ?? "custom", scopeCode: targetScope, seed: deriveSeed(saveSeed, targetScope), requestedSlots })`.
  - Injeta o módulo fictício resultante no grafo exatamente como se fosse um pack carregado (ver [04-auto-geracao-e-calendario.md](./04-auto-geracao-e-calendario.md)).

#### Passe 2 — Resolução de `links` em Ordem Topológica (base → topo)

- Percorre o grafo na ordem topológica inversa (dos módulos folha para os módulos superiores, suportando N níveis de profundidade):
- Para cada `link` em `pack.manifest.links`:
  1. Localiza o módulo filho carregado (ou auto-gerado no Passe 1.5) cujo `type === link.targetType` e `scope.code === link.targetScope`.
  2. Se o módulo filho **existe**:
     - Se `link.initialResolution === "seedTeamIds"` e a competição já possui `teamIds` para aquele escopo, mantém o seed inicial para a Temporada 1 (ativando o vínculo dinâmico a partir da Temporada 2).
     - Caso contrário, lê os `exports` do módulo filho de acordo com `link.source` (`ranking` / `champion` / `cupWinner`), respeitando `offset` e evitando duplicar clubes já inseridos na mesma competição (se um campeão também estiver no ranking, avança para o próximo elegível).
  3. Se o módulo filho **não existe** (e auto-geração estiver desligada):
     - Usa `pack.manifest.fallbackTeams[link.targetScope]` até completar `link.slots`, criando atletas procedurais calibrados pela reputação de cada time fallback e inserindo-os no banco.
     - Registra `FALLBACK_TEAMS_USED` nos `warnings` (não bloqueante).
  4. Grava o vínculo resolvido em `resolvedLinks` (`LinkBinding[]`) para uso durante a transição de temporadas.

#### Passe 3 — Validação Cross-Pack

| Severidade                   | Código                      | Quando ocorre                                                                                                       |
| ---------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Error** (bloqueante)       | `MISSING_PACK_TYPE`         | Algum pack selecionado não tem `type` válido                                                                        |
| **Error** (bloqueante)       | `DUPLICATE_PLAYABLE_SCOPE`  | Dois packs jogáveis disputam o mesmo escopo (`type` + `scope.code`)                                                 |
| **Error** (bloqueante)       | `CYCLE_DETECTED`            | Há ciclo nas referências `links` entre módulos (quebra o DAG)                                                       |
| **Error** (bloqueante)       | `SELF_LINK_FORBIDDEN`       | Módulo referencia o próprio escopo em `links`                                                                       |
| **Error** (bloqueante)       | `INSUFFICIENT_FALLBACKS`    | Escopo ausente sem auto-geração e sem `fallbackTeams` suficientes (ou competição ficaria abaixo do mínimo de times) |
| **Warning** (não bloqueante) | `MISSING_LINKED_SCOPE`      | Escopo linkado não está carregado; preenchido via `fallbackTeams` ou auto-gerado                                    |
| **Warning** (não bloqueante) | `CLUB_MERGED_ACROSS_LEVELS` | Info/aviso de auditoria quando um clube é unificado entre dois módulos (ex.: `region` + `country`)                  |
| **Warning** (não bloqueante) | `SLOTS_EXCEED_CHILD_TEAMS`  | `link.slots` pede mais times do que o módulo filho oferece                                                          |
| **Info**                     | `GENERATED_FICTIONAL_SCOPE` | Escopo foi gerado procedurally em modo 100% fictício                                                                |

---

## 2. Contratos Públicos do `@stadion-engine/pack-resolver`

```typescript
export interface ResolvePacksOptions {
  /** Ativa geração 100% fictícia para escopos inferiores referenciados e não carregados. */
  autoGenerateMissing: boolean;
  /** Seed base para geração determinística. */
  saveSeed: number | string;
  /** Ano inicial da temporada. */
  seasonYear: number;
}

export interface LinkBinding {
  parentPackId: string;
  competitionId: string;
  phaseName?: string;
  targetType?: Exclude<DataPackType, "atlas">;
  targetScope: string;
  slots: number;
  mode: "qualification" | "promotion_bridge";
  source: DataPackSlotLink["source"];
  /** Status na montagem inicial do universo. */
  resolution: "child_exports" | "child_seed" | "auto_generated" | "fallback";
  /** IDs efetivos preenchidos para a temporada atual. */
  resolvedTeamIds: string[];
}

export interface ResolvedPacksResult {
  ok: boolean;
  mergedPack: DataPack;
  linkBindings: LinkBinding[];
  generatedScopes: Array<{ scopeType: DataPackType; scopeCode: string; seed: string }>;
  usedFallbacks: string[];
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  infos: ValidationIssue[];
}
```

> **Integração direta com o motor atual:** Ao produzir `mergedPack: DataPack` já unificado + `linkBindings: LinkBinding[]`, o `footballUniverseFromDataPack` recebe o universo resolvido com o mínimo de atrito possível e guarda os `linkBindings` na campanha.

---

## 3. Qualificação Dinâmica e Acesso Entre Temporadas (`startNextFootballSeason`)

Na v0.8, `startNextFootballSeason` assumia uma única pirâmide linear de divisões (`tier`). Na v0.9, a virada de temporada passa a executar em **duas etapas bem definidas**:

### Etapa A — Promoção e Rebaixamento Isolados por `pyramidId`

- O motor agrupa as ligas por `pyramidId` (ex.: `country:BRA`, `region:BR-SP`, `region:BR-RJ`, `local:BR-SP-CAMPINAS`).
- `applyPromotionRelegation` executa **separadamente dentro de cada `pyramidId`**:
  - A pirâmide nacional sobe/desce clubes entre Séries A ↔ B ↔ C ↔ D.
  - A pirâmide estadual (`region:BR-SP`) sobe/desce clubes entre Séries A1 ↔ A2 ↔ A3 de forma totalmente independente (um clube pode cair da A1 para a A2 estadual e continuar normalmente na Série A nacional, ou vice-versa).
  - Ligas municipais/amadoras sobem/descem entre suas próprias divisões (`Div 1 ↔ Div 2`).

### Etapa B — Atualização Topológica dos Vínculos Entre Módulos (`LinkBinding[]`)

1. Ao encerrar a temporada `N`, o motor lê a classificação final real (`standingsByCompetitionId`) e os campeões reais das competições dos módulos inferiores já concluídos.
2. Percorre os `LinkBinding[]` em ordem topológica (módulos folha → módulos raiz):
   - Extrai os classificados da temporada `N` conforme `source`:
     - `cupWinner` → vencedor da final da competição apontada no filho (fallback para 1º da liga se não houver copa);
     - `champion` → 1º colocado da competição apontada;
     - `ranking` → top `slots` da tabela final a partir de `offset` (pulando clubes já classificados por outro vínculo para a mesma competição pai).
   - Atualiza `participants` da competição pai na temporada `N + 1` (ex.: campeão da liga municipal entra na copa estadual; melhores do estadual entram na Série D / Copa Nacional; melhores do país entram na Continental).
3. Para vínculos em modo `fallback` (quando o módulo filho não existe), mantém os mesmos `fallbackTeams` (ou rotaciona se configurado).
