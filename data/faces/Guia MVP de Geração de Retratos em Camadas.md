# Guia MVP — Bonecos Modulares de Corpo Inteiro Semi-Realistas (Stadion Engine)

Este documento descreve o passo a passo completo, as especificações técnicas e os **prompts prontos** para gerar o catálogo **MVP** de personagens de **corpo inteiro (dos pés à cabeça)** no estilo **ilustração esportiva semi-realista com contorno fino escuro limpo** (fiel às referências aprovadas `master_fullbody`, `base_bald_fullbody` e `body_skin_01`) para o **Stadion Engine**.

O mesmo boneco renderizado serve tanto para a **tela completa de perfil, negociações e premiações** quanto para o **recorte automático de rosto/busto** (via `crop` no `<canvas>` ou CSS `object-position: top center`) em escalações, notícias e listas — sem manter dois sistemas de imagens separados.

---

## 1. Regras Globais do Pipeline (Estilo Oficial Aprovado)

Antes de gerar qualquer imagem, trave estas especificações em todo o fluxo:

- **Masters e processamento intermediário:** `1408 × 2816 px` (`1:2`) em **PNG sem perda**. (Nunca salve etapas intermediárias em JPEG para não sujar os contornos finos nem o canal alfa.)
- **Exportação final para o jogo:** `640 × 1280 px` (`1:2`) em **WebP** (qualidade 90) com canal alfa limpo e `portrait_manifest.json`.
- **Pose neutra obrigatória:**
  - Em pé, totalmente de frente, peso distribuído igual nos dois pés (pés paralelos na largura dos ombros).
  - Braços relaxados ao longo do corpo com as **mãos levemente afastadas do quadril** (sem encostar no calção e sem cruzar na frente do peito), garantindo troca fácil de camisa e alternância entre manga curta e manga longa.
  - **1 biotipo atlético equilibrado** no MVP (expansível depois para mais biotipos mantendo a mesma linha dos olhos e dos pés).
- **Estilo unificado (correção oficial):** pintura digital semi-realista de alta definição **com contorno fino escuro/marrom-carvão limpo** (igual às 3 referências aprovadas), formas definidas por luz/sombra volumétrica suave, transições delicadas, pele sem poros fotográficos extremos, mechas de cabelo em blocos definidos e iluminação frontal difusa de estúdio.
  > **Importante:** Não use `lineless` nem `no dark outlines` nos prompts — as referências aprovadas possuem contorno fino escuro (~44% da borda externa dos braços tem luminância `< 95`), que destaca melhor o atleta sobre a UI escura (`#121212`).
- **Fundo para geração:** cinza claro sólido e liso (`#a6adb3`, RGB `166, 173, 179` medido nas referências) para separar perfeitamente a silhueta do uniforme cinza médio-escuro, facilitando remoção automática de transparência e _defringe_.

### Prompt Negativo Global (use em todas as etapas)

```text
thick heavy comic ink, cel shading, cartoon, anime, vector flat art, photograph, DSLR, raw photo, hyperrealistic skin pores, loose messy stray hair, 3d glossy render, plastic skin, dramatic cinematic lighting, heavy side shadow, chiaroscuro, rim light, dark vignette, mottled background, textured background, stadium, grass, pitch, ball, cropped head, cropped boots, crossed arms, hands on hips, dynamic pose, tilted head, looking away, logo, crest, badge, sponsor, number, stripes, brand mark, watermark, extra fingers, deformed hands
```

---

## 2. Grade Mestra Real (_Anchor Grid_) e Tiles `1:1`

Coordenadas **medidas diretamente** nos arquivos aprovados (`1408 × 2816`), escaladas também para `640 × 1280` e `512 × 1024`:

| Ponto de referência                       | Master (`1408 × 2816`) | Export (`640 × 1280`) | Escala (`512 × 1024`) |
| :---------------------------------------- | :--------------------: | :-------------------: | :-------------------: |
| **Eixo vertical central (`X`)**           |         `704`          |         `320`         |         `256`         |
| **Topo do cabelo (`master_fullbody`)**    |         `200`          |         `91`          |         `73`          |
| **Topo do crânio (`base_bald_fullbody`)** |         `236`          |         `107`         |         `86`          |
| **Centro dos olhos**                      |         `403`          |         `183`         |        `146.5`        |
| **Base do nariz**                         |         `468`          |         `213`         |         `170`         |
| **Linha dos lábios**                      |         `504`          |         `229`         |         `183`         |
| **Ponta do queixo**                       |         `577`          |         `262`         |         `210`         |
| **Gola (centro)**                         |         `675`          |         `307`         |        `245.5`        |
| **Topo externo dos ombros**               |         `715`          |         `325`         |         `260`         |
| **Barra da camisa**                       |         `1510`         |         `686`         |         `549`         |
| **Pontas dos dedos**                      |         `1689`         |         `768`         |         `614`         |
| **Barra do calção**                       |         `1882`         |         `855`         |         `684`         |
| **Topo dos meiões**                       |         `2038`         |         `926`         |         `741`         |
| **Sola / travas das chuteiras**           |         `2663`         |        `1210`         |         `968`         |

### Crop Automático de Busto

- Master (`1408 × 2816`): `x = 352..1056, y = 120..824` (`704 × 704`)
- Export (`640 × 1280`): `x = 160..480, y = 55..375` (`320 × 320`)

### Tiles Canônicos `1:1` para Edição (Inpainting de Alta Precisão)

Em vez de editar o canvas `1408 × 2816` inteiro para feições pequenas, geramos as variações sobre tiles quadrados `1:1` extraídos de `base_bald_fullbody.png` (e correspondentes de `body_skin_01.png`), depois auto-registramos por correlação de bordas nas regiões âncora inalteradas:

| Tile                                       | Região no `1408 × 2816`         |    Tamanho    | Uso                                                                                                                     |
| :----------------------------------------- | :------------------------------ | :-----------: | :---------------------------------------------------------------------------------------------------------------------- |
| `bust_tile.png`                            | `x = 288..1120, y = 80..912`    |  `832 × 832`  | `head_01..04`, `eyes_01..06`, `brow_01..06`, `nose_01..06`, `mouth_01..05`, `hair_01..12`, `beard_01..06`, `age_01..03` |
| `torso_tile.png` / `torso_skin_tile.png`   | `x = 144..1264, y = 520..1640`  | `1120 × 1120` | `kit_02..05` (golas e manga longa até o punho)                                                                          |
| `shorts_tile.png` / `shorts_skin_tile.png` | `x = 288..1120, y = 1260..2092` |  `832 × 832`  | `shorts_02`                                                                                                             |
| `boots_tile.png`                           | `x = 288..1120, y = 1884..2716` |  `832 × 832`  | `boots_02..03`                                                                                                          |

---

## 3. Arquitetura de Camadas (Z-Index Corrigido)

|  Z  | Camada                     | Papel                                                   | Observação técnica                                                                                                                                    |
| :-: | :------------------------- | :------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------- |
|  0  | `ground_shadow`            | Sombra suave no chão                                    | Elipse difusa sob as chuteiras para ancorar o atleta na UI `#121212`                                                                                  |
|  1  | `hair_back`                | Parte traseira do cabelo                                | Cabelos médios, longos, tranças e dreads atrás do pescoço/ombros                                                                                      |
|  2  | `body_skin`                | Corpo anatômico completo (sem cabeça e sem chuteiras)   | **Mesma tabela de Gradient Map** do rosto (`skinTone`). Permite qualquer gola, comprimento de calção ou altura de meião sem buracos                   |
| 3a  | `socks`                    | Meiões                                                  | Cinza neutro + máscara RGB (`R`=corpo, `B`=faixa superior dobrada)                                                                                    |
| 3b  | `boots`                    | Chuteiras                                               | Separadas dos meiões para ficarem sempre por cima do tornozelo (`boots_01..03`)                                                                       |
|  4  | `shorts`                   | Calção                                                  | Cinza neutro + máscara RGB (`R`=corpo, `B`=barra/detalhe) + sombra suave de oclusão sobre a coxa                                                      |
|  5  | `jersey`                   | Camisa (`short_sleeve` ou `long_sleeve`)                | Cinza neutro + máscara RGB (`R`=primária, `B`=gola/punhos/bainha) + máscaras externas de padrão (`solid`, `stripes`, `hoops`, `sash`)                 |
|  6  | `head_base`                | Crânio, rosto liso e orelhas (**sem feições pintadas**) | Escala de cinza padronizada -> **mesmo Gradient Map** de `body_skin`. Encaixa suavemente sobre o pescoço                                              |
|  7  | `age_details` _(opcional)_ | Linhas de expressão, olheiras e rugas                   | Overlay semitransparente para envelhecer atletas sem trocar o rosto                                                                                   |
|  8  | `nose` + `mouth`           | Nariz e boca                                            | Borda suave (_feather_) + luminância normalizada contra `head_01`. `mouth` traz `mouth_XX_lipmask.png` para _lip tint_ sutil compatível com cada pele |
| 9a  | `eyes_sclera`              | Branco do olho + sombra superior                        | Cor fixa neutra (**não** passa pelo Gradient Map de pele)                                                                                             |
| 9b  | `eyes_iris`                | Íris + pupila + _catchlight_                            | Recolorível pela cor dos olhos (**não** passa pelo Gradient Map de pele)                                                                              |
| 9c  | `eyes_eyelids`             | Pálpebras + contorno dos cílios                         | Escala de cinza normalizada -> **recebe o Gradient Map de pele**                                                                                      |
| 10  | `eyebrows`                 | Sobrancelhas                                            | Escala de cinza -> Gradient Map de cabelo                                                                                                             |
| 11  | `beard`                    | Barba / bigode                                          | Escala de cinza -> Gradient Map de cabelo (independente do cabelo)                                                                                    |
| 12  | `hair_front`               | Topo, laterais e franja do cabelo                       | Escala de cinza -> Gradient Map de cabelo                                                                                                             |

---

## 4. Estrutura de Pastas do MVP

```text
data/faces/portraits_fullbody_mvp/
├── 00_master/
│   ├── template_grid.png              # Guia de alinhamento 1408x2816
│   ├── master_fullbody.png            # Boneco-mestre (PNG sem perda)
│   ├── base_bald_fullbody.png         # Manequim careca sem barba/sobrancelha
│   └── body_skin_01.png               # Referência anatômica de corpo inteiro
├── 01_body/
│   └── body_skin_01.png               # Corpo sem cabeça/chuteiras (grayscale)
├── 02_heads/                          # 4 bases lisas sem feições (head_01..04)
├── 03_eyes/                           # 6 formatos (sclera + iris + eyelids)
├── 04_eyebrows/                       # 6 pares (grayscale)
├── 05_noses/                          # 6 formatos (grayscale)
├── 06_mouths/                         # 5 formatos (grayscale + lipmask)
├── 07_hair/                           # 12 estilos (hair_XX_front + hair_XX_back quando aplicável)
├── 08_beards/                         # 6 estilos (sem barba = nenhuma camada)
├── 09_kits/
│   ├── jerseys/                       # 5 camisas/golas + máscara RGB
│   ├── shorts/                        # 2 cortes + máscara RGB
│   ├── socks_boots/                   # 1 meião (+ máscara RGB) + 3 chuteiras
│   └── patterns/                      # stripes_mask, hoops_mask, sash_mask
├── 10_age/                            # 3 overlays de idade
├── _raw/                              # Saídas brutas PNG por categoria antes do registro
├── _tiles/                            # Tiles 1:1 canônicos de edição
├── _previews/                         # Contact sheets e testes de composição
└── export_webp_640x1280/              # Export final WebP + portrait_manifest.json
```

---

## 5. Passo a Passo + Prompts por Etapa (Estilo Oficial com Contorno Fino)

### Etapa 0 — Boneco-Mestre (`master_fullbody.png`)

- Proporção `1:2` (`1408 × 2816` PNG), pose frontal simétrica e fundo `#a6adb3`.

```text
Full-body front-facing symmetrical character art of a fictional 25-year-old male professional football player standing upright from head to toe, centered in a tall vertical 1:2 frame with generous empty margin above the head and below the boots. Neutral calm expression looking straight ahead, short brown hair rendered in soft grouped painterly locks, clean-shaven face, arms relaxed straight down at his sides with a clear gap between hands and hips, legs straight and feet parallel shoulder-width apart. Wearing a completely plain solid mid-dark grey short-sleeve matte jersey, plain mid-dark grey football shorts, plain mid-dark grey high socks pulled below the knees, and plain charcoal matte leather boots with no logos, stripes, or markings. High-detail semi-realistic digital sports game illustration with clean subtle thin dark-brown/charcoal outlines matching modern AAA sports strategy art, realistic human anatomy and athletic muscle shading, natural smooth skin tonal depth without harsh pores, authentic fabric folds and seams, soft diffused front ambient lighting with minimal gentle shadows, isolated cleanly on a flat solid uniform pale-grey background (#a6adb3).
```

### Etapa 1 — Manequim Careca (`base_bald_fullbody.png`)

```text
Edit this exact full-body semi-realistic digital illustration keeping the clean subtle thin dark outlines identical: completely bald smooth head, clean-shaven smooth jaw and upper lip, no eyebrows, plain smooth bare forehead and scalp. Keep the exact same face proportions, eyes, nose, lips, ears, neck, arms, hands, legs, plain mid-dark grey football kit, socks, boots, flat pale-grey background (#a6adb3), and soft diffused front ambient lighting without changing pose or framing.
```

### Etapa 2 — Corpo Base (`body_skin_01.png`)

- A referência `body_skin_01.png` possui o **corpo anatômico completo** (ombros, tórax, abdômen, braços, mãos, coxas e panturrilhas) alinhado ao pixel com `base_bald_fullbody.png`. No pipeline Python, removemos fundo `#a6adb3`, cabeça (`y < 555` com transição suave) e chuteiras (`y > 2430`), e convertemos para escala de cinza padronizada preservando os contornos finos.

### Etapa 3 — 4 Bases de Rosto Lisas (`head_01` .. `head_04`) — editando `bust_tile.png`

- **`head_01` (Padrão/Oval):** remover completamente olhos, nariz e boca do `bust_tile.png`, deixando um rosto liso de manequim mantendo contorno exato, orelhas, queixo, pescoço, gola e sombreamento suave.
- **`head_02` (Quadrado/Forte):** editar `head_01` para mandíbula e queixo mais largos/quadrados, mantendo olhos/orelhas/pescoço/fundo `#a6adb3` e **rosto completamente liso sem feições**.
- **`head_03` (Alongado/Fino):** editar `head_01` para rosto mais estreito e alongado com maçãs definidas, **completamente liso sem feições**.
- **`head_04` (Largo/Robusto):** editar `head_01` para rosto e pescoço mais cheios e robustos, **completamente liso sem feições**.

### Etapa 4 — 6 Formatos de Olhos (`eyes_01` .. `eyes_06`) — editando `bust_tile.png`

```text
Edit ONLY the eye region of this exact bald character illustration. Keep head silhouette, skin tone, ears, nose, mouth, neck, grey collar, flat #a6adb3 background, soft diffused frontal lighting, and clean subtle thin dark outlines completely unchanged. Neutral forward gaze, realistic semi-realistic painted eyes with soft catchlights, [TIPO], symmetrical.
```

1. `eyes_01`: `classic almond-shaped eyes, balanced proportions`
2. `eyes_02`: `narrow East Asian monolid eyes, gentle upper eyelid fold`
3. `eyes_03`: `slightly wider rounded eyes, open alert gaze`
4. `eyes_04`: `deep-set intense eyes, subtle shadowed upper crease`
5. `eyes_05`: `hooded eyes with slightly heavier upper eyelids`
6. `eyes_06`: `slightly smaller sharp eyes, subtle downward outer corner`

### Etapa 5 — 6 Sobrancelhas (`brow_01` .. `brow_06`) — editando `bust_tile.png`

```text
Edit ONLY the eyebrows on this exact bald character illustration, keeping skin, eyes, nose, mouth, ears, neck, shirt collar, #a6adb3 background, lighting, and clean thin dark outlines completely unchanged. Clean grouped painterly hair strokes in neutral dark charcoal grey (#30343a), [TIPO], symmetrical.
```

1. `brow_01`: `medium thickness natural straight eyebrows`
2. `brow_02`: `thick bold straight eyebrows, dense shape`
3. `brow_03`: `thin slightly arched eyebrows, clean contour`
4. `brow_04`: `angled sharp eyebrows, slightly furrowed athletic look`
5. `brow_05`: `bushy rugged eyebrows, natural unshaped texture`
6. `brow_06`: `soft rounded eyebrows, medium-thin density`

### Etapa 6 — 6 Narizes (`nose_01` .. `nose_06`) — editando `bust_tile.png`

```text
Edit ONLY the nose region of this exact bald character illustration. Match the exact skin tone, clean subtle thin dark outlines, semi-realistic painted shading, and soft diffused frontal lighting. Keep everything else identical, strictly symmetrical straight-on view, [TIPO].
```

1. `nose_01`: `straight medium-width nose, balanced bridge`
2. `nose_02`: `narrow sharp nose with defined thin bridge`
3. `nose_03`: `broad flat-bridge nose with wider nostrils`
4. `nose_04`: `prominent slightly wide athletic nose, rounded tip`
5. `nose_05`: `short compact nose with soft bridge`
6. `nose_06`: `slightly upturned small-medium nose, narrow tip`

### Etapa 7 — 5 Bocas (`mouth_01` .. `mouth_05`) — editando `bust_tile.png`

```text
Edit ONLY the lips and mouth area of this exact bald character illustration. Closed mouth, neutral calm expression, no teeth, matching exact skin tone, clean subtle thin dark outlines, and soft diffused frontal lighting. Keep everything else identical, [TIPO].
```

1. `mouth_01`: `medium balanced lips, natural calm shape`
2. `mouth_02`: `thin straight lips, determined expression`
3. `mouth_03`: `fuller thick lips, well-defined Cupid's bow`
4. `mouth_04`: `wide mouth with medium-thin lips`
5. `mouth_05`: `compact small mouth with slightly fuller lower lip`

### Etapa 8 — 12 Cabelos (`hair_01` .. `hair_12`) — editando `bust_tile.png`

- `hair_04` (social clássico) é extraído diretamente do `master_fullbody.png` aprovado.

```text
Edit ONLY the hair onto this exact bald character illustration. Keep face, eyes, nose, mouth, ears, neck, shoulders, grey jersey collar, and flat pale-grey background (#a6adb3) identical. Semi-realistic digital sports game illustration matching the exact clean subtle thin dark outlines of the base art, soft grouped painterly hair locks (no messy stray single hairs), neutral dark charcoal grey color (#30343a), soft diffused frontal lighting, [ESTILO].
```

1. `hair_01`: `very short uniform military buzz cut with clean hairline`
2. `hair_02`: `short receding hairline haircut, thinning at the temples, veteran footballer look`
3. `hair_03`: `short modern skin fade on sides, slightly textured short top`
4. `hair_04`: `neat classic short side-parted straight hair` _(extraído de `master_fullbody.png`)_
5. `hair_05`: `short-medium textured messy fringe swept slightly to one side`
6. `hair_06`: `medium length hair combed neatly straight back (slick back)`
7. `hair_07`: `medium wavy hair parted in the middle, reaching just above the collar`
8. `hair_08`: `short tight curls with tapered sides`
9. `hair_09`: `rounded well-shaped short-medium afro hairstyle, dense coily texture`
10. `hair_10`: `neat cornrow braids running straight back, clean scalp parts`
11. `hair_11`: `short-medium neat dreadlocks resting slightly back from forehead`
12. `hair_12`: `long hair tied back neatly into a sleek top bun, clean hairline`

### Etapa 9 — 6 Barbas (`beard_01` .. `beard_06`) — editando `bust_tile.png`

```text
Edit ONLY facial hair onto the lower face of this exact bald character illustration. Keep eyes, nose, ears, neck, shoulders, grey jersey collar, flat #a6adb3 background, lighting, and clean subtle thin dark outlines completely identical. Soft painterly hair blocks in neutral dark charcoal grey (#30343a), [ESTILO].
```

1. `beard_01`: `very light stubble shadow (five o'clock shadow) across jaw and upper lip`
2. `beard_02`: `short neatly trimmed boxed beard and mustache`
3. `beard_03`: `full thick medium-length beard, cleanly shaped cheek line`
4. `beard_04`: `classic trimmed goatee connected to a neat mustache, clean cheeks`
5. `beard_05`: `clean thick mustache only, clean-shaven jaw and cheeks`
6. `beard_06`: `short chin strap beard framing the jawline without mustache`

### Etapa 10 — Uniforme e Chuteiras (`torso_tile.png`, `shorts_tile.png`, `boots_tile.png`)

- **Camisas:** `kit_01` extraído de `base_bald_fullbody.png`; `kit_02..05` editados sobre `torso_tile.png` em cinza médio-escuro fosco (`#6f757b`), sem escudos/logos/listras:
  - `kit_01`: gola careca manga curta _(extraído)_
  - `kit_02`: gola V clássica manga curta
  - `kit_03`: gola polo retrô dobrada manga curta
  - `kit_04`: gola padre (mandarin collar) manga curta
  - `kit_05`: gola careca **manga longa** cobrindo os antebraços até os punhos
- **Calções:** `shorts_01` extraído de `base_bald_fullbody.png`; `shorts_02` editado sobre `shorts_tile.png` (corte atlético levemente mais curto com abertura lateral).
- **Meiões e Chuteiras:** `socks_01` e `boots_01` extraídos de `base_bald_fullbody.png`; `boots_02` (clássica branca/cinza-claro) e `boots_03` (moderna cano alto grafite) editados sobre `boots_tile.png`.
- **Padrões de camisa (`09_kits/patterns/`):** `stripes_mask.png`, `hoops_mask.png` e `sash_mask.png` alinhados ao tronco para integração direta com `KitStyle` (`solid`, `stripes`, `hoops`, `sash`) de `@stadion-engine/graphics`.

### Etapa 11 — 3 Overlays de Idade (`age_01` .. `age_03`) — editando `bust_tile.png`

- `age_01` _(26–30)_: linhas sutis no canto dos olhos e sulco nasolabial suave.
- `age_02` _(31–34)_: linhas finas na testa + olheiras discretas + sulcos mais marcados.
- `age_03` _(35+)_: rugas moderadas na testa/olhos + textura de pele levemente mais madura.

---

## 6. Checklist de Pós-Processamento e QA

1. **Alinhamento:** todas as peças passam por auto-registro via correlação de bordas nas âncoras e conferência sobre `template_grid.png`.
2. **Defringe / limpeza de alfa:** remoção de halo `#a6adb3` em todas as bordas sobre UI escura (`#121212`).
3. **Normalização de pele:** luminância das bordas de `head_01..04`, `eyes_eyelids`, `nose` e `mouth` normalizada contra `body_skin_01` e `head_01`.
4. **Teste de Gradient Map (3 extremos):** pele clara rosada (`fair_rosy`), média/parda (`tan_warm`) e negra escura (`dark_ebony`) — rosto, pescoço, braços e pernas devem ficar no mesmo tom exato, com `sclera` e `iris` preservados.
5. **Teste de recorte automático (`crop`):** validar cards de busto `top center` nítidos.
6. **Exportação:** WebP `640 × 1280` (qualidade 90 com transparência) + `portrait_manifest.json` verificado.
