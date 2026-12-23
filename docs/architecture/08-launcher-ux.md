# Stadion Engine — Launcher UX & Pack Management

## Launcher Responsibilities

The **Launcher** is the "New Game" screen — the gateway between pack selection and simulation start.

```
┌─────────────────────────────────────────────────────────────────────┐
│                    LAUNCHER / NEW GAME                              │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │  PACK SELECTION                                              │   │
│  │  ┌─────────────────────────────────────────────────────────┐ │   │
│  │  │ WORLD (sempre carregado)                                │ │   │
│  │  │ ☑ World Rules  [v1.0.0]  Procedural  Built-in      │ │   │
│  │  └─────────────────────────────────────────────────────────┘ │   │
│  │                                                               │   │
│  │  ┌─────────────────────────────────────────────────────────┐ │   │
│  │  │ CONTINENTES                                             │ │   │
│  │  │ ☑ América do Sul  [v2.1.0]  ⚠ 6/10 países                    │ │   │
│  │  │    ├─ ☑ Brasil         [v3.1.0]  ✓ Real  CC-BY-4.0     │ │   │
│  │  │    ├─ ☑ Argentina      [v1.2.0]  ✓ Real  CC-BY-4.0     │ │   │
│  │  │    ├─ ☐ Uruguai        (ausente)  [Gerar automático]   │ │   │
│  │  │    ├─ ☐ Paraguai       (ausente)  [Gerar automático]   │ │   │
│  │  │    ├─ ☐ Chile          (ausente)  [Gerar automático]   │ │   │
│  │  │    └─ ... 4 mais                                        │ │   │
│  │  │                                                         │ │   │
│  │  │ ☐ Europa      [v1.5.0]  ⚠ 0/12 países                    │ │   │
│  │  │    └─ (nenhum país europeu selecionado)                 │ │   │
│  │  │                                                         │ │   │
│  │  │ [Gerar todos ausentes]  [Selecionar packs reais]        │ │   │
│  │  └─────────────────────────────────────────────────────────┘ │   │
│  │                                                               │   │
│  │  ┌─────────────────────────────────────────────────────────┐ │   │
│  │  │ OPÇÕES DE GERAÇÃO                                       │ │   │
│  │  │ ☑ Gerar países ausentes automaticamente                 │ │   │
│  │  │    Nível: [Básico (rápido) ▼]  →  Básico / Completo    │ │   │
│  │  │    Seed:  [aleatório ▼]  →  digitável para compartilhar │ │   │
│  │  │                                                         │ │   │
│  │  │ ☑ Validar combinação antes de iniciar                  │ │   │
│  │  └─────────────────────────────────────────────────────────┘ │   │
│  │                                                               │   │
│  │  ┌─────────────────────────────────────────────────────────┐ │   │
│  │  │ AÇÕES                                                   │ │   │
│  │  │ [🚀 Iniciar Jogo]                    [Configuração Manual]│   │
│  │  └─────────────────────────────────────────────────────────┘ │   │
│  └─────────────────────────────────────────────────────────────┘   │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

---

## Pack Discovery & Listing

### Sources

| Source               | Location                                   | Priority              |
| -------------------- | ------------------------------------------ | --------------------- |
| **Built-in**         | Game install folder `/packs/`              | Always first          |
| **Steam Workshop**   | Steamapps/workshop/content/<appid>/        | Subscribed only       |
| **Local User Packs** | `Documentos/Stadion Engine/Packs/`         | User-created + manual |
| **GitHub/Manual**    | Any folder user adds via "Add Pack Folder" | On demand             |

### Pack List Item Component

```typescript
interface PackListItem {
  // Identity
  id: string;
  name: string;
  type: "world" | "country" | "continental";
  version: string;
  author: string;
  license: string;

  // Type-specific
  countryCode?: string; // For country packs
  continentCode?: string; // For country/continental

  // Status
  source: "builtin" | "workshop" | "local" | "generated";
  workshopId?: string; // If from Workshop
  installedAt: Date;
  updatedAt: Date;

  // Validation (computed)
  validationStatus: "valid" | "warnings" | "errors";
  validationIssues: ValidationIssue[];

  // Dependencies
  dependencies: Dependency[];
  dependents: string[]; // Pack IDs that reference this

  // UI
  isSelected: boolean;
  canSelect: boolean; // False if conflicts (e.g., duplicate countryCode)
  conflictReason?: string;
}
```

### Visual Status Indicators

| Icon               | Meaning                    |
| ------------------ | -------------------------- |
| ✅ Green check     | Valid, no issues           |
| ⚠️ Yellow triangle | Warnings (click to expand) |
| ❌ Red X           | Errors (cannot start game) |
| 🔵 Blue info       | Generated / auto-generated |
| 🔒 Lock            | Built-in / read-only       |
| ☁️ Cloud           | Steam Workshop             |
| 📁 Folder          | Local user pack            |

---

## Continental Completeness Indicator

```
☑ América do Sul  [v2.1.0]  ⚠ 6/10 países
   │
   ├─ Countries referenced by this continental pack:
   │
   ├─ ☑ Brasil         [v3.1.0]  ✓ Real  CC-BY-4.0  7/7 slots filled
   ├─ ☑ Argentina      [v1.2.0]  ✓ Real  CC-BY-4.0  6/6 slots filled
   ├─ ☐ Uruguai        (ausente)  [Gerar automático]  2 slots → fallback
   ├─ ☐ Paraguai       (ausente)  [Gerar automático]  2 slots → fallback
   ├─ ☐ Chile          (ausente)  [Gerar automático]  2 slots → fallback
   ├─ ☐ Bolívia        (ausente)  [Gerar automático]  2 slots → fallback
   ├─ ☐ Equador        (ausente)  [Gerar automático]  2 slots → fallback
   ├─ ☐ Peru           (ausente)  [Gerar automático]  2 slots → fallback
   ├─ ☐ Venezuela      (ausente)  [Gerar automático]  2 slots → fallback
   └─ ☐ Colômbia       (ausente)  [Gerar automático]  2 slots → fallback
```

**Slot fill calculation**:

- For each loaded country: `min(countryPack.topTierTeams.length, teamSlots[country])`
- For missing countries: `0` (will use fallbacks if auto-generate off)

---

## License Warnings

```
┌─────────────────────────────────────────────────────────────────┐
│ ⚠ Aviso de Licença                                              │
├─────────────────────────────────────────────────────────────────┤
│ O pack "Brasil Real" (com.brasil) contém:                       │
│                                                                 │
│   • Licença: Fair use (nomes/logos reais)                       │
│   • Autor: user123                                              │
│                                                                 │
│ Packs com licença "Fair use" ou "Proprietary" podem conter     │
│ nomes, escudos ou dados de propriedade intelectual de terceiros.│
│ O Stadion Engine não se responsabiliza pelo uso desses conteúdos.│
│                                                                 │
│ [Entendi, continuar]    [Remover pack]    [Ver detalhes]       │
└─────────────────────────────────────────────────────────────────┘
```

**Trigger**: Shown when user selects a pack with license ≠ `Procedural`, `CC0`, `CC-BY`, `CC-BY-SA`, `MIT`.

---

## Auto-Generate Options Panel

```
┌─────────────────────────────────────────────────────────────────┐
│ Opções de Geração Automática                                    │
├─────────────────────────────────────────────────────────────────┤
│ ☑ Gerar países ausentes automaticamente                         │
│                                                                 │
│    Países a gerar: 8 (Uruguai, Paraguai, Chile, Bolívia,       │
│                      Equador, Peru, Venezuela, Colômbia)       │
│                                                                 │
│    Nível de detalhe:                                            │
│    (●) Básico (rápido, < 2s por país)                          │
│        └─ 2 divisões + copa, elencos básicos, sem histórico    │
│    ( ) Completo (realista, 10-30s por país)                    │
│        └─ Pirâmide completa, simula 5-10 temporadas, histórico │
│                                                                 │
│    Seed: [a1b2c3d4e5  ▼]  (clique para copiar/compartilhar)    │
│    ( ) Aleatório novo a cada jogo                               │
│                                                                 │
│    Estimativa: ~16s (Básico) / ~3min (Completo)                │
│                                                                 │
│    [Aplicar]                                                    │
└─────────────────────────────────────────────────────────────────┘
```

---

## Validation Feedback (Real-Time)

### As User Checks/Unchecks Packs

```typescript
// Debounced validation on selection change
function onPackSelectionChange(selectedPackIds: string[]) {
  clearTimeout(validationDebounce);
  validationDebounce = setTimeout(async () => {
    const packs = packRegistry.getPacks(selectedPackIds);
    const result = await validatePackSet(packs);

    updateValidationUI(result);
    updateStartButtonState(result.errors.length === 0);
  }, 300);
}
```

### Validation UI States

| State                 | Start Button     | Message                                                    |
| --------------------- | ---------------- | ---------------------------------------------------------- |
| **No packs selected** | Disabled         | "Selecione pelo menos um continente ou país"               |
| **Errors present**    | Disabled         | "Corrija os erros abaixo para iniciar"                     |
| **Warnings only**     | Enabled (yellow) | "Há avisos — jogo funcionará mas pode ter times genéricos" |
| **Valid**             | Enabled (green)  | "Pronto para jogar"                                        |

### Error/Warning Display

```
┌─────────────────────────────────────────────────────────────────┐
│ ✗ Erros (1)                                                     │
│   • Dois packs para o mesmo país: "brasil" (com.brasil) e       │
│     "brasil" (manual.brasil) — selecione apenas um             │
│                                                                 │
│ ⚠ Avisos (3)                                                    │
│   • América do Sul: 8 países referenciados mas só 2 carregados       │
│     → 6 países usarão times genéricos (fallback)               │
│     → [Ativar geração automática] para criar países fictícios  │
│   • Pack "argentina" v1.2.0: licença "Fair use"                │
│   • Vagas da copa continental (7) > times na Série A do Brasil (6) │
│                                                                 │
│ ℹ Informações (1)                                               │
│   • Considere adicionar packs da Europa para a copa continental    │
│                                                                 │
│ [Ver detalhes completos]                                        │
└─────────────────────────────────────────────────────────────────┘
```

---

## "Configuração Manual" Button

```
┌─────────────────────────────────────────────────────────────────┐
│ [Configuração Manual]                                           │
├─────────────────────────────────────────────────────────────────┤
│ Abre o Mini-Editor embutido (ver doc 06) para criar um país    │
│ do zero: nome, times, cores, escudos, estrutura, atletas.       │
│                                                                 │
│ O pack criado é salvo em Documentos/Stadion Engine/Packs/      │
│ e aparece automaticamente na lista "Meus Packs" acima.         │
└─────────────────────────────────────────────────────────────────┘
```

---

## Pack Management Actions

### Context Menu (Right-Click Pack)

```
┌─────────────────────────────────────┐
│ 🇧🇷 Brasil [v3.1.0]  CC-BY-4.0      │
├─────────────────────────────────────┤
│ [✓] Selecionar / Desselecionar      │
│ [📁] Abrir pasta do pack            │
│ [🔧] Editar no Editor Avançado      │
│ [🔄] Verificar atualizações         │
│ [📋] Copiar ID do pack              │
│ [🗑️] Remover (apenas locais)        │
│ [📄] Ver manifesto completo         │
└─────────────────────────────────────┘
```

### Workshop Packs (Additional)

```
│ [🌐] Abrir página no Steam Workshop │
│ [⭐] Avaliar / Comentar             │
│ [🔔] Ativar notificações de update  │
```

---

## Add Pack Folder Dialog

```
┌─────────────────────────────────────────────────────────────────┐
│ Adicionar Pasta de Packs                                        │
├─────────────────────────────────────────────────────────────────┤
│ Selecione uma pasta contendo packs (subpastas com manifest.json)│
│                                                                 │
│ [📁 Selecionar Pasta...]                                        │
│                                                                 │
│ Pastas atuais monitoradas:                                      │
│ • Documentos/Stadion Engine/Packs/                              │
│ • /custom/path/added/by/user                                    │
│                                                                 │
│ [Adicionar outra]  [Remover selecionada]                        │
└─────────────────────────────────────────────────────────────────┘
```

---

## Save/Load Game Integration

### New Game → Save Creation

```
User clicks [Iniciar Jogo]
        │
        ▼
┌─────────────────────────────────────────────────────────────────┐
│ 1. Run Pack Resolver (with current selection)                  │
│ 2. If auto-generate ON → generate missing countries            │
│ 3. Run Cross-Pack Validation                                   │
│ 4. If errors → abort, show errors                              │
│ 5. If warnings → confirm "Continuar mesmo com avisos?"         │
│ 6. Create SaveGame with:                                       │
│    - snapshot: { packManifests[], generatedCountries[], seed } │
│    - initial database from ResolvedDatabase                    │
│    - game settings (difficulty, etc.)                          │
│ 7. Launch simulation                                           │
└─────────────────────────────────────────────────────────────────┘
```

### Continue Save → Pack Verification

```
User clicks [Continuar] on existing save
        │
        ▼
┌─────────────────────────────────────────────────────────────────┐
│ 1. Read save snapshot: packManifests[]                         │
│ 2. For each pack in snapshot:                                  │
│    - Try load from current pack sources                        │
│    - Compare version + file hash                               │
│ 3. If all match → load save directly                           │
│ 4. If mismatches:                                              │
│    ┌─────────────────────────────────────────────────────────┐ │
│    │ Packs mudaram desde a criação do save:                 │ │
│    │ • brasil: v3.1.0 → v3.2.0 (atualizado no Workshop)     │ │
│    │ • sa: v2.1.0 → v2.1.0 (igual)                    │ │
│    │                                                         │ │
│    │ [Carregar com packs ORIGINAIS (snapshot)]              │ │
│    │ [Carregar com packs ATUALIZADOS]                       │ │
│    │ [Cancelar]                                             │ │
│    └─────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

---

## Keyboard Navigation

| Key                 | Action                                        |
| ------------------- | --------------------------------------------- |
| `Tab` / `Shift+Tab` | Navigate pack list, checkboxes, buttons       |
| `Space`             | Toggle pack selection                         |
| `Enter`             | Open pack context menu / press focused button |
| `Ctrl+A`            | Select all visible packs                      |
| `Ctrl+Shift+A`      | Deselect all                                  |
| `F`                 | Focus filter/search                           |
| `G`                 | Toggle auto-generate                          |
| `M`                 | Open Manual Configuration                     |
| `Esc`               | Close dialogs / cancel                        |

---

## Accessibility

- All interactive elements: `role`, `aria-label`, `tabindex`
- Pack list: `aria-describedby` for validation status
- Color-blind safe: status icons + text, not color-only
- Screen reader: announces validation changes ("3 avisos detectados")
- High contrast mode: respects system preference
- Focus visible: clear outline on all focusable elements
