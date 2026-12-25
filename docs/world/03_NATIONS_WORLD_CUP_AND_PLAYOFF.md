# Copa do Mundo de Seleções (`48`) e Repescagem Intercontinental

- **Cadência:** quadrienal (`year % 4 == 2`), janela `WORLD_NATIONS_WORLD_CUP` (`06-11`→`07-19`), absorve janela internacional de junho e cruza `07-01`.
- **Formato (`48` seleções, `104` jogos):** 12 grupos de 4 → 2 primeiros (`24`) + 8 melhores 3ºs (`8`) = `32` → 16 avos → oitavas → quartas → semi → 3º lugar + final (8 jogos para finalistas).
- **Desempate:** confronto direto (pts, SG, GP) → SG geral → GP geral → disciplina → ranking mundial determinístico.
- **Cotas por ciclo:**
  - `cycle_2026` (`playoff_6`): diretas `EU 16, AF 9, SA 6, NA 6, AS 8, OC 1` (`46`) + play-off `AF 1, SA 1, NA 2, AS 1, OC 1` (`6` → `2` vagas).
  - `cycle_2030_plus` (`playoff_8`): diretas `EU 16, AF 9, SA 6, NA 6, AS 8, OC 1` (`46`) + play-off `EU 1, AF 2, SA 2, NA 1, AS 1, OC 1` (`8` → `2` vagas).
- **Repescagem (`WORLD_INTL_MAR` do ano do torneio):**
  - `playoff_6`: 2 cabeças direto nas finais + 2 semifinais (`4` jogos).
  - `playoff_8`: 2 chaves de 4 (`#1` na chave A, `#2` na chave B, sem repetir continente na mesma chave), 4 semifinais + 2 finais (`6` jogos).
