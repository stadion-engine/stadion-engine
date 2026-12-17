# 05 — Launcher UX (Montagem do Mundo) e Save Snapshots

## 1. Fluxo de Nova Campanha: Do Pack Único para a Montagem do Mundo

Até a `v0.8.0`, o fluxo era: escolher **1** Data Pack → abrir o Wizard em colunas (País → Divisão → Clube).
Na `v0.9.0`, o jogador primeiro **monta o mundo** selecionando os módulos independentes de Data Pack e, em seguida, escolhe no Wizard em colunas o clube (ou seleção) que deseja comandar ou observar.

```text
[Lobby: Nova Campanha]
        │
        ▼
[Etapa 1 — Montagem do Mundo]
  • Selecionar módulos em Documentos/Stadion Engine/Data Packs/
    (ou modo Torneio Único / Universo 100% Fictício)
  • Ver árvore recursiva de escopos (sem limite de níveis):
    Atlas | Mundo | Continentes | Países | Regiões/Estados | Cidades/Locais | Custom
  • Ver completude dos links (ex.: "Brasil: 2/27 regiões carregadas", "SP: 3/5 ligas municipais")
  • Ativar/desativar "Gerar escopos ausentes (fictícios)" + Seed
  • Validar combinação em tempo real (incluindo detecção de ciclos no DAG) + avisos de licença
        │
        ▼
[Etapa 2 — Wizard em Colunas (evolução da v0.8)]
  • Colunas adaptativas à profundidade territorial do universo selecionado
    (ex.: País -> Estado -> Cidade -> Divisão -> Clube; pula níveis vazios automaticamente)
  • Divisões de cada pirâmide agrupadas de forma clara (ex.: "SP — Série A1", "SP — Série A2", "Campinas — 1ª Div")
  • Coluna final: Clubes ou Seleções
  • Botões: Modo (Manager | Observador) + Iniciar
```

---

## 2. Tela de Montagem do Mundo (Etapa 1)

### Descoberta de Packs

O desktop continua lendo automaticamente pastas de `Documentos/Stadion Engine/Data Packs/` além do pack fictício embutido (`sample-fictional`). Cada pack descoberto tem apenas seu `manifest.json` lido na listagem inicial (rápido, mesmo com dezenas de packs instalados).

### Organização Hierárquica Recursiva na UI

Os packs descobertos são renderizados em **árvore recursiva guiada por `scope.parentScope` e `links`** (suportando quantos níveis existirem no grafo, sem teto fixo):

1. **Atlas (Existência não-jogável):** checkboxes simples (ex.: "Atlas Global").
2. **Mundo (`world`):** torneios mundiais ou seleções; se o pack tiver `standalone: true`, oferece atalho **"Jogar apenas este torneio"** que desmarca os demais automaticamente.
3. **Continentes (`continental`):** exibe o continente e aninha abaixo os módulos `country` ligados ou pertencentes àquela confederação.
4. **Países (`country`):** exibe o país e aninha abaixo seus módulos `region` (estados/províncias), indicando quais estão carregados vs. ausentes.
5. **Regiões (`region`) → Locais (`local`) → Custom (`custom`):** árvore recursiva contínua — por exemplo, dentro de um estado (`BR-SP`) podem aparecer ligas municipais (`BR-SP-CAMPINAS`). Qualquer módulo de qualquer nível também pode ser jogado de forma isolada, sem precisar selecionar o nível pai.

### Feedback em Tempo Real e Bloqueios

- **Validação rápida em debounce:** sempre que o usuário marca/desmarca packs, um preview de validação de grafo verifica:
  - Packs sem `type` válido → badge vermelho (`Pack incompatível: campo "type" ausente`) e desabilitado.
  - Conflito de dois packs jogáveis para o mesmo `(type, scope.code)` → bloqueia seleção simultânea com mensagem explicando o conflito.
  - Vínculos ausentes sem `autoGenerateMissing` e sem `fallbackTeams` suficientes → aviso claro ou bloqueio antes de avançar.
- **Aviso de licença:** ao selecionar qualquer pack com `license` restritiva (`Fair use`, `Proprietary`, `Custom`), exibe o banner/diálogo discreto explicando que o conteúdo é de responsabilidade do pack de comunidade.
- **Indicador de loading:** mantém o feedback de carregamento ao resolver o grafo / rodar auto-geração no worker antes de abrir a Etapa 2 (Wizard em Colunas).

---

## 3. Save Snapshots e Reprodutibilidade

Seguindo o mesmo diretório em disco definido na `v0.8.0` (`Documentos/Stadion Engine/Saves/`), o payload de save passa a registrar a composição modular exata daquela campanha:

```typescript
export interface SavePackSnapshot {
  id: string;
  name: string;
  version: string;
  type: DataPackType;
  scopeCode: string;
  /** Hash SHA-256 calculado sobre manifest + CSVs/JSONs do pack na criação do save. */
  fileHash: string;
}

export interface SaveGeneratedScopeSnapshot {
  scopeType: Exclude<DataPackType, "atlas">;
  scopeCode: string;
  parentScopeCode?: string;
  seed: number;
  requestedSlots: number;
  detailLevel: "basic";
}

export interface CampaignWorldManifest {
  packSnapshots: SavePackSnapshot[];
  generatedScopes: SaveGeneratedScopeSnapshot[];
  linkBindings: LinkBinding[];
  worldSeed: number | string;
}
```

### Comportamento ao Carregar um Save

1. O save já contém todo o estado da simulação (clubes, atletas, competições, histórico e `linkBindings` resolvidos), então **a campanha continua jogável mesmo que um pack tenha sido apagado ou atualizado no disco**.
2. Na tela de **Carregar Campanha**, o app compara opcionalmente os `packSnapshots` salvos com os packs presentes hoje em `Data Packs/` e exibe o status informativo (`Inalterado`, `Atualizado` ou `Pack removido do disco`).
3. Nas transições de temporada futuras (`startNextFootballSeason`), o motor utiliza os `linkBindings` salvos dentro da própria campanha — não depende mais dos arquivos externos no disco para avançar temporadas.
