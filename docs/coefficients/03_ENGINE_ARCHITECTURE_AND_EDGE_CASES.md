# Arquitetura do Motor de Coeficientes e Casos de Borda

## 1. Um Único Pipeline para os 6 Continentes

Evite criar `match continent { Eu => ..., Sa => ... }` espalhado pelo código. Em vez disso, o módulo `crates/stadion-football/src/coefficients.rs` carrega `data/coefficients/coefficient_rules.json` e executa 3 funções puras sobre qualquer continente:

1. **`record_match_points(event)`:** soma `matchPointsMilli` ao acumulador anual do país e do clube (respeitando `countryWeightMilli`, `scoreKnockoutPlayoffMatches` e `penaltiesAwardPoints: false`).
2. **`finalize_season_bonuses(competition_edition)`:**
   - Se a competição usa `leaguePhasePositionBonusMilli`, consulta a tabela de 36 slots (ou interpola com `lookup_league_phase_bonus` caso `field_size != 36`).
   - Se usa `stageBonusMilli`, soma bônus de fase alcançada.
   - Se usa `highestStagePointsMilli` (modelo `AF`), substitui pelo maior valor alcançado pelo clube naquela competição (não acumula fases anteriores).
   - Grava `clubOnlyGuaranteedFloorMilli` e `clubOnlyQualifyingEliminationMilli` **apenas** no acumulador individual do clube.
3. **`rollover_continent_access_list(continent_id, target_season)`:** roda exclusivamente na data `continentalRolloverDate` do continente:
   - Fecha `season_coeff_milli = compute_country_season_coeff_milli(raw, divisor_n, use_divisor)`;
   - Lê janela `[target_season - 1 - lag ..]` com `weighted_window_total_milli`;
   - Ordena países com `cmp_country_ranking` (por continente ou por zona em `AS` / sub-região em `NA`);
   - Aplica `access_list_bands.json`, vagas de desempenho sazonal (se `count > 0`), detentores de título e cascata doméstica;
   - Atualiza `clubSportRanking` com piso do país (`apply_country_floor`) para sortear os potes da nova edição.

## 2. Persistência e Economia de Memória

- Guarde apenas inteiros `u32` (4 bytes por valor) em vetores/ring buffers compactos:
  - País: `199 países × 10 temporadas × 8 bytes ≈ 16 KB` em memória.
  - Clubes continentais: apenas clubes que participaram nos últimos 10 anos (~1.500–2.500 clubes) precisam de histórico de `clubSportRanking`; os demais recebem automaticamente o piso do país (`countryFloorPercent`) sem ocupar slot.
- **Zero floats no save:** evita divergência de ordenação entre Linux, Windows e macOS.

## 3. Bootstrap do Ano 0 (`initial_seed_coefficients.json`)

Num save novo, o motor preenche as últimas `windowYears` temporadas com `totalMilli / windowYears` (divisão inteira exata, ajustando o resto na temporada mais recente) a partir de `initial_seed_coefficients.json`. Assim, na temporada 1 a lista de acesso já nasce escalonada — sem todos os 199 países empatados em `0,000` — e à medida que temporadas reais são simuladas, os valores de bootstrap saem naturalmente do ring buffer.

## 4. Casos de Borda Tratados

| Caso de Borda                                               | Comportamento Obrigatório                                                                                                                                   |
| :---------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| País com menos ligas/clubes do que as vagas disponíveis     | Preenche até o máximo existente e redistribui as vagas sobressalentes na fase prévia                                                                        |
| Clube vence copa nacional _e_ já está no nível 1 pela liga  | Vaga da copa desce para o próximo clube elegível na tabela da primeira divisão                                                                              |
| Clube desistente ou país excluído sem substituto            | Clube continua contando no divisor `N` (quando `withdrawnClubCountsInDivisor: true`); se o país inteiro estiver inativo, os demais sobem na lista de acesso |
| Empate de clubes no limite de classificação da fase de liga | Desempate: saldo, gols pró, confronto direto ou critério do regulamento da liga antes de ler `leaguePhasePositionBonusMilli`                                |
| Repescagem do mata-mata (9º–24º) na `EU`                    | Pontua para o país; **não** pontua para o clube (`scoreKnockoutPlayoffMatches: false`)                                                                      |
| Edição definida antes da virada do ano (`SA` em dez)        | Mantém referência explícita ao `edition_season_year` da competição, alinhado com a regra já documentada em `02_CONTINENTAL_CALENDARS.md`                    |
| Chaveamento / janelas                                       | Nenhuma vaga extra altera as datas de `competition_windows`; todas as rodadas continuam dentro das janelas validadas por 20 edições                         |
