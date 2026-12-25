# Guia de Integração das Fases Prévias — Cursor (Arquivos Extras)

Este guia acompanha exclusivamente os arquivos extras adicionados sem alterar nenhum arquivo pré-existente do repositório.

## Mapa dos Novos Arquivos

| Arquivo Novo                                               | Papel                                                                                                                   |
| :--------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------- |
| `.cursor/rules/access-list-prelims.mdc`                    | Regra complementar de paridade, conservação, descidas e janelas prévias                                                 |
| `data/coefficients/access_list_per_rank.json`              | Linhas individuais para todas as 199 posições (`EU 1..55`, `SA 1..12`, `AS 22+22`, `AF 1..46`, `NA 3+7+21`, `OC 1..11`) |
| `data/coefficients/preliminary_flows.json`                 | Grafo DAG exato de cada rodada prévia, vencedores, derrotados e descidas entre níveis                                   |
| `data/coefficients/preliminary_window_schedule_notes.json` | Auditoria de folga e datas de meio de semana entre 2026 e 2045                                                          |
| `types/access_list_prelims_schema.ts`                      | Tipos TypeScript estritos (zero `any`, usar `import type`)                                                              |
| `rust/preliminary_brackets_ref.rs`                         | Referência Rust de validação de conservação e sorteio cabeça de chave com proteção de país                              |
| `scripts/validate_access_list_prelims.py`                  | Validador independente (conservação DAG, marcas, 199 países e zero `any`)                                               |
| `docs/coefficients/04_RANK_BY_RANK_SLOTS_AND_PRELIMS.md`   | Tabelas completas + fluxogramas ASCII dos 6 continentes                                                                 |

## Ordem Recomendada no Repositório

1. Descompacte o ZIP na raiz do projeto (nenhum arquivo existente será sobrescrito).
2. Carregue `access_list_per_rank.json` e `preliminary_flows.json` como extensão do módulo `crates/stadion-football/src/coefficients.rs`.
3. Use `verify_round_conservation` no carregamento de datapack e `build_seeded_knockout_pairs` para montar confrontos das prévias com base em `clubSportRanking`.
4. Conecte cada rodada prévia ao `calendarWindowId` correspondente sem quebrar o teste das 20 edições de `continental_calendar.rs`.
5. Rode `python3 scripts/validate_access_list_prelims.py`.

## Prompt Pronto para Colar no Cursor

```text
Leia .cursor/rules/access-list-prelims.mdc,
docs/coefficients/04_RANK_BY_RANK_SLOTS_AND_PRELIMS.md,
data/coefficients/access_list_per_rank.json,
data/coefficients/preliminary_flows.json e
data/coefficients/preliminary_window_schedule_notes.json.

Implemente o gerador de fases prévias e a leitura detalhada de vagas por colocação
SEM sobrescrever nenhum arquivo existente de calendarização ou coeficientes:
1) Mantenha nomenclatura estritamente geográfica (SA, EU, NA, AS, AF, OC) e os IDs
   reais de crates/stadion-football/src/continental_calendar.rs. Zero marcas registradas.
2) Carregue as tabelas por posição (199 países) e execute os fluxos de preliminary_flows.json
   validando conservação de clubes (entrants == winners + losers, paridade par) usando
   como referência rust/preliminary_brackets_ref.rs.
3) Sorteie as chaves prévias usando clubSportRanking com proteção de mesmo país
   (evitar confrontos domésticos quando possível).
4) Propague descidas entre níveis (EU N1->N2->N3, SA qr3 N1->N2, AS po_zone N1->N2->N3)
   sem contar o clube duas vezes no divisor do país.
5) Encaixe as prévias nas janelas já definidas em continental_calendars.json; para
   EU_QUALIFIERS, aplique QR1 em jogo único caso a janela permaneça em 07-08->08-28
   (para preservar folga >= 7 dias nos 20 anos 2026-2045).
6) Mantenha TypeScript estrito seguindo types/access_list_prelims_schema.ts (sem any, import type).
7) Valide com python3 scripts/validate_access_list_prelims.py e rode os testes Rust.
```
