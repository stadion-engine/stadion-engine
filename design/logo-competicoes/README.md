# Logos de Competições — Stadion Engine

Conjunto dos **10 logos individuais** separados diretamente da prancha oficial em [referência de estilo/87a055f8-23e8-4391-81d4-1335edfa5f8b.webp](../../referência%20de%20estilo/87a055f8-23e8-4391-81d4-1335edfa5f8b.webp), recortados em **PNG RGBA com fundo transparente** (sem halo e com interiores escuros 100% preservados) para uso direto na interface do jogo.

Prancha completa de visualização: [preview-catalogo-competicoes.png](preview-catalogo-competicoes.png)

---

## 1. Divisões Nacionais (6 Escudos)

| Competição    | Arquivos Exportados (PNG RGBA transparente)                                          |
| :------------ | :----------------------------------------------------------------------------------- |
| **Divisão 1** | `divisao-1-512.png` · `divisao-1-256.png` · `divisao-1-128.png` · `divisao-1-64.png` |
| **Divisão 2** | `divisao-2-512.png` · `divisao-2-256.png` · `divisao-2-128.png` · `divisao-2-64.png` |
| **Divisão 3** | `divisao-3-512.png` · `divisao-3-256.png` · `divisao-3-128.png` · `divisao-3-64.png` |
| **Divisão 4** | `divisao-4-512.png` · `divisao-4-256.png` · `divisao-4-128.png` · `divisao-4-64.png` |
| **Divisão 5** | `divisao-5-512.png` · `divisao-5-256.png` · `divisao-5-128.png` · `divisao-5-64.png` |
| **Divisão 6** | `divisao-6-512.png` · `divisao-6-256.png` · `divisao-6-128.png` · `divisao-6-64.png` |

---

## 2. Copas & Torneios (4 Escudos)

| Competição        | Arquivos Exportados (PNG RGBA transparente)                                                          |
| :---------------- | :--------------------------------------------------------------------------------------------------- |
| **Copa Nacional** | `copa-nacional-512.png` · `copa-nacional-256.png` · `copa-nacional-128.png` · `copa-nacional-64.png` |
| **Supercopa**     | `supercopa-512.png` · `supercopa-256.png` · `supercopa-128.png` · `supercopa-64.png`                 |
| **Copa da Liga**  | `copa-liga-512.png` · `copa-liga-256.png` · `copa-liga-128.png` · `copa-liga-64.png`                 |
| **Copa Regional** | `copa-regional-512.png` · `copa-regional-256.png` · `copa-regional-128.png` · `copa-regional-64.png` |

---

## 3. Guia Rápido de Tamanhos na UI do Jogo

- **`512×512`**: telas de destaque, campeões, abertura de torneio e _thumbnails_ de vídeo.
- **`256×256`**: cabeçalho de campeonato, cards e telas de regulamento (mais próximo da resolução nativa da prancha).
- **`128×128`**: listagens médias e seletores de competição.
- **`64×64`**: tabelas, menus laterais e ícones compactos.

## 4. Como Re-extrair

O script separador está em [separar_logos_referencia.py](../../projetos/identidade-canal/competicoes/separar_logos_referencia.py):

```bash
.venv/bin/python projetos/identidade-canal/competicoes/separar_logos_referencia.py
```
