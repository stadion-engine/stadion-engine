# Assets Pendentes de Geração — Catálogo MVP (`data/faces/`)

Progresso atual: **54 concluídos** / **2 pendentes** (**96,4% completo**!).
A Onda 5 gerou **4 assets** (`nose_04`, `nose_06`, `mouth_02`, `mouth_03`) — fechando **100% de narizes, cabeças, olhos, sobrancelhas, cabelos, barbas, camisas, calções, meiões, chuteiras, idades e padrões RGB**!

## Como Retomar e Ingerir em 1 Comando

1. Salve as 2 imagens finais em `data/faces/portraits_fullbody_mvp/_raw/mouths/`.
2. Execute:

```bash
python3 data/faces/scripts/portrait_pipeline.py process-raw mouths mouth_04 && \
python3 data/faces/scripts/portrait_pipeline.py process-raw mouths mouth_05 && \
python3 data/faces/scripts/portrait_pipeline.py qa-sheet mouths && \
python3 data/faces/scripts/portrait_pipeline.py qa-sheet gallery && \
python3 data/faces/scripts/portrait_pipeline.py export --verify --sync-desktop
```

> **Regra de estilo obrigatória:** contorno fino escuro/marrom-carvão limpo das referências aprovadas (`_tiles/bust_tile.png`) e fundo sólido `#a6adb3`. **Nunca** use `lineless` ou `no dark outlines`.

---

## Já Concluídos (54/56 assets + 8 máscaras de padrão)

- **Corpo (1/1 — COMPLETO):** `body_skin_01`
- **Cabeças lisas (4/4 — COMPLETO):** `head_01..04`
- **Olhos (6/6 — COMPLETO):** `eyes_01..06`
- **Sobrancelhas (6/6 — COMPLETO):** `brow_01..06`
- **Narizes (6/6 — COMPLETO):** `nose_01..06`
- **Cabelos (12/12 — COMPLETO):** `hair_01..12` _(`hair_07` com `front+back`)_
- **Barbas (6/6 — COMPLETO):** `beard_01..06`
- **Camisas (5/5 — COMPLETO):** `kit_01..05` _(careca, gola V, polo, gola padre, manga longa)_
- **Calções (2/2 — COMPLETO):** `shorts_01`, `shorts_02`
- **Meiões (1/1 — COMPLETO):** `socks_01`
- **Chuteiras (3/3 — COMPLETO):** `boots_01..03` _(carvão, branca, cano alto knit)_
- **Overlays de idade (3/3 — COMPLETO):** `age_01..03`
- **Padrões RGB (8/8 — COMPLETO):** `stripes`, `hoops`, `sash`, `pinstripes`, `half_split`, `chest_band`, `chevron`, `contrast_sleeves`
- **Bocas (3/5):** `mouth_01`, `mouth_02`, `mouth_03` _(todas com `_lipmask`)_

---

## 2 Assets Pendentes (`mouth_04` e `mouth_05`) — Tile: `_tiles/bust_tile.png`

> Prefixo comum: `Edit ONLY the lips and mouth area of this exact bald character illustration. Closed mouth, neutral calm expression, no teeth, matching exact skin tone, clean subtle thin dark outlines, and soft diffused frontal lighting. Keep everything else identical, `

| ID         | Destino `_raw/`            | Complemento do prompt                                     |
| :--------- | :------------------------- | :-------------------------------------------------------- |
| `mouth_04` | `_raw/mouths/mouth_04.png` | `noticeably wider mouth with medium-thin lips.`           |
| `mouth_05` | `_raw/mouths/mouth_05.png` | `compact smaller mouth with a slightly fuller lower lip.` |
