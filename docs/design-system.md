# Design System — Stadion Engine

> **Português** | [English](design-system.en.md)

Fundação visual do desktop (`apps/desktop`). Sem pacote `packages/ui` nesta fase — ver [ADR 0006](adr/0006-design-system.md). Visão de produto: [Visão de UX e Princípios da Interface](Visão%20de%20UX%20e%20Princípios%20da%20Interface.md).

## Princípios

1. **Azul Prancheta:** tema escuro de análise (prancheta tática), não dashboard genérico.
2. **Densidade com hierarquia:** muita informação, um destaque principal por widget.
3. **Accent só quando importa:** azul (`--accent`) para CTA, tab ativa e seleção — não decoração.
4. **Números tabulares:** tabelas, datas e placares usam `font-variant-numeric: tabular-nums`.
5. **Marca composta:** sempre “Stadion Engine” (ADR 0001), tipografia display uppercase no brand.
6. **Novos estilos só via tokens:** classes novas referenciam variáveis CSS; sem hex soltos fora de `:root`.
7. **Informação ≠ só cor:** status e atributos sempre têm número/texto além da cor.

## Onde vivem os tokens

Fonte da verdade: [`apps/desktop/src/styles.css`](../apps/desktop/src/styles.css) (`:root`).

Fontes carregadas em [`apps/desktop/index.html`](../apps/desktop/index.html).

## Marca

O kit visual está em [`design/`](../design/README.md).

- Splash e capas quadradas: [`stadion-engine-logo-vertical-dark-bg.png`](../design/stadion-engine-logo-vertical-dark-bg.png)
- Lobby e cabeçalhos em fundo escuro: [`stadion-engine-logo-horizontal-dark-bg.png`](../design/stadion-engine-logo-horizontal-dark-bg.png)
- Ícone da interface: [`stadion-engine-icon-dark-bg.svg`](../design/stadion-engine-icon-dark-bg.svg)
- Ícone do aplicativo: [`stadion-engine-app-icon-1024.png`](../design/stadion-engine-app-icon-1024.png)
- Marca d’água: [`stadion-engine-icon-mono-light-512.png`](../design/stadion-engine-icon-mono-light-512.png)
- Favicon: [`favicon-32x32.png`](../design/favicon-32x32.png)

## Paleta (Azul Prancheta)

| Token                 | Hex / valor                 | Uso                           |
| :-------------------- | :-------------------------- | :---------------------------- |
| `--bg-app`            | `#0F1722`                   | Fundo da aplicação            |
| `--bg-surface`        | `#182436`                   | Superfície de widget / barras |
| `--bg-surface-raised` | `#1E2C40`                   | Elevação (paleta, menus)      |
| `--fg`                | `#E8EEF6`                   | Texto primário                |
| `--mute`              | `#8B9BB0`                   | Texto secundário, labels      |
| `--accent`            | `#3B9EFF`                   | CTA, ativo, destaque          |
| `--positive`          | `#34D399`                   | Sucesso / positivo            |
| `--negative`          | `#F87171`                   | Erro / negativo               |
| `--warning`           | `#FBBF24`                   | Alerta                        |
| `--line`              | `rgba(232, 238, 246, 0.14)` | Bordas                        |
| `--focus-ring`        | `#3B9EFF`                   | Foco visível (obrigatório)    |

Aliases legados (compatibilidade / skins antigas): `--pitch` / `--pitch-deep` → `--bg-app`, `--chalk` → `--fg`, `--panel` → `--bg-surface`, `--danger` → `--negative`, `--color-*` espelham os papéis semânticos.

### Pitch (visualizador L3 — domínio, não chrome)

| Token           | Hex       | Uso                  |
| :-------------- | :-------- | :------------------- |
| `--pitch-grass` | `#1f6b3a` | Gramado SVG          |
| `--pitch-home`  | `#f4d35e` | Marcadores mandante  |
| `--pitch-away`  | `#4cc9f0` | Marcadores visitante |

## Tipografia

| Papel           | Família                 | Token            | Uso                                 |
| :-------------- | :---------------------- | :--------------- | :---------------------------------- |
| Body / UI       | IBM Plex Sans           | `--font-ui`      | Texto, controles, tabelas           |
| Display / brand | Archivo Narrow          | `--font-display` | Brand, títulos, data da control bar |
| Label           | UI, uppercase, ~0.75rem | —                | Labels de field e headers de tabela |
| Numeric         | UI + tabular-nums       | —                | Placar, P/W/D/L, datas              |

## Espaçamento e radius

| Token         | Valor            |
| :------------ | :--------------- |
| `--space-1`   | `0.25rem` (4px)  |
| `--space-2`   | `0.5rem` (8px)   |
| `--space-3`   | `0.75rem` (12px) |
| `--space-4`   | `1rem` (16px)    |
| `--space-5`   | `1.5rem` (24px)  |
| `--radius-sm` | `0.25rem`        |
| `--radius-md` | `0.4rem`         |

## Primitivos CSS (contrato visual)

| Classe                                                        | Papel                                                 |
| :------------------------------------------------------------ | :---------------------------------------------------- |
| `.btn`                                                        | CTA primário (fundo accent)                           |
| `.panel`                                                      | Superfície com borda e padding                        |
| `.tab` / `.tabs` / `.sub-nav`                                 | Navegação por abas                                    |
| `.field`                                                      | Label + input/select                                  |
| `.table`                                                      | Tabela de classificação / dados                       |
| `.brand-bar`                                                  | Cabeçalho com marca (lobby)                           |
| `.app-shell` / `.shell-main` / `.shell-content`               | Layout do jogo                                        |
| `.sidebar` / `.sidebar-link`                                  | Nav lateral                                           |
| `.title-bar`                                                  | Contexto (liga, clube, busca) — sem Avançar           |
| `.control-bar` / `.control-bar-date` / `.control-bar-actions` | Barra de controle: data à esquerda, Avançar à direita |
| `.widget` / `.widget-grid` / `.widget-title`                  | Painéis compostos                                     |
| `.calendar-strip` / `.fixture-grid`                           | Calendário e grade de jogos                           |
| `.command-palette`                                            | Paleta de comandos (`Ctrl+K`)                         |
| `.screen-title`                                               | Título display de cada tela                           |

Ao polir a UI, reutilizar essas classes (ou estendê-las) em vez de inventar novas superfícies.

## Skins / plugins

Skins **não** trocam layout React — só sobrescrevem tokens CSS allowlisted. Contrato: [ADR 0007](adr/0007-skin-plugins.md).

Allowlist inclui papéis Azul Prancheta (`--bg-app`, `--bg-surface`, `--fg`, `--accent`, `--positive`, `--negative`, `--warning`, …) e aliases legados (`--pitch`, `--chalk`, `--color-*`, …). Ver [`apps/desktop/src/skin/allowlist.ts`](../apps/desktop/src/skin/allowlist.ts).

## Anti-padrões

- Tema roxo / glow / glassmorphism genérico de “AI UI”
- Copiar assets, marca ou microcopy de Football Manager / terceiros
- Cards decorativos sem interação
- Hex literais em regras de componente (exceto definição em `:root`)
- Tipografia system/Inter/Roboto como default de produto
- Remover o indicador de foco via skin

## Próximos passos

- Catálogo completo de widgets e layouts salváveis (docs 2–6 da visão UX)
- Tema claro derivado dos mesmos tokens
- Extrair `packages/ui` só com segunda superfície
