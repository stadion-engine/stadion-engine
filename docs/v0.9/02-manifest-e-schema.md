# 02 — Especificação de Manifest e Schema (Single Version)

> Este documento unifica o schema da `v0.8.0` (`countries.json`, `shortName`, `code`, `groupStage.groups`, `logo`, `graphics.json`) com a nova arquitetura modular da `v0.9.0`.
> **Sem retrocompatibilidade:** o campo `type` no `manifest.json` é obrigatório; packs sem `type` ou sem `license` são rejeitados pela validação intra-pack.

---

## 1. Tipos de Módulo e Escopo (`scope`)

Todo pack declara exatamente um `type` e um bloco `scope` identificando o território ou recorte ao qual pertence. O campo `type` é uma **classificação semântica** para organização e padrões — **não impõe limite rígido de profundidade** nem impede um módulo de ter múltiplas divisões internas ou declarar vínculos para camadas abaixo dele:

| `type`        | `playable` padrão | Papel típico                                                    | O que `scope` identifica                 | Pode declarar `links` para                                                         |
| ------------- | ----------------- | --------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------- |
| `atlas`       | `false`           | Existência não-jogável                                          | `atlasId` (ex.: `"global-atlas"`)        | _(nenhum)_                                                                         |
| `world`       | `true`            | Torneios globais / seleções / mundial                           | `worldId` (ex.: `"world"`, `"wc-2026"`)  | Qualquer módulo jogável abaixo no DAG                                              |
| `continental` | `true`            | Copas/ligas continentais                                        | `continentCode` (ex.: `"SA"`, `"EU"`)    | Qualquer módulo jogável abaixo no DAG                                              |
| `country`     | `true`            | Pirâmide nacional (quantas divisões quiser + copas)             | `countryCode` (ex.: `"BRA"`, `"ARG"`)    | Qualquer módulo jogável abaixo no DAG (`region`, `local`, `custom`...)             |
| `region`      | `true`            | Pirâmide estadual/provincial/regional (ex.: A1/A2/A3 + copas)   | `regionCode` (ex.: `"BR-SP"`, `"BR-RJ"`) | Qualquer módulo jogável abaixo no DAG (`local`, sub-região, `custom`...) ou nenhum |
| `local`       | `true`            | Liga/pirâmide municipal, de cidade, distrito ou bairro          | `localCode` (ex.: `"BR-SP-CAMPINAS"`)    | Sub-escopos abaixo no DAG ou nenhum                                                |
| `custom`      | `true`            | Liga amadora, universitária, corporativa ou recorte alternativo | Código livre                             | Qualquer sub-escopo abaixo no DAG ou nenhum                                        |

### Regras estruturais do DAG

- `atlas` nunca define competições nem `links`; serve exclusivamente para popular `territories.json` / `countries.json` / `regions.json` (existência geográfica, nacionalidades e bandeiras).
- Qualquer módulo jogável (`world`, `continental`, `country`, `region`, `local`, `custom`) pode conter **sua própria pirâmide completa de múltiplas divisões** (`tier: 1, 2, 3...` + copas) com acesso e rebaixamento isolados via `pyramidId`.
- Qualquer módulo jogável pode declarar `links` para escopos inferiores (formando um **DAG sem ciclos** de profundidade livre) ou não declarar `links` e existir de forma totalmente independente.
- O validador rejeita apenas ciclos (`CYCLE_DETECTED`) e auto-referências (`SELF_LINK_FORBIDDEN`) — nunca a profundidade em si.

---

## 2. Estrutura do `manifest.json`

```typescript
export type DataPackType =
  "atlas" | "world" | "continental" | "country" | "region" | "local" | "custom";

export interface DataPackScope {
  /** Código de escopo único no nível do pack: "BRA", "BR-SP", "BR-SP-CAMPINAS", "SA", etc. */
  code: string;
  /** Código do escopo pai opcional na árvore territorial (ex.: "BR-SP" para uma cidade de SP). */
  parentScope?: string;
  /** ID de nó em `territories.json` (opcional). */
  territoryId?: string;
  /** País pai ISO-3 quando aplicável (ex.: "BRA"). */
  countryCode?: string;
  /** Código da região/estado quando aplicável (ex.: "BR-SP"). */
  regionCode?: string;
  /** Código do continente quando aplicável (ex.: "SA"). */
  continentCode?: string;
}

export interface DataPackSlotLink {
  /** ID da competição deste pack superior que receberá os classificados. */
  competitionId: string;
  /** Opcional: ID da fase específica que recebe os times (padrão: fase 1 / entrada da copa). */
  phaseName?: string;
  /** Tipo semântico opcional do módulo inferior alvo (ex.: "country", "region", "local"). */
  targetType?: Exclude<DataPackType, "atlas">;
  /** Código do escopo alvo (ex.: "BR-SP", "BR-SP-CAMPINAS", "BRA", "SA"). */
  targetScope: string;
  /** Quantidade de vagas atribuídas a este escopo alvo. */
  slots: number;
  /** Papel do vínculo: classificação para copa/liga acima (padrão) ou ponte de acesso entre módulos. */
  mode?: "qualification" | "promotion_bridge";
  /** Fonte preferida nos exports do módulo filho (ordem de prioridade). */
  source:
    | { kind: "ranking"; competitionId?: string; offset?: number }
    | { kind: "champion"; competitionId?: string }
    | { kind: "cupWinner"; competitionId?: string };
  /**
   * Comportamento na Temporada 1:
   * - "exports" (padrão): usa os exports declarados pelo módulo filho, se carregado
   * - "seedTeamIds": usa teamIds já listados na competição e só ativa o link da Temporada 2 em diante
   */
  initialResolution?: "exports" | "seedTeamIds";
}

export interface DataPackExports {
  /** Lista ordenada de teamIds de referência para classificação geral (ex.: ranking da temporada anterior). */
  ranking?: string[];
  /** Campeão por ID de competição (ex.: { "regional_sp_a1": "clube_leste" } ou { "serie_a": "clube_norte" }). */
  champions?: Record<string, string>;
  /** Vencedor de copa por ID de competição (ex.: { "copa_nacional": "clube_norte" }). */
  cupWinners?: Record<string, string>;
  /** Ranking detalhado por ID de competição. */
  rankingsByCompetition?: Record<string, string[]>;
}

export interface DataPackManifest {
  schemaVersion: 2;
  id: string;
  name: string;
  shortName?: string;
  code?: string;
  type: DataPackType;
  sport: DataPackSportId;
  version: string;
  author: string;
  license: string;
  description?: string;

  scope: DataPackScope;

  /** Se false, o módulo só dá existência (padrão false em `atlas`, true nos demais). */
  playable?: boolean;

  /** Se true, indica módulo projetado para torneio fechado/isolado (ex.: Copa do Mundo). */
  standalone?: boolean;

  /** Vínculos de cima para baixo (apenas em world, continental, country). */
  links?: DataPackSlotLink[];

  /** Dados neutros exportados para módulos superiores (não cria dependência para cima). */
  exports?: DataPackExports;

  /** Clubes fallback indexados por `targetScope` caso o módulo inferior não esteja carregado. */
  fallbackTeams?: Record<string, DataPackTeamRow[]>;

  /** Precedência de regras esportivas declarada pelo módulo. */
  rulePrecedence?: {
    foreignPlayerLimit?: "override" | "inherit";
    youthPlayerRequirements?: "override" | "inherit";
    transferWindows?: "extend" | "override" | "inherit";
  };

  files: {
    territories?: string; // territories.json (árvore recursiva opcional de profundidade livre)
    countries?: string; // countries.json
    regions?: string; // regions.json (opcional)
    teams?: string; // opcional apenas em `atlas`
    athletes?: string; // opcional apenas em `atlas`
    competitions?: string; // opcional apenas em `atlas`
    graphics?: string; // graphics.json
  };
}
```

---

## 3. Exemplos por Tipo de Pack

### 3.1 `type: "atlas"` (Existência não-jogável)

Define territórios, bandeiras e códigos para que existam no universo (ex.: nacionalidade de atletas gerados, seleção de filtros no lobby) sem adicionar ligas jogáveis.

```json
{
  "schemaVersion": 2,
  "id": "atlas.fictional-world",
  "name": "Atlas Global Fictício",
  "type": "atlas",
  "playable": false,
  "sport": "football",
  "version": "1.0.0",
  "author": "Comunidade",
  "license": "CC-BY-4.0",
  "scope": { "code": "global" },
  "files": {
    "countries": "countries.json",
    "regions": "regions.json"
  }
}
```

### 3.2 `type: "world"` em Modo Torneio Único (`standalone: true`)

Exemplo: pack de Copa de Seleções jogável de forma isolada, sem precisar de países ou continentes.

```json
{
  "schemaVersion": 2,
  "id": "world.international-cup-2026",
  "name": "Torneio Mundial de Seleções 2026",
  "shortName": "Mundial 2026",
  "code": "WC26",
  "type": "world",
  "standalone": true,
  "sport": "football",
  "version": "1.0.0",
  "author": "Comunidade",
  "license": "Fair use",
  "scope": { "code": "wc-2026" },
  "files": {
    "countries": "countries.json",
    "teams": "teams.csv",
    "athletes": "athletes.csv",
    "competitions": "competitions.json",
    "graphics": "graphics.json"
  }
}
```

_(Quando um `world` for de clubes intercontinentais, ele omite `standalone: true` e declara `links` apontando para `targetType: "continental"` ou `"country"` com `fallbackTeams`.)_

### 3.3 `type: "continental"` (Copas Continentais → País)

```json
{
  "schemaVersion": 2,
  "id": "continental.south-america",
  "name": "Copas Continentais da América do Sul",
  "shortName": "Continental SA",
  "type": "continental",
  "sport": "football",
  "version": "1.0.0",
  "author": "Comunidade",
  "license": "CC-BY-4.0",
  "scope": { "code": "SA", "continentCode": "SA" },
  "links": [
    {
      "competitionId": "copa_continental",
      "targetType": "country",
      "targetScope": "BRA",
      "slots": 7,
      "source": { "kind": "ranking" }
    },
    {
      "competitionId": "copa_continental",
      "targetType": "country",
      "targetScope": "ARG",
      "slots": 6,
      "source": { "kind": "ranking" }
    }
  ],
  "fallbackTeams": {
    "ARG": [
      {
        "id": "arg_fallback_1",
        "name": "Buenos Aires Atlântico",
        "shortName": "BAA",
        "code": "BAA",
        "reputation": 4100,
        "balance": 20000000,
        "transferBudget": 12000000,
        "wageBudget": 7000000,
        "strategyId": "balanced"
      }
    ]
  },
  "files": {
    "teams": "teams.csv",
    "athletes": "athletes.csv",
    "competitions": "competitions.json",
    "graphics": "graphics.json"
  }
}
```

### 3.4 `type: "country"` (Nacional → Regiões/Estados)

O módulo nacional roda sozinho (usando seus próprios clubes ou `fallbackTeams`), mas quando módulos `region` estiverem carregados, consome vagas deles via `links` e expõe `exports` neutros para cima.

```json
{
  "schemaVersion": 2,
  "id": "country.bra",
  "name": "Brasil (Séries A–D e Copa Nacional)",
  "shortName": "Brasil",
  "code": "BRA",
  "type": "country",
  "sport": "football",
  "version": "1.0.0",
  "author": "Comunidade",
  "license": "Fair use",
  "scope": { "code": "BRA", "countryCode": "BRA", "continentCode": "SA" },
  "links": [
    {
      "competitionId": "copa_nacional",
      "targetType": "region",
      "targetScope": "BR-SP",
      "slots": 5,
      "source": { "kind": "ranking", "competitionId": "estadual_sp_a1" },
      "initialResolution": "exports"
    },
    {
      "competitionId": "serie_d",
      "targetType": "region",
      "targetScope": "BR-SP",
      "slots": 4,
      "source": { "kind": "ranking", "competitionId": "estadual_sp_a1", "offset": 0 },
      "initialResolution": "exports"
    }
  ],
  "exports": {
    "rankingsByCompetition": {
      "serie_a": ["clube_a", "clube_b", "clube_c", "clube_d"]
    },
    "cupWinners": {
      "copa_nacional": "clube_a"
    }
  },
  "files": {
    "countries": "countries.json",
    "teams": "teams.csv",
    "athletes": "athletes.csv",
    "competitions": "competitions.json",
    "graphics": "graphics.json"
  }
}
```

### 3.5 `type: "region"` (Estadual / Regional com múltiplas divisões e links opcionais)

Um módulo `region` pode declarar uma **pirâmide completa própria** em `competitions.json` (ex.: `estadual_sp_a1` com `tier: 1`, `estadual_sp_a2` com `tier: 2`, `estadual_sp_a3` com `tier: 3` + `copa_sp`) e opcionalmente declarar `links` puxando classificados de ligas municipais (`type: "local"`).

```json
{
  "schemaVersion": 2,
  "id": "region.br-sp",
  "name": "Futebol Regional de São Paulo (Séries A1–A3 e Copa SP)",
  "shortName": "São Paulo",
  "code": "BR-SP",
  "type": "region",
  "sport": "football",
  "version": "1.0.0",
  "author": "Comunidade",
  "license": "Fair use",
  "scope": { "code": "BR-SP", "parentScope": "BRA", "countryCode": "BRA", "regionCode": "BR-SP" },
  "links": [
    {
      "competitionId": "copa_sp",
      "targetType": "local",
      "targetScope": "BR-SP-CAMPINAS",
      "slots": 1,
      "source": { "kind": "champion", "competitionId": "liga_campinas_div1" }
    }
  ],
  "exports": {
    "champions": { "estadual_sp_a1": "clube_leste" },
    "cupWinners": { "copa_sp": "clube_leste" },
    "rankingsByCompetition": {
      "estadual_sp_a1": [
        "clube_leste",
        "clube_oeste",
        "clube_centro",
        "clube_sul",
        "clube_norte_sp"
      ],
      "estadual_sp_a2": ["clube_campinas", "clube_interior", "clube_oeste_sp"]
    }
  },
  "files": {
    "countries": "countries.json",
    "regions": "regions.json",
    "teams": "teams.csv",
    "athletes": "athletes.csv",
    "competitions": "competitions.json",
    "graphics": "graphics.json"
  }
}
```

### 3.6 `type: "local"` (Municipal / Distrital / Amador — Isolado ou Conectado)

Pode rodar 100% fechado (com quantas divisões amadoras o criador definir) ou expor `exports` caso um pack superior queira absorver o campeão/melhores colocados.

```json
{
  "schemaVersion": 2,
  "id": "local.br-sp-campinas",
  "name": "Liga Amadora de Campinas (1ª e 2ª Divisões)",
  "shortName": "Campinas",
  "code": "CAMP",
  "type": "local",
  "sport": "football",
  "version": "1.0.0",
  "author": "Comunidade",
  "license": "CC-BY-4.0",
  "scope": {
    "code": "BR-SP-CAMPINAS",
    "parentScope": "BR-SP",
    "countryCode": "BRA",
    "regionCode": "BR-SP"
  },
  "exports": {
    "champions": { "liga_campinas_div1": "atletico_sousas" },
    "rankingsByCompetition": {
      "liga_campinas_div1": ["atletico_sousas", "esporte_barao_geraldo"]
    }
  },
  "files": {
    "territories": "territories.json",
    "teams": "teams.csv",
    "athletes": "athletes.csv",
    "competitions": "competitions.json",
    "graphics": "graphics.json"
  }
}
```

---

## 4. Identidade Canônica de Clubes Compartilhados

Um clube grande de São Paulo participa tanto do módulo `region` (`BR-SP`) quanto do módulo `country` (`BRA`). Para garantir que ele **não apareça duplicado** no banco e compartilhe elenco, finanças e calendário:

1. **ID canônico:** Clubes podem declarar `canonicalId` opcional em `teams.csv` (ex.: `BRA:clube_leste`). Se omitido, o resolver deriva o ID canônico a partir de `(scope.countryCode ?? scope.code) + ":" + team.id` (ou `team.id` direto em packs `world` standalone).
2. **Ordem determinística de precedência no merge de entidades (`Pass 1`):**
   - `region` é aplicado primeiro e define clubes estaduais puros (que só jogam o estadual / divisões de acesso regionais).
   - `country` é aplicado depois e **enriquece/prevalece** sobre atributos de elenco/orçamento/reputação para clubes nacionais que existam em ambos (evitando que dois packs precisem repetir todos os atletas idênticos se não quiserem — ver regra abaixo).
   - Atletas são vinculados pelo ID canônico do clube e deduplicados por `athlete.id`.
3. **Referência leve de clube em módulo superior ou inferior:**
   - Se o `country` pack já definiu um clube `clube_leste` com seu elenco em `athletes.csv`, o pack `region` ainda precisa funcionar sozinho se o usuário rodar **só** `region` — portanto o pack `region` continua incluindo seus times e atletas completos para autonomia, mas no universo combinado o `@stadion-engine/pack-resolver` faz merge limpo em uma única entidade `Participant`.

---

## 5. Arquivos de Dados (Evolução da v0.8)

- **`territories.json`** _(novo, opcional — árvore recursiva de profundidade arbitrária)_: Permite declarar continentes, países, estados, cidades, distritos ou zonas fictícias em qualquer profundidade:
  ```typescript
  export interface DataPackTerritory {
    id: string; // ex.: "BR-SP-CAMPINAS"
    parentId?: string; // ex.: "BR-SP" (que aponta para "BRA", que aponta para "SA")
    kind: string; // ex.: "continent" | "country" | "region" | "city" | "district" | string
    name: string; // ex.: "Campinas"
    shortName?: string;
    fullName?: string;
    code: string; // ex.: "CMP"
    flag?: DataPackCrestAsset;
  }
  ```
- **`countries.json` e `regions.json`**: Mantidos como atalhos ergonômicos para países (`id`, `name`, `shortName`, `fullName`, `code`, `region`, `flag`) e regiões (`id`, `countryId`, `name`, `shortName`, `code`, `flag`). Internamente o resolver normaliza `countries.json`, `regions.json` e `territories.json` na mesma árvore territorial.
- **`teams.csv`**: Mantém colunas da v0.8 (`id`, `name`, `shortName`, `code`, `reputation`, `balance`, `transferBudget`, `wageBudget`, `strategyId`) e adiciona colunas opcionais `countryId`, `regionId`, `territoryId`, `canonicalId`.
- **`athletes.csv`**: Mantém colunas atuais; pode incluir coluna opcional `nationalityCountryId`.
- **`competitions.json`**: Mantém todo o schema v0.8 (`shortName`, `code`, `countryId`, `isCup`, `tier`, `promotionSlots`, `relegationSlots`, `promotionRelegation`, `calendar.phases`, `groupStage.groups` com `name` e `teamIds`, `knockoutRounds`, `logo`) e adiciona:
  - `regionId?: string` / `territoryId?: string`
  - `pyramidId?: string` — identificador da pirâmide de acesso/rebaixamento à qual essa liga pertence. Quando omitido, o resolver atribui automaticamente `${pack.type}:${pack.scope.code}` (ex.: `country:BRA`, `region:BR-SP`, `local:BR-SP-CAMPINAS`). Dessa forma, o motor **nunca mistura** as divisões de `region:BR-SP` (`tier: 1, 2, 3`) com as de `country:BRA` (`tier: 1, 2, 3, 4`) nem com ligas municipais.
  - Competições que recebem times via `links` podem deixar `teamIds: []` (ou ter `teamIds` iniciais quando `initialResolution: "seedTeamIds"`).

---

## 6. Licenças e Avisos no Launcher

| Valor de `license`                          | Classificação                    | Comportamento no Launcher                                                       |
| ------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------- |
| `"Procedural"`                              | 100% gerado/fictício             | Sem aviso                                                                       |
| `"CC0"` / `"Public Domain"` / `"MIT"`       | Permissiva                       | Sem aviso                                                                       |
| `"CC-BY-4.0"` / `"CC-BY-SA-4.0"`            | Atribuição                       | Selo informativo com créditos do autor                                          |
| `"Fair use"` / `"Proprietary"` / `"Custom"` | Restritiva / marcas de terceiros | **Modal de aviso** informando que nomes/escudos são de responsabilidade do pack |

---

## 7. Regras de Validação Intra-Pack (Quebra Limpa)

1. **`missing_pack_type` (erro bloqueante):** Todo manifesto **precisa** informar `type` válido (`atlas` | `world` | `continental` | `country` | `region` | `local` | `custom`). Packs sem `type` são rejeitados imediatamente.
2. **`missing_license` / `missing_scope` (erro bloqueante):** `license` e `scope.code` são obrigatórios.
3. **`invalid_links_on_atlas` / `self_link_forbidden` (erro bloqueante):**
   - Módulos `atlas` (`playable: false`) não podem declarar `links`.
   - Nenhum módulo pode declarar `link` apontando para seu próprio `(type, scope.code)`.
   - Entre múltiplos packs, o `@stadion-engine/pack-resolver` garante ausência total de ciclos via ordenação topológica (`CYCLE_DETECTED`).
4. **`invalid_link_competition` (erro bloqueante):** Todo `link.competitionId` deve existir em `competitions.json` do próprio pack.
5. **`missing_required_files` (erro bloqueante):** Packs jogáveis (`playable !== false`) exigem `teams`, `athletes` e `competitions`; packs `atlas` exigem ao menos `territories`, `countries` ou `regions`.
6. **Validações herdadas da v0.8:** `unknown_team` em `teamIds`, `unknown_group_team`, `duplicate_group_team`, consistência de fases e promoção/rebaixamento entre tiers de mesma pirâmide.
