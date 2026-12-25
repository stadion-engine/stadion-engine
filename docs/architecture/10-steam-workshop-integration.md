# Stadion Engine — Steam Workshop Integration

## Overview

Steam Workshop is the **primary distribution channel** for community datapacks. Integration covers:

- **Publishing** from Standalone Editor
- **Subscribing/Installing** from Launcher
- **Updating** (auto + manual)
- **Metadata** for dependency resolution
- **Moderation** compliance

---

## Workshop Item Structure

### Published File Layout

```
workshop_<publishedFileId>/
├── manifest.json              // Pack manifest + workshop metadata
├── teams.csv
├── athletes.csv
├── competitions.json
├── graphics.json
├── preview.png                // 512x512, required
├── changelog.md               // Version history
└── assets/
    └── crests/
        ├── clube_norte.webp
        ├── clube_leste.webp
        └── ...
```

### Manifest Extensions for Workshop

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
  "dependencies": [
    { "id": "world.rules", "version": ">=1.0.0" }
  ],
  "exports": { ... },
  "files": { ... },

  // WORKSHOP METADATA (injected on publish)
  "workshop": {
    "publishedFileId": "1234567890",
    "ownerSteamId": "76561198123456789",
    "visibility": "public",
    "tags": ["football", "database", "brazil", "real-data", "2026"],
    "previewImage": "preview.png",
    "changelog": "v3.1.0: Updated 2026 rosters...\nv3.0.0: Initial release...",
    "createdAt": "2026-01-15T10:00:00Z",
    "updatedAt": "2026-12-11T14:30:00Z",
    "downloads": 15420,
    "subscriptions": 8920,
    "favorited": 1205
  }
}
```

---

## Dependency Metadata (Key for Resolver)

### Steam Workshop Tags Convention

| Tag Pattern                      | Meaning                           | Used By Resolver     |
| -------------------------------- | --------------------------------- | -------------------- |
| `stadion_pack`                   | Identifies as Stadion Engine pack | Yes (filter)         |
| `stadion_type:country`           | Pack type                         | Yes (filter)         |
| `stadion_type:continental`       | Pack type                         | Yes (filter)         |
| `stadion_sport:football`         | Sport                             | Yes (filter)         |
| `stadion_country:BRA`            | Country code (for country packs)  | Yes (matching)       |
| `stadion_continent:SA`           | Continent                         | Yes (matching)       |
| `stadion_dep:world.rules`        | Dependency on another pack        | **Yes (resolution)** |
| `stadion_dep:sa.continental_cup` | Dependency                        | **Yes (resolution)** |
| `stadion_slot:BRA=7`             | Slot allocation (continental)     | Info only            |
| `stadion_ver:3.1.0`              | Version (redundant with manifest) | Validation           |

### Keyvalues (Alternative to Tags)

Steam Workshop supports `keyvalues` — more structured:

```json
{
  "keyvalues": {
    "pack_id": "brasil",
    "pack_type": "country",
    "pack_sport": "football",
    "pack_version": "3.1.0",
    "pack_country": "BRA",
    "pack_continent": "SA",
    "dependencies": "[{\"id\":\"world.rules\",\"min\":\"1.0.0\"}]",
    "game_version": ">=1.5.0"
  }
}
```

**Launcher reads these** via `GetPublishedFileDetails` **before downloading** to build dependency graph.

---

## Publishing Flow (From Standalone Editor)

```
Editor: [Publish to Workshop]
        │
        ▼
┌─────────────────────────────────────────────────────────────────┐
│ 1. VALIDATE                                                     │
│    - Intra-pack validation (schema, refs)                      │
│    - Cross-pack validation (if test packs loaded)              │
│    - License check (warn if non-permissive)                    │
│    - Preview image exists (512x512 PNG)                        │
│    - Changelog updated                                          │
│                                                                 │
│ 2. PACKAGE                                                      │
│    - Optimize assets (SVGO, WebP, thumbnails)                  │
│    - Create workshop folder structure                          │
│    - Inject workshop metadata into manifest                    │
│    - Compute file hashes                                        │
│                                                                 │
│ 3. UPLOAD (Steam API)                                           │
│    - UGC_Create (new) or UGC_Update (existing)                 │
│    - Set tags, keyvalues, preview image                        │
│    - Set visibility (public/friends/private)                   │
│    - Returns publishedFileId                                    │
│                                                                 │
│ 4. POST-PUBLISH                                                 │
│    - Update local manifest with workshop metadata              │
│    - Show workshop URL to user                                 │
│    - Option: "Open in browser"                                 │
└─────────────────────────────────────────────────────────────────┘
```

### Publish Dialog

```
┌─────────────────────────────────────────────────────────────────┐
│ Publicar no Steam Workshop                                      │
├─────────────────────────────────────────────────────────────────┤
│ Pack: Brasil 2026 (v3.1.0)                       │
│                                                                 │
│ Título: [Brasil 2026          ]                  │
│ Descrição: [Markdown editor...        ]                        │
│                                                                 │
│ Visibilidade: [Público ▼]  →  Público / Somente amigos / Privado│
│                                                                 │
│ Tags:                                                            │
│ [✓] Futebol    [✓] Database    [✓] Brasil    [✓] Dados Reais   │
│ [  ] Fictício  [  ] Gerado     [  ] Histórico                  │
│                                                                 │
│ Imagem de prévia: [📁 preview.png  512x512]                     │
│                                                                 │
│ Changelog desta versão:                                         │
│ [v3.1.0 - 11/12/2026                                          │
│ - Atualizados elencos 2026                                      │
│ - Corrigido promoção/rebaixamento Série C/D                     │
│ - Adicionados escudos Série D]                                  │
│                                                                 │
│ ⚠ Licença: CC-BY-4.0 — Requer atribuição                       │
│                                                                 │
│ [Validar e Empacotar] → [Publicar]                             │
└─────────────────────────────────────────────────────────────────┘
```

---

## Subscribing/Installing Flow (In Launcher)

### Workshop Browser (In-Game)

```
┌─────────────────────────────────────────────────────────────────┐
│ Steam Workshop - Packs                                          │
├─────────────────────────────────────────────────────────────────┤
│ Filtros: [Tipo: País ▼] [Continente: SA ▼] [Ordem: Popular]│
│ Busca: [Brasil 2026                    ] [🔍]                  │
│                                                                 │
│ ┌─────────────────────────────────────────────────────────────┐ │
│ │ 🇧🇷 Brasil 2026                    [Assinar]  │ │
│ │    Por: comunidade_br  •  v3.1.0  •  15.4k assinaturas      │ │
│ │    Licença: CC-BY-4.0  •  Atualizado: 11/12/2026           │ │
│ │    Tags: Futebol, Database, Brasil, Dados Reais            │ │
│ │    "Elencos atualizados para temporada 2026..."            │ │
│ └─────────────────────────────────────────────────────────────┘ │
│                                                                 │
│ ┌─────────────────────────────────────────────────────────────┐ │
│ │ 🇦🇷 Argentina - Liga Profesional 2026               [Assinar]│ │
│ │    Por: user_arg  •  v1.2.0  •  8.2k assinaturas           │ │
│ │    Licença: Fair use  ⚠  •  Atualizado: 01/11/2026         │ │
│ └─────────────────────────────────────────────────────────────┘ │
│                                                                 │
│ [Carregar mais...]                                              │
└─────────────────────────────────────────────────────────────────┘
```

### Auto-Install on Subscribe

```typescript
async function onWorkshopItemSubscribed(publishedFileId: string): Promise<void> {
  // 1. Get details (includes keyvalues with dependencies)
  const details = await steamworks.getPublishedFileDetails(publishedFileId);

  // 2. Parse dependencies from keyvalues
  const deps = parseDependencies(details.keyvalues?.dependencies);

  // 3. For each dependency: check if subscribed, if not → prompt
  for (const dep of deps) {
    const depDetails = await findWorkshopItemByPackId(dep.id);
    if (depDetails && !(await isSubscribed(depDetails.publishedFileId))) {
      const confirm = await showDialog({
        title: "Dependência necessária",
        message: `O pack "${details.title}" requer "${dep.id}" (${dep.minVersion}+).\nAssinar automaticamente?`,
        confirmText: "Assinar e instalar",
        cancelText: "Cancelar",
      });
      if (confirm) {
        await steamworks.subscribe(depDetails.publishedFileId);
      }
    }
  }

  // 4. Download & install main pack
  await downloadAndInstallWorkshopPack(publishedFileId);

  // 5. Refresh launcher pack list
  refreshPackList();
}
```

---

## Update Handling

### Auto-Update (Steam Default)

- Steam **automatically downloads** updates when:
  - Game launches (if online)
  - Steam client runs (background)
  - User clicks "Verify Integrity" in Steam

### Launcher Update Detection

```typescript
async function checkPackUpdates(): Promise<PackUpdateInfo[]> {
  const subscribed = await getSubscribedWorkshopPacks();
  const updates: PackUpdateInfo[] = [];

  for (const pack of subscribed) {
    const details = await steamworks.getPublishedFileDetails(pack.publishedFileId);
    const workshopTime = new Date(details.timeUpdated);
    const localTime = new Date(pack.installedAt);

    if (workshopTime > localTime) {
      updates.push({
        packId: pack.manifest.id,
        currentVersion: pack.manifest.version,
        newVersion: details.keyvalues?.pack_version ?? "unknown",
        workshopUrl: `https://steamcommunity.com/sharedfiles/filedetails/?id=${pack.publishedFileId}`,
        changelog: details.keyvalues?.changelog ?? "Sem changelog",
        sizeBytes: details.fileSize,
      });
    }
  }

  return updates;
}
```

### Update UI in Launcher

```
┌─────────────────────────────────────────────────────────────────┐
│ ⚠ Atualizações Disponíveis (3)                                 │
├─────────────────────────────────────────────────────────────────┤
│ 🇧🇷 Brasil 2026    v3.1.0 → v3.2.0              │
│    Changelog: "Elencos jan/2026, correções Série D"            │
│    [Atualizar]  [Ver no Workshop]  [Ignorar esta versão]       │
│                                                                 │
│ 🌎 Copa Continental da América do Sul         v2.1.0 → v2.2.0              │
│    Changelog: "Novas regras de vaga, formato 2024+"           │
│    [Atualizar]  [Ver no Workshop]                              │
│                                                                 │
│ 🇺🇾 Uruguai (Gerado)             v1.0 → v1.1                  │
│    Changelog: "Ajuste reputação times"                        │
│    [Atualizar]                                                 │
│                                                                 │
│ [Atualizar Todos]  [Verificar Novamente]                       │
└─────────────────────────────────────────────────────────────────┘
```

---

## Version Compatibility & SemVer

### Pack Versioning Rules

| Change Type | Version Bump                                                                         | Example           |
| ----------- | ------------------------------------------------------------------------------------ | ----------------- |
| **Patch**   | Bug fixes, typo corrections, minor data tweaks                                       | `3.1.0` → `3.1.1` |
| **Minor**   | New teams/athletes, new competitions, new graphics, backward-compatible rule changes | `3.1.0` → `3.2.0` |
| **Major**   | Breaking changes: removed teams, changed IDs, format changes, removed competitions   | `3.1.0` → `4.0.0` |

### Launcher Compatibility Check

```typescript
function checkVersionCompatibility(
  required: string, // e.g., ">=3.0.0"
  available: string, // e.g., "3.2.0"
): { compatible: boolean; reason?: string } {
  // Parse semver ranges
  // If incompatible → warn user
}
```

**Dependency example**:

```json
{
  "dependencies": [
    { "id": "world.rules", "version": ">=1.0.0" },
    { "id": "sa.continental_cup", "version": "^2.0.0" } // 2.x compatible
  ]
}
```

---

## Moderation & Compliance

### Prohibited Content (Steam Rules + Stadion Policy)

| Category                            | Action                           |
| ----------------------------------- | -------------------------------- |
| Hate speech, extremist symbols      | Block publish, report to Steam   |
| Pornographic/explicit crests        | Block publish                    |
| Malware/scripts in assets           | Block (assets are data-only)     |
| Copyright infringement (DMCA)       | Takedown on notice, user warning |
| Impersonation (fake official packs) | Verify authors, badge system     |

### License Enforcement

- **No technical enforcement** — licenses are metadata
- **Community reporting** → "Report pack" button in Workshop
- **Creator responsibility** — Stadion Engine disclaims liability
- **Curated collections** — Official "Verified" packs (reviewed by team)

### Verified Pack Program

```
┌─────────────────────────────────────────────────────────────────┐
│ ✅ Pack Verificado Oficial                                      │
├─────────────────────────────────────────────────────────────────┤
│ Este pack foi revisado pela equipe do Stadion Engine:          │
│                                                                 │
│ ✓ Validação cross-pack passa sem erros                         │
│ ✓ Licença permissiva (CC-BY, CC0, MIT)                         │
│ ✓ Sem conflitos de ID conhecidos                               │
│ ✓ Changelog completo                                           │
│ ✓ Imagem de prévia adequada                                    │
│                                                                 │
│ [Ver packs verificados]  [Solicitar verificação]               │
└─────────────────────────────────────────────────────────────────┘
```

---

## Technical: Steamworks API Usage

### Required API Calls

| Operation        | Steamworks Method             |
| ---------------- | ----------------------------- |
| List subscribed  | `UGC_GetSubscribedItems`      |
| Get details      | `UGC_GetPublishedFileDetails` |
| Subscribe        | `UGC_Subscribe`               |
| Unsubscribe      | `UGC_Unsubscribe`             |
| Publish new      | `UGC_Create`                  |
| Update existing  | `UGC_Update`                  |
| Download         | `UGC_Download` (auto)         |
| Get install path | `UGC_GetItemInstallInfo`      |

### Tauri Integration (Rust Side)

```rust
// src-tauri/src/workshop.rs
use steamworks::{Client, PublishedFileId, Ugc};

pub async fn get_subscribed_packs(app_id: AppId) -> Result<Vec<PackInfo>> {
    let client = Client::init_app(app_id)?;
    let ugc = client.ugc();

    let items = ugc.get_subscribed_items()?;
    let mut packs = Vec::new();

    for item in items {
        let details = ugc.get_published_file_details(&[item])?.await?;
        // Parse keyvalues, tags, build PackInfo
    }

    Ok(packs)
}

pub async fn publish_pack(
    pack_path: &Path,
    metadata: PublishMetadata
) -> Result<PublishedFileId> {
    let client = Client::init_app(APP_ID)?;
    let ugc = client.ugc();

    let update = ugc.start_item_update(APP_ID, 0)?; // 0 = new
    update.set_title(&metadata.title)?;
    update.set_description(&metadata.description)?;
    update.set_tags(&metadata.tags)?;
    update.set_key_values(&metadata.keyvalues)?;
    update.set_preview_image(&metadata.preview_image_path)?;
    update.set_content(&pack_path)?;

    let result = ugc.submit_item_update(update, &metadata.changelog)?.await?;
    Ok(result.published_file_id)
}
```

---

## Offline / Non-Steam Support

| Scenario                              | Handling                                                |
| ------------------------------------- | ------------------------------------------------------- |
| **Steam offline**                     | Use cached pack list; show "Offline mode" banner        |
| **Non-Steam build** (itch.io, direct) | Disable Workshop tab; use local packs + GitHub releases |
| **Steam not installed**               | Graceful degradation — "Workshop unavailable"           |
| **Firewall blocks Steam**             | Same as offline; local packs work                       |

---

## Future: Workshop Collections

```
┌─────────────────────────────────────────────────────────────────┐
│ Coleções do Workshop                                            │
├─────────────────────────────────────────────────────────────────┤
│ ☑ Brasil Completo 2026 (comunidade_br)                    │
│    Inclui: Brasil, SA, Copa dos Clubes da América do Sul             │
│    [Assinar coleção]                                           │
│                                                                 │
│ ☑ Ligas Europeias Top 5 (euro_packs)                           │
│    Inclui: Inglaterra, Espanha, Itália, Alemanha, França      │
│    + Copa Continental da Europa + Copa Continental de Clubes                     │
│    [Assinar coleção]                                           │
│                                                                 │
│ ☑ Mundo Fictício Completo (stadion_official)                   │
│    Inclui: 50 países gerados + todos os continentes             │
│    [Assinar coleção]                                           │
└─────────────────────────────────────────────────────────────────┘
```

**Collection install** → subscribes to all packs in collection, resolves dependencies automatically.
