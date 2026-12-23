# Roadmap

> **Português** | [English](ROADMAP.en.md)

Estimativas assumem desenvolvimento solo em tempo parcial e servem como referência, não como promessa.

**Estratégia:** construir o futebol primeiro, com a fronteira `kernel` / `sports/*` desenhada desde o início. Só extrair abstrações de verdade quando o segundo esporte entrar (Marco 6).

## Marco 0: Fundação (semana 1)

- [x] Monorepo (pnpm workspaces): `kernel`, `sports/football`, `data`, `cli`
- [x] TypeScript estrito, ESLint, Prettier, Vitest
- [x] CI no GitHub Actions (lint, typecheck, testes)
- [x] `LICENSE` (AGPL-3.0), `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`
- [x] Reservar nomes: organização no GitHub, escopo `@stadion-engine` no npm, domínio
- [x] PRNG com seed (`mulberry32` ou PCG) no kernel + testes de reprodutibilidade
- [x] Tipos agnósticos no kernel: `Participant`, `Athlete`, `Fixture`, `Competition`
- [x] Interface `SportPack` e `MatchEngine` (ver `ARCHITECTURE.md`)

## Marco 1: Match Engine de futebol, Nível 1 (semanas 2 a 3)

- [x] Força ofensiva/defensiva derivada de atributos e escalação
- [x] Gols esperados com ajuste de mandante, amostragem tipo Poisson
- [x] Eventos distribuídos nos 90 min (chances, chutes, gols, cartões)
- [x] Script de **calibração em lote** (10 mil partidas): média de gols, % mandante, distribuição de placares
- [x] `docs/football-match-model.md` com as fórmulas

**Critério de pronto:** média de ~2,6 a 2,8 gols/jogo, mandante vencendo ~42 a 46%, empates ~24 a 28%, sem violar determinismo.

## Marco 2: Universo e temporada (semanas 4 a 6)

- [x] Gerador procedural de nomes, atletas (curva de idade, CA/PA, posições) e clubes
- [x] Calendário round-robin e tabela com critérios de desempate (no kernel)
- [x] Evolução e declínio de atletas, fadiga e lesões simples
- [x] CLI: `pnpm sim --sport football --seed 42` imprime a tabela final

**Critério de pronto:** rodar 20 temporadas em segundos sem inflação de atributos nem clubes "imortais".

> **Abrir o repositório ao público** quando README, issues e "good first issues" estiverem prontos (ver `docs/open-source-checklist.md`).

## Marco 3: Persistência e UI mínima

- [x] Save em SQLite via camada de repositórios
- [x] Interface simples (Tauri + React): tabela, escalação, tática, resultados
- [x] Execução do núcleo em Worker Thread sem travar a UI

## Marco 4: Clubes de IA, mercado e finanças

- [x] Contratos, orçamento, janelas de transferência
- [x] IA de decisão de clubes (compra, venda, renovação)

## Marco 5: Data Packs v1

- [x] Schema versionado (JSON/CSV) e validador com mensagens claras
- [x] Importação/exportação e documentação para criadores
- [ ] Congelar o schema só após estabilidade dos Marcos 2 e 3

## Marco 6: Segundo esporte (prova da abstração)

- [x] Escolher uma modalidade bem diferente do futebol (sugestão: basquete, por posse de bola e placares altos)
- [x] Implementar `sports/basketball` usando apenas a interface `SportPack`
- [x] Registrar em ADR tudo o que precisou mudar no kernel
- [x] Refatorar o kernel com base no que o segundo esporte revelou
- [x] Documentar o guia "Como criar um sport pack"

## Marco 7: Fidelidade tática do futebol (opcional)

- [x] Nível 2: modificadores táticos (pressão, linha, largura, mentalidade)
- [x] Nível 3: ticks discretos com posições 2D e visualizador

## Modo manager v1 (pós-M7)

- [x] Lobby Observador | Manager; `managedClubId` na campanha/save
- [x] XI titular editável do clube gerenciado (sidecar persistido)
- [x] Loop de matchday: preparar → jogar o dia do seu jogo → pausar
- [ ] Depois: carreira/board, UI de contratos, treino

## Multi-torneio e multi-temporada

- [x] N ligas round-robin (divisões com `tier`) + copa knockout no mesmo calendário
- [x] Scheduler sem conflito de clube/dia; avanço de fases da copa
- [x] `startNextFootballSeason` com promoção/rebaixamento
- [x] Desktop: seletor de competição + CTA “Nova temporada”
- [ ] Depois: pênaltis ricos, congelamento final de schema

## v0.9 — Data Packs Modulares e Montagem do Mundo

- [x] Schema v2 modular (`type` obrigatório em 7 camadas, `scope`, `links`, `exports`, `territories.json`, `pyramidId`, `canonicalId`)
- [x] Novo pacote `@stadion-engine/pack-resolver` (Kahn DAG, merge topológico, fallbacks e resolução de vínculos)
- [x] Calendário multi-camada com descanso preferencial e isolamento de acesso/rebaixamento por `pyramidId`
- [x] Auto-geração procedural 100% fictícia determinística por seed para escopos ausentes (`generateScopePack`)
- [x] Montagem do Mundo (`WorldBuilderStep`) e Wizard com colunas adaptativas de profundidade livre estilo Mac Finder
- [x] Snapshots SHA-256 nos saves (`CampaignWorldManifest`) e verificação informativa no lobby
- [x] Mundo Padrão geográfico (`@stadion-engine/default-world`): todos os países + pirâmide `country`/`region`/`local`, clubes = topônimos, CC BY-SA 4.0

## v0.10 — Motor Rust in-process

- [x] Crates `stadion-core` / `stadion-football` com IDs densos, rayon por nação e saves postcard+zstd
- [x] Desktop cutover: campanha só em Rust; Worker TS só resolve packs
- [x] Lobby multi-país jogável + hydrate leve da SeasonView
- [x] Calendário com regras reais (liga sábado / copa quarta, descanso, teto semanal)
- [x] Avanço automático de fases de mata-mata (copa nacional e afins)

## v0.11 — Geração do mundo em Rust

- [x] Materializar o default-world, resolver packs e gerar escopos direto em `stadion-football`, nos mesmos IDs densos da simulação
- [x] Overrides de crest do pack no hydrate Rust da SeasonView
- [x] Fases de liga multi-etapa no Rust
- [x] Criar campanha sem Worker TypeScript, sem `slimPackForRust` e sem JSON de atletas na ponte
- [x] O desktop manda seed, nações jogáveis e packs do usuário; o Rust monta o universo uma vez

## v0.12 — Vistas por consulta

- [x] Trocar a SeasonView inteira por comandos de recorte: classificação de uma competição, elenco de um clube, jogos de um dia
- [x] Depois de cada avanço, a UI pede só a fatia da tela aberta

## v0.13 — Simulação na CLI

- [x] Simular um jogo e uma temporada inteira pela CLI, no mesmo motor Rust do desktop, com seed fixa, para validar resultados
- [x] Relato legível para devlog: o jogo, os placares da temporada e a tabela final

## v0.14 — Calendário, copas e telas de jogo

- [x] Calendário brasileiro com âncoras de data: Supercopa, copa nacional, divisões e forma da rodada
- [x] Sorteios de copa no calendário, cerimônia acompanhável e potes em cascata
- [x] Central de jogos, avanço de dia, regras da competição, logos e bandeiras
- [x] Saves no schema 12; campanhas anteriores precisam ser recomeçadas

## v0.15 — Ajustes visuais da UI

- [ ] Aplicar a paleta e a marca novas (Dark-Pitch, branco-creme, verde-limão) nas telas do desktop
- [ ] Alinhar splash, lobby e as telas de jogo à mesma linguagem visual

## v0.16 — Tick da partida em Rust

- [ ] Nível 3 ao lado do motor de partida Rust, para o campo refletir o jogo já simulado
- [ ] `PitchView` consome os frames pelo IPC; o desenho do campo continua em React

## Sustentabilidade

- [ ] Após o Marco 2/3: GitHub Sponsors / Open Collective com transparência de gastos
- [x] Roadmap e decisões públicas (ADRs em `docs/adr/`)
