# Mundial de Clubes (`world_club_world_cup`)

- **Cadência:** quadrienal (`year % 4 == 1`), janela `WORLD_CLUB_WORLD_CUP` (`06-14`→`07-13`), cruzando `07-01` com rollover adiado para os clubes ativos.
- **Formato padrão (`32` clubes, `63` jogos):** 8 grupos de 4 (3 jogos cada) → top 2 (16) → oitavas, quartas, semi e final em jogo único (**sem 3º lugar**; 7 jogos para o campeão).
- **Vagas (`32`):** `EU` 12 (4 campeões + 8 ranking), `SA` 6 (4 campeões + 2 ranking), `AS` 4, `AF` 4, `NA` 4, `OC` 1 (melhor campeão no ciclo), país-sede 1.
- **Teto por país:** `2`, com exceção automática se mais de 2 clubes distintos vencerem o nível 1 continental no ciclo de 4 anos.
- **Ranking de 4 anos (`u32` em milésimos):**
  - Padrão (`SA`, `AS`, `AF`, `NA`, `OC`): vitória `3000`, empate `1000`, `+3000` por avanço de fase.
  - Alternativa `EU`: vitória `2000`, empate `1000`, entrada grupos/liga `4000`, oitavas `5000`, `+1000` por fase seguinte.
- **Preset opcional (`48` clubes, `103` jogos):** desativado por padrão (`enabled: false`), 12 grupos de 4 → top 2 + 8 melhores 3ºs → 16 avos → final.
