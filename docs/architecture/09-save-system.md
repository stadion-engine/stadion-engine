# Stadion Engine — Save System & Pack Snapshots

## Overview

Saves must be **reproducible** and **portable**. When a save is created, it captures the exact pack configuration so the game can be restored identically — even if packs are updated, removed, or the save is shared.

---

## Save Snapshot Structure

```typescript
interface SaveSnapshot {
  // Metadata
  saveId: string; // UUID
  createdAt: string; // ISO 8601
  gameVersion: string; // e.g., "1.5.0"
  engineVersion: string; // Stadion Engine version

  // Pack configuration (THE KEY PART)
  packManifests: PackManifestSnapshot[];
  generatedCountries: GeneratedCountrySnapshot[];

  // Game settings
  settings: GameSettingsSnapshot;

  // Database reference (optional - for verification)
  databaseHash: string; // Hash of resolved database at creation
}

interface PackManifestSnapshot {
  id: string; // Pack ID: "brasil", "sa.continental_cup"
  version: string; // Pack version: "3.1.0"
  type: "world" | "country" | "continental";
  source: "builtin" | "workshop" | "local" | "generated";
  fileHash: string; // Hash of all pack files (for change detection)
  workshopId?: string; // If from Workshop

  // For country packs
  countryCode?: string;

  // For generated packs
  generated?: boolean;
  generationSeed?: string;
  generationDetailLevel?: "basic" | "full";
}

interface GeneratedCountrySnapshot {
  countryCode: string; // "URU"
  packId: string; // "generated.uru.a1b2c3"
  seed: string; // Full seed used
  detailLevel: "basic" | "full";
  continentalSlots: number; // Slots requested by continental packs
}
```

---

## Save Creation Flow

```
User clicks [Iniciar Jogo]
        │
        ▼
┌─────────────────────────────────────────────────────────────────┐
│ 1. RESOLVE PACKS                                                │
│    - Run Pack Resolver with selected packs                     │
│    - Auto-generate missing countries (if enabled)              │
│    - Result: ResolvedDatabase + ValidationResult               │
│                                                                 │
│ 2. VALIDATE                                                     │
│    - If errors → ABORT, show errors                            │
│    - If warnings → CONFIRM "Continuar com avisos?"             │
│                                                                 │
│ 3. BUILD SNAPSHOT                                               │
│    For each pack used:                                          │
│      - Compute fileHash (SHA-256 of all pack files)            │
│      - Record: id, version, type, source, fileHash, etc.       │
│    For each generated country:                                  │
│      - Record: countryCode, packId, seed, detailLevel          │
│                                                                 │
│ 4. CREATE SAVE                                                  │
│    - SaveSnapshot → JSON (metadata)                            │
│    - ResolvedDatabase → SQLite (via packages/persist)          │
│    - GameSettings → JSON                                       │
│    - All in: saves/<saveId>/                                   │
│                                                                 │
│ 5. LAUNCH SIMULATION                                            │
└─────────────────────────────────────────────────────────────────┘
```

---

## File Hash Computation

```typescript
async function computePackFileHash(packPath: string): Promise<string> {
  // Hash all files that affect gameplay
  const filesToHash = [
    "manifest.json",
    "teams.csv",
    "athletes.csv",
    "competitions.json",
    "graphics.json",
    // Assets referenced in graphics.json
  ];

  const hasher = crypto.createHash("sha256");

  for (const file of filesToHash) {
    const fullPath = path.join(packPath, file);
    if (await fs.exists(fullPath)) {
      const content = await fs.readFile(fullPath);
      hasher.update(content);
    }
  }

  // Also hash crest files referenced in graphics.json
  const graphics = JSON.parse(await fs.readFile(path.join(packPath, "graphics.json")));
  for (const entry of graphics) {
    if (entry.crest?.kind === "ref" && entry.crest.path) {
      const crestPath = path.join(packPath, entry.crest.path);
      if (await fs.exists(crestPath)) {
        const content = await fs.readFile(crestPath);
        hasher.update(content);
      }
    }
  }

  return hasher.digest("hex");
}
```

---

## Save Folder Structure

```
Documentos/Stadion Engine/Saves/
├── save_a1b2c3d4/                     # Save ID folder
│   ├── snapshot.json                  # SaveSnapshot (this doc)
│   ├── settings.json                  # GameSettingsSnapshot
│   ├── database.sqlite                # Full simulation state (packages/persist)
│   └── metadata.json                  # Quick info for launcher list
│
├── save_e5f6g7h8/
│   ├── snapshot.json
│   ├── settings.json
│   ├── database.sqlite
│   └── metadata.json
│
└── ...
```

### metadata.json (for launcher list without loading full save)

```json
{
  "saveId": "save_a1b2c3d4",
  "name": "Minha Temporada 2026",
  "createdAt": "2026-12-11T14:30:00Z",
  "lastPlayedAt": "2026-12-11T18:45:00Z",
  "gameDate": "2026-08-15", // Current date in save
  "season": "2026",
  "playTimeHours": 12.5,
  "packs": [
    { "id": "brasil", "version": "3.1.0", "countryCode": "BRA" },
    { "id": "sa.continental_cup", "version": "2.1.0" }
  ],
  "generatedCountries": [{ "countryCode": "URU", "detailLevel": "basic" }],
  "thumbnail": "thumbnail.png" // Optional screenshot
}
```

---

## Save Loading & Pack Verification

### Scenario: User clicks "Continuar" on existing save

```typescript
async function loadSaveWithVerification(saveId: string): Promise<LoadResult> {
  // 1. Read snapshot
  const snapshot = await readSaveSnapshot(saveId);

  // 2. Try to load each pack from current sources
  const packResults: PackLoadResult[] = [];

  for (const manifest of snapshot.packManifests) {
    const result = await tryLoadPack(manifest);
    packResults.push(result);
  }

  // 3. Categorize
  const unchanged = packResults.filter((r) => r.status === "unchanged");
  const updated = packResults.filter((r) => r.status === "updated");
  const missing = packResults.filter((r) => r.status === "missing");
  const generated = packResults.filter((r) => r.status === "generated");

  // 4. Decide action
  if (missing.length > 0) {
    // Critical: pack completely gone
    return {
      action: "error",
      message: `Packs faltando: ${missing.map((m) => m.manifest.id).join(", ")}`,
      options: ["Cancelar"],
    };
  }

  if (updated.length > 0) {
    // Packs changed - offer choice
    return {
      action: "choice",
      message: "Alguns packs foram atualizados desde a criação deste save.",
      details: updated.map((u) => ({
        packId: u.manifest.id,
        oldVersion: u.manifest.version,
        newVersion: u.loadedPack.version,
        changes: u.changes, // e.g., "teams: +2, athletes: +15, competitions: unchanged"
      })),
      options: [
        { id: "original", label: "Carregar com packs ORIGINAIS (snapshot)", recommended: true },
        { id: "updated", label: "Carregar com packs ATUALIZADOS" },
        { id: "cancel", label: "Cancelar" },
      ],
    };
  }

  // All good
  return { action: "load", snapshot };
}
```

### Pack Load Result

```typescript
interface PackLoadResult {
  manifest: PackManifestSnapshot;
  loadedPack?: DataPack; // If found
  status: "unchanged" | "updated" | "missing" | "generated";
  changes?: {
    teams: number; // +N / -N
    athletes: number;
    competitions: number;
    graphics: number;
    manifest: boolean; // version bump only?
  };
  warning?: string;
}
```

### Verification Logic

```typescript
async function tryLoadPack(manifest: PackManifestSnapshot): Promise<PackLoadResult> {
  // 1. Find pack in current sources (Workshop, local, builtin)
  const packPath = await findPackPath(manifest.id);

  if (!packPath) {
    if (manifest.generated) {
      // Re-generate from seed
      const regenerated = await generateCountryPack({
        countryCode: manifest.countryCode!,
        // ... from snapshot.generatedCountries
        seed: manifest.generationSeed!,
      });
      return { manifest, loadedPack: regenerated.pack, status: "generated" };
    }
    return { manifest, status: "missing" };
  }

  // 2. Load and hash
  const loadedPack = await loadDataPackFromDirectory(packPath);
  const currentHash = await computePackFileHash(packPath);

  if (currentHash === manifest.fileHash) {
    return { manifest, loadedPack, status: "unchanged" };
  }

  // 3. Compute diff
  const changes = computePackDiff(manifest, loadedPack);
  return { manifest, loadedPack, status: "updated", changes };
}
```

---

## User Choices on Pack Mismatch

### Option A: "Carregar com packs ORIGINAIS" (Recommended)

- Uses **exact packs from snapshot** (stored in save or re-generated from seed)
- Ignores any Workshop updates or local changes
- Guarantees identical simulation state
- **Use case**: Continue career without surprise roster changes

### Option B: "Carregar com packs ATUALIZADOS"

- Loads current versions from Workshop/local
- Runs **save migration** (see below)
- May change team rosters, reputations, competition formats
- **Use case**: Want latest real-world data in ongoing save

---

## Save Migration (When Loading Updated Packs)

```typescript
interface MigrationPlan {
  // Team changes
  teamsAdded: Team[];
  teamsRemoved: Team[];
  teamsModified: { old: Team; new: Team }[];

  // Athlete changes
  athletesAdded: Athlete[];
  athletesRemoved: Athlete[];
  athletesModified: { old: Athlete; new: Athlete }[];

  // Competition changes
  competitionsAdded: Competition[];
  competitionsRemoved: Competition[];
  competitionsModified: Competition[];

  // Actions needed
  actions: MigrationAction[];
}

interface MigrationAction {
  type: "reassign_athletes" | "rebalance_reputation" | "adjust_fixtures" | "warn_user";
  description: string;
  autoApply: boolean; // If false, requires user confirmation
}
```

**Migration examples**:

- Team removed → athletes become free agents or reassigned to similar-rep team
- Team reputation changed → recalibrate CA/PA of its athletes
- Competition format changed → regenerate fixtures for current season
- New continental qualification slots → adjust league objectives

---

## Sharing Saves

### What Makes a Save Portable?

| Element                 | Included in Save | Notes                          |
| ----------------------- | ---------------- | ------------------------------ |
| **Pack manifests**      | Yes (snapshot)   | IDs, versions, hashes          |
| **Generated countries** | Yes (seeds)      | Reproducible from seed         |
| **Workshop packs**      | Referenced only  | Recipient must subscribe       |
| **Local packs**         | Not included     | Recipient must have same packs |
| **Database state**      | Yes (SQLite)     | Full simulation state          |

### Sharing Workflow

```
Save creator shares save folder (zip)
        │
        ▼
Recipient receives save
        │
        ▼
┌─────────────────────────────────────────────────────────────────┐
│ LAUNCHER: "Import Save"                                        │
│                                                                 │
│ 1. Reads snapshot.json                                         │
│ 2. Checks each pack:                                           │
│    - Builtin/Workshop: auto-subscribe if missing               │
│    - Local: prompts "Pack 'brasil' not found. Locate folder?"  │
│    - Generated: re-generates from seed                         │
│ 3. If all resolved → appears in "Continue Game"                │
│ 4. If missing local packs → shows "Resolve missing packs"      │
└─────────────────────────────────────────────────────────────────┘
```

### Save Export for Sharing

```
┌─────────────────────────────────────────────────────────────────┐
│ Exportar Save para Compartilhar                                 │
├─────────────────────────────────────────────────────────────────┤
│ Save: "Minha Temporada 2026" (12h de jogo)                     │
│                                                                 │
│ Inclui:                                                         │
│ ✓ Estado completo do jogo (database.sqlite)                    │
│ ✓ Snapshot de packs (versões, hashes, seeds)                   │
│ ✓ Configurações de jogo                                        │
│                                                                 │
│ NÃO inclui (recipiente precisa ter):                           │
│ ☐ Packs locais (não-Workshop)                                  │
│ ☐ Assinaturas no Steam Workshop                                │
│                                                                 │
│ [📦 Exportar .zip]  [🔗 Gerar link de compartilhamento]        │
└─────────────────────────────────────────────────────────────────┘
```

---

## Backward Compatibility

### Save Versioning

```json
{
  "saveFormatVersion": 2,
  "migrationHistory": [
    {
      "from": 1,
      "to": 2,
      "appliedAt": "2026-12-01T10:00:00Z",
      "description": "Added generatedCountries snapshot"
    }
  ]
}
```

### Migration on Load

```typescript
async function migrateSaveIfNeeded(save: SaveData): Promise<SaveData> {
  const currentVersion = SAVE_FORMAT_VERSION; // e.g., 2

  if (save.saveFormatVersion === currentVersion) return save;

  if (save.saveFormatVersion < currentVersion) {
    // Run migrations sequentially
    for (const migration of SAVE_MIGRATIONS) {
      if (
        migration.fromVersion <= save.saveFormatVersion &&
        migration.toVersion > save.saveFormatVersion
      ) {
        save = await migration.apply(save);
      }
    }
    save.saveFormatVersion = currentVersion;
    await writeSave(save);
  }

  return save;
}
```

---

## Performance Considerations

| Operation                | Target  | Strategy                            |
| ------------------------ | ------- | ----------------------------------- |
| Save creation            | < 2s    | Async write, background thread      |
| Save load (verify packs) | < 3s    | Parallel pack loading, hash caching |
| Pack hash computation    | < 500ms | Incremental (only changed files)    |
| Save migration           | < 5s    | Batch operations, progress UI       |

---

## Debugging / Dev Tools

```
┌─────────────────────────────────────────────────────────────────┐
│ Save Debug Info (Dev Mode)                                     │
├─────────────────────────────────────────────────────────────────┤
│ Save ID: save_a1b2c3d4                                         │
│ Pack Snapshots:                                                │
│   brasil@v3.1.0 [hash: a1b2...] ✓ unchanged                    │
│   sa.continental_cup@v2.1.0 [hash: c3d4...] ⚠ updated      │
│   generated.uru@v1.0 [seed: save:country:URU] ✓ regenerated    │
│                                                                 │
│ Database Hash: e5f6g7h8... (matches snapshot)                  │
│                                                                 │
│ [Re-verify packs]  [Export snapshot JSON]  [Open save folder]  │
└─────────────────────────────────────────────────────────────────┘
```
