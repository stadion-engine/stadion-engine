# Camada 2 — Virada Nacional Distribuída, Fallback e Algoritmo `[u64; 6]`

Esta camada garante dois objetivos simultâneos:

1. **Performance:** impedir picos de dezenas de países executando rollover no mesmo dia (`stutter`).
2. **Realismo de agenda:** agendar as ligas de cada país evitando as datas mundiais (Camada 0) e continentais (Camada 1) + pausas climáticas locais.

## 1. Resolução de Configuração de um País (Árvore de Decisão)

```text
Para cada countryCode carregado do datapack:
  1. Existe em data/national_overrides.json?
     ├── SIM -> usar config exata (rolloverDate, seasonWindow, blackoutWindows, rules).
     └── NÃO -> mapear para um perfil em data/national_fallback_ranges.json
                pela dupla (continent, subRegion/climateGroup).
                -> rodar assign_fallback_rollover(countryCode, validDays, &mut dayLoads, 5).
                -> derivar seasonStart = rolloverDate + offset(min..max) via hash.
                -> derivar seasonEnd dentro de seasonEndRange.
```

## 2. Algoritmo Determinístico de Staggering (Fallback)

1. **Coletar datas proibidas globais:** `{"01-01", "07-01"}` ∪ `{6 viradas continentais}` ∪ `{dias núcleo WORLD_INTL_*}`.
2. **Expandir o intervalo:** gerar todos os `day_index` de `[rolloverRange.start, rolloverRange.end]`, removendo as datas proibidas.
3. **Seed determinística:** calcular `start_idx = fnv1a_32(countryCode) % valid_days.len()`. (Mesmo hash implementado em `rust/calendar_bitset.rs` e `scripts/validate_calendar_stack.py` — gera exatamente o mesmo resultado em Rust, Python ou TS).
4. **Sondagem linear com suavização local:** procurar a primeira data com `day_loads[d] < 5` e escolher a de **menor carga** dentro de uma janela curta (`+0..+3` dias candidatos) para espalhar de forma homogênea.
5. **Garantia de pré/entressafra:** sempre validar `preSeasonGap >= 14d` e `offSeasonGap >= 14d` no ano circular de 365 dias.

### Resultado Validado (Simulação de 199 Países: 60 fixos + 139 fallback)

- **Teto configurado (`maxCountriesPerRolloverDay`):** `5`
- **Overrides obrigatórios:** **60 países em 60 datas distintas** (máximo `1` override/dia)
- **Pico total simulado (199 países):** **`4` países no mesmo dia** (abaixo do teto de `5`)
- **Dias distintos com rollover ao longo do ano:** **`~110` dias** (média `< 2` países/dia útil)
- **Colisões entre Camada 0 e Camada 1 (2026–2030):** **`0` erros**

> **Atenção para rollovers em dezembro (ex.: `BRA = 12-26`):** o rollover ocorre no final do ano `Y-1` e prepara a temporada do ano civil `Y`, mantendo `18d` de descanso após `12-08` e `17d` de pré-temporada antes de `01-12` — sem tocar em `01-01`.

## 3. Montagem da Máscara de Agendamento em `[u64; 6]`

Cada ano utiliza `struct YearMask([u64; 6])` (384 bits; bit `0` = `01-01`, bit `364` = `12-31` em ano comum, bit `365` = `12-31` em bissexto):

```text
world_mask          = international_windows_with_buffers | quadrennial_active_mask | intercontinental_mask
continent_mask[C]      = union(reservedMatchWindows of continent C)
national_block[N]   = world_mask | continent_mask[N.continent] | blackout_masks[N]
club_busy[club]     = national_block[club.country] | existing_fixtures_with_rest_buffer
```

### Estratégia de Encaixe de Rodadas (Zero Deadlock)

1. Gerar pareamentos `round_robin` com **Tabela de Berger em cache** por `N` clubes.
2. Primeiro passo: alocar rodadas nos `preferredMatchDays` (ex.: sáb/dom) onde `national_block[N]` está livre.
3. Segundo passo (se faltar data): abrir **meio de semana livre** (ter/qua/qui fora de `continent_mask[C]`).
4. Terceiro passo (exceção para ligas muito cheias): se `allowDomesticOnContinentalMidweekForNonParticipants` for `true`, agendar clubes _não inscritos_ em torneios continentais em meio de semana continental (e adiar apenas jogos dos clubes inscritos).
5. Quarto passo (copas nacionais / estaduais): encaixar nos buracos restantes respeitando `min_rest_days` (padrão `2` dias de intervalo = máscara expandida em `±2` bits).

## 4. Como Executar o Validador

```bash
python3 scripts/validate_calendar_stack.py
```

Código de saída `0` = zero erros de sobreposição ou estouro de cap. Qualquer alteração manual em `data/*.json` deve passar por esse comando antes do commit.

## 5. Fim da Liga e Final da Copa Nacional em Relação à Final Continental

O fim natural de uma competição nacional é o último dia da sua `seasonWindow`. A final continental do continente do país só mexe no calendário nacional quando está **perto** desse fim natural: até **45 dias** de distância (`FINAL_NEAR_DAYS`). São consideradas as finais da edição anterior, da atual e da seguinte, e vale a mais próxima.

| Situação                                   | Liga nacional                                                                  | Final da copa nacional                         |
| :----------------------------------------- | :----------------------------------------------------------------------------- | :--------------------------------------------- |
| Final continental **perto** do fim natural | Última rodada no dia preferido da liga, na semana anterior à final continental | Domingo da semana seguinte à final continental |
| Final continental **longe** do fim natural | Mantém o calendário próprio                                                    | Mantém a data própria                          |

Exemplos (temporada 2026): a primeira divisão do Brasil termina em `11-22` (final continental em `11-28`); as ligas europeias de ano cruzado terminam em `05-22` de 2027 (final em `05-29`); Suécia, Noruega, Canadá, Coreia do Sul e Nova Zelândia terminam no fim do próprio ano, porque a final do seu continente é em maio.

Regras complementares:

- **Liga com várias fases** (apertura/clausura, playoffs): a janela de encaixe das fases termina 7 dias antes da final continental, quando ela está perto.
- **Final de nível inferior no mesmo fim de semana:** se houver jogo continental a até 2 dias da última rodada, a rodada é jogada uma semana antes (na África a final do 2º nível ocupa o sábado anterior à final principal).
- **Domingo da copa em data mundial:** se o domingo seguinte à final continental cair numa data internacional ou no seu buffer (caso de Europa, África, Ásia e América do Norte, com a janela de junho), a final da copa é jogada **antes** da final continental: no último dia livre entre terça e quinta ou no fim de semana, com pelo menos 3 dias antes da final continental, fora de dias de jogos continentais e com 2 dias de descanso em relação aos outros jogos dos finalistas.
- **Copa definida antes da virada:** a edição definida em dezembro usa o calendário do próprio ano. As rodadas seguintes ao sorteio de abertura ficam nos meses dessa edição, e a final segue a final continental desse mesmo ano, mesmo enquanto o ano da temporada ainda não mudou.
