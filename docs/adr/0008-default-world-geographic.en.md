# ADR 0008: Geographic Default World (`@stadion-engine/default-world`)

> [Português](0008-default-world-geographic.md) | **English**

**Status:** accepted  
**Date:** 2026-03-16

## Context

v0.9 rebuilt Data Packs as DAG modules. The game needs a **default universe shipped with the app** when the player has no custom packs. We want real countries and geographic league references without club trademarks.

## Decision

1. Ship the default as `@stadion-engine/default-world` (runtime generator, not thousands of on-disk folders).
2. Content: global atlas + world + continentals + every atlas country with a `country` → `region` → `local` pyramid.
3. Clubs = toponyms (cities, municipalities, districts, counties) — **no club trademarks**.
4. Content license: **CC BY-SA 4.0** (`license` in the manifest).
5. Density tiers A/B/C keep the desktop sim playable.
6. Desktop lists modules as `builtin:default-world/<id>` and pre-selects the full catalog when the user has no custom packs.
7. `sample-fictional*` fixtures stay 100% fictional (editable template / tests).

## Consequences

- The “no real IP in the engine” golden rule still applies to `kernel`/sports; the official content pack is the documented exception for geography.
- Materializing the full world is heavy; it runs in the worker with progress events.
- User packs can still replace scopes via the existing `(type, scope.code)` conflict rules.
