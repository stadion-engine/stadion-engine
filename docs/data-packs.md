# Data Packs Modulares (v0.9 · schema v2)

> **Português** | [English](data-packs.en.md)

Na **v0.9**, os Data Packs funcionam como **módulos independentes e componíveis em grafo (DAG)** de profundidade arbitrária. O **motor** (`kernel`, sport packs) não embute nomes/marcas de clubes reais. O universo da campanha vem dos módulos selecionados — incluindo o **Mundo Padrão geográfico** oficial (`@stadion-engine/default-world`), packs do usuário, ou geração 100% fictícia.

> Especificação arquitetural completa em [docs/v0.9/README.md](v0.9/README.md).
> Mundo padrão (geográfico, CC BY-SA 4.0): pacote [`packages/default-world`](../packages/default-world) — países reais, clubes = topônimos (cidades/regiões/municípios), pirâmide `country` + `region` + `local`.
> Fixtures 100% fictícias de referência: [packages/data/fixtures/sample-fictional](../packages/data/fixtures/sample-fictional) (`country`), [packages/data/fixtures/sample-fictional-region](../packages/data/fixtures/sample-fictional-region) (`region`) e [packages/data/fixtures/sample-basketball](../packages/data/fixtures/sample-basketball).

## Tipos de Módulo (`manifest.type`)

**Todo Data Pack exige `manifest.type` explícito** (packs sem `type` são rejeitados com `missing_pack_type`, sem fallback legado):

| `type`        | Jogável | Papel na pirâmide                                              |
| :------------ | :------ | :------------------------------------------------------------- |
| `atlas`       | Não     | Catálogo geográfico (continentes, países, regiões, bandeiras)  |
| `world`       | Sim     | Torneios globais / seleções (suporta `standalone: true`)       |
| `continental` | Sim     | Copas continentais vinculando módulos `country`                |
| `country`     | Sim     | Ligas e copas nacionais (`Série A/B`, `Copa Nacional`)         |
| `region`      | Sim     | Campeonatos estaduais/regionais com 1..N divisões (`A1/A2`)    |
| `local`       | Sim     | Ligas municipais, distritais ou amadoras de profundidade livre |
| `custom`      | Sim     | Estruturas fictícias personalizadas                            |

## Layout do Diretório

```text
meu-pack/
  manifest.json        # obrigatório (type, scope, license, files)
  teams.csv            # obrigatório para módulos jogáveis
  athletes.csv         # obrigatório para módulos jogáveis
  competitions.json    # obrigatório para módulos jogáveis
  territories.json     # opcional: árvore territorial recursiva (parentId livre)
  countries.json       # opcional: países (id, name, shortName, fullName, code, flag)
  regions.json         # opcional: regiões/estados vinculados a countryId
  graphics.json        # opcional: cores / brasões / kits
```

## `manifest.json` (v0.9)

| Campo                      | Obrigatório | Notas                                                                             |
| :------------------------- | :---------- | :-------------------------------------------------------------------------------- |
| `schemaVersion`            | sim         | `2` (recomendado) ou `1`                                                          |
| `id`                       | sim         | slug estável (`[a-zA-Z0-9_-]{1,64}`)                                              |
| `name` / `shortName`       | sim / não   | nome completo e versão curta                                                      |
| `type`                     | sim         | `atlas \| world \| continental \| country \| region \| local \| custom`           |
| `scope`                    | sim         | `{ code, parentScope?, territoryId?, countryCode?, regionCode?, continentCode? }` |
| `playable`                 | não         | default `false` para `atlas`, `true` nos demais                                   |
| `standalone`               | não         | `true` habilita atalho "Jogar apenas este torneio"                                |
| `sport`                    | sim         | ex.: `football`, `basketball`                                                     |
| `license`                  | sim         | obrigatório (ex.: `CC-BY-SA-4.0`, `Fair use`)                                     |
| `author` / `version`       | sim / não   | autoria e versão semântica                                                        |
| `links`                    | não         | array unidirecional superior → inferior (proibido em `atlas` e self-link)         |
| `exports`                  | não         | `ranking`, `champions`, `cupWinners`, `rankingsByCompetition`                     |
| `fallbackTeams`            | não         | times substitutos por `targetScope` caso filho não esteja carregado               |
| `rulePrecedence`           | não         | `{ foreignPlayerLimit?, youthPlayerRequirements?, transferWindows? }`             |
| `files`                    | sim         | caminhos para CSVs/JSONs existentes no diretório                                  |
| `competitionSchemaVersion` | não         | `2`                                                                               |

## Vínculos entre Módulos (`links` e `canonicalId`)

- **Direção única:** módulos superiores referenciam escopos inferiores em `links` (`targetType`, `targetScope`, `slots`, `source: { kind: "ranking" | "champion" | "cupWinner", competitionId?, offset? }`). Ciclos são rejeitados pelo `@stadion-engine/pack-resolver`.
- **Identidade compartilhada (`canonicalId`):** um mesmo clube pode aparecer em um módulo `region` e em um módulo `country` sem duplicação de elenco usando `canonicalId` igual em `teams.csv`. O módulo superior prevalece sobre metadados do clube, preservando elencos únicos.
- **Auto-geração 100% fictícia:** quando um `targetScope` referenciado por `links` não foi carregado e `autoGenerateMissing` está ativo na Montagem do Mundo, o motor sintetiza deterministicamente clubes, elencos e gráficos procedurais pela seed da campanha.

## `teams.csv` e `athletes.csv`

- **`teams.csv` obrigatórias:** `id,name,reputation,balance,transferBudget,wageBudget,strategyId`
- **`teams.csv` opcionais:** `shortName,code,countryId,regionId,territoryId,canonicalId`
- **`athletes.csv` fixas:** `id,teamId,name,birthDate,positions,currentAbility,potentialAbility,wage,contractExpires`
- **`athletes.csv` opcionais + atributos:** `nationalityCountryId` e colunas numéricas (`finishing`, `shooting`, `passing`, `tackling`, `positioning`, `pace`, `stamina`).

## `competitions.json` (schema v2)

Cada competição suporta `id`, `name`, `shortName`, `code`, `format` (`league_round_robin`, `league_with_playoffs`, `group_knockout`, `pure_knockout`, `state_championship`, `super_cup`, etc.), `legs`, `teamIds`, `tieBreakers`, `tier`, `promotionSlots`, `relegationSlots`, `isCup`, `countryId`, `regionId`, `territoryId`, `pyramidId` e `calendar` com `phases`.

- **`pyramidId`:** isola promoção e rebaixamento por pirâmide independente (ex.: `country:FIC`, `region:FIC-NTH`), permitindo múltiplas ligas estaduais, municipais e nacionais na mesma temporada sem colisões de tabela ou datas.

## `graphics.json` (opcional)

Overrides visuais por `teamId` (`colors.primary/secondary/accent`, `crest` via `svg` inline, `image` ou `ref`, e `kits.home/away`). Times sem entrada recebem cores, escudos e uniformes procedurais do `@stadion-engine/graphics`.

## Validação via CLI

```bash
# validar pack individual (exige type, scope, license e regras intra-pack)
pnpm sim --validate-pack packages/data/fixtures/sample-fictional
pnpm sim --validate-pack packages/data/fixtures/sample-fictional-region

# simular temporada a partir do pack
pnpm sim --sport football --pack packages/data/fixtures/sample-fictional --seed 42
```

## Licença dos packs oficiais

Conforme o [ADR 0002](adr/0002-licenciamento-e-data-packs.md), os exemplos oficiais 100% fictícios usam **CC BY-SA 4.0**. Packs criados pela comunidade devem declarar explicitamente seu `license` no manifesto.
