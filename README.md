# Stadion Engine

> **Português** | [English](README.en.md)

Motor open-source de **simulação de gerenciamento esportivo**: determinístico, headless e extensível por _sport packs_. Futebol é a primeira modalidade; basquete valida a abstração.

> **Status:** pré-alfa. Ainda sem versão jogável completa. Os **Marcos 0–7** de engine (kernel, futebol L1–L3, temporada, saves, UI Tauri, mercado, Data Packs, basquete) já estão no código — veja o [ROADMAP](ROADMAP.md).

## O que é

- Um **kernel** agnóstico de esporte (RNG com seed, calendário, competições, progressão, finanças, mercado).
- **Sport packs**: módulos de modalidade (partida, atributos, táticas, posições). Inclui `football` e `basketball`.
- Um **universo fictício procedural** (clubes, atletas e competições gerados por _seed_).
- Um formato aberto de **Data Packs** para a comunidade criar e compartilhar bases de dados.

## O que NÃO é

- Não contém código, assets, marcas ou bases de dados de nenhum outro jogo.
- Não distribui nomes reais, escudos ou licenças de ligas. Isso fica por conta dos Data Packs criados pelos usuários.
- Não é afiliado a nenhum jogo ou empresa de software esportivo.

## Princípios

1. **Determinismo:** mesma _seed_ + mesma versão = mesmo resultado.
2. **Núcleo puro:** funções que recebem estado e retornam novo estado, sem I/O escondido.
3. **Kernel agnóstico:** nada de "gol" ou "escalação" no kernel; ele fala em participantes, pontuação e partidas.
4. **Transparência:** as fórmulas dos modelos são documentadas em `docs/`.
5. **Calibração por dados:** toda mudança em um modelo é validada por simulação em lote.
6. **Clean-room:** código escrito do zero, sem engenharia reversa de software de terceiros.

## Começando

```bash
git clone <url-do-repo>
cd "Stadion Engine"   # ou o nome da pasta do clone
pnpm install

# Futebol (motor TypeScript)
pnpm sim --sport football --seed 42 --teams 20
pnpm sim --sport football --seed 42 --teams 10 --seasons 20
pnpm sim --sport football --seed 42 --teams 8 --save demo
pnpm sim --list-saves
pnpm sim --load demo

# Motor Rust do desktop (`stadion` no PATH via scripts/stadion)
stadion sim match --seed 42 --nation BRA
stadion sim season --seed 42 --nation BRA
stadion sim season --seed 42 --nation BRA --competition bra_serie_a
stadion sim season --seed 42 --nation BRA --seasons 100
stadion sim season --seed 42 --nation BRA --markdown --out temporada.md

# Data Packs
pnpm sim --validate-pack packages/data/fixtures/sample-fictional
pnpm sim --sport football --pack packages/data/fixtures/sample-fictional --seed 42

# Basquete
pnpm sim --sport basketball --seed 42 --teams 10

# Calibração
pnpm calibrate:football
pnpm calibrate:basketball

# Desktop (browser)
pnpm desktop:dev
```

## Estrutura

```text
apps/
  desktop/              # Tauri 2 + React (tabela, escalação, táticas, pitch L3)
packages/
  kernel/               # RNG, calendário, tabela, mercado (agnóstico)
  sports/
    football/           # L1–L3, temporada, mercado AI
    basketball/         # prova de SportPack + calibração
  data/                 # schemas / validadores / fixtures de Data Packs
  persist/              # SQLite (node:sqlite)
  i18n/                 # i18next (en, pt)
  cli/                  # pnpm sim
docs/                   # arquitetura, modelos, ADRs, guias
```

Documentação útil: [arquitetura](docs/ARCHITECTURE.md), [design system](docs/design-system.md), [como testar](docs/testing.md), [Data Packs](docs/data-packs.md), [sport packs](docs/sport-packs.md), [modelo futebol](docs/football-match-model.md), [modelo basquete](docs/basketball-match-model.md), [checklist open-source](docs/open-source-checklist.md).

Desktop nativo:

```bash
pnpm desktop:tauri dev    # requer Rust + WebKitGTK 4.1 no Linux
```

Deps de sistema (Linux/macOS/Windows): [CONTRIBUTING.md](CONTRIBUTING.md#desktop-app-tauri).

Pacotes sob o escopo `@stadion-engine/*` (workspaces pnpm).

## Licença

- **Código:** [GNU AGPL-3.0-or-later](LICENSE)
- **Universo fictício e Data Packs oficiais:** [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

## Apoie o projeto

Ainda não há campanha de doações. Quando houver um marco jogável, o projeto abrirá GitHub Sponsors e/ou Open Collective, com prestação de contas pública. Doações apoiam a manutenção e **não criam obrigação de prazos ou funcionalidades**.
