# Stadion Engine — Core Principles & Constraints

## Vision Statement

**Stadion Engine** is a sports management simulation engine. It provides the simulation logic, match engine, and data infrastructure. **It ships with zero real-world data.**

All real-world content (real team names, player names, logos, leagues, etc.) comes exclusively from **community-created datapacks** that users choose to load (via Steam Workshop, GitHub, manual installation).

---

## Golden Rules (Non-Negotiable)

| Rule | Description |
|------|-------------|
| **Core = Fictional Only** | The game codebase contains only procedural/generated content: fake names, procedural crests/kits, generated athletes. Zero real-world IP. |
| **Real Data = Community Packs** | Real team names, player names, logos, etc. exist ONLY in user-installed datapacks created by the community. |
| **Single Version** | For now: one manifest format, one datapack schema. No versioning/migration complexity. |
| **Country Packs Standalone** | A country pack contains a complete pyramid (leagues, cups, promotion/relegation, teams, athletes). It works without any other packs. |
| **Continental Packs Resilient** | Continental packs reference countries via `teamSlots` but work even if those countries aren't loaded (fallback teams). |
| **Auto-Generation Optional** | Procedural country generation is a UI option the user can enable/disable. Always produces fictional content. |
| **License Field Mandatory** | Every datapack manifest declares its license (`Procedural`, `CC-BY-4.0`, `Fair use`, etc.). Launcher shows warnings for non-permissive licenses. |

---

## Legal/Trademark Strategy

```
┌─────────────────────────────────────────────────────────────────┐
│                    STADION ENGINE REPO                          │
│  • Simulation engine (match engine, calendar, finance, etc.)   │
│  • Procedural generators (names, crests, kits, athletes)       │
│  • Datapack schema + validation + loader                       │
│  • Demo packs: 100% fictional (e.g., "Atlantida FC")           │
│  • ZERO real-world names/logos/data                            │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                    COMMUNITY ECOSYSTEM                          │
│  • Steam Workshop: user-created packs with real data           │
│  • GitHub repositories: open-source real-data packs            │
│  • Manual installation: users drop folders in Packs/           │
│  • License compliance = pack creator's responsibility          │
└─────────────────────────────────────────────────────────────────┘
```

**Launcher behavior for non-permissive licenses:**
- Shows warning: *"This pack may contain real-world names/logos. Use at your own risk."*
- Does not block installation — user choice
- Workshop moderation = Valve + community reporting

---

## Data Flow Summary

```
User starts game
       │
       ▼
┌────────────────────────────────────────────┐
│ LAUNCHER / NEW GAME SCREEN                  │
│ • Lists installed packs (Workshop + local)  │
│ • Shows "Manual Configuration" option       │
│ • Shows "Auto-generate missing countries"   │
└────────────────────────────────────────────┘
       │
       ▼
┌────────────────────────────────────────────┐
│ PACK RESOLVER (2-pass)                      │
│ Pass 1: World + Country packs (independent) │
│ Pass 2: Continental packs (conditional)     │
└────────────────────────────────────────────┘
       │
       ▼
┌────────────────────────────────────────────┐
│ CROSS-PACK VALIDATION                       │
│ • Warnings for missing country refs         │
│ • Slot vs team count checks                 │
│ • Rule precedence (Comp > Country > World)  │
└────────────────────────────────────────────┘
       │
       ▼
┌────────────────────────────────────────────┐
│ MERGED DATABASE → SIMULATION ENGINE         │
│ • Save snapshot: pack IDs, versions, hashes │
│ • Seed stored for generated countries       │
└────────────────────────────────────────────┘
```

---

## Sports Scope (Current)

- **Football (Soccer)** — Primary, fully implemented
- **Basketball** — Schema exists, engine partial
- **Architecture supports** multi-sport via `DataPackSportId` ("football" | "basketball" | string)

---

## Tech Stack Context

- **Core simulation**: TypeScript packages (`packages/kernel`, `packages/sports/football`, `packages/sports/basketball`)
- **Datapack schema/validation**: `packages/data` (browser-safe, no Node fs)
- **Desktop app**: Tauri (Rust + TypeScript/React) — `apps/desktop`
- **Graphics generation**: `packages/graphics` (SVG crests, procedural kits, colors)
- **Persistence**: `packages/persist` (SQLite for saves)
- **Editor (future)**: Standalone Electron app for modders

---

## Key Package References

| Package | Responsibility |
|---------|----------------|
| `packages/data/src/schema.ts` | Datapack types (Manifest, Team, Athlete, Competition, Graphics) |
| `packages/data/src/validate.ts` | Intra-pack validation (single pack) |
| `packages/data/src/load-contents.ts` | Loading datapack from files/Map |
| `packages/sports/football/src/generate.ts` | Procedural generation (competitions, teams, athletes) |
| `packages/sports/football/src/calibrate.ts` | Reputation → CA/PA calibration |
| `packages/sports/football/src/names.ts` | Fictional name generation by nationality |
| `packages/graphics/src/generate.ts` | Procedural crests, kits, colors |
| `apps/desktop/src/pack/loadPackFolder.ts` | Tauri-native pack loading |
| `apps/desktop/src/userData/listDataPacks.ts` | Listing installed packs |

---

## Version Decision

**Single version for now.** No `schemaVersion` field in manifest (or fixed at 1). No V1/V2 compatibility. No migration code. Evolution happens via careful schema additions only when needed, with clear communication to pack creators.

When versioning becomes necessary later:
- Add `schemaVersion` to manifest
- Write migration utilities
- Maintain backward compatibility in loader