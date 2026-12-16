# ADR 0008: Mundo Padrão geográfico (`@stadion-engine/default-world`)

> **Português** | [English](0008-default-world-geographic.en.md)

**Status:** aceito  
**Data:** 2026-03-16

## Contexto

A v0.9 reconstruiu os Data Packs como módulos DAG. O jogo precisa de um universo **default distribuído com o app** quando o jogador não tem packs próprios. Queremos países reais e referências geográficas nas ligas, sem marcas de clubes.

## Decisão

1. Empacotar o default em `@stadion-engine/default-world` (gerador runtime, não milhares de pastas em disco).
2. Conteúdo: atlas global + world + continentais + todos os países do atlas com pirâmide `country` → `region` → `local`.
3. Clubes = topônimos (cidades, municípios, distritos, condados, comarcas) — **zero marcas de clubes**.
4. Licença do conteúdo: **CC BY-SA 4.0** (`license` no manifesto).
5. Densidade por tiers A/B/C para manter o sim jogável no desktop.
6. Desktop lista os módulos como `builtin:default-world/<id>` e pré-seleciona o catálogo completo na ausência de packs custom do usuário.
7. Fixtures `sample-fictional*` permanecem 100% fictícias (template editável / testes).

## Consequências

- A regra de ouro “zero dados reais no motor” continua válida para `kernel`/sports; o pacote de conteúdo oficial é a exceção documentada para geografia.
- Materializar o mundo inteiro é pesado; a materialização ocorre no worker com progresso.
- Packs do usuário podem substituir escopos pelo conflito `(type, scope.code)` já existente no World Builder.
