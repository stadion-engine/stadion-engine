# Data Packs (schema v1)

> **Português** | [English](data-packs.en.md)

Status: Marco 5 — formato inicial para criadores. O schema **ainda pode evoluir** até estabilizar.

Fixtures de exemplo: `packages/data/fixtures/sample-fictional` (futebol) e `packages/data/fixtures/sample-basketball` (basquete).

## O que é

Um Data Pack é um diretório (ou `.zip` extraído) com dados de clubes, atletas e competições. O motor valida o pack e, no futebol, converte para um universo jogável.

Exemplo oficial fictício: `packages/data/fixtures/sample-fictional/`.

## Layout

```text
meu-pack/
  manifest.json
  teams.csv
  athletes.csv
  competitions.json
  graphics.json          # opcional: cores / brasões / kits
```

### `manifest.json`

| Campo                | Obrigatório | Notas                                                   |
| :------------------- | :---------- | :------------------------------------------------------ |
| `schemaVersion`      | sim         | `1`                                                     |
| `id`                 | sim         | slug estável                                            |
| `name`               | sim         | nome legível                                            |
| `sport`              | sim         | ex.: `football`                                         |
| `license`            | sim         | ex.: `CC-BY-SA-4.0` (packs oficiais)                    |
| `author`             | sim         |                                                         |
| `description`        | não         |                                                         |
| `files.teams`        | sim         | caminho CSV                                             |
| `files.athletes`     | sim         | caminho CSV                                             |
| `files.competitions` | sim         | caminho JSON                                            |
| `files.graphics`     | não         | caminho JSON (usa `graphics.json` se o arquivo existir) |

### `teams.csv`

Colunas: `id,name,reputation,balance,transferBudget,wageBudget,strategyId`

### `athletes.csv`

Colunas fixas: `id,teamId,name,birthDate,positions,currentAbility,potentialAbility,wage,contractExpires`

- `positions`: valores separados por `|` (ex.: `mf|fw`)
- Colunas extras numéricas viram atributos do sport pack (no futebol: `finishing`, `shooting`, …)

### `competitions.json`

Array de objetos. Campos comuns: `id`, `name`, `format` (`roundRobin` | `knockout`), `legs` (`1` ou `2`), `teamIds`, `tieBreakers`.

Campos opcionais para multi-torneio / multi-temporada:

| Campo             | Notas                                                                                              |
| :---------------- | :------------------------------------------------------------------------------------------------- |
| `tier`            | Divisão (1 = topo). Obrigatório em cada `roundRobin` quando o pack tem 2+ ligas.                   |
| `promotionSlots`  | Clubes promovidos **para** esta liga a partir da divisão inferior (`tier + 1`).                    |
| `relegationSlots` | Clubes rebaixados **desta** liga para a divisão inferior. Deve bater com `promotionSlots` vizinha. |

O motor importa **todas** as competições do pack: ligas geram calendário round-robin completo; copas (`knockout`) geram a 1ª fase e avançam fases conforme os resultados. O pack de exemplo `sample-fictional` inclui 1ª divisão, 2ª divisão e uma copa.

### `graphics.json` (opcional)

Array de overrides de identidade visual por clube. Sem entrada (ou sem arquivo), o motor gera cores, brasão e kits de forma **procedural** via `@stadion-engine/graphics`.

| Campo                             | Notas                                                                                                                                                                                            |
| :-------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `teamId`                          | deve bater com um time (ids desconhecidos geram warning)                                                                                                                                         |
| `colors.primary/secondary/accent` | `#RRGGBB` opcional                                                                                                                                                                               |
| `crest`                           | `{ "kind": "svg", "markup": "..." }`, `{ "kind": "image", "path": "logos/clube.png" }` (png/jpg/webp/gif → data URL no load), ou `{ "kind": "ref", "path": "…" }` (`.svg` → svg; imagem → image) |
| `kits.home` / `kits.away`         | `style` opcional (`solid` \| `stripes` \| `hoops` \| `sash`), hex de camisa/calção/meião/detalhe, ou `markup` SVG completo                                                                       |

Exemplo: `packages/data/fixtures/sample-fictional/graphics.json`.

## Comandos

```bash
# validar
pnpm sim --validate-pack packages/data/fixtures/sample-fictional

# simular temporada a partir do pack
pnpm sim --sport football --pack packages/data/fixtures/sample-fictional --seed 42
```

## Licença dos packs oficiais

Sugestão registrada no ADR 0002: **CC BY-SA 4.0**. O campo `license` do manifesto deve refletir isso.
