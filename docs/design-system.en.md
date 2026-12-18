# Design System — Stadion Engine

> [Português](design-system.md) | **English**

Visual foundation for the desktop app (`apps/desktop`). No `packages/ui` in this phase — see [ADR 0006](adr/0006-design-system.en.md). Product vision: [Visão de UX e Princípios da Interface](Visão%20de%20UX%20e%20Princípios%20da%20Interface.md) (PT).

## Principles

1. **Clipboard Blue (Azul Prancheta):** dark analysis theme, not a generic dashboard.
2. **Density with hierarchy:** lots of data; one primary highlight per widget.
3. **Accent only when it matters:** blue (`--accent`) for CTAs, active tabs, selection.
4. **Tabular numbers** for tables, dates, and scores.
5. **Compound brand:** always “Stadion Engine” (ADR 0001).
6. **New styles via tokens only** — no loose hex outside `:root`.
7. **Information is not color alone.**

## Tokens

Source of truth: [`apps/desktop/src/styles.css`](../apps/desktop/src/styles.css).

| Token                                     | Default (dark)    | Role                  |
| :---------------------------------------- | :---------------- | :-------------------- |
| `--bg-app`                                | `#0F1722`         | App background        |
| `--bg-surface`                            | `#182436`         | Widget / bar surfaces |
| `--fg`                                    | `#E8EEF6`         | Primary text          |
| `--mute`                                  | `#8B9BB0`         | Secondary text        |
| `--accent`                                | `#3B9EFF`         | Primary action        |
| `--positive` / `--negative` / `--warning` | greens/reds/amber | Meaning colors        |
| `--line` / `--focus-ring`                 | border / focus    | Structure             |

Legacy aliases (`--pitch`, `--chalk`, `--panel`, `--color-*`) map onto the semantic roles. L3 pitch viz keeps `--pitch-grass` / `--pitch-home` / `--pitch-away`.

## Brand

The visual kit lives in [`design/`](../design/README.md). The splash uses the vertical dark lockup, the lobby uses the horizontal dark lockup, and the window icon is the dark-background symbol.

## Shell primitives

- `.title-bar` — context only (league, club, search); no Continue
- `.control-bar` — game date left, **Continue** primary on the right
- `.widget` / `.widget-grid` / `.calendar-strip` / `.fixture-grid` / `.command-palette`

## Skins

Token packs only (ADR 0007). Allowlist in [`apps/desktop/src/skin/allowlist.ts`](../apps/desktop/src/skin/allowlist.ts) includes Azul Prancheta roles and legacy names.
