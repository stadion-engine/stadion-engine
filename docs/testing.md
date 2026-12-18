# Como testar o que já existe

> **Português** | [English](testing.en.md)

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test
pnpm sim --sport football --seed 42 --teams 8 --save demo
pnpm sim --load demo
pnpm sim --validate-pack packages/data/fixtures/sample-fictional
pnpm sim --sport basketball --seed 42 --teams 10
stadion sim season --seed 42 --nation BRB
stadion sim season --seed 42 --nation BRB --seasons 20
stadion sim season --seed 42 --nation BRB --markdown --out temporada.md
pnpm calibrate:football
pnpm calibrate:basketball
pnpm desktop:dev
```

Determinismo: rode o mesmo comando duas vezes com a mesma `--seed` — a tabela deve bater.

Desktop: **Save** guarda no navegador (localStorage); **Export** / **Import** usam o arquivo `.stadion` (formato do motor, AES-GCM — não editar à mão).

Releases: use `pnpm changeset` nos PRs; o workflow Release na `main` abre o PR “Version Packages” e, ao mergear, cria tag + GitHub Release (sem npm). O workflow **Desktop Release** anexa instaladores Windows/Linux e zips à release publicada.
