# Relatório de Otimização de Performance: Stadion Engine

Este relatório consolida técnicas de otimização, arquitetura de memória, algoritmos e estratégias de engenharia voltadas para acelerar a simulação em larga escala no **Stadion Engine** (199 países, milhares de clubes e centenas de milhares de atletas).

---

## 1. Diagnóstico e Orçamento de Performance

Em simuladores de gestão global, a intuição frequentemente aponta para o motor de partidas como o maior gargalo, quando na prática os vilões costumam ser sistemas paralelos ($O(N^2)$), alocações desnecessárias ou a comunicação com a interface.

### Orçamento por "Dia Simulado"

Antes de refatorar, instrumente um **relatório de tempo por fase** executando 1 temporada completa com _seed_ determinística fixa, separando o tempo em 4 baldes:

1. **Resolução de partidas** (estatístico e 2D);
2. **IA de gestão** (mercado de transferências, contratos e escalações);
3. **Infraestrutura de dados** (calendário, tabelas de classificação e estatísticas);
4. **Fronteira e I/O** (serialização, IPC com a UI e salvamento em disco).

### Ferramentas Recomendadas

- **Núcleo Rust:** `criterion` (microbenchmarks), `tracing` (spans leves por fase) e `cargo flamegraph` / `perf`.
- **Núcleo TypeScript / Node:** profiler nativo (`--cpu-prof`) e `clinic.js`.

> **Meta de referência sugerida:** manter o avanço de um dia comum (com os 199 países carregados) abaixo de **50 ms**, atacando prioritariamente qualquer balde que represente mais de **30%** do tempo total.

---

## 2. Arquitetura de Memória e Layout de Dados

### A. Separação _Hot/Cold_ (_Hot/Cold Splitting_)

No loop diário de fadiga, lesões e evolução, carregar objetos completos desperdiça linhas de cache da CPU (64 bytes) com strings, históricos e caminhos de imagem. Divida as entidades em estruturas indexadas pelo mesmo ID numérico (`u32`):

- **`PlayerHot` (simulação diária e partidas):** `club_id: u32`, `position: u8`, `attack: u8`, `defense: u8`, `stamina: u8`, `form: i8`, `morale: u8`, `age_days: u16`, `injury_days: u16` (~12–24 bytes compactados).
- **`PlayerCold` (UI, coletivas, contratos e histórico):** nome, cidade natal, histórico de clubes, retrato, cláusulas e estatísticas acumuladas de carreira.

### B. SoA (_Structure of Arrays_)

No estágio mais avançado de otimização, manter vetores separados (`stamina: Vec<u8>`, `injury_days: Vec<u16>`, `overall: Vec<u8>`) garante varredura linear contígua na memória e favorece a auto-vetorização (SIMD) pelo compilador.

- _Ordem de grandeza:_ um atributo `u8` para **200.000 atletas** ocupa apenas **~200 KB**, cabendo facilmente no cache L2/L3 de CPUs modernas.

### C. Zero Alocação no _Hot Loop_

- Pré-aloque buffers temporários (jogos do dia, candidatos de mercado) e reutilize-os com `.clear()`, preservando a capacidade já reservada na memória.
- Alternativamente, utilize **alocadores em arena** por rodada ou temporada (ex.: `bumpalo` em Rust), liberando todo o lixo temporário de uma só vez.

---

## 3. Redução de Complexidade Algorítmica (Fora de Campo)

### A. Mercado de Transferências: _Buckets_ e _Staggering_

Uma varredura ingênua de 6.000 clubes inspecionando 200.000 atletas por dia gera $\approx 1{,}2 \times 10^9$ comparações por ciclo.

- **_Buckets_ indexados:** mantenha listas pré-filtradas apenas de atletas **disponíveis/listados**, segmentadas por `(posição, faixa_de_nível, região/país)`.
- **Avaliação escalonada (_staggering_):** distribua a atuação dos clubes ao longo da semana por hash determinístico (ex.: `club_id % 7 == day_of_week`), garantindo que cada clube analise o mercado 1× ou 2× por semana.
- **_Churn_ abstrato em ligas de fundo:** para divisões distantes em nível de detalhe leve (_background_), substitua negociações diárias por trocas estatísticas na abertura e fechamento de janela.

### B. Cache de Escalação com _Dirty Flag_

Evite recalcular o time titular de todos os clubes antes de cada rodada. Mantenha a escalação salva e recalcule apenas quando o sinalizador `squad_dirty` for ativado por:

- Lesão ou suspensão;
- Compra, venda ou empréstimo;
- Queda de energia/stamina abaixo de um limiar;
- Mudança tática.

### C. Calendário com _Bitsets_ de 384 bits (`[u64; 6]`)

Represente a agenda anual de cada clube com 6 inteiros de 64 bits (1 bit por dia do ano).

- Verificar conflitos de jogo (ex.: ligas nacionais vs. 20–22 datas continentais e _winter breaks_) ou descanso mínimo de 2–3 dias torna-se uma operação bit a bit (`&` / `|`), executada em poucos nanossegundos e sem alocação de objetos de data.

### D. Tabelas de Berger em Cache

Para formatos `league_round_robin`, pré-calcule o template de confrontos para cada quantidade de clubes $N \in \{8, 10, 12, 14, 16, 18, 20, 22, 24\dots\}$ uma única vez. A cada nova temporada, apenas embaralhe o array de IDs dos clubes.

### E. Classificação Incremental $O(1)$

Atualize `StandingRow` (pontos, jogos, vitórias, gols pró/contra) imediatamente após cada partida e reordene apenas o pequeno _slice_ daquela liga (10–24 clubes) ao fechar a rodada — nunca reprocessando o histórico completo de jogos.

---

## 4. Otimizações do Motor de Partidas

### A. Resolução em 2 Estágios (_Lazy Detail_)

1. **Estágio 1:** calcule o placar bruto (gols, posse agregada, cartões).
2. **Estágio 2:** sorteie autores dos gols, assistências, minutos e notas individuais **somente depois**, ponderando pelos pesos do elenco. Omita logs textuais e lances detalhados para jogos fora do foco imediato do jogador.

### B. Tabela de Consulta (LUT / CDF) para Poisson

Em simulações estatísticas baseadas em xG/força relativa, chamadas repetidas a $e^{-\lambda}$ encarecem o loop.

- Discretize $\lambda$ (ex.: passos de `0.05` até `5.0`) em uma tabela estática pré-computada com a probabilidade acumulada (CDF) para $0\dots8+$ gols.
- Sortear o placar passa a exigir apenas 1 número aleatório e uma busca curta em tabela.

### C. Motor 2D com Tick Adaptativo / Orientado a Eventos

Em vez de simular 5.400 ticks fixos por jogo (1 tick/segundo):

- **Frequência variável:** passo curto (~0,1–0,25s) em zonas de pressão ou dentro da área; passo largo (~1–2s) em posse recuada ou bola parada.
- **Cadeia de eventos:** simule diretamente _passe → recepção → duelo → chute_, interpolando visualmente o movimento dos atletas apenas quando o usuário estiver assistindo à partida.

### D. PRNG Determinístico _Stateless_ (Sem Lock)

Geradores aleatórios globais geram contenção em multithread e quebram o determinismo quando threads finalizam em ordens diferentes.

- Utilize algoritmos leves como **`PCG32`** ou **`xoshiro256++`**.
- Inicialize a semente por hash de `(world_seed, season, competition_id, match_id)`, garantindo resultados idênticos em qualquer núcleo da CPU.

---

## 5. Compilação, Fronteira com a UI e _Saves_

### A. Perfis de Compilação (Rust)

Executar simulações em modo _debug/dev_ pode ser de **5× a 30× mais lento** que em _release_.

- **Desenvolvimento:** mantenha compilação rápida do seu código e otimize apenas dependências matemáticas com `[profile.dev.package."*"] opt-level = 3`.
- **Release / Benchmark:** use `opt-level = 3`, `lto = "thin"` e `codegen-units = 1`. Evite `target-cpu=native` em builds distribuídas na Steam para manter compatibilidade com CPUs mais antigas.

### B. Desacoplamento UI ↔ Motor (Tauri / Electron + React)

- **_Batching_ de dias:** execute avanços de semana, mês ou múltiplas temporadas inteiramente dentro do núcleo, enviando eventos de progresso limitados (_throttled_ a ~10–15 Hz) para não acordar a interface a cada dia.
- **IPC binário e _revision counters_:** prefira buffers binários em vez de JSONs extensos e use contadores numéricos de revisão (`dirty_rev`) por entidade/liga para evitar consultas redundantes.
- **Virtualização de listas:** em tabelas com milhares de atletas ou estatísticas, renderize apenas as linhas visíveis no _viewport_.

### C. Modo _Headless_ via CLI

Mantenha um binário ou flag que execute o motor sem janela gráfica. Isso acelera benchmarks de regressão, testes de balanceamento e simulações longas usadas nos vídeos do **Stadion TV**.

### D. _Delta Saves_ e _Data Pruning_

- Salve apenas as alterações em relação ao datapack estático base (_delta save_).
- Aplique **compactação histórica (_data pruning_)**: mantenha eventos detalhados apenas das últimas 1–3 temporadas e reduza temporadas mais antigas a campeão, artilheiro, acessos/rebaixamentos e tabela final.

---

## 6. Offload para GPU (CUDA) Vale a Pena?

Mesmo com GPU dedicada disponível localmente, a **CPU multicore geralmente supera a GPU** no loop principal de um simulador de futebol.

- **Por quê:** desvios condicionais (`if/else`), regras de campeonato, transferências e lesões causam forte _warp divergence_, e o custo de cópia CPU ↔ GPU anula o ganho. Além disso, depender de GPU dedicada prejudica jogadores em notebooks com vídeo integrado.
- **Onde a GPU compensa:** renderização do campo 2D, processamento visual de assets e, opcionalmente, simulações isoladas de **Monte Carlo** para balanceamento estatístico.

---

## 7. Matriz de Priorização

| Técnica                                                           | Área de Atuação                               |      Impacto Típico       |   Esforço   |
| :---------------------------------------------------------------- | :-------------------------------------------- | :-----------------------: | :---------: |
| **Profiling + `release` / `opt-level = 3`**                       | Diagnóstico e CPU                             | Alto (5×–30× sobre _dev_) |    Baixo    |
| **Buckets + _staggering_ no mercado + _dirty flags_**             | Elimina $O(N^2)$ diário                       |        Muito alto         |    Médio    |
| **LUT/CDF de Poisson + resolução em 2 estágios**                  | Partidas rápidas                              |           Alto            |    Baixo    |
| **PRNG _stateless_ (`PCG32` / `xoshiro256++`) + Berger em cache** | Paralelismo e calendário                      |        Médio-alto         |    Baixo    |
| **Bitsets `[u64; 6]` no calendário**                              | Conflitos/datas internacionais e continentais |        Médio-alto         |    Médio    |
| **Classificação incremental + batching IPC + virtualização**      | Fluidez percebida na UI                       |           Alto            | Baixo-médio |
| **Hot/Cold split e SoA**                                          | Cache de CPU e RAM                            |   Alto em escala global   | Médio-alto  |
| **Arenas / zero-allocation no _hot loop_**                        | Latência e picos de memória                   |           Médio           |    Médio    |
| **_Data pruning_ + delta save**                                   | Saves longos (20+ anos)                       |     Alto em disco/RAM     | Baixo-médio |
| **Offload para GPU/CUDA (motor principal)**                       | Lógica de gestão                              |     Baixo ou negativo     |    Alto     |
