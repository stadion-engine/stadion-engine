# 04 — Auto-Geração Fictícia e Calendário Multi-Camada

## 1. Auto-Geração Procedural (Sempre 100% Fictícia)

Quando um módulo superior (`world`, `continental`, `country`, `region`...) referencia via `links` um escopo inferior que o usuário não carregou, o jogador pode habilitar **"Gerar escopos ausentes (fictícios)"** na tela de Montagem do Mundo.

### Garantias Inegociáveis

1. **Zero IP real:** Toda entidade gerada usa apenas o banco léxico procedural do `@stadion-engine/football` (`names.ts`, sílabas/topônimos sintéticos) e o gerador gráfico do `@stadion-engine/graphics` (cores, escudos SVG e uniformes). Nunca usa listas de nomes de clubes, ligas ou jogadores reais.
2. **Determinismo completo por Seed:**
   ```typescript
   // Mesma seed de save + mesmo escopo = exatamente o mesmo módulo fictício
   scopeSeed = hash(`${saveSeed}:scope:${scopeType}:${scopeCode}`);
   ```
   Isso permite que o snapshot do save guarde apenas `{ scopeType, scopeCode, seed, requestedSlots }` e garanta reprodutibilidade.

### API na v0.9 (`basic`)

```typescript
export interface GenerateScopePackOptions {
  scopeType: Exclude<DataPackType, "atlas">;
  scopeCode: string; // ex.: "BR-SP-CAMPINAS", "BR-MG", "URU", "SA"
  parentScopeCode?: string; // ex.: "BR-SP" ou "BRA"
  seed: number;
  requestedSlots: number; // quantidade máxima de vagas pedidas por links acima
  detailLevel: "basic"; // na v0.9 implementamos "basic" (< 2s por escopo)
}
```

#### O que o modo `basic` gera:

- **Se `scopeType === "local"` ou `"custom"`:**
  - 1 a 2 divisões locais/amadoras (`max(8, requestedSlots + 6)` clubes fictícios) com acesso e rebaixamento internos por `pyramidId`, além de copa local opcional.
  - 18–22 atletas por clube + gráficos procedurais via `@stadion-engine/graphics` + `exports`.
- **Se `scopeType === "region"`:**
  - 1 a 2 divisões estaduais/regionais (`max(10, requestedSlots + 6)` clubes fictícios com acesso/rebaixamento próprio entre A1 ↔ A2) + copa regional opcional.
  - 18–22 atletas por clube calibrados por reputação (`calibrateFromReputation`) + gráficos + `exports`.
- **Se `scopeType === "country"`:**
  - 2 divisões nacionais (Tier 1 e Tier 2 com promoção/rebaixamento isolado por `pyramidId`) + 1 Copa Nacional knockout.
  - Reputação calibrada por `requestedSlots` (escopos que recebem mais vagas em competições continentais geram elencos mais competitivos).
  - 18–22 atletas por clube + gráficos procedurais + `exports`.
- **Execução:** Roda no Web Worker (`seasonWorker` / worker dedicado de setup) antes de criar a campanha, exibindo progresso por escopo na UI sem travar a interface. _(O modo `full`, com simulação prévia de 5–10 temporadas históricas, fica planejado para a `v0.10+`.)_

---

## 2. Calendário Multi-Camada de Profundidade Livre

Quando um mesmo clube participa de vários níveis simultaneamente (por exemplo: liga municipal no módulo `local`, Estadual A1 no módulo `region`, Série C + Copa Nacional no `country` e Copa Continental no `continental`), o `packages/sports/football/src/schedule.ts` precisa garantir **zero conflito de duas partidas no mesmo dia para o mesmo clube** e respeitar a janela natural de cada competição.

### Janelas e Prioridade de Alocação no Scheduler

O `buildSeasonSchedule` ordena as competições respeitando a **profundidade topológica no DAG** (com divisões da mesma pirâmide rodando em paralelo dentro da mesma janela) e as datas configuradas em `calendar.startMonth` / `endMonth`:

| Ordem de alocação | Camada / Papel                                                                         | Janela típica no ano                                                                | Dias preferenciais                                        |
| ----------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 1                 | `world` (Torneio fechado / janelas globais)                                            | Datas do `calendar` do torneio (ex.: jun–jul)                                       | Qualquer dia livre na janela                              |
| 2                 | Módulos folha (`local` / `custom`) e `region` (todas as divisões A1/A2/A3 em paralelo) | Janela configurada (ex.: jan–abr para estaduais, ou ano todo se liga local fechada) | Fins de semana + quartas quando necessário                |
| 3                 | `country` — Copas nacionais                                                            | Ao longo do ano (entre/após estaduais)                                              | Meios de semana (quartas)                                 |
| 4                 | `continental` — Copas continentais                                                     | Ao longo do ano (fases de grupos + mata-mata)                                       | Meios de semana (terças/quintas)                          |
| 5                 | `country` — Ligas nacionais (Séries A–D em paralelo)                                   | Principal bloco da temporada (ex.: abr–dez)                                         | Fins de semana + rodadas extras em meios de semana livres |

### Mecanismo de Desconflito Existente + Extensão para v0.9

- O `schedule.ts` já possui `occupiedDatesByClub` e `findFreeMatchDate` para evitar que um clube jogue duas vezes no mesmo dia (usado hoje entre a primeira divisão e a Copa Nacional do Brasil).
- Na **v0.9**, estendemos esse mecanismo para:
  1. **Respeitar um intervalo mínimo configurável de descanso** entre jogos do mesmo clube (ex.: evitar jogos em dias consecutivos sempre que houver dia livre na janela — mínimo de 2 dias de intervalo como preferência padrão, mantendo fallback seguro em calendários superlotados).
  2. **Suporte limpo ao modo Torneio Único (`world` com `standalone: true`)**: quando só há competições de torneio curto (como Copa do Mundo), o `seasonStart` e o `seasonEnd` da campanha ajustam-se estritamente ao intervalo `startMonth..endMonth` das competições carregadas (sem criar meses vazios antes ou depois do torneio).
  3. **Fases dependentes entre camadas:** se uma copa nacional (camada `country`) começa apenas após o término de uma etapa regional (ou com `initialResolution: "exports"`), os jogos iniciais já usam o calendário sem colisão com os estaduais.
