# ADR 0004: Shell desktop (Tauri vs Electron)

> **Português** | [English](0004-desktop-shell.en.md)

**Status:** aceito  
**Data:** 2026-12-07

## Contexto

No Marco 3 o projeto ganha uma UI desktop. As candidatas principais eram Tauri e Electron.

## Decisão

Adotar **Tauri 2** + React (Vite) como shell desktop.

## Motivos

- Binário e uso de memória menores que Electron
- Frontend web padrão (React/TypeScript), alinhado ao monorepo
- IPC claro para isolar o núcleo headless da UI
- Adequado a um motor open-source de simulação, sem amarrar a Chromium embutido completo

## Consequências

- Requer toolchain Rust nos contribuidores que buildam o desktop
- UI vive em `apps/desktop`; os crates headless de sim não dependem de Tauri
- **v0.9 e antes:** a simulação corria num Worker Thread no frontend para não travar a UI
- **v0.10+ (ADR 0009):** o motor de futebol vive em Rust no processo (`tauri::State`); a UI chama IPC grosso e só puxa recortes de vista. O Worker deixa de ser a fonte de verdade da campanha no desktop

## Pendências

- [x] Registrar a decisão
- [x] Publicar instruções de deps do sistema (WebKitGTK no Linux) no CONTRIBUTING
- [x] Ownership da sim fora do Worker — ver [ADR 0009](0009-rust-sim-engine.md)
