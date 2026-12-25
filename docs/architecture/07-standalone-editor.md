# Stadion Engine — Standalone Editor (Modder Tool)

## Overview

The **Standalone Editor** is a separate Electron application for modders and pack creators. It provides full datapack authoring capabilities beyond what the in-game mini-editor offers.

**Target audience**: Modders, community creators, pack maintainers
**Distribution**: Separate download / Steam Tools / GitHub Releases
**Not required** to play the game — only for creating packs

---

## Feature Comparison

| Feature          | Mini-Editor (In-Game)       | Standalone Editor                              |
| ---------------- | --------------------------- | ---------------------------------------------- |
| **Scope**        | 1 country                   | Multiple countries + continental + world       |
| **Data types**   | Fictional only              | Fictional + Real (user responsibility)         |
| **Competitions** | Presets only                | Full V2 competition editor                     |
| **Validation**   | Intra-pack basic            | Intra + Cross-pack (full resolver)             |
| **Graphics**     | Color picker + crest upload | Full SVG editor, kit designer, crest generator |
| **Athletes**     | Generate only               | Full grid editor, import CSV, bulk ops         |
| **Dependencies** | None                        | Declares deps, resolves graph                  |
| **Publishing**   | Save local only             | Steam Workshop publish, GitHub export          |
| **Versioning**   | Manual                      | SemVer bump, changelog                         |
| **Localization** | Single language             | Multi-language support                         |

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    STANDALONE EDITOR (Electron)                 │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐ │
│  │  Project    │  │  Pack       │  │  Database View          │ │
│  │  Explorer   │  │  Inspector  │  │  (Merged Read-Only)     │ │
│  │  (Tree)     │  │  (Forms)    │  │  • All packs merged     │ │
│  └─────────────┘  └─────────────┘  │  • Cross-pack warnings  │ │
│         │               │          │  • Source tracking      │ │
│         └───────────────┘          └─────────────────────────┘ │
│                      │                      │                   │
│                      ▼                      ▼                   │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │                   CORE SERVICES                          │   │
│  │  • Pack Loader (uses packages/data)                     │   │
│  │  • Pack Resolver (uses packages/pack-resolver)          │   │
│  │  • Validator (intra + cross)                            │   │
│  │  • Generator (procedural fill)                          │   │
│  │  • Asset Pipeline (SVG optimizer, image compressor)     │   │
│  └─────────────────────────────────────────────────────────┘   │
│                      │                                          │
│                      ▼                                          │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │                    OUTPUT                                 │   │
│  │  • Pack folder (manifest + CSV + JSON + assets)         │   │
│  │  • Workshop package (zip + metadata)                    │   │
│  │  • GitHub release assets                                │   │
│  └─────────────────────────────────────────────────────────┘   │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

---

## Core Views

### 1. Project Explorer (Left Sidebar)

```
📁 Meu Projeto Brasil 2026
├── 🌍 World Packs
│   └── world.rules (builtin, read-only)
├── 🇧🇷 Country Packs
│   ├── brasil (v3.1.0) ✓
│   │   ├── 🏆 Competitions (4)
│   │   ├── 🏟️ Teams (40)
│   │   ├── 👥 Athletes (960)
│   │   └── 🎨 Graphics
│   ├── argentina (v1.2.0) ✓
│   └── 🇺🇾 uruguai (generated) ⚠
├── 🌎 Continental Packs
│   ├── sa.continental_cup (v2.0.1) ✓
│   └── sa.club_cup (v1.5.0) ✓
└── 📦 Build Output
    └── workshop-ready.zip
```

**Context menu per pack**:

- Open in Inspector
- Validate (intra)
- Validate (cross-pack)
- Generate missing data
- Bump version (patch/minor/major)
- Export to Workshop
- Delete

### 2. Pack Inspector (Center - Tabbed)

#### Tab: Manifest

```json
{
  "id": "brasil",
  "name": "Brasil 2026",
  "type": "country",
  "sport": "football",
  "version": "3.1.0",
  "author": "comunidade_br",
  "license": "CC-BY-4.0",
  "countryCode": "BRA",
  "continentCode": "SA",
  "rulePrecedence": {
    "foreignPlayerLimit": "override",
    "youthPlayerRequirements": "override",
    "transferWindows": "extend"
  },
  "dependencies": [
    { "id": "world.rules", "version": ">=1.0.0" }
  ],
  "exports": { ... },
  "files": { ... }
}
```

**Editable fields**: All except `id` (rename = new pack). Schema-aware form with validation.

#### Tab: Competitions

```
┌─────────────────────────────────────────────────────────────────┐
│ Competitions (4)                                    [+ Add]     │
├─────────────────────────────────────────────────────────────────┤
│ ☐ serie_a        Divisão 1        league_round_robin  │
│ ☐ serie_b        Divisão 2        league_round_robin  │
│ ☐ copa_brasil    Copa Nacional do Brasil             pure_knockout       │
│ ☐ paulista       Campeonato Regional de São Paulo        league_round_robin  │
├─────────────────────────────────────────────────────────────────┤
│ [Edit Selected]  [Duplicate]  [Delete]  [Validate]              │
└─────────────────────────────────────────────────────────────────┘
```

**Competition Editor Modal** (full V2 schema):

- Basic: ID, name, format, legs, teamIds, tieBreakers
- Advanced: calendar (phases, groups, knockout), promotion/relegation, continental qualification, rules
- Visual: Phase diagram, calendar timeline

#### Tab: Teams (Grid Editor)

```
┌─────────────────────────────────────────────────────────────────┐
│ Teams (40)                              [Import CSV] [+ Add]    │
├─────┬──────────┬────────────┬──────┬────────┬──────┬───────────┤
│ ☐   │ ID       │ Name       │ Rep  │ Balance│ Strat│ Crest     │
├─────┼──────────┼────────────┼──────┼────────┼──────┼───────────┤
│     │ clube_norte │ Clube Norte   │ 4500 │ 50M    │ atk  │ [🎨]      │
│     │ clube_leste│ Clube Leste  │ 4400 │ 45M    │ bal  │ [🎨]      │
│     │ ...                                                       │
├─────┴──────────┴────────────┴──────┴────────┴──────┴───────────┤
│ [Bulk Edit]  [Generate Missing]  [Export CSV]  [Validate]      │
└─────────────────────────────────────────────────────────────────┘
```

**Team Detail Modal**: All fields + graphics sub-editor (colors, crest, kits)

#### Tab: Athletes (Grid + Bulk)

```
┌─────────────────────────────────────────────────────────────────┐
│ Athletes (960)                          [Import CSV] [🎲 Gen]   │
├─────┬────┬──────────┬────────┬─────┬─────┬────┬────┬────┬────┐  │
│ ☐   │ ID │ Team     │ Name   │ Age │ Pos │ CA │ PA │ Wage│... │
├─────┼────┼──────────┼────────┼─────┼─────┼────┼────┼────┼────┤  │
│     │ p1 │ clube_norte │ Pedro  │ 27  │ FW  │ 165│ 175│ 500K│... │
│     │ ...                                                                    │
├─────┴────┴──────────┴────────┴─────┴─────┴────┴────┴────┴────┤  │
│ [Filter by Team] [Filter by Position] [Bulk Edit] [Validate]  │
└─────────────────────────────────────────────────────────────────┘
```

**Athlete Generator Dialog**:

```
Generate Athletes for: [Selected Teams ▼] / All Teams
Detail Level: [Full Squad ▼]  →  Starters Only / Full Squad / Full + Youth
Calibration: [From Reputation ▼]  →  Manual CA/PA ranges
Nationality Bias: [SA ▼]
[Preview (10)]  [Generate All]
```

#### Tab: Graphics

- Color palette editor per team
- Crest editor (SVG canvas + procedural generator)
- Kit designer (style, colors, preview)
- Batch operations: "Generate all crests", "Harmonize colors"

#### Tab: Validation

```
┌─────────────────────────────────────────────────────────────────┐
│ Validation Results                                              │
├─────────────────────────────────────────────────────────────────┤
│ ❌ Errors (2)                                                   │
│    • serie_a: promotionSlots (4) ≠ serie_b relegationSlots (3) │
│    • Athlete pedro_1: potentialAbility (175) < currentAbility  │
│                                                                 │
│ ⚠ Warnings (5)                                                  │
│    • Team "gen_uru_1" has no crest                             │
│    • Continental qualification slots > teams in serie_a       │
│                                                                 │
│ ℹ Infos (3)                                                     │
│    • Consider adding regional championship for realism         │
│                                                                 │
│ [Run Cross-Pack Validation]  [Auto-Fix Errors]                 │
└─────────────────────────────────────────────────────────────────┘
```

---

## 3. Database View (Right Sidebar - Read-Only)

**Purpose**: See the _merged result_ of all loaded packs — what the game actually loads.

```
┌─────────────────────────────────────────────────────────────────┐
│ Database View (Merged)                                          │
├─────────────────────────────────────────────────────────────────┤
│ Packs: world.rules + brasil + argentina + sa.continental_cup │
│                                                                 │
│ Teams (78 total)                    [Filter: Country ▼]        │
│ ┌─────────────────────────────────────────────────────────────┐│
│ │ Source: brasil        │ clube_norte      │ Rep: 4500 │ Real   ││
│ │ Source: brasil        │ clube_leste     │ Rep: 4400 │ Real   ││
│ │ Source: argentina     │ clube_rio   │ Rep: 4300 │ Real   ││
│ │ Source: sa      │ fallback_br_1 │ Rep: 3500 │ Fallback│
│ └─────────────────────────────────────────────────────────────┘│
│                                                                 │
│ Competitions (6)                                                │
│ ┌─────────────────────────────────────────────────────────────┐│
│ │ Source: brasil        │ serie_a       │ 20 teams │ Real   ││
│ │ Source: sa      │ sa_continental_cup │ 32 teams │ Mixed  ││
│ │ Source: sa      │ sa_club_cup        │ 32 teams │ Fallback│
│ └─────────────────────────────────────────────────────────────┘│
│                                                                 │
│ Rule Resolution                                                 │
│ ┌─────────────────────────────────────────────────────────────┐│
│ │ foreignPlayerLimit: 7 (from brasil, override world=5)      ││
│ │ youthPlayerRequirements: 2 U20 (from brasil, override)     ││
│ └─────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────┘
```

**Key feature**: Every row shows **source pack** — traceability for debugging.

---

## Cross-Pack Validation (Editor Integration)

```typescript
// Runs full resolver + validation on current project
async function runFullValidation(project: EditorProject): Promise<ValidationReport> {
  const packs = project.getAllPacks();
  const result = await resolveAndValidate(packs);

  return {
    intraPack: result.intraValidation, // Per-pack errors
    crossPack: result.crossValidation, // Missing refs, slot mismatches
    ruleConflicts: result.ruleConflicts, // Precedence issues
    suggestions: result.suggestions, // "Add Uruguay for better continental coverage"
  };
}
```

**UI**: Validation panel updates in real-time as user edits. Debounced (500ms).

---

## Asset Pipeline

```
User adds crest (PNG 2048x2048, 2MB)
        │
        ▼
┌─────────────────────────────────────────────┐
│ ASSET PIPELINE                              │
│ 1. Validate: format, size < 10MB            │
│ 2. Optimize:                                │
│    - SVG: SVGO (remove metadata, minify)   │
│    - Raster: Sharp → 256x256 PNG, WebP     │
│    - Generate: 64x64 thumbnail for UI      │
│ 3. Store:                                   │
│    - Pack: assets/crests/team_id.webp      │
│    - Editor cache: .editor-cache/crests/   │
└─────────────────────────────────────────────┘
        │
        ▼
Reference in graphics.json:
{ "teamId": "clube_norte", "crest": { "kind": "ref", "path": "assets/crests/clube_norte.webp" } }
```

---

## Publishing Workflow

### Steam Workshop

```
┌─────────────────────────────────────────────────────────────┐
│ Publish to Steam Workshop                                   │
├─────────────────────────────────────────────────────────────┤
│ Pack: brasil (v3.1.0)                                       │
│                                                                 │
│ Title: [Brasil 2026          ]                 │
│ Description: [Markdown editor...        ]                    │
│                                                                 │
│ Tags: [✓ Football] [✓ Database] [✓ Brazil] [✓ Real Data]    │
│                                                                 │
│ Visibility: [Public ▼]  →  Public / Friends Only / Private   │
│                                                                 │
│ Preview Image: [📁 Select 512x512 PNG]                       │
│                                                                 │
│ [Validate & Package] → [Publish]                             │
└─────────────────────────────────────────────────────────────┘
```

**Workshop package structure**:

```
workshop_123456789/
├── manifest.json           // + workshop metadata
├── teams.csv
├── athletes.csv
├── competitions.json
├── graphics.json
├── preview.png
├── changelog.md
└── assets/
    └── crests/
        └── *.webp
```

**Metadata injected**:

```json
{
  "workshop": {
    "publishedFileId": "123456789",
    "tags": ["football", "database", "brazil", "real-data"],
    "visibility": "public",
    "previewImage": "preview.png",
    "changelog": "v3.1.0: Updated 2026 rosters, added Série D..."
  }
}
```

### GitHub Export

```
Export → GitHub Release
  │
  ├── Creates: release/v3.1.0/
  │   ├── brasil-v3.1.0.zip (pack folder)
  │   ├── brasil-v3.1.0-source.zip (editor project file)
  │   └── CHECKSUMS.txt
  │
  └── Auto-generates release notes from changelog
```

---

## Editor Project File

```json
{
  "version": "1.0",
  "name": "Brasil 2026 Project",
  "packs": [
    { "path": "packs/brasil", "type": "country", "editable": true },
    { "path": "packs/argentina", "type": "country", "editable": true },
    { "path": "packs/sa.continental_cup", "type": "continental", "editable": false }
  ],
  "settings": {
    "defaultDetailLevel": "full",
    "autoValidate": true,
    "assetOptimization": "balanced"
  }
}
```

---

## Keyboard Shortcuts (Editor)

| Shortcut       | Action                                                |
| -------------- | ----------------------------------------------------- |
| `Ctrl+N`       | New pack                                              |
| `Ctrl+O`       | Open project                                          |
| `Ctrl+S`       | Save current pack                                     |
| `Ctrl+Shift+S` | Save all                                              |
| `Ctrl+V`       | Run full validation                                   |
| `Ctrl+G`       | Generate missing data                                 |
| `Ctrl+P`       | Publish to Workshop                                   |
| `Ctrl+Shift+E` | Export to GitHub                                      |
| `Ctrl+1..4`    | Switch tabs (Manifest, Competitions, Teams, Athletes) |
| `F2`           | Rename selected item                                  |
| `Delete`       | Delete selected                                       |
| `Ctrl+D`       | Duplicate                                             |
| `/`            | Focus search/filter                                   |

---

## Tech Stack

- **Framework**: Electron + React + TypeScript
- **UI Library**: Custom (or shadcn/ui equivalent)
- **Code Editor**: Monaco (for JSON/CSV editing)
- **SVG Editor**: Custom canvas or tldraw
- **Table/Grid**: TanStack Table or AG Grid
- **Validation**: Reuses `packages/data` + `packages/pack-resolver`
- **Build**: Vite + electron-builder
- **Distribution**: GitHub Releases + Steam Tools page

---

## Development Phases

| Phase    | Scope                                                                                         | Target      |
| -------- | --------------------------------------------------------------------------------------------- | ----------- |
| **MVP**  | Manifest editor, competition editor, team/athlete grid, basic validation, local save          | 8-10 weeks  |
| **v1.0** | Database view, cross-pack validation, asset pipeline, generator integration, Workshop publish | 12-16 weeks |
| **v1.5** | GitHub export, localization, advanced generators (history sim), collaboration features        | Ongoing     |
| **v2.0** | Scripting API (Lua/TS), visual competition designer, AI-assisted generation                   | Future      |

---

## Security Considerations

- **SVG sanitization** on all crest imports
- **File size limits** on all imports (10MB max)
- **No code execution** in packs (data only)
- **Workshop upload** validates manifest + scans assets
- **Local packs** run through same validator as game
