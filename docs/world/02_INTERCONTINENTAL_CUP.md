# Copa Intercontinental de Clubes (`world_intercontinental_club_cup`)

- **Cadência:** anual, **6 campeões vigentes** de nível 1 (`eu_continental_cup`, `sa_continental_cup`, `na_continental_cup`, `as_continental_cup`, `af_continental_cup`, `oc_continental_cup`), 5 partidas únicas com prorrogação/pênaltis.
- **Alternância par/ímpar:**
  - **Ano par:** Fase 1 = `AS` × `OC` (mando `AS`); Fase 2A = `AF` × vencedor Fase 1 (mando `AF`).
  - **Ano ímpar:** Fase 1 = `AF` × `OC` (mando `AF`); Fase 2A = `AS` × vencedor Fase 1 (mando `AS`).
- **Demais fases (sede neutra):** Fase 2B = `SA` × `NA` (Dérbi das Américas) → Fase 3 = vencedor 2A × vencedor 2B → Fase 4 (Final) = `EU` × vencedor 3.
- **Modos de calendário:** `compact_december` (padrão dentro de `WORLD_INTERCONTINENTAL_FINAL_SLOT`, `12-10`→`12-19`, sem tocar em ago/set) ou `split_aug_sep_dec` (Fases 1 e 2A em ago/set apenas para participantes).
