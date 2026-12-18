# How to test what exists

> [Português](testing.md) | **English**

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test
pnpm sim --sport football --seed 42 --teams 8 --save demo
pnpm sim --load demo
pnpm sim --validate-pack packages/data/fixtures/sample-fictional
pnpm sim --sport basketball --seed 42 --teams 10
stadion sim season --seed 42 --nation BRB
stadion sim season --seed 42 --nation BRB --seasons 20
stadion sim season --seed 42 --nation BRB --markdown --out season.md
pnpm calibrate:football
pnpm calibrate:basketball
pnpm desktop:dev
```

Determinism: run the same command twice with the same `--seed` — the table should match.

Desktop: **Save** stores in the browser (localStorage); **Export** / **Import** use the `.stadion` file (engine format, AES-GCM — do not edit by hand).

Releases: add `pnpm changeset` on PRs; the Release workflow on `main` opens the “Version Packages” PR and, when merged, creates a tag + GitHub Release (no npm). The **Desktop Release** workflow then attaches Windows/Linux installers and portable zips to that release.
