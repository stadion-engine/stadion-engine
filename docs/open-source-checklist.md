# Checklist para abrir o repositório

> **Português** | [English](open-source-checklist.en.md)

Antes / ao tornar o GitHub público:

- [x] LICENSE (AGPL-3.0-or-later)
- [x] CODE_OF_CONDUCT.md
- [x] CONTRIBUTING.md (CLA, Conventional Commits, i18n)
- [x] CLA publicado (`docs/CLA.md` + resumo PT)
- [x] Bot/checagem automática de CLA nos PRs (`.github/workflows/cla.yml`)
- [x] CI (lint, typecheck, test)
- [x] README bilingue com comandos reais
- [x] ROADMAP com marcos 0–7 refletindo o código
- [x] ADRs em `docs/adr/`
- [x] Templates de issue (bug / feature / good first issue)
- [x] Org/repo GitHub: [stadion-engine/stadion-engine](https://github.com/stadion-engine/stadion-engine)
- [x] Branch protection na `main` (ruleset `main-protection`: PR obrigatório, code owners `@adrianoanschau`, CI `test`, sem force-push/delete; admin pode mergear o próprio trabalho)
- [x] Publicar issues `good first issue` (ver lista abaixo)
- [x] SemVer + Changesets + GitHub Releases (sem npm publish por enquanto; Desktop Release anexa MSI/NSIS/deb/AppImage + zips)
- [ ] (Opcional) GitHub Sponsors / Open Collective

## Good first issues (paralelas ao desenvolvimento principal)

Escopo deliberadamente longe do core de produto. Preferir docs, fixtures e testes em arquivos novos (ou diffs mínimos em validate/i18n JSON).

### Abertas

1. [#3](https://github.com/stadion-engine/stadion-engine/issues/3) — Fixture Data Pack fictícia extra
2. [#4](https://github.com/stadion-engine/stadion-engine/issues/4) — Alinhar um par docs PT/EN
3. [#5](https://github.com/stadion-engine/stadion-engine/issues/5) — Teste CLI de reprodutibilidade (futebol)
4. [#6](https://github.com/stadion-engine/stadion-engine/issues/6) — Mensagens de validação do Data Pack
5. [#7](https://github.com/stadion-engine/stadion-engine/issues/7) — Expandir guia de testes / CI local (+ Tauri deps)
6. [#14](https://github.com/stadion-engine/stadion-engine/issues/14) — Documentar campanha dia a dia no guia de testes
7. [#15](https://github.com/stadion-engine/stadion-engine/issues/15) — Documentar skin packs e `sample-amber`
8. [#16](https://github.com/stadion-engine/stadion-engine/issues/16) — Testes de `assignRoundRobinDates` / dia de descanso
9. [#42](https://github.com/stadion-engine/stadion-engine/issues/42) — i18n: locale espanhol (`es`)
10. [#43](https://github.com/stadion-engine/stadion-engine/issues/43) — i18n: locale francês (`fr`)
11. [#44](https://github.com/stadion-engine/stadion-engine/issues/44) — i18n: locale alemão (`de`)
12. [#45](https://github.com/stadion-engine/stadion-engine/issues/45) — i18n: locale italiano (`it`)
13. [#46](https://github.com/stadion-engine/stadion-engine/issues/46) — i18n: locale japonês (`ja`)
14. [#47](https://github.com/stadion-engine/stadion-engine/issues/47) — i18n: locale coreano (`ko`)
15. [#48](https://github.com/stadion-engine/stadion-engine/issues/48) — i18n: locale chinês simplificado (`zh-Hans`)
16. [#49](https://github.com/stadion-engine/stadion-engine/issues/49) — i18n: locale árabe (`ar`)

### Fechadas (recente)

- [#17](https://github.com/stadion-engine/stadion-engine/issues/17) — Teste CLI de reprodutibilidade (basquete)

**Fora de GFI por agora:** carreira/board além do manager v1 (posse do clube + XI + matchday), continentais/playoffs além do multi-torneio MVP, congelar schema de Data Pack. Shell desktop: ver [#37](https://github.com/stadion-engine/stadion-engine/issues/37) (fatia 1 da visão UX).
