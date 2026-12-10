# Arquitetura

> **Português** | [English](ARCHITECTURE.en.md)

## Camadas

```text
Apresentação (Tauri/Electron + React)          <- Marco 3
        | IPC / mensagens assíncronas
Sport packs (football, depois outros)
        | implementam a interface SportPack
Kernel (agnóstico, headless, TypeScript)
        | Repositórios
Persistência (SQLite) + Data Packs (JSON/CSV)
```

Regras de dependência:

- `sports/*` depende de `kernel`; **o kernel nunca importa um sport pack**.
- Nenhum pacote do núcleo importa UI nem acessa disco diretamente. Persistência entra por interfaces de repositório.

## O que vive onde

| Kernel (agnóstico)                           | Sport pack (específico)                  |
| :------------------------------------------- | :--------------------------------------- |
| RNG com seed                                 | Atributos dos atletas                    |
| Calendário, competições, desempates          | Posições e escalação                     |
| Entidades: participante, atleta, partida     | Táticas                                  |
| Evolução, declínio, lesões (parametrizáveis) | Modelo de partida (`MatchEngine`)        |
| Contratos, finanças, mercado                 | Calibração e estatísticas do esporte     |
| Geração procedural (estrutura)               | Distribuições do esporte (nomes, perfis) |
| Persistência e Data Packs                    | Schema extra do esporte nos Data Packs   |

Vocabulário do kernel: _participante_, _atleta_, _partida_, _pontuação_, _rodada_. Termos como "gol", "escalação" e "tempo regulamentar" só existem dentro do sport pack.

UI desktop: identidade e tokens em [`design-system.md`](design-system.md) (ADR [`0006`](adr/0006-design-system.md)).

## Convenções do núcleo

- Funções puras: `(estado, entrada, rng) => novoEstado`.
- Todo aleatório vem de um `Rng` injetado, nunca de `Math.random()`.
- Estado serializável em JSON (sem classes com comportamento escondido).
- Versão do motor e do sport pack registrada no save para reprodutibilidade.

## Interfaces centrais (rascunho)

```ts
export interface SportPack<TSheet = unknown, TResult extends MatchOutcome = MatchOutcome> {
  readonly id: string; // "football"
  readonly version: string;
  readonly matchEngine: MatchEngine<TSheet, TResult>;
  readonly competitionRules: CompetitionRules; // pontos por vitória, desempates, etc.
  readonly athleteModel: AthleteModel; // atributos, evolução, posições
  generators: SportGenerators; // geração procedural do esporte
}

export interface MatchEngine<TSheet, TResult extends MatchOutcome> {
  readonly id: string;
  readonly version: string;
  simulate(input: MatchInput<TSheet>, rng: Rng): TResult;
}

// O kernel só precisa saber o suficiente para compor tabelas e calendários.
export interface MatchOutcome {
  scores: Record<ParticipantId, number>;
  winner?: ParticipantId | "draw";
}
```

Novos níveis de fidelidade (Nível 2, 3) são novas implementações de `MatchEngine`. Novos esportes são novos `SportPack`.

> Interfaces validadas no Marco 6 com `sports/basketball`. Guia: [`sport-packs.md`](sport-packs.md). ADR: [`adr/0005-segundo-esporte.md`](adr/0005-segundo-esporte.md).

## Modelo do futebol, Nível 1 (rascunho)

1. Para cada time, calcular `atk` e `def` como médias ponderadas dos atributos dos titulares por setor.
2. Gols esperados:

```text
λ_casa = G_base * exp(k * (atk_casa - def_fora)) * H
λ_fora = G_base * exp(k * (atk_fora - def_casa)) / H
```

- `G_base` ≈ 1,3 gols por time (calibrável)
- `k` controla a sensibilidade à diferença de força
- `H` ≈ 1,10 a 1,15 (vantagem de mandante)

3. Amostrar gols por Poisson usando o `Rng`.
4. Distribuir gols e demais eventos (chutes, cartões) nos minutos com pesos realistas.
5. Calibrar `G_base`, `k` e `H` com o script de lote até bater as métricas do Marco 1.

Detalhamento em [`football-match-model.md`](football-match-model.md).

## Modelo de dados mínimo

| Entidade            | Campos principais                                                                                               |
| :------------------ | :-------------------------------------------------------------------------------------------------------------- |
| Athlete             | id, nome, nascimento, posições, atributos (sport pack), CA, PA, contrato, forma, fadiga, consistency?, bigGame? |
| Participant (clube) | id, nome, reputação, elenco, estratégia padrão, finanças                                                        |
| Competition         | id, formato (`roundRobin` \| `knockout`), participantes, desempates, `tier`?, cupos de promo/rebaixamento?      |
| Fixture             | id, competição, rodada, participantes, resultado, `scheduledOn`?                                                |

No futebol, o universo guarda `competitions[]`; a campanha mantém `fixtures` planos (com `competitionId`) e `standingsByCompetitionId`. O calendário diário é global: ligas em slots de fim de semana, copas em midweek, sem dois jogos do mesmo clube no mesmo dia. Fim de temporada → `startNextFootballSeason` aplica promoção/rebaixamento e regenera o calendário.

Atributos ocultos no atleta: `consistency` e `bigGame` (0–100, opcionais; default 50). No futebol, consistência amortece a deriva de forma; temperamentão de jogos grandes escala a readiness conforme a “ocasião” da partida (reputação + posição na tabela).

## Data Packs (esboço)

- Diretório ou `.zip` com `manifest.json` (nome, versão do schema, esporte, licença, autor) e arquivos como `athletes.csv`, `teams.csv`, `competitions.json`.
- O campo `sport` do manifesto seleciona o sport pack responsável por interpretar os atributos.
- Validador no pacote `data` com erros legíveis.
- Schema v1 documentado em [`data-packs.md`](data-packs.md). Ainda pode evoluir.
