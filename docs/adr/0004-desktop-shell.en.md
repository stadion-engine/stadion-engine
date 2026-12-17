# ADR 0004: Desktop shell (Tauri vs Electron)

> [Português](0004-desktop-shell.md) | **English**

**Status:** accepted  
**Date:** 2026-12-07

## Context

At Milestone 3 the project gains a desktop UI. The main candidates were Tauri and Electron.

## Decision

Adopt **Tauri 2** + React (Vite) as the desktop shell.

## Reasons

- Smaller binary and memory footprint than Electron
- Standard web frontend (React/TypeScript), fits the monorepo
- Clear IPC boundary keeping the headless core free of UI concerns
- Good fit for an open-source simulation engine without bundling a full Chromium

## Consequences

- Contributors building the desktop app need a Rust toolchain
- UI lives in `apps/desktop`; the headless sim crates never depend on Tauri
- **v0.9 and earlier:** simulation ran in a frontend Worker Thread so the UI stayed responsive
- **v0.10+ (ADR 0009):** the football sim lives in-process Rust (`tauri::State`); the UI calls coarse IPC and only pulls view slices. The Worker is no longer the campaign source of truth on desktop

## Open items

- [x] Record the decision
- [x] Document system deps (WebKitGTK on Linux) in CONTRIBUTING
- [x] Supersede Worker-hosted sim ownership — see [ADR 0009](0009-rust-sim-engine.en.md)
