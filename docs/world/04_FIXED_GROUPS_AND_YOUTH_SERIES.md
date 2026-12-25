# Grupos Fixos, Janela Unificada Set/Out, Sub-17 e Séries Globais

- **Preservação de grupos fixos (`fixed_groups_schema_example.json`):** quando `groupAssignmentMode == "fixed"` e `strictFixedGroups == true`, o loader deve preservar `groupId`, `slotOrder` e `teamIds` na ordem exata do datapack, retornando erro explícito se houver duplicata, falta de equipe ou divergência de tamanho (sem fallback silencioso de sorteio aleatório).
- **Janela unificada de Set/Out:** `WORLD_INTL_SEP_OCT_MERGED` (`09-21`→`10-06`, 16 dias, até 4 partidas) já está prevista em `world_calendar.json` via `optionalAlternativeModes.enabledMergedSepOct`.
- **Mundial Sub-17 anual (`world_u17_nations_cup`):** 48 seleções (104 jogos, nov): `EU 11, AF 10, AS 9, NA 8, SA 7, OC 3`.
- **Série Global de Amistosos (`world_friendly_series`):** bienal em anos pares dentro de `WORLD_INTL_MAR` (sem dias extras).
- **Supercopa Intercontinental de Seleções (`world_nations_supercup`):** quadrienal opcional em jogo único (`EU` × `SA`) em `WORLD_INTL_MAR`.
