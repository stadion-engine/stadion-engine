# Stadion Engine — In-Game Mini-Editor (Manual Configuration)

## Overview

The **Mini-Editor** is an embedded "New Game" flow that lets players create a custom country from scratch without any external datapacks. It's designed for:

- Immediate play (zero setup)
- Learning the datapack system
- Creating personal fictional worlds
- Gateway to the standalone editor

**Output**: A standard `DataPackV2` saved to user's `Packs/` folder, loadable like any other pack.

---

## User Flow

```
NEW GAME
   │
   ├── [Carregar Packs] ──────────► Launcher pack selection
   │
   └── [Configuração Manual] ─────► Mini-Editor Wizard
         │
         ├── Step 1: País
         │     • Nome, Código (3 letras), Continente
         │
         ├── Step 2: Times
         │     • Lista editável (nome, reputação, cores, escudo)
         │     • [+ Adicionar] [Duplicar] [Remover]
         │
         ├── Step 3: Estrutura
         │     • Presets: "2 Divisões + Copa", "3 Divisões + Copa + Estadual", "Personalizado"
         │     • [Personalizar...] abre editor de competições
         │
         ├── Step 4: Geração
         │     • [🎲 Gerar Atletas] — cria elencos balanceados
         │     • [💾 Salvar Pack] — escreve em disco
         │
         └── Step 5: Jogar
               • [🚀 Iniciar Jogo] — roda resolver + validação + inicia save
```

---

## Step 1: País (Country Setup)

```typescript
interface ManualCountrySetup {
  name: string; // "Meu Brasil FC"
  code: string; // "MBR" (3 letters, validated unique)
  continentCode: string; // Dropdown: SA, EU, NA, AS, AF, OC
}
```

**Validation**:

- Code: 3 uppercase letters, not reserved (`FIFA`, `UEFA`, `CONMEBOL`, etc.)
- Name: non-empty, max 64 chars
- Continent: required (determines calendar, name generation)

---

## Step 2: Times (Teams Editor)

### Team Row UI

```
┌────────────────────────────────────────────────────────────────────┐
│ ☐ Atlético Capital          [🎨 Cores] [🖼 Escudo]  Rep: 3200 ▼    │
│      Código: ATL  |  [Editar] [Duplicar] [Remover]                 │
├────────────────────────────────────────────────────────────────────┤
│ ☐ União do Sul              [🎨 Cores] [🖼 Escudo]  Rep: 2900 ▼    │
│      Código: UDS  |  [Editar] [Duplicar] [Remover]                 │
├────────────────────────────────────────────────────────────────────┤
│ [+ Adicionar Time]                                                 │
└────────────────────────────────────────────────────────────────────┘
```

### Modal "Editar Time"

```typescript
interface TeamEditModal {
  // Identity
  name: string; // "Atlético Capital"
  shortName: string; // "Atlético" (for tables)
  code: string; // "ATL" (3-4 chars, unique)
  reputation: number; // Slider 1000-5000, default from preset

  // Colors
  colors: {
    primary: string; // Hex #RRGGBB, color picker
    secondary: string;
    accent: string;
  };

  // Crest
  crest: {
    source: "procedural" | "file" | "url";
    // If file:
    file?: File; // PNG/JPG/SVG/WebP, max 512KB
    // If url:
    url?: string; // Validated, fetched, converted to base64
    // Result stored as:
    dataUrl?: string; // "data:image/png;base64,..."
    svgMarkup?: string; // If SVG
  };

  // Finances (optional, advanced)
  balance?: number;
  transferBudget?: number;
  wageBudget?: number;
  strategyId?: string;
}
```

### Crest Handling (File / URL)

```typescript
// Tauri command (Rust side)
async function processCrest(input: { file?: File; url?: string }): Promise<CrestAsset> {
  let bytes: Uint8Array;
  let mime: string;

  if (input.file) {
    // Validate
    if (input.file.size > 512 * 1024) throw "Max 512KB";
    if (!["image/png", "image/jpeg", "image/svg+xml", "image/webp"].includes(input.file.type)) {
      throw "Invalid format";
    }
    bytes = new Uint8Array(await input.file.arrayBuffer());
    mime = input.file.type;
  } else if (input.url) {
    // Fetch in background (Tauri HTTP)
    const response = await fetch(input.url);
    if (!response.ok) throw "Failed to fetch";
    const blob = await response.blob();
    if (blob.size > 512 * 1024) throw "Max 512KB";
    bytes = new Uint8Array(await blob.arrayBuffer());
    mime = blob.type;
  }

  // Process
  if (mime === "image/svg+xml") {
    const markup = new TextDecoder().decode(bytes);
    return sanitizeSVG(markup)
      ? { kind: "svg", markup }
      : { kind: "image", src: `data:${mime};base64,${b64(bytes)}` };
  }

  // Raster: resize to max 256x256 (canvas)
  const resized = await resizeImage(bytes, 256, 256);
  return { kind: "image", src: `data:image/png;base64,${b64(resized)}` };
}

// SVG Sanitization (security)
function sanitizeSVG(markup: string): boolean {
  // Remove: <script>, onload=, onerror=, <foreignObject>, javascript: URLs
  const dangerous = /<script|on\w+\s=|foreignObject|javascript:/i;
  return !dangerous.test(markup);
}
```

### Crest Storage

```
Packs/manual.mbr/
├── manifest.json
├── teams.csv
├── athletes.csv
├── competitions.json
├── graphics.json
└── assets/
    └── crests/
        ├── atl.svg          # Procedural or uploaded
        ├── uds.png          # Uploaded file
        └── metro.svg        # Procedural
```

**graphics.json** references local files:

```json
[
  { "teamId": "atl", "crest": { "kind": "ref", "path": "assets/crests/atl.svg" } },
  { "teamId": "uds", "crest": { "kind": "ref", "path": "assets/crests/uds.png" } }
]
```

---

## Step 3: Estrutura (Competition Structure)

### Presets

| Preset                           | Tiers | Teams/Tier   | Cup      | Regional     | Promo/Regel |
| -------------------------------- | ----- | ------------ | -------- | ------------ | ----------- |
| **2 Divisões + Copa**            | 2     | 12 / 12      | ✅       | ❌           | 2↔2         |
| **3 Divisões + Copa**            | 3     | 14 / 14 / 16 | ✅       | ❌           | 2↔2, 2↔2    |
| **3 Divisões + Copa + Estadual** | 3     | 14 / 14 / 16 | ✅       | ✅ (1)       | 2↔2, 2↔2    |
| **Personalizado**                | 1-5   | Configurable | Optional | Configurable | Full editor |

### Custom Structure Editor (Advanced)

```
┌─────────────────────────────────────────────────────────────┐
│ Editor de Estrutura Personalizada                           │
├─────────────────────────────────────────────────────────────┤
│ Divisões:                                                   │
│ ┌─────┬──────────────┬───────┬────────┬────────┬────────┐  │
│ │ #   │ Nome         │ Times │ Promo  │ Releg  │ Tipo   │  │
│ ├─────┼──────────────┼───────┼────────┼────────┼────────┤  │
│ │ 1   │ Série A      │ 20    │ 0      │ 4      │ League │  │
│ │ 2   │ Série B      │ 20    │ 4      │ 4      │ League │  │
│ │ 3   │ Série C      │ 20    │ 4      │ 4      │ League │  │
│ │ 4   │ Série D      │ 64    │ 4      │ 0      │ Groups │  │
│ └─────┴──────────────┴───────┴────────┴────────┴────────┘  │
│ [+ Adicionar Divisão]                                       │
│                                                             │
│ Copas:                                                      │
│ ┌──────────────┬────────┬────────┬────────────────────┐   │
│ │ Nome         │ Formato│ Times  │ Equipes Particip.  │   │
│ ├──────────────┼────────┼────────┼────────────────────┤   │
│ │ Copa Nacional│ Knockout│ 92   │ Todas divisões     │   │
│ └──────────────┴────────┴────────┴────────────────────┘   │
│ [+ Adicionar Copa]                                          │
│                                                             │
│ Regionais (Estaduais):                                      │
│ [☑ Incluir Estadual]  Nome: [Regional SP]  Times: [16]        │
│                                                             │
│ Calendário: [Europeu ▼]  Início: [4]  Fim: [12]            │
│                                                             │
│ [Cancelar]                                    [Aplicar]     │
└─────────────────────────────────────────────────────────────┘
```

---

## Step 4: Geração (Athlete Generation)

### Generate Athletes Button

```typescript
async function generateAthletesForManualPack(config: ManualCountryConfig): Promise<void> {
  for (const team of config.teams) {
    // Calibrate from reputation
    const { caMean, paMean, caSpread } = calibrateFromReputation(team.reputation);

    // Generate squad (22-25 players)
    const squad = generateSquad({
      teamId: team.id,
      teamReputation: team.reputation,
      caMean,
      paMean,
      caSpread,
      nationalityBias: config.continentCode, // Name generation bias
      squadSize: 23,
      // Position distribution based on formation
      positionNeeds: { GK: 2, DF: 6, MF: 8, FW: 7 },
    });

    config.athletes.push(...squad);
  }

  // Write athletes.csv
  await writeAthletesCSV(config.athletes);
}
```

**Uses existing**: `packages/sports/football/src/athlete-model.ts`, `calibrate.ts`, `names.ts`

### Progress Feedback

```
[🎲 Gerando atletas... ████████░░ 80%]  187/234 atletas
    Atlético Capital: 23/23 ✓
    União do Sul: 23/23 ✓
    FC Metropolitano: 21/23 ⟳
```

---

## Step 5: Salvar Pack

### Save Action

```typescript
async function saveManualPack(config: ManualCountryConfig): Promise<string> {
  const packId = `manual.${config.country.code.toLowerCase()}`;
  const packPath = `${getPacksDir()}/${packId}`;

  // 1. Ensure directories
  await fs.mkdir(`${packPath}/assets/crests`, { recursive: true });

  // 2. Write manifest
  const manifest = buildManualManifest(config);
  await fs.writeFile(`${packPath}/manifest.json`, JSON.stringify(manifest, null, 2));

  // 3. Write teams.csv
  await fs.writeFile(`${packPath}/teams.csv`, teamsToCSV(config.teams));

  // 4. Write athletes.csv
  await fs.writeFile(`${packPath}/athletes.csv`, athletesToCSV(config.athletes));

  // 5. Write competitions.json
  await fs.writeFile(`${packPath}/competitions.json`, JSON.stringify(config.competitions, null, 2));

  // 6. Write graphics.json
  await fs.writeFile(`${packPath}/graphics.json`, JSON.stringify(config.graphics, null, 2));

  // 7. Copy crest files (for file/url sources)
  for (const team of config.teams) {
    if (team.crest.source === "file" || team.crest.source === "url") {
      const ext = team.crest.source === "url" ? ".png" : path.extname(team.crest.file.name);
      await fs.copyFile(team.crest.localPath, `${packPath}/assets/crests/${team.code}${ext}`);
    }
  }

  return packPath;
}
```

### Manifest for Manual Pack

```json
{
  "id": "manual.mbr",
  "name": "Meu Brasil FC",
  "type": "country",
  "sport": "football",
  "version": "1.0.0",
  "author": "PlayerName",
  "license": "Procedural",
  "countryCode": "MBR",
  "continentCode": "SA",
  "manual": true,
  "createdAt": "2026-12-11T14:30:00Z",
  "files": {
    "teams": "teams.csv",
    "athletes": "athletes.csv",
    "competitions": "competitions.json",
    "graphics": "graphics.json"
  }
}
```

---

## Validation (Before Play)

```typescript
function validateManualPack(config: ManualCountryConfig): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // Minimum teams
  if (config.teams.length < 8) {
    errors.push("Mínimo 8 times para estrutura básica");
  }

  // Structure compatibility
  const totalSlots = config.competitions
    .filter((c) => c.format.startsWith("league"))
    .reduce((sum, c) => sum + c.teamIds.length, 0);
  if (config.teams.length < totalSlots) {
    errors.push(`Estrutura exige ${totalSlots} times, mas só há ${config.teams.length}`);
  }

  // Unique IDs
  const teamIds = new Set(config.teams.map((t) => t.code));
  if (teamIds.size !== config.teams.length) {
    errors.push("Códigos de times duplicados");
  }

  // Athletes generated
  if (config.athletes.length === 0) {
    warnings.push("Nenhum atleta gerado — elencos vazios");
  }

  // Athletes per team
  for (const team of config.teams) {
    const count = config.athletes.filter((a) => a.teamId === team.code).length;
    if (count < 11) {
      warnings.push(`${team.name}: apenas ${count} atletas (mín 11)`);
    }
  }

  return { errors, warnings, ok: errors.length === 0 };
}
```

---

## Launcher Integration

After saving, pack appears in "Meus Packs":

```
┌─────────────────────────────────────────────────────────────┐
│ MEUS PACKS                                                  │
├─────────────────────────────────────────────────────────────┤
│ 📁 Meu Brasil FC (manual.mbr)          [Editar] [Excluir]  │
│    Tipo: Manual • País: MBR • 12 times • 276 atletas       │
│    Licença: Procedural • Criado: 11/12/2026 14:30          │
│                                                             │
│ 📁 Brasil Real (com.brasil)            [Editar] [Excluir]  │
│    Tipo: Comunidade • País: BRA • 20 times • 480 atletas   │
│    Licença: CC-BY-4.0 • Autor: user123                     │
│                                                             │
│ [+ Nova Configuração Manual]                                │
└─────────────────────────────────────────────────────────────┘
```

---

## Bridge to Standalone Editor

```
┌─────────────────────────────────────────────────────────────┐
│ [🔧 Abrir no Editor Avançado]                               │
│     "Leve seu país para o editor completo com:"             │
│     • Múltiplos países                                      │
│     • Competições continentais                              │
│     • Regras avançadas                                      │
│     • Validação cross-pack                                  │
│     • Publicação no Workshop                                │
└─────────────────────────────────────────────────────────────┘
```

**Action**: Opens standalone editor (Electron app) with the manual pack loaded for further editing.

---

## Auto-Save & Recovery

- **Auto-save**: Every 30 seconds to `localStorage` / temp file
- **On exit without save**: Prompt "Salvar alterações?"
- **Recovery**: On next "Configuração Manual", offer "Recuperar rascunho anterior"

---

## Keyboard Shortcuts (Power User)

| Shortcut | Action                    |
| -------- | ------------------------- |
| `N`      | Novo time                 |
| `D`      | Duplicar time selecionado |
| `Delete` | Remover time              |
| `E`      | Editar time               |
| `G`      | Gerar atletas             |
| `S`      | Salvar pack               |
| `Enter`  | Iniciar jogo (se válido)  |
| `Tab`    | Navegar entre campos      |

---

## Accessibility

- All modals keyboard-navigable
- Color picker supports hex input
- Screen reader labels on all controls
- High contrast mode support
- Scalable UI (respects system font size)
