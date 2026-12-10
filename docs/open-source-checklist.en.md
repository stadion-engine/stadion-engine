# Checklist for opening the repository

> [Português](open-source-checklist.md) | **English**

Before / when making the GitHub repo public:

- [x] LICENSE (AGPL-3.0-or-later)
- [x] CODE_OF_CONDUCT.md
- [x] CONTRIBUTING.md (CLA, Conventional Commits, i18n)
- [x] CLA published (`docs/CLA.md` + PT summary)
- [x] Automatic CLA checking on PRs (`.github/workflows/cla.yml`)
- [x] CI (lint, typecheck, test)
- [x] Bilingual README with real commands
- [x] ROADMAP with milestones 0–7 matching the code
- [x] ADRs under `docs/adr/`
- [x] Issue templates (bug / feature / good first issue)
- [x] GitHub org/repo: [stadion-engine/stadion-engine](https://github.com/stadion-engine/stadion-engine)
- [x] Branch protection on `main` (ruleset `main-protection`: PR required, code owners `@adrianoanschau`, CI `test`, no force-push/delete; admin may merge their own work)
- [x] Publish `good first issue` tickets (see list below)
- [x] SemVer + Changesets + GitHub Releases (no npm publish for now; Desktop Release attaches MSI/NSIS/deb/AppImage + zips)
- [ ] (Optional) GitHub Sponsors / Open Collective

## Good first issues (parallel to main development)

Deliberately away from product core work. Prefer docs, fixtures, and tests in new files (or tiny validate/i18n JSON diffs).

### Open

1. [#3](https://github.com/stadion-engine/stadion-engine/issues/3) — Extra fictional Data Pack fixture
2. [#4](https://github.com/stadion-engine/stadion-engine/issues/4) — Sync one PT/EN doc pair
3. [#5](https://github.com/stadion-engine/stadion-engine/issues/5) — CLI reproducibility test (football)
4. [#6](https://github.com/stadion-engine/stadion-engine/issues/6) — Actionable Data Pack validation messages
5. [#7](https://github.com/stadion-engine/stadion-engine/issues/7) — Expand testing / local CI guide (+ Tauri deps)
6. [#14](https://github.com/stadion-engine/stadion-engine/issues/14) — Document calendar-day campaign in the testing guide
7. [#15](https://github.com/stadion-engine/stadion-engine/issues/15) — Document skin packs and `sample-amber`
8. [#16](https://github.com/stadion-engine/stadion-engine/issues/16) — Tests for `assignRoundRobinDates` / rest days
9. [#42](https://github.com/stadion-engine/stadion-engine/issues/42) — i18n: Spanish (`es`) locale
10. [#43](https://github.com/stadion-engine/stadion-engine/issues/43) — i18n: French (`fr`) locale
11. [#44](https://github.com/stadion-engine/stadion-engine/issues/44) — i18n: German (`de`) locale
12. [#45](https://github.com/stadion-engine/stadion-engine/issues/45) — i18n: Italian (`it`) locale
13. [#46](https://github.com/stadion-engine/stadion-engine/issues/46) — i18n: Japanese (`ja`) locale
14. [#47](https://github.com/stadion-engine/stadion-engine/issues/47) — i18n: Korean (`ko`) locale
15. [#48](https://github.com/stadion-engine/stadion-engine/issues/48) — i18n: Chinese Simplified (`zh-Hans`) locale
16. [#49](https://github.com/stadion-engine/stadion-engine/issues/49) — i18n: Arabic (`ar`) locale

### Closed (recent)

- [#17](https://github.com/stadion-engine/stadion-engine/issues/17) — CLI reproducibility test (basketball)

**Out of GFI for now:** deep career/board systems beyond manager v1 (ownership + XI + matchday), continentals/playoffs beyond the multi-competition MVP, Data Pack schema freeze. Desktop shell: see [#37](https://github.com/stadion-engine/stadion-engine/issues/37) (UX vision slice 1).
