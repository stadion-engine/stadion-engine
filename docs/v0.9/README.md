# Planejamento — Stadion Engine v0.9 (Reconstrução dos Data Packs)

> **Escopo principal da v0.9:** Reconstruir a arquitetura de Data Packs como **módulos independentes e componíveis**, sem limite rígido de profundidade: cada módulo pode conter sua própria pirâmide de divisões e copas e, quando combinados em um DAG (`world -> continental -> country -> region -> local / custom`), formam desde torneios amadores/municipais até o cenário mundial, apoiados por módulos `atlas` não-jogáveis.

---

## Princípios fundamentais da v0.9

1. **Os Data Packs definem o mundo:** O motor do jogo (`kernel`, `football`, `basketball`, `desktop`) contém **zero nomes, escudos, ligas, entidades esportivas ou dados reais**. Tudo o que existe no mundo da campanha vem dos packs carregados pelo usuário ou de geração procedural **100% fictícia**.
2. **Módulos independentes e multi-divisão:** Todo módulo jogável (`world`, `continental`, `country`, `region`, `local`, `custom`) é autônomo, pode conter **múltiplas divisões próprias** (com acesso e rebaixamento isolados por `pyramidId`) e funciona isoladamente (ex.: jogar apenas uma copa mundial, apenas um estadual com Séries A1/A2, ou apenas uma liga amadora municipal).
3. **Referências em grafo acíclico (topo → base, profundidade livre):** Níveis acima podem referenciar níveis abaixo (`world -> continental -> country -> region -> local / custom`, sem limite de níveis). Módulos inferiores **nunca dependem** de níveis acima — apenas declaram `exports` neutros (rankings, campeões) que módulos superiores podem ou não consumir. Um módulo municipal/amador pode alimentar ligas regionais acima ou existir de forma totalmente fechada.
4. **Quebra limpa (sem retrocompatibilidade):** Nenhum pack foi distribuído externamente ainda. O campo `type` no `manifest.json` passa a ser **obrigatório** e packs sem `type` são rejeitados na validação.
5. **Auto-geração fictícia opcional:** Quando um nível superior referencia um escopo inferior ausente, o jogador escolhe entre usar `fallbackTeams` do próprio pack ou ativar a geração procedural 100% fictícia (determinística por seed).

---

## Visão da Pirâmide Modular

```mermaid
flowchart TD
  ATLAS["atlas (Existência não-jogável: países, regiões, cidades, bandeiras)"]
  WORLD["world (Ligas/Copas mundiais e torneios de seleções)"]
  CONT["continental (Copas continentais de clubes)"]
  COUNTRY["country (Pirâmide nacional: divisões + copas)"]
  REGION["region (Pirâmide estadual/regional: A1/A2/A3 + copas)"]
  LOCAL["local / custom (Ligas e copas municipais, distritais ou amadoras)"]

  ATLAS -. "fornece existência/territórios para" .-> WORLD
  ATLAS -. "fornece existência/territórios para" .-> CONT
  ATLAS -. "fornece existência/territórios para" .-> COUNTRY
  WORLD -- "links: consome vagas de" --> CONT
  WORLD -- "links: consome vagas diretas de" --> COUNTRY
  CONT -- "links: consome vagas de" --> COUNTRY
  COUNTRY -- "links: consome vagas de" --> REGION
  REGION -- "links opcionais: consome vagas de" --> LOCAL
```

_(Setas sólidas = vínculos opcionais de cima para baixo via `links`, sem limite de profundidade; qualquer módulo também pode existir sem receber nem enviar vínculos, e escopos ausentes caem para `fallbackTeams` ou auto-geração fictícia.)_

---

## Índice de Documentos

| #   | Documento                                                            | Conteúdo                                                                                                                                 |
| --- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 01  | [01-visao-e-decisoes.md](./01-visao-e-decisoes.md)                   | Visão, regras de ouro, os 5 tipos de módulo, cenários de uso e fronteira v0.9 vs. v0.10+                                                 |
| 02  | [02-manifest-e-schema.md](./02-manifest-e-schema.md)                 | Especificação completa do `manifest.json`, `links`, `exports`, identidade canônica de clubes, licenças e validação intra-pack            |
| 03  | [03-pack-resolver-e-vinculos.md](./03-pack-resolver-e-vinculos.md)   | Arquitetura do `@stadion-engine/pack-resolver`, pipeline multi-passe, deduplicação, precedência e qualificação dinâmica entre temporadas |
| 04  | [04-auto-geracao-e-calendario.md](./04-auto-geracao-e-calendario.md) | Motor de auto-geração procedural 100% fictícia e escalonamento multi-camada sem conflito de datas                                        |
| 05  | [05-launcher-ux-e-saves.md](./05-launcher-ux-e-saves.md)             | UX de montagem do mundo (seleção modular de packs), integração com o Wizard em colunas e Save Snapshots reprodutíveis                    |
| 06  | [06-plano-de-implementacao.md](./06-plano-de-implementacao.md)       | Plano de execução em fases/PRs incrementais, arquivos impactados, migração dos packs atuais e critérios de pronto                        |

---

## Ordem de Execução Sugerida

1. **Fase 1:** Novo schema, manifest obrigatório com `type` e validação intra-pack (`@stadion-engine/kernel` + `@stadion-engine/data`).
2. **Fase 2:** Novo pacote `@stadion-engine/pack-resolver` (resolução `atlas` + `world/continental/country/region` + vínculos + validação cross-pack).
3. **Fase 3:** Calendário multi-camada e qualificação dinâmica entre temporadas (`@stadion-engine/football`).
4. **Fase 4:** Auto-geração procedural 100% fictícia de escopos ausentes (`@stadion-engine/football` / `@stadion-engine/data`).
5. **Fase 5:** Tela de Montagem do Mundo e integração com o `CampaignSetupWizard` (`apps/desktop` + `@stadion-engine/i18n`).
6. **Fase 6:** Save Snapshots com hash SHA-256 e seeds (`@stadion-engine/persist` + `apps/desktop`).
7. **Fase 7:** Migração dos templates/fixtures do repositório e dos packs locais (`brasil-2026`, `copa-do-mundo-2026`), mais bateria final de validação.
