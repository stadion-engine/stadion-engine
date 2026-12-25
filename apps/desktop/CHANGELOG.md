# @stadion-engine/desktop

## 0.12.0

### Minor Changes

- [#81](https://github.com/stadion-engine/stadion-engine/pull/81) [`2d24779`](https://github.com/stadion-engine/stadion-engine/commit/2d24779f9050023c6a567762c4cd498e506d08cae07f979106c8a7db04f7d081) Thanks [@adrianoanschau](https://github.com/adrianoanschau)! - Load countries by depth with continental calendars, preliminaries, and revised Asia, Africa, North America, and Oceania cups. The league screen lists competition phases, and Mundo shows world club competitions plus the four-year ranking. The Club World Cup and Intercontinental Club Cup run in the campaign. Saves use schema 19, so earlier campaigns need to be started again.

### Patch Changes

- Updated dependencies [[`9f8b972`](https://github.com/stadion-engine/stadion-engine/commit/9f8b972ca87b0c19ebb4d1388320c7396808a6ebf6b22e6b03308f4cf066ea91)]:
  - @stadion-engine/i18n@0.12.0
  - @stadion-engine/data@0.12.0
  - @stadion-engine/default-world@0.12.0
  - @stadion-engine/kernel@0.12.0
  - @stadion-engine/pack-resolver@0.12.0
  - @stadion-engine/football@0.12.0

## 0.11.0

### Minor Changes

- [#73](https://github.com/stadion-engine/stadion-engine/pull/73) [`54e6ee2`](https://github.com/stadion-engine/stadion-engine/commit/54e6ee2c2c83de2ad38eac3bd3efeed0ebb57dfd28a39ac193f603126799239c) Thanks [@adrianoanschau](https://github.com/adrianoanschau)! - Generate the football universe in Rust: desktop sends seed, nations, and user packs; crests and multi-phase leagues stay in the sim; each campaign save is one named .stadion file

- [#75](https://github.com/stadion-engine/stadion-engine/pull/75) [`44197f3`](https://github.com/stadion-engine/stadion-engine/commit/44197f3b113fb65a322e0308bf104441f2ab2841b000e36dec2f9957fa6a9180) Thanks [@adrianoanschau](https://github.com/adrianoanschau)! - Load each season screen from a query slice (one table, one squad, or one day's fixtures) instead of the full season document. The campaign start modal plays every phase through even when creation finishes immediately.

- [#76](https://github.com/stadion-engine/stadion-engine/pull/76) [`6c8e766`](https://github.com/stadion-engine/stadion-engine/commit/6c8e766d4059d44bc72960a5c59e0e52ff1a8491eb6e3a73bfcdb979ffbac6d1) Thanks [@adrianoanschau](https://github.com/adrianoanschau)! - Simulate a match or many seasons from the CLI on the same Rust engine as the desktop. Promotion, relegation, and the match window come from datapacks, and the default world supplies them when no pack is loaded. Reports list champions, movement, and titles, and can be saved as Markdown. The desktop uses the new Stadion Engine mark.

- [#77](https://github.com/stadion-engine/stadion-engine/pull/77) [`fab73dc`](https://github.com/stadion-engine/stadion-engine/commit/fab73dcbbf3ee92e7120120e6e9688740dbf58d3bc60927a464318b17f3cc8f2) Thanks [@adrianoanschau](https://github.com/adrianoanschau)! - Schedule leagues and cups from datapack date anchors, with cup draws on the calendar, a followable draw ceremony, named cup phases, and match-center screens that show competition logos and flags. Saves use schema 12, so earlier campaigns need to be started again.

### Patch Changes

- Updated dependencies []:
  - @stadion-engine/data@0.11.0
  - @stadion-engine/default-world@0.11.0
  - @stadion-engine/i18n@0.11.0
  - @stadion-engine/kernel@0.11.0
  - @stadion-engine/pack-resolver@0.11.0
  - @stadion-engine/football@0.11.0

## 0.10.0

### Minor Changes

- [#71](https://github.com/stadion-engine/stadion-engine/pull/71) [`01dcc53`](https://github.com/stadion-engine/stadion-engine/commit/01dcc5353c2543158b7f4cdb0bf6775f551ed9e486d75dc450ef5c8c74c8d958) Thanks [@adrianoanschau](https://github.com/adrianoanschau)! - Rust-only football campaign sim in Tauri: SeasonView IPC, postcard+zstd saves, calendar spacing (league weekends / cup midweeks), and automatic knockout round advance

### Patch Changes

- Updated dependencies []:
  - @stadion-engine/data@0.10.0
  - @stadion-engine/default-world@0.10.0
  - @stadion-engine/i18n@0.10.0
  - @stadion-engine/kernel@0.10.0
  - @stadion-engine/pack-resolver@0.10.0
  - @stadion-engine/football@0.10.0

## 0.9.0

### Minor Changes

- [#69](https://github.com/stadion-engine/stadion-engine/pull/69) [`d42062d`](https://github.com/stadion-engine/stadion-engine/commit/d42062d126f5455a0beb783aa97c32dde2dc0738c4d9376dd0c600156cead1eb) Thanks [@adrianoanschau](https://github.com/adrianoanschau)! - modular datapacks, geographic default world, world builder, and lobby customize flows

### Patch Changes

- Updated dependencies [[`d42062d`](https://github.com/stadion-engine/stadion-engine/commit/d42062d126f5455a0beb783aa97c32dde2dc0738c4d9376dd0c600156cead1eb)]:
  - @stadion-engine/data@0.9.0
  - @stadion-engine/default-world@0.9.0
  - @stadion-engine/football@0.9.0
  - @stadion-engine/i18n@0.9.0
  - @stadion-engine/kernel@0.9.0
  - @stadion-engine/pack-resolver@0.9.0

## 0.8.0

### Minor Changes

- [#65](https://github.com/stadion-engine/stadion-engine/pull/65) [`dac871c`](https://github.com/stadion-engine/stadion-engine/commit/dac871c772e793328137f1316838d9d327592652e38b89780a63a6687ef1fd6b) Thanks [@adrianoanschau](https://github.com/adrianoanschau)! - lobby redesign, campaign setup wizard, countries, and fixed group stages

### Patch Changes

- Updated dependencies [[`dac871c`](https://github.com/stadion-engine/stadion-engine/commit/dac871c772e793328137f1316838d9d327592652e38b89780a63a6687ef1fd6b)]:
  - @stadion-engine/data@0.8.0
  - @stadion-engine/football@0.8.0
  - @stadion-engine/i18n@0.8.0
  - @stadion-engine/kernel@0.8.0

## 0.7.0

### Minor Changes

- [#59](https://github.com/stadion-engine/stadion-engine/pull/59) [`9a84643`](https://github.com/stadion-engine/stadion-engine/commit/9a84643e696c68967784a60ffffb66db23ced0238bc0968cbd50f03d63690224) Thanks [@adrianoanschau](https://github.com/adrianoanschau)! - Add multi-competition seasons, tactics board, and match-day career UX:

  - Multi-league tiered seasons with promotion/relegation slots and conflict-free knockout cup calendars across kernel, data packs, football, and CLI.
  - Football formations, persistent lineup/bench/tactics axes, pitch shaping, match modifiers, preparation bonus, and club finance cash ledger.
  - Desktop tactics board with drag-and-drop pitch slots and role dialogs, match-day prep & opponent scout modal/tabs, club finances & reputation stars, per-competition calendars (including projected cup phases and bye clubs), unified club-tinted heroes, tabbed transfer market, and navigation history.

### Patch Changes

- Updated dependencies [[`9a84643`](https://github.com/stadion-engine/stadion-engine/commit/9a84643e696c68967784a60ffffb66db23ced0238bc0968cbd50f03d63690224)]:
  - @stadion-engine/football@0.7.0
  - @stadion-engine/kernel@0.7.0
  - @stadion-engine/data@0.7.0
  - @stadion-engine/i18n@0.7.0

## 0.6.1

### Patch Changes

- [#55](https://github.com/stadion-engine/stadion-engine/pull/55) [`1d26b4a`](https://github.com/stadion-engine/stadion-engine/commit/1d26b4a73392ce61e6bbc73a2b25343c4a8cf69594bb99adcd133579be9c0e31) Thanks [@adrianoanschau](https://github.com/adrianoanschau)! - Fix desktop SplashScreen typecheck so Tauri/CI release builds can compile.
- Updated dependencies [[`1d26b4a`](https://github.com/stadion-engine/stadion-engine/commit/1d26b4a73392ce61e6bbc73a2b25343c4a8cf69594bb99adcd133579be9c0e31)]:
  - @stadion-engine/i18n@0.6.1
  - @stadion-engine/data@0.6.1
  - @stadion-engine/kernel@0.6.1
  - @stadion-engine/football@0.6.1

## 0.6.0

### Patch Changes

- Updated dependencies [[`a7fb2c0`](https://github.com/stadion-engine/stadion-engine/commit/a7fb2c0b89dd992730eb58869b19b6933cba2281b10e5bff01256baae9e4a6b5)]:
  - @stadion-engine/i18n@0.6.0
  - @stadion-engine/data@0.6.0
  - @stadion-engine/kernel@0.6.0
  - @stadion-engine/football@0.6.0

## 0.5.0

### Minor Changes

- [#38](https://github.com/stadion-engine/stadion-engine/pull/38) [`b67c181`](https://github.com/stadion-engine/stadion-engine/commit/b67c181b2ab45df2c0a1a8cf957a893c72a4879fa5737e92d380a69a76a60f38) Thanks [@adrianoanschau](https://github.com/adrianoanschau)! - Reform desktop shell toward UX vision: Azul Prancheta tokens, bottom control bar (date left, Continue right), shared fixture/calendar widgets, and a minimal command palette.

### Patch Changes

- Updated dependencies [[`b67c181`](https://github.com/stadion-engine/stadion-engine/commit/b67c181b2ab45df2c0a1a8cf957a893c72a4879fa5737e92d380a69a76a60f38)]:
  - @stadion-engine/i18n@0.5.0
  - @stadion-engine/data@0.5.0
  - @stadion-engine/kernel@0.5.0
  - @stadion-engine/football@0.5.0

## 0.4.0

### Minor Changes

- [#32](https://github.com/stadion-engine/stadion-engine/pull/32) [`da33123`](https://github.com/stadion-engine/stadion-engine/commit/da331235c8d470ebfabeec3e76fff2a573fe2fe405a360190b8b4772836603b9) Thanks [@adrianoanschau](https://github.com/adrianoanschau)! - Add manager mode v1: own a club, edit the starting XI, and advance to your next matchday.

### Patch Changes

- Updated dependencies [[`da33123`](https://github.com/stadion-engine/stadion-engine/commit/da331235c8d470ebfabeec3e76fff2a573fe2fe405a360190b8b4772836603b9)]:
  - @stadion-engine/football@0.4.0
  - @stadion-engine/data@0.4.0
  - @stadion-engine/i18n@0.4.0
  - @stadion-engine/kernel@0.4.0

## 0.3.0

### Minor Changes

- [#30](https://github.com/stadion-engine/stadion-engine/pull/30) [`6f92296`](https://github.com/stadion-engine/stadion-engine/commit/6f9229654fe6816e80abf245f44805498143dd59567382d7aed742d5c9d8d16d) Thanks [@adrianoanschau](https://github.com/adrianoanschau)! - Add procedural club branding (colors, crests, kits) with optional datapack logo overrides, including raster images.

- [#21](https://github.com/stadion-engine/stadion-engine/pull/21) [`2bec04e`](https://github.com/stadion-engine/stadion-engine/commit/2bec04e2f9334bcf660007e215b325bacabade42ab12f4dcb2d0432aa8311ff6) Thanks [@adrianoanschau](https://github.com/adrianoanschau)! - Add manual buy/sell transfers for the focused club during open windows.

### Patch Changes

- [#24](https://github.com/stadion-engine/stadion-engine/pull/24) [`589889c`](https://github.com/stadion-engine/stadion-engine/commit/589889ccd95a9fd1da9c38ad9df8fc15e612dc47b3dc59233235b914dcb66bf1) Thanks [@adrianoanschau](https://github.com/adrianoanschau)! - Align football market fees with club transfer budgets so AI and manual deals share one price scale.

- [#27](https://github.com/stadion-engine/stadion-engine/pull/27) [`5d1a24b`](https://github.com/stadion-engine/stadion-engine/commit/5d1a24b5e488355a401f166cc3a0d1a4e85d5db023da4e8df9488a54a076bd85) Thanks [@adrianoanschau](https://github.com/adrianoanschau)! - Rework level-3 ticks with phased progressive play and a chance→shot→goal ladder.
- Updated dependencies [[`589889c`](https://github.com/stadion-engine/stadion-engine/commit/589889ccd95a9fd1da9c38ad9df8fc15e612dc47b3dc59233235b914dcb66bf1), [`6f92296`](https://github.com/stadion-engine/stadion-engine/commit/6f9229654fe6816e80abf245f44805498143dd59567382d7aed742d5c9d8d16d), [`cfeb4f0`](https://github.com/stadion-engine/stadion-engine/commit/cfeb4f0b16fd554e386f9dafaca3649f90cf33c9dffb39bdcb93ab4bf3f94825), [`d56edce`](https://github.com/stadion-engine/stadion-engine/commit/d56edce6a2ec274d9d04deea4b7079d0f1a714c627440f6fbdabba8941ac9d38), [`5d1a24b`](https://github.com/stadion-engine/stadion-engine/commit/5d1a24b5e488355a401f166cc3a0d1a4e85d5db023da4e8df9488a54a076bd85), [`2bec04e`](https://github.com/stadion-engine/stadion-engine/commit/2bec04e2f9334bcf660007e215b325bacabade42ab12f4dcb2d0432aa8311ff6)]:
  - @stadion-engine/football@0.3.0
  - @stadion-engine/graphics@0.3.0
  - @stadion-engine/data@0.3.0
  - @stadion-engine/kernel@0.3.0
  - @stadion-engine/i18n@0.3.0

## 0.2.0

### Minor Changes

- [#12](https://github.com/stadion-engine/stadion-engine/pull/12) [`dae38d1`](https://github.com/stadion-engine/stadion-engine/commit/dae38d1c92b63f0fea1c319a3e47d62806b08535f6b55676e48142247d899b7a) Thanks [@adrianoanschau](https://github.com/adrianoanschau)! - Observer matchday campaigns, desktop lobby, and custom data-pack loading

### Patch Changes

- Updated dependencies [[`dae38d1`](https://github.com/stadion-engine/stadion-engine/commit/dae38d1c92b63f0fea1c319a3e47d62806b08535f6b55676e48142247d899b7a)]:
  - @stadion-engine/kernel@0.2.0
  - @stadion-engine/football@0.2.0
  - @stadion-engine/data@0.2.0
  - @stadion-engine/i18n@0.2.0

## 0.1.0

### Minor Changes

- [#10](https://github.com/stadion-engine/stadion-engine/pull/10) [`e32fc2a`](https://github.com/stadion-engine/stadion-engine/commit/e32fc2a4319e26961c22fb7885cbee6592c327596b758a0b345de0eeeeaef767) Thanks [@adrianoanschau](https://github.com/adrianoanschau)! - Initial SemVer baseline for GitHub Releases (0.0.0 → 0.1.0). No npm publish yet.

### Patch Changes

- Updated dependencies [[`e32fc2a`](https://github.com/stadion-engine/stadion-engine/commit/e32fc2a4319e26961c22fb7885cbee6592c327596b758a0b345de0eeeeaef767)]:
  - @stadion-engine/kernel@0.1.0
  - @stadion-engine/football@0.1.0
