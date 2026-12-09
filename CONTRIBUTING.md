# Contributing to Stadion Engine

Thanks for your interest! The project is pre-alpha, so large changes should be discussed in an issue before opening a PR.

## Contributor License Agreement (CLA)

External contributions require signing the project **CLA** before merge.

- Binding text (English): [`docs/CLA.md`](docs/CLA.md)
- Portuguese summary: [`docs/CLA.pt.md`](docs/CLA.pt.md)
- Decision record: [`docs/adr/0003-dco-vs-cla.md`](docs/adr/0003-dco-vs-cla.md)

You keep copyright; the CLA licenses your contribution to the project (including future relicensing rights described there). **DCO / `git commit -s` is not required.**

Pull requests trigger the CLA Assistant workflow. When prompted, comment exactly:

```text
I have read the CLA Document and I hereby sign the CLA
```

Signatures are stored in `signatures/version1/cla.json`. Maintainers and bots on the workflow allowlist do not need to sign.

## Language

- **Source code** (identifiers, comments, tests, log keys): **English only**.
- **Git commits**: [Conventional Commits](https://www.conventionalcommits.org/) in **English only** (enforced by commitlint + husky).
- **User-facing strings**: go through `@stadion-engine/i18n` (never hard-code in kernel or sport packs).
- **Docs**: Portuguese originals plus English counterparts (`*.en.md`). Keep both in sync when you change either. The CLA binding text is English-only; PT is a summary.

### Commit format

```text
type(scope)?: subject

optional body

optional footer
```

Rules (strict):

- `type` must be one of: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`
- subject in lower case, no trailing period, max 72 chars in the header
- ASCII English only (non-ASCII rejected, except common trailers)

Examples:

```text
feat(kernel): add deterministic rng with seed
fix(football): correct home advantage factor
docs: clarify sport pack boundaries
```

## How to contribute

1. Look for issues labeled `good first issue` (ideas in `docs/open-source-checklist.en.md`).
2. Fork and create a branch (`feat/...`, `fix/...`, `docs/...`).
3. Install with `pnpm install` (pnpm only) and run: `pnpm lint && pnpm typecheck && pnpm test`.
4. If the PR changes user-facing behavior or a package API, add a Changeset: `pnpm changeset` (pick `patch` / `minor` / `major`, English summary). Commit the file under `.changeset/`. Conventional Commits alone do **not** bump versions.
5. Open a **pull request targeting `main` only**. Direct pushes to `main` are blocked.
6. Sign the CLA when prompted (see above).
7. The maintainer (`@adrianoanschau`) reviews and merges. Do not expect self-merge.

Husky runs `lint-staged` then full `pnpm lint` on pre-commit (commit is blocked if lint fails), and `commitlint` on commit-msg.

## Releases (SemVer)

- Versioning uses [Changesets](https://github.com/changesets/changesets) with a **fixed** SemVer across the monorepo.
- Merging to `main` with pending changesets opens a **Version Packages** PR. Merging that PR tags `vX.Y.Z` and creates a **GitHub Release** (changelog). There is **no npm publish** yet; packages stay `private`.
- After the GitHub Release is published, the **Desktop Release** workflow builds unsigned **Windows** (MSI, NSIS) and **Linux** (deb, AppImage) installers plus portable **zips**, then uploads them as release assets. Retry with `workflow_dispatch` and the `vX.Y.Z` tag if needed.
- Local native installer build: `pnpm desktop:tauri:build` (syncs SemVer into Tauri/`Cargo.toml`, then `tauri build`).

## Desktop app (Tauri)

Shell decision: `docs/adr/0004-desktop-shell.md` (Tauri 2 + React). UI lives in `apps/desktop`; the simulation runs in a **Worker Thread** so the window stays responsive.

| Goal                             | Command                                           |
| :------------------------------- | :------------------------------------------------ |
| Browser-only UI (no native deps) | `pnpm desktop:dev` (Vite on port 1420)            |
| Native window                    | `pnpm desktop:tauri dev`                          |
| Typecheck desktop                | `pnpm --filter @stadion-engine/desktop typecheck` |

Native builds need **Rust** plus the OS WebView stack. Upstream reference: [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/).

### Rust

Install via [rustup](https://rustup.rs/) (Linux/macOS):

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

On Windows, use the rustup installer from that site. After install, ensure `cargo` and `rustc` are on `PATH` (restart the shell if needed).

### Linux (WebKitGTK 4.1)

Tauri 2 needs **WebKit2GTK 4.1** (not the older 4.0 packages). Distros older than Ubuntu 22.04 / Debian 12 often lack it.

**Debian / Ubuntu** (22.04+):

```bash
sudo apt update
sudo apt install \
  libwebkit2gtk-4.1-dev \
  build-essential \
  curl wget file \
  libxdo-dev \
  libssl-dev \
  libayatana-appindicator3-dev \
  librsvg2-dev
```

**Fedora**:

```bash
sudo dnf install \
  webkit2gtk4.1-devel \
  openssl-devel \
  curl wget file \
  libappindicator-gtk3-devel \
  librsvg2-devel \
  libxdo-devel
sudo dnf group install c-development
```

**Arch / Manjaro**:

```bash
sudo pacman -Syu --needed \
  webkit2gtk-4.1 \
  base-devel \
  curl wget file \
  openssl \
  appmenu-gtk-module \
  libappindicator-gtk3 \
  librsvg \
  xdotool
```

Other distros: follow the Linux section of the Tauri prerequisites page above.

### macOS

- macOS **Catalina (10.15)** or later
- Xcode Command Line Tools: `xcode-select --install`
- No extra WebView package (uses system WebKit)

### Windows

- Windows **7** or later (Windows 10+ recommended)
- [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) (or Visual Studio with the “Desktop development with C++” workload)
- WebView2 is usually present on modern Windows; if the native app fails to start, install the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)

## Core rules

- No `Math.random()`: use the injected `Rng`.
- No I/O inside `packages/kernel` or `packages/sports/*`.
- **The kernel must not import sport packs** or use sport-specific vocabulary.
- Formula changes require updating the matching model doc and attaching a calibration report (before and after).
- Tests are required for new logic.

## Internationalization (i18n)

- Package: `@stadion-engine/i18n` (i18next), default locale `en`; also `pt`, `ja` (and more via GFI).
- Add keys under `packages/i18n/src/locales/<locale>/`.
- Language picker labels (`locale.<code>` / `localeDisplayNames`) stay as **endonyms** (e.g. `English`, `Português (Brasil)`, `日本語`) in every locale file — do not translate language names into the active UI language.
- Presentation layers (CLI, desktop) call `createI18n()` / `t(...)`. Desktop date/`lang` tags go through `dateLocaleTag()`.
- Kernel and sport packs remain string-free regarding UI copy.

## Creating or extending a sport pack

- Implement the `SportPack` interface under `packages/sports/<sport>/`.
- Include a calibration script and `docs/<sport>-match-model.md`.
- Do not change the kernel only to serve one sport without an issue explaining why.

## Clean-room

Do not submit code, assets, tables, or data extracted from other games or reverse engineering. Public conceptual references are welcome when cited and rewritten in your own words.

## Contribution rights

Contributions are covered by the project **CLA** ([`docs/CLA.md`](docs/CLA.md)). The project itself is licensed under **AGPL-3.0-or-later**.

## Conduct

Be respectful. See `CODE_OF_CONDUCT.md`.
