#!/usr/bin/env python3
"""
Stadion Engine — Modular Full-Body Portrait Pipeline (MVP)
Uses only Pillow + numpy.

Subcommands:
  init-masters                 Convert source JPEGs to lossless PNGs, create template_grid.png & 1:1 tiles
  extract-base                 Extract body_skin_01, kit_01, shorts_01, socks_01, boots_01, hair_04, patterns
  process-raw <cat> <id>       Resize, auto-register, extract & normalize a generated raw tile
  compose [options]            Composite a player portrait (full-body + optional bust crop)
  qa-sheet <kind>              Generate QA contact sheets under _previews/
  export [--verify]            Export all validated assets to 640x1280 WebP + portrait_manifest.json
"""

from __future__ import annotations

import argparse
import collections
import json
import os
import shutil
import sys
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

# ---------------------------------------------------------------------------
# Constants & Canonical Geometry (1408 x 2816 master canvas)
# ---------------------------------------------------------------------------

FACES_DIR = Path(__file__).resolve().parent.parent
MVP_DIR = FACES_DIR / "portraits_fullbody_mvp"
RAW_DIR = MVP_DIR / "_raw"
TILES_DIR = MVP_DIR / "_tiles"
PREVIEWS_DIR = MVP_DIR / "_previews"
EXPORT_DIR = MVP_DIR / "export_webp_640x1280"
DESKTOP_PORTRAITS_DIR = FACES_DIR.parent.parent / "apps" / "desktop" / "public" / "portraits"

MASTER_W = 1408
MASTER_H = 2816
EXPORT_W = 640
EXPORT_H = 1280

# Measured uniform pale-grey studio background (#a6adb3)
BG_RGB = np.array([166.6, 173.3, 179.7], dtype=np.float32)

# Measured anchor grid on 1408x2816
ANCHORS_1408 = {
    "center_x": 704,
    "hair_top": 200,
    "bald_top": 236,
    "eyes_y": 403,
    "nose_base_y": 468,
    "mouth_y": 504,
    "chin_y": 577,
    "collar_center_y": 675,
    "shoulders_y": 715,
    "jersey_hem_y": 1510,
    "fingertips_y": 1689,
    "shorts_hem_y": 1882,
    "socks_top_y": 2038,
    "boots_sole_y": 2663,
}

# Bust crop box (top-center portrait for cards/lists)
BUST_CROP_1408 = (352, 120, 1056, 824)  # 704 x 704
# Profile 3/4 crop box (head down to shorts hem / upper thighs, preserving arms/hands)
PROFILE_CROP_1408 = (290, 110, 1118, 1900)  # 828 x 1790

# Canonical 1:1 editing tiles: (x0, y0, x1, y1)
TILE_BOXES: Dict[str, Tuple[int, int, int, int]] = {
    "bust": (288, 80, 1120, 912),       # 832 x 832
    "torso": (144, 520, 1264, 1640),    # 1120 x 1120
    "shorts": (288, 1260, 1120, 2092),  # 832 x 832
    "boots": (288, 1884, 1120, 2716),   # 832 x 832
}

CATEGORY_TO_TILE: Dict[str, str] = {
    "heads": "bust",
    "eyes": "bust",
    "eyebrows": "bust",
    "noses": "bust",
    "mouths": "bust",
    "hair": "bust",
    "beards": "bust",
    "age": "bust",
    "jerseys": "torso",
    "shorts": "shorts",
    "boots": "boots",
}

CATEGORY_OUT_DIR: Dict[str, Path] = {
    "body": MVP_DIR / "01_body",
    "heads": MVP_DIR / "02_heads",
    "eyes": MVP_DIR / "03_eyes",
    "eyebrows": MVP_DIR / "04_eyebrows",
    "noses": MVP_DIR / "05_noses",
    "mouths": MVP_DIR / "06_mouths",
    "hair": MVP_DIR / "07_hair",
    "beards": MVP_DIR / "08_beards",
    "jerseys": MVP_DIR / "09_kits" / "jerseys",
    "shorts": MVP_DIR / "09_kits" / "shorts",
    "socks_boots": MVP_DIR / "09_kits" / "socks_boots",
    "boots": MVP_DIR / "09_kits" / "socks_boots",
    "patterns": MVP_DIR / "09_kits" / "patterns",
    "age": MVP_DIR / "10_age",
}

# ---------------------------------------------------------------------------
# Color Palettes (Gradient Maps)
# Stop 0.0 is warm deep sepia/espresso so thin dark outlines stay crisp.
# ---------------------------------------------------------------------------

SKIN_PRESETS: Dict[str, Dict] = {
    "porcelain_rosy": {
        "label": "Porcelana Rosada",
        "stops": [
            (0.00, (60, 38, 32)),
            (0.32, (134, 88, 76)),
            (0.55, (210, 160, 142)),
            (0.75, (238, 200, 184)),
            (1.00, (254, 232, 222)),
        ],
        "lip_tint": (188, 114, 114),
        "lip_strength": 0.40,
    },
    "fair_rosy": {
        "label": "Clara Rosada",
        "stops": [
            (0.00, (54, 34, 28)),
            (0.32, (124, 80, 68)),
            (0.55, (198, 146, 126)),
            (0.75, (230, 188, 168)),
            (1.00, (250, 224, 210)),
        ],
        "lip_tint": (182, 108, 106),
        "lip_strength": 0.42,
    },
    "light_neutral": {
        "label": "Clara Neutra",
        "stops": [
            (0.00, (50, 32, 24)),
            (0.32, (116, 76, 58)),
            (0.55, (192, 144, 114)),
            (0.75, (226, 186, 156)),
            (1.00, (246, 220, 196)),
        ],
        "lip_tint": (176, 104, 96),
        "lip_strength": 0.40,
    },
    "light_warm": {
        "label": "Clara Quente",
        "stops": [
            (0.00, (48, 30, 22)),
            (0.32, (112, 74, 52)),
            (0.55, (186, 138, 102)),
            (0.75, (220, 178, 140)),
            (1.00, (242, 212, 180)),
        ],
        "lip_tint": (170, 98, 88),
        "lip_strength": 0.41,
    },
    "olive_light": {
        "label": "Oliva Clara",
        "stops": [
            (0.00, (46, 30, 22)),
            (0.32, (108, 72, 50)),
            (0.55, (180, 138, 100)),
            (0.75, (214, 176, 136)),
            (1.00, (238, 208, 174)),
        ],
        "lip_tint": (164, 96, 86),
        "lip_strength": 0.41,
    },
    "medium_olive": {
        "label": "Média Oliva",
        "stops": [
            (0.00, (44, 28, 20)),
            (0.32, (102, 68, 46)),
            (0.55, (172, 128, 92)),
            (0.75, (206, 166, 126)),
            (1.00, (232, 200, 164)),
        ],
        "lip_tint": (158, 92, 82),
        "lip_strength": 0.42,
    },
    "tan_golden": {
        "label": "Bronzeada Dourada",
        "stops": [
            (0.00, (42, 26, 18)),
            (0.32, (98, 62, 40)),
            (0.55, (166, 118, 80)),
            (0.75, (204, 158, 114)),
            (1.00, (230, 190, 148)),
        ],
        "lip_tint": (148, 82, 74),
        "lip_strength": 0.43,
    },
    "tan_warm": {
        "label": "Parda Quente",
        "stops": [
            (0.00, (38, 22, 15)),
            (0.32, (92, 56, 36)),
            (0.55, (158, 108, 74)),
            (0.75, (196, 146, 106)),
            (1.00, (224, 180, 140)),
        ],
        "lip_tint": (138, 74, 68),
        "lip_strength": 0.44,
    },
    "caramel_deep": {
        "label": "Caramelo Profundo",
        "stops": [
            (0.00, (34, 20, 13)),
            (0.32, (80, 48, 30)),
            (0.55, (140, 92, 62)),
            (0.75, (178, 128, 92)),
            (1.00, (208, 162, 124)),
        ],
        "lip_tint": (124, 68, 62),
        "lip_strength": 0.45,
    },
    "brown_medium": {
        "label": "Marrom Média",
        "stops": [
            (0.00, (30, 18, 12)),
            (0.32, (72, 42, 28)),
            (0.55, (128, 84, 56)),
            (0.75, (166, 118, 86)),
            (1.00, (198, 152, 116)),
        ],
        "lip_tint": (116, 65, 60),
        "lip_strength": 0.46,
    },
    "brown_deep": {
        "label": "Negra Média",
        "stops": [
            (0.00, (28, 16, 11)),
            (0.32, (66, 38, 26)),
            (0.55, (118, 76, 52)),
            (0.75, (156, 108, 78)),
            (1.00, (190, 142, 108)),
        ],
        "lip_tint": (110, 62, 58),
        "lip_strength": 0.46,
    },
    "dark_ebony": {
        "label": "Negra Escura",
        "stops": [
            (0.00, (18, 12, 10)),
            (0.32, (44, 28, 22)),
            (0.55, (82, 54, 40)),
            (0.75, (118, 82, 64)),
            (1.00, (154, 114, 92)),
        ],
        "lip_tint": (88, 52, 52),
        "lip_strength": 0.48,
    },
}

HAIR_PRESETS: Dict[str, List[Tuple[float, Tuple[int, int, int]]]] = {
    "jet_black": [(0.0, (8, 8, 12)), (0.45, (20, 22, 28)), (0.80, (48, 52, 62)), (1.0, (94, 98, 112))],
    "black": [(0.0, (14, 14, 18)), (0.45, (30, 32, 38)), (0.80, (66, 70, 80)), (1.0, (118, 122, 134))],
    "dark_brown": [(0.0, (24, 16, 12)), (0.45, (58, 38, 26)), (0.80, (108, 74, 52)), (1.0, (162, 122, 92))],
    "chestnut": [(0.0, (36, 20, 12)), (0.45, (88, 50, 28)), (0.80, (148, 92, 52)), (1.0, (198, 142, 92))],
    "light_brown": [(0.0, (48, 32, 18)), (0.45, (110, 76, 44)), (0.80, (168, 124, 78)), (1.0, (214, 174, 126))],
    "dirty_blonde": [(0.0, (62, 46, 24)), (0.45, (132, 102, 58)), (0.80, (188, 154, 98)), (1.0, (226, 198, 146))],
    "blonde": [(0.0, (74, 54, 26)), (0.45, (152, 116, 62)), (0.80, (212, 178, 110)), (1.0, (244, 222, 166))],
    "ginger": [(0.0, (56, 22, 10)), (0.45, (128, 52, 24)), (0.80, (192, 92, 46)), (1.0, (232, 148, 96))],
    "salt_pepper": [(0.0, (22, 24, 28)), (0.45, (64, 68, 74)), (0.80, (132, 136, 144)), (1.0, (198, 202, 208))],
    "grey_veteran": [(0.0, (34, 36, 40)), (0.45, (92, 96, 102)), (0.80, (164, 168, 174)), (1.0, (224, 226, 230))],
}

EYE_COLORS: Dict[str, Tuple[int, int, int]] = {
    "deep_brown": (46, 30, 22),
    "dark_brown": (66, 44, 30),
    "brown": (94, 64, 38),
    "hazel": (118, 92, 52),
    "amber": (152, 106, 48),
    "green": (78, 116, 84),
    "blue_grey": (88, 112, 132),
    "blue": (72, 118, 164),
}

PATTERN_STYLES: List[str] = [
    "solid",
    "stripes",
    "hoops",
    "sash",
    "pinstripes",
    "half_split",
    "chest_band",
    "chevron",
    "contrast_sleeves",
]

ASSET_META: Dict[str, Dict] = {
    "head_01": {"tags": ["oval", "balanced"]},
    "head_02": {"tags": ["square", "strong_jaw"]},
    "head_03": {"tags": ["elongated", "slim"]},
    "head_04": {"tags": ["broad", "robust"]},
    "eyes_01": {"tags": ["almond", "balanced"]},
    "eyes_02": {"tags": ["monolid", "narrow", "east_asia"]},
    "eyes_03": {"tags": ["rounded", "wide"]},
    "eyes_04": {"tags": ["deep_set", "intense"]},
    "eyes_05": {"tags": ["hooded"]},
    "eyes_06": {"tags": ["sharp", "small"]},
    "hair_01": {"texture": "buzz", "tags": ["short", "buzz"]},
    "hair_02": {"texture": "straight", "tags": ["short", "receding", "veteran"], "minAge": 27},
    "hair_03": {"texture": "straight", "tags": ["short", "fade"]},
    "hair_04": {"texture": "straight", "tags": ["short", "classic"]},
    "hair_05": {"texture": "wavy", "tags": ["medium", "textured"]},
    "hair_06": {"texture": "straight", "tags": ["medium", "slick_back"]},
    "hair_07": {"texture": "wavy", "tags": ["medium", "long"]},
    "hair_08": {"texture": "curly", "tags": ["short", "curly"]},
    "hair_09": {"texture": "coily", "tags": ["afro", "coily"]},
    "hair_10": {"texture": "coily", "tags": ["braids", "cornrows", "coily"]},
    "hair_11": {"texture": "coily", "tags": ["dreads", "coily"]},
    "hair_12": {"texture": "straight", "tags": ["long", "bun"]},
    "beard_01": {"tags": ["stubble"], "minAge": 18},
    "beard_02": {"tags": ["boxed", "short"], "minAge": 20},
    "beard_03": {"tags": ["full"], "minAge": 22},
    "beard_04": {"tags": ["goatee"], "minAge": 20},
    "beard_05": {"tags": ["mustache"], "minAge": 21},
    "beard_06": {"tags": ["chin_strap"], "minAge": 19},
    "age_01": {"tags": ["light_age"], "minAge": 26},
    "age_02": {"tags": ["mature"], "minAge": 31},
    "age_03": {"tags": ["veteran"], "minAge": 35},
}

# ---------------------------------------------------------------------------
# Pure-numpy / Pillow helpers
# ---------------------------------------------------------------------------

def to_luma(rgb: np.ndarray) -> np.ndarray:
    """Rec.709 luminance float32 [0..255]."""
    f = rgb.astype(np.float32)
    return 0.2126 * f[..., 0] + 0.7152 * f[..., 1] + 0.0722 * f[..., 2]


def saturation(rgb: np.ndarray) -> np.ndarray:
    f = rgb.astype(np.float32)
    return f.max(axis=-1) - f.min(axis=-1)


def blur_mask(mask: np.ndarray, radius: float) -> np.ndarray:
    """Gaussian blur a float [0..1] 2D mask using Pillow."""
    u8 = np.clip(mask * 255.0, 0, 255).astype(np.uint8)
    im = Image.fromarray(u8, mode="L")
    if radius > 0:
        im = im.filter(ImageFilter.GaussianBlur(radius=radius))
    return np.asarray(im, dtype=np.float32) / 255.0


def morph_dilate(mask: np.ndarray, size: int = 3) -> np.ndarray:
    if size <= 1:
        return mask
    u8 = (mask.astype(np.uint8)) * 255
    im = Image.fromarray(u8, mode="L").filter(ImageFilter.MaxFilter(size=size))
    return np.asarray(im) > 127


def morph_erode(mask: np.ndarray, size: int = 3) -> np.ndarray:
    if size <= 1:
        return mask
    u8 = (mask.astype(np.uint8)) * 255
    im = Image.fromarray(u8, mode="L").filter(ImageFilter.MinFilter(size=size))
    return np.asarray(im) > 127


def morph_open(mask: np.ndarray, size: int = 3) -> np.ndarray:
    return morph_dilate(morph_erode(mask, size), size)


def morph_close(mask: np.ndarray, size: int = 3) -> np.ndarray:
    return morph_erode(morph_dilate(mask, size), size)


def border_flood_fill_bg(rgb: np.ndarray, tol: float = 22.0, bg_rgb: Optional[np.ndarray] = None) -> np.ndarray:
    """
    Identify exterior studio background connected to the image borders.
    Uses a fast iterative BFS on a downsampled mask (or full-res scanline) so
    interior grey clothes/whites matching the background stay intact.
    """
    h, w = rgb.shape[:2]
    if bg_rgb is None:
        # Sample corners median for robustness if generated tile shifted BG slightly
        patches = [
            rgb[:16, :16].reshape(-1, 3),
            rgb[:16, -16:].reshape(-1, 3),
            rgb[-16:, :16].reshape(-1, 3),
            rgb[-16:, -16:].reshape(-1, 3),
        ]
        bg_rgb = np.median(np.concatenate(patches, axis=0), axis=0).astype(np.float32)

    dist = np.sqrt(((rgb.astype(np.float32) - bg_rgb) ** 2).sum(axis=-1))
    is_bg_cand = dist < tol

    # Flood fill from all 4 borders via numpy BFS dilation (very fast with Pillow MaxFilter)
    seed = np.zeros((h, w), dtype=bool)
    seed[0, :] = is_bg_cand[0, :]
    seed[-1, :] = is_bg_cand[-1, :]
    seed[:, 0] = is_bg_cand[:, 0]
    seed[:, -1] = is_bg_cand[:, -1]

    # Do coarse-to-fine flood fill for speed on large images
    # At full res, a 1024px image takes ~10-30 iterations if we use downsample seed
    ds = 4
    cand_ds = (
        Image.fromarray((is_bg_cand.astype(np.uint8) * 255), mode="L")
        .resize((max(1, w // ds), max(1, h // ds)), Image.Resampling.NEAREST)
    )
    c_arr = np.asarray(cand_ds) > 127
    ch, cw = c_arr.shape
    vis = np.zeros((ch, cw), dtype=bool)
    q = collections.deque()
    for x in range(cw):
        if c_arr[0, x]:
            vis[0, x] = True
            q.append((0, x))
        if c_arr[ch - 1, x]:
            vis[ch - 1, x] = True
            q.append((ch - 1, x))
    for y in range(ch):
        if c_arr[y, 0] and not vis[y, 0]:
            vis[y, 0] = True
            q.append((y, 0))
        if c_arr[y, cw - 1] and not vis[y, cw - 1]:
            vis[y, cw - 1] = True
            q.append((y, cw - 1))
    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < ch and 0 <= nx < cw and not vis[ny, nx] and c_arr[ny, nx]:
                vis[ny, nx] = True
                q.append((ny, nx))

    # Upsample & refine inside full-res candidate mask for exact edges
    vis_full = (
        np.asarray(
            Image.fromarray((vis.astype(np.uint8) * 255), mode="L").resize((w, h), Image.Resampling.NEAREST)
        )
        > 127
    )
    # Only 3 dilation passes at full-res (sufficient to bridge ds=4 grid edges and 5x faster)
    bg = (vis_full | seed) & is_bg_cand
    for _ in range(3):
        nxt = morph_dilate(bg, 5) & is_bg_cand
        if np.array_equal(nxt, bg):
            break
        bg = nxt

    return bg, dist, bg_rgb


def estimate_bg_and_matte(
    rgb: np.ndarray,
    tol_low: float = 12.0,
    tol_high: float = 28.0,
    fill_interior_gaps: bool = True,
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Returns (defringed_rgb_uint8, alpha_float32 [0..1]).
    Handles enclosed studio-grey gaps (like between fingers or arms & torso).
    """
    bg_ext, dist, bg_rgb = border_flood_fill_bg(rgb, tol=tol_high)
    bg_mask = bg_ext.copy()

    if fill_interior_gaps:
        # Enclosed very-tight studio-grey pockets (between arms & hips, between fingers)
        # Note: jersey/shorts are darker mid-dark grey (RGB ~85-115, dist > 75 from #a6adb3)
        tight_bg = dist < 11.0
        # Keep only pockets that are flat/low-gradient to avoid cutting specular cloth highlights
        luma = to_luma(rgb)
        gx = np.abs(np.diff(luma, axis=1, prepend=luma[:, :1]))
        gy = np.abs(np.diff(luma, axis=0, prepend=luma[:1, :]))
        flat_bg = tight_bg & ((gx + gy) < 6.0)
        bg_mask = bg_ext | flat_bg

    # Soft ramp near background boundary only
    near_bg = morph_dilate(bg_mask, 5)
    alpha = np.ones(rgb.shape[:2], dtype=np.float32)
    alpha[bg_mask] = 0.0
    edge = near_bg & (~bg_mask)
    # Ramp alpha smoothly on edge pixels based on color distance
    edge_a = np.clip((dist - tol_low) / max(1.0, tol_high - tol_low), 0.0, 1.0)
    alpha[edge] = np.minimum(alpha[edge], edge_a[edge])

    # Slight clean-up: remove stray 1px specks in alpha
    fg_solid = alpha > 0.05
    # Defringe RGB on semi-transparent border pixels
    out_rgb = rgb.astype(np.float32).copy()
    semi = (alpha > 0.02) & (alpha < 0.98)
    if semi.any():
        a_exp = alpha[semi, None]
        recovered = (out_rgb[semi] - (1.0 - a_exp) * bg_rgb) / np.maximum(a_exp, 0.25)
        out_rgb[semi] = np.clip(recovered, 0, 255)
    # Clamp completely transparent pixels to nearest clean dark color to prevent halo on bilinear resize
    zero = alpha <= 0.02
    if zero.any() and fg_solid.any():
        # Fill transparent RGB softly with eroded interior edge? Simpler: darken slightly toward neutral
        out_rgb[zero] = out_rgb[zero] * 0.0

    return np.clip(out_rgb, 0, 255).astype(np.uint8), alpha


def premult_resize(im: Image.Image, size: Tuple[int, int]) -> Image.Image:
    """Resize RGBA image using premultiplied alpha so dark/transparent borders never halo."""
    if im.mode != "RGBA":
        return im.resize(size, Image.Resampling.LANCZOS)
    arr = np.asarray(im, dtype=np.float32)
    a = arr[..., 3:4] / 255.0
    arr[..., :3] *= a
    # Resize premultiplied channels separately via Pillow float? Use uint8 premult is clean
    pm = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGBA").resize(
        size, Image.Resampling.LANCZOS
    )
    pm_arr = np.asarray(pm, dtype=np.float32)
    pa = pm_arr[..., 3:4] / 255.0
    rgb = np.where(pa > 0.004, pm_arr[..., :3] / np.maximum(pa, 0.004), 0.0)
    out = np.concatenate([np.clip(rgb, 0, 255), np.clip(pm_arr[..., 3:4], 0, 255)], axis=-1)
    return Image.fromarray(out.astype(np.uint8), mode="RGBA")


def edge_map(rgb: np.ndarray) -> np.ndarray:
    g = to_luma(rgb)
    gx = np.abs(np.diff(g, axis=1, append=g[:, -1:]))
    gy = np.abs(np.diff(g, axis=0, append=g[-1:, :]))
    return gx + gy


def register_tile(
    ref_rgb: np.ndarray,
    cand_rgb: np.ndarray,
    anchor_mask: np.ndarray,
    max_shift: int = 24,
) -> Tuple[np.ndarray, Tuple[int, int], float]:
    """
    Align cand_rgb onto ref_rgb by maximizing edge-map correlation inside anchor_mask.
    Returns (shifted_cand_rgb, (dx, dy), best_corr).
    """
    h, w = ref_rgb.shape[:2]
    er = edge_map(ref_rgb)
    ec = edge_map(cand_rgb)

    # Downsample 2x for fast search
    ds = 2
    er2 = er[::ds, ::ds]
    ec2 = ec[::ds, ::ds]
    am2 = anchor_mask[::ds, ::ds]

    ms2 = max_shift // ds
    # Crop safe margin inside am2
    sy0, sy1 = ms2, er2.shape[0] - ms2
    sx0, sx1 = ms2, er2.shape[1] - ms2
    m = am2[sy0:sy1, sx0:sx1]
    if m.sum() < 100:
        return cand_rgb, (0, 0), 1.0

    rv = er2[sy0:sy1, sx0:sx1][m]
    rv_c = rv - rv.mean()
    rv_n = np.linalg.norm(rv_c) + 1e-6

    def corr_at(dy2: int, dx2: int) -> float:
        cv = ec2[sy0 - dy2 : sy1 - dy2, sx0 - dx2 : sx1 - dx2][m]
        cv_c = cv - cv.mean()
        return float(np.dot(rv_c, cv_c) / (rv_n * (np.linalg.norm(cv_c) + 1e-6)))

    best = (0, 0, corr_at(0, 0))
    for dy2 in range(-ms2, ms2 + 1, 2):
        for dx2 in range(-ms2, ms2 + 1, 2):
            c = corr_at(dy2, dx2)
            if c > best[2]:
                best = (dx2, dy2, c)

    bx2, by2 = best[0], best[1]
    for dy2 in range(max(-ms2, by2 - 2), min(ms2, by2 + 2) + 1):
        for dx2 in range(max(-ms2, bx2 - 2), min(ms2, bx2 + 2) + 1):
            c = corr_at(dy2, dx2)
            if c > best[2]:
                best = (dx2, dy2, c)

    # Full-res fine refinement (+-2 px)
    bx, by = best[0] * ds, best[1] * ds
    sy0f, sy1f = max_shift, h - max_shift
    sx0f, sx1f = max_shift, w - max_shift
    mf = anchor_mask[sy0f:sy1f, sx0f:sx1f]
    rvf = er[sy0f:sy1f, sx0f:sx1f][mf]
    rvf_c = rvf - rvf.mean()
    rvf_n = np.linalg.norm(rvf_c) + 1e-6

    best_f = (bx, by, -1.0)
    for dy in range(max(-max_shift, by - 2), min(max_shift, by + 2) + 1):
        for dx in range(max(-max_shift, bx - 2), min(max_shift, bx + 2) + 1):
            cvf = ec[sy0f - dy : sy1f - dy, sx0f - dx : sx1f - dx][mf]
            cvf_c = cvf - cvf.mean()
            c = float(np.dot(rvf_c, cvf_c) / (rvf_n * (np.linalg.norm(cvf_c) + 1e-6)))
            if c > best_f[2]:
                best_f = (dx, dy, c)

    dx, dy, best_corr = best_f
    if dx == 0 and dy == 0:
        return cand_rgb, (0, 0), best_corr

    # Shift using border-pad fill with corner BG color
    bg_fill = np.median(cand_rgb[:10, :10].reshape(-1, 3), axis=0).astype(np.uint8)
    out = np.empty_like(cand_rgb)
    out[:, :] = bg_fill
    src_y0 = max(0, -dy)
    src_y1 = min(h, h - dy)
    src_x0 = max(0, -dx)
    src_x1 = min(w, w - dx)
    dst_y0 = max(0, dy)
    dst_y1 = min(h, h + dy)
    dst_x0 = max(0, dx)
    dst_x1 = min(w, w + dx)
    out[dst_y0:dst_y1, dst_x0:dst_x1] = cand_rgb[src_y0:src_y1, src_x0:src_x1]
    return out, (dx, dy), best_corr


def normalize_skin_to_gray(rgb: np.ndarray, ref_mean: float = 158.0, mask: Optional[np.ndarray] = None) -> np.ndarray:
    """
    Convert skin RGB to standardized grayscale where mean skin matches ref_mean (~158),
    preserving dark thin outlines (<80) cleanly.
    """
    g = to_luma(rgb)
    if mask is not None and mask.sum() > 50:
        vals = g[mask]
        # Focus on mid-skin pixels (exclude dark outlines)
        skin_mid = vals[vals > 85]
        if skin_mid.size > 30:
            cur = float(np.median(skin_mid))
            # Gentle gain anchored near 0 so dark outlines don't lift
            gain = np.clip(ref_mean / max(cur, 40.0), 0.78, 1.28)
            g = g * gain
    return np.clip(g, 0, 255).astype(np.uint8)


def save_gray_rgba(path: Path, gray: np.ndarray, alpha: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    g8 = np.clip(gray, 0, 255).astype(np.uint8)
    a8 = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    rgba = np.stack([g8, g8, g8, a8], axis=-1)
    Image.fromarray(rgba, mode="RGBA").save(path, format="PNG")


def save_rgb_rgba(path: Path, rgb: np.ndarray, alpha: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    a8 = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    rgba = np.concatenate([np.clip(rgb, 0, 255).astype(np.uint8), a8[..., None]], axis=-1)
    Image.fromarray(rgba, mode="RGBA").save(path, format="PNG")


def place_in_canvas(tile_arr: np.ndarray, tile_name: str, fill_value: float = 0.0) -> np.ndarray:
    x0, y0, x1, y1 = TILE_BOXES[tile_name]
    shape = (MASTER_H, MASTER_W) + tile_arr.shape[2:]
    canvas = np.full(shape, fill_value, dtype=tile_arr.dtype)
    canvas[y0:y1, x0:x1] = tile_arr
    return canvas


def load_master_rgb(name: str) -> np.ndarray:
    p = MVP_DIR / "00_master" / f"{name}.png"
    if not p.exists():
        raise FileNotFoundError(f"Missing master PNG: {p}. Run init-masters first.")
    return np.asarray(Image.open(p).convert("RGB"))


def load_layer_rgba(path: Path) -> np.ndarray:
    return np.asarray(Image.open(path).convert("RGBA"))


def elliptical_feather(h: int, w: int, cx: float, cy: float, rx: float, ry: float, feather: float = 0.28) -> np.ndarray:
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    r = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2)
    inner = 1.0 - feather
    m = np.clip((1.0 - r) / max(feather, 1e-4), 0.0, 1.0)
    # Smoothstep
    return m * m * (3.0 - 2.0 * m)


def match_border_luma(cand_luma: np.ndarray, ref_luma: np.ndarray, region_mask: np.ndarray) -> np.ndarray:
    """
    Scale/offset cand_luma smoothly so its outer ring matches ref_luma median/std.
    Prevents visible seams on eyes_eyelids, nose, and mouth patches over head_01.
    """
    inner = morph_erode(region_mask, 11)
    ring = region_mask & (~inner)
    if ring.sum() < 40:
        return cand_luma
    # Exclude dark outline pixels from skin matching
    c_vals = cand_luma[ring]
    r_vals = ref_luma[ring]
    valid = (c_vals > 95) & (r_vals > 95)
    if valid.sum() < 20:
        valid = np.ones_like(c_vals, dtype=bool)
    c_med = float(np.median(c_vals[valid]))
    r_med = float(np.median(r_vals[valid]))
    diff = np.clip(r_med - c_med, -35.0, 35.0)
    # Apply stronger offset near skin mids, zero offset at very dark outlines
    weight = np.clip((cand_luma - 45.0) / 80.0, 0.0, 1.0)
    return np.clip(cand_luma + diff * weight, 0.0, 255.0)


def apply_gradient_map_rgb(gray_luma: np.ndarray, stops: Sequence[Tuple[float, Tuple[int, int, int]]]) -> np.ndarray:
    """Vectorized piecewise-linear gradient map over [0..255] grayscale image."""
    t = np.clip(gray_luma.astype(np.float32) / 255.0, 0.0, 1.0)
    xs = np.array([s[0] for s in stops], dtype=np.float32)
    rs = np.array([s[1][0] for s in stops], dtype=np.float32)
    gs = np.array([s[1][1] for s in stops], dtype=np.float32)
    bs = np.array([s[1][2] for s in stops], dtype=np.float32)
    out = np.stack([np.interp(t, xs, rs), np.interp(t, xs, gs), np.interp(t, xs, bs)], axis=-1)
    return np.clip(out, 0, 255).astype(np.uint8)


def hex_to_rgb(h: str) -> Tuple[int, int, int]:
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def tint_cloth_luminosity(gray_luma: np.ndarray, target_rgb: Tuple[int, int, int], mid_ref: float = 104.0) -> np.ndarray:
    """
    Recolor neutral mid-dark grey kit fabric preserving realistic folds, shadows, and thin outlines.
    Maps: 0 -> deep tinted shadow, mid_ref -> exact target color, 255 -> bright tinted highlight.
    """
    g = np.clip(gray_luma.astype(np.float32), 0.0, 255.0)
    tgt = np.array(target_rgb, dtype=np.float32)
    # Piecewise curve preserving outline darkness
    # For g <= mid_ref: scale linearly from ~0.12*tgt to tgt (sharper drop for very dark outlines)
    low = tgt * (g[..., None] / max(mid_ref, 1.0)) ** 1.15
    # For g > mid_ref: interpolate from tgt toward a gentle highlight mix
    hi_t = np.clip((g - mid_ref) / max(1.0, 255.0 - mid_ref), 0.0, 1.0)[..., None]
    hi_color = tgt * 0.35 + 255.0 * 0.65
    high = tgt + (hi_color - tgt) * (hi_t ** 0.9)
    out = np.where((g <= mid_ref)[..., None], low, high)
    # Preserve very dark seams/outlines cleanly
    outline_w = np.clip((g - 28.0) / 36.0, 0.0, 1.0)[..., None]
    out = out * (0.35 + 0.65 * outline_w)
    return np.clip(out, 0, 255).astype(np.uint8)


def alpha_over(dst: np.ndarray, src_rgb: np.ndarray, src_alpha: np.ndarray) -> np.ndarray:
    """Composite src (H,W,3) uint8 + src_alpha (H,W) float[0..1] onto dst (H,W,4) float[0..255]."""
    sa = np.clip(src_alpha, 0.0, 1.0)[..., None]
    da = dst[..., 3:4] / 255.0
    out_a = sa + da * (1.0 - sa)
    out_rgb = (src_rgb.astype(np.float32) * sa + dst[..., :3] * da * (1.0 - sa)) / np.maximum(out_a, 1e-5)
    dst[..., :3] = np.clip(out_rgb, 0, 255)
    dst[..., 3:4] = np.clip(out_a * 255.0, 0, 255)
    return dst


# ---------------------------------------------------------------------------
# Subcommand 1: init-masters
# ---------------------------------------------------------------------------

def cmd_init_masters(_args: argparse.Namespace) -> None:
    master_dir = MVP_DIR / "00_master"
    master_dir.mkdir(parents=True, exist_ok=True)
    TILES_DIR.mkdir(parents=True, exist_ok=True)

    sources = ["master_fullbody", "base_bald_fullbody", "body_skin_01"]
    imgs: Dict[str, Image.Image] = {}
    for name in sources:
        src = FACES_DIR / f"{name}.jpeg"
        dst = master_dir / f"{name}.png"
        if not src.exists():
            raise FileNotFoundError(f"Source image missing: {src}")
        im = Image.open(src).convert("RGB")
        if im.size != (MASTER_W, MASTER_H):
            im = im.resize((MASTER_W, MASTER_H), Image.Resampling.LANCZOS)
        im.save(dst, format="PNG")
        imgs[name] = im
        print(f"[init-masters] Saved {dst} ({im.size[0]}x{im.size[1]})")

    # Generate template_grid.png overlay
    grid = imgs["base_bald_fullbody"].copy().convert("RGBA")
    overlay = Image.new("RGBA", (MASTER_W, MASTER_H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    cx = ANCHORS_1408["center_x"]
    draw.line([(cx, 0), (cx, MASTER_H)], fill=(0, 220, 255, 190), width=2)
    for k, y in ANCHORS_1408.items():
        if k == "center_x":
            continue
        draw.line([(0, y), (MASTER_W, y)], fill=(255, 80, 120, 180), width=2)
        draw.rectangle([(12, y - 22), (310, y - 2)], fill=(18, 18, 18, 180))
        draw.text((20, y - 19), f"{k}: y={y}", fill=(255, 220, 120, 255))
    # Bust crop box
    draw.rectangle(BUST_CROP_1408, outline=(80, 255, 140, 220), width=3)
    draw.text((BUST_CROP_1408[0] + 10, BUST_CROP_1408[1] + 8), "BUST CROP 704x704", fill=(80, 255, 140, 255))
    grid = Image.alpha_composite(grid, overlay).convert("RGB")
    grid_path = master_dir / "template_grid.png"
    grid.save(grid_path, format="PNG")
    print(f"[init-masters] Saved {grid_path}")

    # Generate canonical 1:1 tiles
    bald = imgs["base_bald_fullbody"]
    skin = imgs["body_skin_01"]
    tiles_map = [
        ("bust_tile.png", bald, TILE_BOXES["bust"]),
        ("bust_skin_tile.png", skin, TILE_BOXES["bust"]),
        ("torso_tile.png", bald, TILE_BOXES["torso"]),
        ("torso_skin_tile.png", skin, TILE_BOXES["torso"]),
        ("shorts_tile.png", bald, TILE_BOXES["shorts"]),
        ("shorts_skin_tile.png", skin, TILE_BOXES["shorts"]),
        ("boots_tile.png", bald, TILE_BOXES["boots"]),
    ]
    for fname, src_im, box in tiles_map:
        out_p = TILES_DIR / fname
        src_im.crop(box).save(out_p, format="PNG")
        print(f"[init-masters] Saved tile {out_p} ({box[2]-box[0]}x{box[3]-box[1]})")


# ---------------------------------------------------------------------------
# Subcommand 2: extract-base
# ---------------------------------------------------------------------------

def _is_neutral_cloth(rgb: np.ndarray, bg_dist: np.ndarray) -> np.ndarray:
    """Detect mid-dark grey neutral kit cloth (jersey, shorts, socks)."""
    sat = saturation(rgb)
    lum = to_luma(rgb)
    return (sat < 24.0) & (lum < 152.0) & (bg_dist > 22.0)


def _detect_trim_mask(cloth_mask: np.ndarray, rgb: np.ndarray, kind: str) -> np.ndarray:
    """
    Create RGB mask for kit pieces:
      R=255: primary body color
      B=255: collar / cuffs / hems / folded sock top
    """
    h, w = cloth_mask.shape
    trim = np.zeros((h, w), dtype=bool)
    luma = to_luma(rgb)

    if kind == "jersey":
        # Collar band: strictly the upper inner neckline bordering the neck SKIN (never pale-grey BG)
        bg_ext, _, _ = border_flood_fill_bg(rgb, tol=26.0)
        skin_like = (~cloth_mask) & (~bg_ext)
        neck_box = np.zeros((h, w), dtype=bool)
        neck_box[565:775, 575:833] = True
        border_to_neck = cloth_mask & neck_box & morph_dilate(skin_like & neck_box, 17)
        trim |= border_to_neck
        # Bottom hem (lowest ~18 px of jersey)
        hem_zone = np.zeros((h, w), dtype=bool)
        hem_zone[1482:1560, 420:988] = True
        trim |= cloth_mask & hem_zone & morph_dilate(np.logical_not(cloth_mask), 37)
        # Sleeve cuffs: lowest edge where cloth meets arm/wrist skin
        sleeve_zone = np.zeros((h, w), dtype=bool)
        sleeve_zone[900:1110, 280:510] = True
        sleeve_zone[900:1110, 898:1130] = True
        sleeve_zone[1470:1585, 250:460] = True   # long sleeve cuff L
        sleeve_zone[1470:1585, 948:1158] = True  # long sleeve cuff R
        low_edge = cloth_mask & (~np.roll(cloth_mask, -20, axis=0))
        trim |= low_edge & sleeve_zone
    elif kind == "shorts":
        # Bottom hems of shorts
        hem_zone = np.zeros((h, w), dtype=bool)
        hem_zone[1830:1930, 380:1030] = True
        low_edge = cloth_mask & (~np.roll(cloth_mask, -24, axis=0))
        trim |= low_edge & hem_zone
    elif kind == "socks":
        # Folded top band of socks (y=2035..2115)
        top_zone = np.zeros((h, w), dtype=bool)
        top_zone[2020:2125, 400:1010] = True
        trim |= cloth_mask & top_zone

    # Build RGB mask (R=primary, G=0 reserved for patterns, B=trim)
    mask_rgb = np.zeros((h, w, 3), dtype=np.uint8)
    primary = cloth_mask & (~trim)
    mask_rgb[primary, 0] = 255
    mask_rgb[trim, 2] = 255
    return mask_rgb


def _generate_pattern_masks(out_dir: Path) -> None:
    """
    Generate secondary-color pattern masks (G=255) aligned to the jersey torso
    supporting 8 distinct kit patterns (+ solid = 9 styles total).
    """
    out_dir.mkdir(parents=True, exist_ok=True)
    # Torso bounding region for jerseys on 1408x2816
    tx0, ty0, tx1, ty1 = 280, 610, 1128, 1550

    # 1. Stripes (vertical)
    im = Image.new("RGBA", (MASTER_W, MASTER_H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    stripe_w = 54
    gap = 54
    for x in range(tx0, tx1, stripe_w + gap):
        d.rectangle([(x, ty0), (x + stripe_w, ty1)], fill=(0, 255, 0, 255))
    im.save(out_dir / "stripes_mask.png", format="PNG")

    # 2. Hoops (horizontal)
    im = Image.new("RGBA", (MASTER_W, MASTER_H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    hoop_h = 68
    gap_h = 68
    for y in range(ty0 + 40, ty1, hoop_h + gap_h):
        d.rectangle([(tx0, y), (tx1, y + hoop_h)], fill=(0, 255, 0, 255))
    im.save(out_dir / "hoops_mask.png", format="PNG")

    # 3. Sash (diagonal)
    im = Image.new("RGBA", (MASTER_W, MASTER_H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.polygon([(460, 610), (630, 610), (1010, 1550), (840, 1550)], fill=(0, 255, 0, 255))
    im.save(out_dir / "sash_mask.png", format="PNG")

    # 4. Pinstripes (thin vertical lines ~12px every ~42px)
    im = Image.new("RGBA", (MASTER_W, MASTER_H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for x in range(tx0 + 16, tx1, 42):
        d.rectangle([(x, ty0), (x + 12, ty1)], fill=(0, 255, 0, 255))
    im.save(out_dir / "pinstripes_mask.png", format="PNG")

    # 5. Half split (right half x >= 704)
    im = Image.new("RGBA", (MASTER_W, MASTER_H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([(704, ty0), (MASTER_W, ty1 + 60)], fill=(0, 255, 0, 255))
    im.save(out_dir / "half_split_mask.png", format="PNG")

    # 6. Chest band (horizontal central band y=850..1070)
    im = Image.new("RGBA", (MASTER_W, MASTER_H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([(tx0, 850), (tx1, 1070)], fill=(0, 255, 0, 255))
    im.save(out_dir / "chest_band_mask.png", format="PNG")

    # 7. Chevron (wide geometric V across chest y=770..1040)
    im = Image.new("RGBA", (MASTER_W, MASTER_H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.polygon(
        [
            (370, 770),
            (704, 935),
            (1038, 770),
            (1038, 880),
            (704, 1045),
            (370, 880),
        ],
        fill=(0, 255, 0, 255),
    )
    im.save(out_dir / "chevron_mask.png", format="PNG")

    # 8. Contrast sleeves (shoulder/upper sleeve down to y=1040 + outer forearms for long sleeves)
    im = Image.new("RGBA", (MASTER_W, MASTER_H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Upper sleeves (left/right of shoulder seam down to armpit)
    d.rectangle([(0, 560), (478, 1020)], fill=(0, 255, 0, 255))
    d.rectangle([(930, 560), (MASTER_W, 1020)], fill=(0, 255, 0, 255))
    # Lower forearms only (strictly outside torso waist x=[430..978] for long-sleeve kit_05)
    d.rectangle([(0, 1020), (430, 1600)], fill=(0, 255, 0, 255))
    d.rectangle([(978, 1020), (MASTER_W, 1600)], fill=(0, 255, 0, 255))
    im.save(out_dir / "contrast_sleeves_mask.png", format="PNG")

    print(f"[extract-base] Saved 8 pattern masks in {out_dir}")


def cmd_extract_base(_args: argparse.Namespace) -> None:
    master = load_master_rgb("master_fullbody")
    bald = load_master_rgb("base_bald_fullbody")
    skin = load_master_rgb("body_skin_01")

    # --- 1. body_skin_01 ---
    # Remove studio background + mask out head (above y=555) + mask out boots (below y=2440)
    skin_rgb, skin_a = estimate_bg_and_matte(skin, tol_low=12, tol_high=26)
    # Softly remove head (y < 555 -> 0, 555..592 -> ramp to 1) so head_base sits cleanly on neck
    yy = np.arange(MASTER_H, dtype=np.float32)[:, None]
    head_cut = np.clip((yy - 555.0) / 37.0, 0.0, 1.0)
    # Softly remove boots (y > 2430 -> ramp to 0 by 2475)
    boot_cut = np.clip((2475.0 - yy) / 45.0, 0.0, 1.0)
    body_a = skin_a * head_cut * boot_cut

    # Detect actual skin pixels (exclude underwear shorts on body_skin_01) for normalization
    sat_s = saturation(skin)
    skin_sample_mask = (body_a > 0.8) & (sat_s > 20.0) & (yy > 620) & (yy < 1300)
    body_gray = normalize_skin_to_gray(skin_rgb, ref_mean=158.0, mask=skin_sample_mask)
    # Fill underwear zone in body_skin_01 with smooth neutral skin tone so no dark underwear ever leaks
    uw_zone = np.zeros((MASTER_H, MASTER_W), dtype=bool)
    uw_zone[1300:1695, 430:978] = True
    uw_mask = uw_zone & (sat_s < 24.0) & (to_luma(skin) < 140.0) & (body_a > 0.2)
    if uw_mask.any():
        # Gently neutralize dark underwear to mid-skin tone so even short shorts won't show dark bands
        uw_soft = blur_mask(morph_dilate(uw_mask, 5).astype(np.float32), 4.0)
        body_gray = np.clip(body_gray * (1.0 - uw_soft) + 148.0 * uw_soft, 0, 255).astype(np.uint8)
    save_gray_rgba(CATEGORY_OUT_DIR["body"] / "body_skin_01.png", body_gray, body_a)
    print("[extract-base] Saved 01_body/body_skin_01.png")

    # --- Compute studio BG distance for bald ---
    bg_ext_b, dist_b, _ = border_flood_fill_bg(bald, tol=26.0)
    fg_b = ~bg_ext_b
    cloth_b = _is_neutral_cloth(bald, dist_b) & fg_b

    # --- 2. kit_01 (short-sleeve crew neck jersey) ---
    # Jersey is y ~ 605..1520 (above shorts)
    j_zone = np.zeros((MASTER_H, MASTER_W), dtype=bool)
    j_zone[605:1532, 260:1150] = True
    # Find crisp jersey hem row (horizontal dark seam around y 1495..1525)
    j_mask = cloth_b & j_zone
    j_mask = morph_close(j_mask, 5)
    j_mask = morph_open(j_mask, 3)
    # Remove shorts below jersey hem: look at skin/seam boundary — jersey ends around y=1510-1518
    # Actually detect local darker seam row per X in y=[1502..1526]
    luma_b = to_luma(bald)
    hem_curve = np.full(MASTER_W, 1513, dtype=np.int32)
    for x in range(430, 978):
        col = luma_b[1498:1530, x]
        hem_curve[x] = 1498 + int(np.argmin(col))
    # Smooth hem_curve lightly
    hem_smooth = np.convolve(hem_curve, np.ones(15) / 15.0, mode="same")
    xx_idx = np.arange(MASTER_W)
    y_grid = np.arange(MASTER_H)[:, None]
    # Keep torso jersey strictly <= hem_smooth (exclude sleeves x<430 or x>978 which end around y=1030)
    torso_col = (xx_idx >= 430) & (xx_idx <= 978)
    below_hem = (y_grid > hem_smooth[None, :] + 3) & torso_col[None, :]
    j_mask &= ~below_hem
    j_alpha = blur_mask(j_mask.astype(np.float32), 0.7)
    j_gray = np.clip(luma_b, 0, 255).astype(np.uint8)
    save_gray_rgba(CATEGORY_OUT_DIR["jerseys"] / "kit_01.png", j_gray, j_alpha)
    j_trim = _detect_trim_mask(j_mask, bald, "jersey")
    save_rgb_rgba(CATEGORY_OUT_DIR["jerseys"] / "kit_01_mask.png", j_trim, j_alpha)
    print("[extract-base] Saved 09_kits/jerseys/kit_01.png + kit_01_mask.png")

    # --- 3. shorts_01 ---
    s_zone = np.zeros((MASTER_H, MASTER_W), dtype=bool)
    s_zone[1500:1900, 390:1020] = True
    s_mask = cloth_b & s_zone
    # Keep strictly below hem_smooth - 2 (so shorts tuck neatly beneath jersey hem)
    above_hem = (y_grid < hem_smooth[None, :] - 4) & torso_col[None, :]
    s_mask &= ~above_hem
    # Exclude hands on outer sides (hands are skin, already excluded by cloth_b)
    s_mask = morph_open(morph_close(s_mask, 5), 3)
    s_alpha = blur_mask(s_mask.astype(np.float32), 0.7)
    save_gray_rgba(CATEGORY_OUT_DIR["shorts"] / "shorts_01.png", j_gray, s_alpha)
    s_trim = _detect_trim_mask(s_mask, bald, "shorts")
    save_rgb_rgba(CATEGORY_OUT_DIR["shorts"] / "shorts_01_mask.png", s_trim, s_alpha)
    print("[extract-base] Saved 09_kits/shorts/shorts_01.png + shorts_01_mask.png")

    # --- 4. socks_01 ---
    sk_zone = np.zeros((MASTER_H, MASTER_W), dtype=bool)
    sk_zone[2020:2470, 400:1010] = True
    sk_mask = cloth_b & sk_zone
    sk_mask = morph_open(morph_close(sk_mask, 5), 3)
    sk_alpha = blur_mask(sk_mask.astype(np.float32), 0.7)
    save_gray_rgba(CATEGORY_OUT_DIR["socks_boots"] / "socks_01.png", j_gray, sk_alpha)
    sk_trim = _detect_trim_mask(sk_mask, bald, "socks")
    save_rgb_rgba(CATEGORY_OUT_DIR["socks_boots"] / "socks_01_mask.png", sk_trim, sk_alpha)
    print("[extract-base] Saved 09_kits/socks_boots/socks_01.png + socks_01_mask.png")

    # --- 5. boots_01 (preserve rich charcoal leather details) ---
    bald_rgb, bald_a = estimate_bg_and_matte(bald, tol_low=12, tol_high=26)
    bt_zone = np.zeros((MASTER_H, MASTER_W), dtype=bool)
    bt_zone[2435:2690, 340:1070] = True
    # Also exclude sock area right above the boot collar: compare against body_skin_01 where socks don't exist
    # Actually boots_01 in body_skin_01 are identical! Boots start cleanly around y=2450
    bt_mask = (bald_a > 0.05) & bt_zone
    # Refine top edge: socks meet boots cleanly where saturation/luma drops inside ankle
    # Look at body_skin_01! Above the boot on body_skin_01 is SKIN (sat > 20), boot itself is CHARCOAL (sat < 18, lum < 120)
    sat_skin = saturation(skin)
    lum_skin = to_luma(skin)
    is_boot_in_skin = (sat_skin < 22.0) & (lum_skin < 145.0) & bt_zone
    is_boot_in_skin = morph_close(is_boot_in_skin, 5)
    bt_a = bald_a * blur_mask(is_boot_in_skin.astype(np.float32), 0.8)
    save_rgb_rgba(CATEGORY_OUT_DIR["socks_boots"] / "boots_01.png", bald_rgb, bt_a)
    print("[extract-base] Saved 09_kits/socks_boots/boots_01.png")

    # --- 6. hair_04_front (classic short brown hair from master_fullbody vs base_bald) ---
    _extract_hair_from_pair(master, bald, "hair_04", allow_back=False)

    # --- 6b. Base facial features directly from approved masters (brow_01, nose_01, mouth_01) ---
    _extract_eyebrows(master, bald, "brow_01")
    _extract_nose(bald, "nose_01")
    _extract_mouth(bald, "mouth_01")

    # --- 7. Pattern masks (stripes, hoops, sash) ---
    _generate_pattern_masks(CATEGORY_OUT_DIR["patterns"])


# ---------------------------------------------------------------------------
# Category-specific extractors (operating on 1408x2816 full canvas)
# ---------------------------------------------------------------------------

def _extract_hair_from_pair(cand_full: np.ndarray, ref_bald: np.ndarray, hair_id: str, allow_back: bool = True) -> None:
    """Extract hair by comparing cand_full against base_bald_fullbody."""
    # Difference against base_bald catches hair over forehead/ears/neck
    diff = np.sqrt(((cand_full.astype(np.float32) - ref_bald.astype(np.float32)) ** 2).sum(axis=-1))
    # Restrict strictly to plausible hair zone so minor compression noise elsewhere is ignored
    h_zone = np.zeros((MASTER_H, MASTER_W), dtype=bool)
    h_zone[40:920, 320:1088] = True
    # Exclude face core (eyes/nose/mouth) so minor model regeneration jitter there is never treated as hair
    # Allow hair fringe down to y=365 on forehead, and side/back hair outside x=598..810
    face_protect = elliptical_feather(MASTER_H, MASTER_W, 704, 468, 92, 108, feather=0.18) > 0.5
    # Allow difference over face only if VERY dark (e.g. dreads/fringe crossing slightly onto brow)
    luma_c = to_luma(cand_full)
    # Use BG matting to isolate hair silhouette outside the head
    cand_rgb_df, cand_a = estimate_bg_and_matte(cand_full, tol_low=12, tol_high=26)
    _, ref_a = estimate_bg_and_matte(ref_bald, tol_low=12, tol_high=26)

    # Hair pixels are either:
    # (a) foreground pixels where ref_bald was background (outer hair silhouette)
    outer_hair = (cand_a > 0.08) & (ref_a < 0.2) & h_zone
    # (b) pixels inside ref_bald head/neck that changed significantly AND are darker/hair-toned
    inner_change = (diff > 22.0) & h_zone & (cand_a > 0.1) & (~(face_protect & (luma_c > 95)))
    # Exclude skin-colored pixels inside ref head (in case generator slightly shifted ears/forehead shade)
    sat_c = saturation(cand_full)
    # Only exclude bright warm skin unless difference is very large (e.g. blonde/grey hair wouldn't happen in neutral charcoal raw)
    # Since we generate hair in neutral dark charcoal grey (#30343a) or master brown:
    if hair_id == "hair_04":
        is_skin_like = (cand_full[..., 0].astype(float) - cand_full[..., 2].astype(float) > 42) & (luma_c > 125)
    else:
        is_skin_like = (cand_full[..., 0].astype(float) - cand_full[..., 2].astype(float) > 28) & (luma_c > 105)
    inner_change &= ~is_skin_like

    # Protect collar/torso (y > 605) unless clearly extending from hair (connected / dark)
    jersey_zone = np.zeros((MASTER_H, MASTER_W), dtype=bool)
    jersey_zone[605:920, 320:1088] = True
    # Only allow hair over jersey/shoulders if it changed strongly from jersey
    inner_change &= ~(jersey_zone & (diff < 45.0))

    # Protect eyebrows region (y=345..392, x=605..803) so hair layer never bakes in eyebrows
    brow_protect = np.zeros((MASTER_H, MASTER_W), dtype=bool)
    brow_protect[350:392, 608:800] = True
    raw_mask = (outer_hair | inner_change) & (~brow_protect)
    raw_mask = morph_open(raw_mask, 3)
    raw_mask = morph_close(raw_mask, 3)

    # Soft alpha using cand_a on outer edges and diff ramp on inner edges
    alpha = np.zeros((MASTER_H, MASTER_W), dtype=np.float32)
    alpha[raw_mask] = 1.0
    # Smooth outer hair edge against background using matted alpha
    alpha = np.where(outer_hair, cand_a, alpha)
    # Soften inner hairline slightly
    inner_edge = morph_dilate(raw_mask, 3) & (~raw_mask) & (ref_a > 0.5) & h_zone & (~face_protect)
    alpha[inner_edge] = np.clip((diff[inner_edge] - 10.0) / 22.0, 0.0, 0.7)
    alpha = blur_mask(alpha, 0.55)
    # Kill faint stray noise
    alpha[alpha < 0.04] = 0.0

    # Normalize hair luminance so neutral charcoal maps cleanly onto any HAIR_PRESET
    gray = to_luma(cand_rgb_df)
    vis = alpha > 0.4
    if vis.sum() > 100:
        med = float(np.median(gray[vis]))
        # Target median ~95 (nice mid-dark anchor for hair gradient map stops)
        gain = np.clip(95.0 / max(med, 25.0), 0.75, 1.85)
        gray = np.clip(gray * gain, 0, 255)
    gray = gray.astype(np.uint8)

    # Split hair_back (behind neck/shoulders, y > 530 & outside jawline) if present
    has_back = False
    if allow_back:
        back_zone = np.zeros((MASTER_H, MASTER_W), dtype=bool)
        back_zone[525:920, 320:1088] = True
        # Behind head/neck = pixels below chin-line or flanking the neck
        neck_flank = (np.arange(MASTER_W)[None, :] < 640) | (np.arange(MASTER_W)[None, :] > 768)
        below_chin = np.arange(MASTER_H)[:, None] > 580
        back_mask = back_zone & (neck_flank | below_chin) & (alpha > 0.1)
        if back_mask.sum() > 800:
            has_back = True
            back_soft = blur_mask(back_mask.astype(np.float32), 2.0)
            a_back = alpha * back_soft
            a_front = alpha * (1.0 - back_soft)
            save_gray_rgba(CATEGORY_OUT_DIR["hair"] / f"{hair_id}_back.png", gray, a_back)
            save_gray_rgba(CATEGORY_OUT_DIR["hair"] / f"{hair_id}_front.png", gray, a_front)
            print(f"[extract-hair] Saved {hair_id}_front.png + {hair_id}_back.png")

    if not has_back:
        save_gray_rgba(CATEGORY_OUT_DIR["hair"] / f"{hair_id}_front.png", gray, alpha)
        print(f"[extract-hair] Saved {hair_id}_front.png")


def _extract_head(cand_full: np.ndarray, head_id: str) -> None:
    """Extract smooth bald headless-feature base head_XX on 1408x2816."""
    cand_rgb, cand_a = estimate_bg_and_matte(cand_full, tol_low=12, tol_high=26)
    # Keep head + ears down to neck splice (y=560..606 blends into body_skin_01)
    yy = np.arange(MASTER_H, dtype=np.float32)[:, None]
    # Note: top of head should stay sharp; bottom fades cleanly into neck of body_skin_01
    bot_fade = np.clip((608.0 - yy) / 42.0, 0.0, 1.0)
    top_cut = np.clip((yy - 160.0) / 10.0, 0.0, 1.0)
    x_cut = np.zeros((MASTER_H, MASTER_W), dtype=np.float32)
    x_cut[:, 480:928] = 1.0
    alpha = cand_a * bot_fade * top_cut * x_cut

    # Normalize skin median to match body_skin_01 (158.0)
    sat_c = saturation(cand_full)
    skin_m = (alpha > 0.7) & (sat_c > 18.0) & (yy > 260) & (yy < 560)
    gray = normalize_skin_to_gray(cand_rgb, ref_mean=158.0, mask=skin_m)
    save_gray_rgba(CATEGORY_OUT_DIR["heads"] / f"{head_id}.png", gray, alpha)
    print(f"[extract-head] Saved 02_heads/{head_id}.png")


def _get_ref_head_gray() -> np.ndarray:
    """Return grayscale luminance of smooth head_01 if present, else base_bald."""
    p = CATEGORY_OUT_DIR["heads"] / "head_01.png"
    if p.exists():
        arr = load_layer_rgba(p)
        return arr[..., 0].astype(np.float32)
    return to_luma(load_master_rgb("base_bald_fullbody"))


def _extract_eyes(cand_full: np.ndarray, eyes_id: str) -> None:
    """
    Split eyes region into 3 layers:
      - eyes_XX_sclera.png  (fixed neutral white + soft upper shadow)
      - eyes_XX_iris.png    (recolorable iris + pupil + catchlight)
      - eyes_XX_eyelids.png (skin-toned lids/creases/lashes, normalized to head_01)
    """
    ref_luma = _get_ref_head_gray()
    # Two soft elliptical eye patches centered on measured eyes
    # Left eye center (651, 403), Right eye center (757, 403)
    m_l = elliptical_feather(MASTER_H, MASTER_W, 651, 403, 44, 24, feather=0.38)
    m_r = elliptical_feather(MASTER_H, MASTER_W, 757, 403, 44, 24, feather=0.38)
    eye_patch = np.maximum(m_l, m_r)
    patch_bool = eye_patch > 0.08

    c_luma = to_luma(cand_full)
    c_luma = match_border_luma(c_luma, ref_luma, patch_bool)

    # Inside the inner eye socket, separate eyeball opening (low saturation white sclera + iris)
    inner_l = elliptical_feather(MASTER_H, MASTER_W, 651, 403, 28, 12, feather=0.18) > 0.45
    inner_r = elliptical_feather(MASTER_H, MASTER_W, 757, 403, 28, 12, feather=0.18) > 0.45
    inner_box = inner_l | inner_r

    # Skin tends to have R - B > 32; sclera is much less warm/more neutral
    rb_diff = cand_full[..., 0].astype(np.float32) - cand_full[..., 2].astype(np.float32)
    sat_c = saturation(cand_full)

    # Sclera candidate inside inner socket: brighter neutral/cool pixels (not warm skin, not dark pupil/lash)
    sclera_raw = inner_box & (c_luma > 120.0) & (rb_diff < 34.0)
    # Iris candidate: inside inner_box, central region around each eye center
    iris_l = elliptical_feather(MASTER_H, MASTER_W, 652, 403, 13, 12, feather=0.15) > 0.35
    iris_r = elliptical_feather(MASTER_H, MASTER_W, 756, 403, 13, 12, feather=0.15) > 0.35
    iris_zone = iris_l | iris_r
    # Iris is darker than sclera and below upper eyelash line
    iris_raw = iris_zone & (c_luma < 145.0) & (~((rb_diff > 40.0) & (c_luma > 110.0)))
    # Combined eyeball opening = sclera | iris (closed cleanly to remove speckles)
    eyeball_mask = morph_close(sclera_raw | iris_raw, 3)
    eyeball_alpha = blur_mask(eyeball_mask.astype(np.float32), 0.7) * (eye_patch > 0.3).astype(np.float32)

    # Eyelids layer covers full patch minus eyeball opening (keeping lash line crisp)
    eyelid_alpha = eye_patch * np.clip(1.0 - eyeball_alpha * 0.92, 0.0, 1.0)
    # Also keep very dark upper lash strokes over top edge of eyeball for crispness
    lash = inner_box & (c_luma < 60.0) & (np.arange(MASTER_H)[:, None] < 402)
    eyelid_alpha = np.maximum(eyelid_alpha, blur_mask(lash.astype(np.float32), 0.4) * 0.95)

    # Sclera RGB: natural slightly shadowed off-white
    sclera_rgb = np.clip(cand_full.astype(np.float32), 0, 255)
    # Neutralize sclera warmth slightly so it reads clean white
    sl = to_luma(sclera_rgb)
    sclera_rgb = np.stack([
        np.clip(sl * 0.97 + 6, 0, 255),
        np.clip(sl * 0.97 + 6, 0, 255),
        np.clip(sl * 0.98 + 8, 0, 255),
    ], axis=-1).astype(np.uint8)
    # Fill iris hole behind iris with soft bright sclera so no dark gap ever shows
    sclera_fill = np.where(eyeball_mask, np.maximum(sl, 195.0), sl)
    sclera_rgb = np.stack([sclera_fill, sclera_fill, np.clip(sclera_fill + 4, 0, 255)], axis=-1).astype(np.uint8)

    # Iris layer: convert brightness to grayscale so composer can tint iris hue cleanly (keep white catchlight!)
    iris_a = blur_mask(iris_raw.astype(np.float32), 0.6) * eyeball_alpha
    # Detect bright catchlights inside iris (keep them bright neutral white)
    iris_gray = to_luma(cand_full)
    # Enhance iris contrast slightly for vibrant recolor
    iris_g_norm = np.clip((iris_gray - 15.0) * 1.45, 0, 255).astype(np.uint8)

    out_dir = CATEGORY_OUT_DIR["eyes"]
    save_rgb_rgba(out_dir / f"{eyes_id}_sclera.png", sclera_rgb, eyeball_alpha)
    save_gray_rgba(out_dir / f"{eyes_id}_iris.png", iris_g_norm, iris_a)
    save_gray_rgba(out_dir / f"{eyes_id}_eyelids.png", c_luma.astype(np.uint8), eyelid_alpha)
    print(f"[extract-eyes] Saved {eyes_id}_sclera.png, _iris.png, _eyelids.png")


def _extract_eyebrows(cand_full: np.ndarray, ref_bald: np.ndarray, brow_id: str) -> None:
    """Extract eyebrows by darker-stroke diff vs base_bald."""
    c_luma = to_luma(cand_full)
    r_luma = to_luma(ref_bald)
    # Brow region around left/right brows (y=340..392, x=605..803)
    m_l = elliptical_feather(MASTER_H, MASTER_W, 650, 369, 46, 20, feather=0.3)
    m_r = elliptical_feather(MASTER_H, MASTER_W, 758, 369, 46, 20, feather=0.3)
    zone = np.maximum(m_l, m_r)
    # Darkening relative to bald forehead
    darken = np.clip(r_luma - c_luma, 0.0, 255.0)
    alpha = np.clip((darken - 8.0) / 52.0, 0.0, 1.0) * zone
    alpha = blur_mask(alpha, 0.4)
    # Normalize brow luminance to charcoal anchor (~80-115) for hair gradient map
    gray = np.clip(c_luma, 0, 255)
    vis = alpha > 0.35
    if vis.sum() > 40:
        med = float(np.median(gray[vis]))
        gain = np.clip(90.0 / max(med, 25.0), 0.75, 1.8)
        gray = np.clip(gray * gain, 0, 255)
    save_gray_rgba(CATEGORY_OUT_DIR["eyebrows"] / f"{brow_id}.png", gray.astype(np.uint8), alpha)
    print(f"[extract-eyebrows] Saved 04_eyebrows/{brow_id}.png")


def _extract_nose(cand_full: np.ndarray, nose_id: str) -> None:
    ref_luma = _get_ref_head_gray()
    mask = elliptical_feather(MASTER_H, MASTER_W, 704, 446, 40, 46, feather=0.38)
    c_luma = match_border_luma(to_luma(cand_full), ref_luma, mask > 0.08)
    save_gray_rgba(CATEGORY_OUT_DIR["noses"] / f"{nose_id}.png", c_luma.astype(np.uint8), mask)
    print(f"[extract-nose] Saved 05_noses/{nose_id}.png")


def _extract_mouth(cand_full: np.ndarray, mouth_id: str) -> None:
    ref_luma = _get_ref_head_gray()
    mask = elliptical_feather(MASTER_H, MASTER_W, 704, 506, 58, 28, feather=0.40)
    c_luma = match_border_luma(to_luma(cand_full), ref_luma, mask > 0.08)

    # Lip mask: detect rosier/redder pixels relative to surrounding skin inside mouth ellipse
    r = cand_full[..., 0].astype(np.float32)
    g = cand_full[..., 1].astype(np.float32)
    b = cand_full[..., 2].astype(np.float32)
    redness = r - 0.55 * g - 0.45 * b
    # Surrounding skin ring baseline
    ring = (mask > 0.08) & (mask < 0.35)
    base_red = float(np.median(redness[ring])) if ring.sum() > 20 else 45.0
    lip_zone = elliptical_feather(MASTER_H, MASTER_W, 704, 506, 44, 18, feather=0.25)
    lip_m = np.clip((redness - (base_red + 6.0)) / 20.0, 0.0, 1.0) * lip_zone
    # Also include darker lip parting area
    lip_dark = np.clip((135.0 - c_luma) / 55.0, 0.0, 1.0) * elliptical_feather(MASTER_H, MASTER_W, 704, 506, 38, 12, feather=0.2)
    lip_m = blur_mask(np.maximum(lip_m, lip_dark * 0.65), 1.0)

    out_dir = CATEGORY_OUT_DIR["mouths"]
    save_gray_rgba(out_dir / f"{mouth_id}.png", c_luma.astype(np.uint8), mask)
    save_gray_rgba(out_dir / f"{mouth_id}_lipmask.png", np.full((MASTER_H, MASTER_W), 255, dtype=np.uint8), lip_m)
    print(f"[extract-mouth] Saved 06_mouths/{mouth_id}.png + {mouth_id}_lipmask.png")


def _extract_beard(cand_full: np.ndarray, ref_bald: np.ndarray, beard_id: str) -> None:
    diff = np.sqrt(((cand_full.astype(np.float32) - ref_bald.astype(np.float32)) ** 2).sum(axis=-1))
    c_luma = to_luma(cand_full)
    r_luma = to_luma(ref_bald)
    zone = elliptical_feather(MASTER_H, MASTER_W, 704, 534, 96, 78, feather=0.22)
    # Keep facial hair below nose base (y > 466)
    yy = np.arange(MASTER_H, dtype=np.float32)[:, None]
    zone *= np.clip((yy - 462.0) / 14.0, 0.0, 1.0)
    # Beard darkens relative to bald skin (supports both light stubble and full dark beard)
    darken = np.clip(r_luma - c_luma, 0.0, 255.0)
    score = np.maximum(darken, diff * 0.65)
    alpha = np.clip((score - 9.0) / 48.0, 0.0, 1.0) * zone
    # Slightly soften cheek transitions
    alpha = blur_mask(alpha, 0.6)
    # Normalize charcoal gray anchor
    gray = c_luma.copy()
    vis = alpha > 0.35
    if vis.sum() > 80:
        med = float(np.median(gray[vis]))
        gain = np.clip(88.0 / max(med, 25.0), 0.72, 1.7)
        gray = np.clip(gray * gain, 0, 255)
    save_gray_rgba(CATEGORY_OUT_DIR["beards"] / f"{beard_id}.png", gray.astype(np.uint8), alpha)
    print(f"[extract-beard] Saved 08_beards/{beard_id}.png")


def _extract_jersey(cand_full: np.ndarray, kit_id: str) -> None:
    bg_ext, dist_b, _ = border_flood_fill_bg(cand_full, tol=26.0)
    fg = ~bg_ext
    cloth = _is_neutral_cloth(cand_full, dist_b) & fg
    # Restrict to jersey area (long sleeve kit_05 covers down to wrists y~1575)
    y_max = 1585 if kit_id == "kit_05" else 1532
    j_zone = np.zeros((MASTER_H, MASTER_W), dtype=bool)
    j_zone[565:y_max, 240:1168] = True
    j_mask = morph_open(morph_close(cloth & j_zone, 5), 3)

    # Separate jersey hem from shorts (around y=1510 on torso x=430..978)
    luma_c = to_luma(cand_full)
    hem_curve = np.full(MASTER_W, 1513, dtype=np.int32)
    for x in range(430, 978):
        col = luma_c[1496:1532, x]
        hem_curve[x] = 1496 + int(np.argmin(col))
    hem_smooth = np.convolve(hem_curve, np.ones(15) / 15.0, mode="same")
    xx_idx = np.arange(MASTER_W)
    y_grid = np.arange(MASTER_H)[:, None]
    torso_col = (xx_idx >= 430) & (xx_idx <= 978)
    below_hem = (y_grid > hem_smooth[None, :] + 3) & torso_col[None, :]
    j_mask &= ~below_hem

    # Ensure long sleeve doesn't pick up skin hands below y=1575
    j_alpha = blur_mask(j_mask.astype(np.float32), 0.7)
    j_gray = np.clip(luma_c, 0, 255).astype(np.uint8)
    out_dir = CATEGORY_OUT_DIR["jerseys"]
    save_gray_rgba(out_dir / f"{kit_id}.png", j_gray, j_alpha)
    save_rgb_rgba(out_dir / f"{kit_id}_mask.png", _detect_trim_mask(j_mask, cand_full, "jersey"), j_alpha)
    print(f"[extract-jersey] Saved 09_kits/jerseys/{kit_id}.png + {kit_id}_mask.png")


def _extract_shorts(cand_full: np.ndarray, shorts_id: str) -> None:
    bg_ext, dist_b, _ = border_flood_fill_bg(cand_full, tol=26.0)
    fg = ~bg_ext
    cloth = _is_neutral_cloth(cand_full, dist_b) & fg
    s_zone = np.zeros((MASTER_H, MASTER_W), dtype=bool)
    s_zone[1505:1900, 390:1020] = True
    s_mask = morph_open(morph_close(cloth & s_zone, 5), 3)
    s_alpha = blur_mask(s_mask.astype(np.float32), 0.7)
    luma_c = np.clip(to_luma(cand_full), 0, 255).astype(np.uint8)
    out_dir = CATEGORY_OUT_DIR["shorts"]
    save_gray_rgba(out_dir / f"{shorts_id}.png", luma_c, s_alpha)
    save_rgb_rgba(out_dir / f"{shorts_id}_mask.png", _detect_trim_mask(s_mask, cand_full, "shorts"), s_alpha)
    print(f"[extract-shorts] Saved 09_kits/shorts/{shorts_id}.png + {shorts_id}_mask.png")


def _extract_boots(cand_full: np.ndarray, boots_id: str) -> None:
    # Disable interior flat-grey hole punching so white/light-grey boots (boots_02) stay 100% solid!
    cand_rgb, cand_a = estimate_bg_and_matte(cand_full, tol_low=12, tol_high=26, fill_interior_gaps=False)
    skin = load_master_rgb("body_skin_01")
    bt_zone = np.zeros((MASTER_H, MASTER_W), dtype=bool)
    bt_zone[2420:2690, 330:1080] = True
    sat_skin = saturation(skin)
    lum_skin = to_luma(skin)
    skin_boot = (sat_skin < 22.0) & (lum_skin < 145.0) & bt_zone
    if boots_id == "boots_03":
        # High-top knit collar extends ~70px up the ankle; close solidly so no sock peeks through
        bald = load_master_rgb("base_bald_fullbody")
        diff = np.sqrt(((cand_full.astype(np.float32) - bald.astype(np.float32)) ** 2).sum(axis=-1))
        collar_zone = np.zeros((MASTER_H, MASTER_W), dtype=bool)
        collar_zone[2355:2480, 420:988] = True
        high_top = collar_zone & (diff > 18.0) & (cand_a > 0.2)
        high_top = morph_close(high_top, 11)
        boot_m = morph_close(skin_boot | high_top, 5)
    else:
        boot_m = morph_close(skin_boot | (bt_zone & (cand_a > 0.2) & (np.arange(MASTER_H)[:, None] > 2465)), 5)
    bt_a = cand_a * blur_mask(boot_m.astype(np.float32), 0.8)
    save_rgb_rgba(CATEGORY_OUT_DIR["socks_boots"] / f"{boots_id}.png", cand_rgb, bt_a)
    print(f"[extract-boots] Saved 09_kits/socks_boots/{boots_id}.png")


def _extract_age(cand_full: np.ndarray, ref_bald: np.ndarray, age_id: str) -> None:
    """Extract subtle wrinkles/creases/under-eye shadows as semitransparent overlay."""
    c_luma = to_luma(cand_full)
    r_luma = to_luma(ref_bald)
    # Restrict strictly to face inside head contour (forehead, eyes, cheeks, nasolabial)
    zone = elliptical_feather(MASTER_H, MASTER_W, 704, 415, 84, 130, feather=0.28)
    # Compute local luminance delta (cand - ref)
    delta = c_luma - r_luma
    # Only keep meaningful creases/shadows/highlights (suppress slight global tone shift)
    dark_lines = np.clip((-delta - 4.0) / 48.0, 0.0, 0.72) * zone
    # Overlay RGB: deep warm crease color
    overlay_rgb = np.zeros((MASTER_H, MASTER_W, 3), dtype=np.uint8)
    overlay_rgb[..., 0] = 42
    overlay_rgb[..., 1] = 28
    overlay_rgb[..., 2] = 22
    alpha = blur_mask(dark_lines, 0.6)
    save_rgb_rgba(CATEGORY_OUT_DIR["age"] / f"{age_id}.png", overlay_rgb, alpha)
    print(f"[extract-age] Saved 10_age/{age_id}.png")


# ---------------------------------------------------------------------------
# Subcommand 3: process-raw
# ---------------------------------------------------------------------------

def _get_anchor_mask(cat: str, th: int, tw: int) -> np.ndarray:
    """Return boolean mask of unchanged anchor regions inside the canonical tile."""
    m = np.ones((th, tw), dtype=bool)
    if cat in ("eyes", "eyebrows", "noses", "mouths", "beards", "age"):
        # Mask out central face slightly, lock hair/ears/chin/neck/collar
        yy, xx = np.mgrid[0:th, 0:tw]
        cx, cy = 704 - 288, 403 - 80  # (416, 323)
        if cat == "eyes":
            m[(np.abs(yy - cy) < 42) & (np.abs(xx - cx) < 120)] = False
        elif cat == "eyebrows":
            m[(np.abs(yy - (cy - 34)) < 32) & (np.abs(xx - cx) < 120)] = False
        elif cat == "noses":
            m[(np.abs(yy - (cy + 44)) < 60) & (np.abs(xx - cx) < 60)] = False
        elif cat == "mouths":
            m[(np.abs(yy - (cy + 104)) < 42) & (np.abs(xx - cx) < 82)] = False
        elif cat == "beards":
            m[(yy > cy + 60) & (yy < cy + 210) & (np.abs(xx - cx) < 120)] = False
        elif cat == "age":
            m[(yy > 190) & (yy < 490) & (np.abs(xx - cx) < 95)] = False
    elif cat == "hair":
        # Lock lower face, neck, shoulders, collar
        m[:420, :] = False
        m[310:490, 320:512] = True  # inner eyes/nose/mouth lock!
    elif cat == "heads":
        # Lock collar & neck base (y >= 510 in bust tile)
        m[:500, :] = False
    elif cat == "jerseys":
        # Lock head/neck top & shorts/hands edges
        m[160:990, 140:980] = False
        m[80:200, 440:680] = True  # neck/chin
        m[980:, 280:840] = True    # shorts top
    elif cat == "shorts":
        # Lock knees/calves bottom & jersey top
        m[260:640, 120:712] = False
    elif cat == "boots":
        # Lock upper calves/socks
        m[500:, :] = False
    return m


def cmd_process_raw(args: argparse.Namespace) -> None:
    cat = args.category
    asset_id = args.asset_id
    if cat not in CATEGORY_TO_TILE:
        raise ValueError(f"Unknown category '{cat}'. Expected one of {list(CATEGORY_TO_TILE)}")

    raw_path = Path(args.input) if args.input else (RAW_DIR / cat / f"{asset_id}.png")
    if not raw_path.exists():
        raise FileNotFoundError(f"Raw image not found: {raw_path}")

    tile_name = CATEGORY_TO_TILE[cat]
    x0, y0, x1, y1 = TILE_BOXES[tile_name]
    tw, th = x1 - x0, y1 - y0

    # Choose reference tile for auto-registration
    if cat == "heads" and asset_id != "head_01" and (RAW_DIR / "heads" / "head_01.png").exists():
        ref_tile_im = Image.open(RAW_DIR / "heads" / "head_01.png").convert("RGB").resize((tw, th), Image.Resampling.LANCZOS)
    else:
        ref_tile_im = Image.open(TILES_DIR / f"{tile_name}_tile.png").convert("RGB")
    ref_tile = np.asarray(ref_tile_im)

    cand_tile_im = Image.open(raw_path).convert("RGB")
    if cand_tile_im.size != (tw, th):
        cand_tile_im = cand_tile_im.resize((tw, th), Image.Resampling.LANCZOS)
    cand_tile = np.asarray(cand_tile_im)

    if not args.no_register:
        anchor_m = _get_anchor_mask(cat, th, tw)
        cand_tile, (dx, dy), corr = register_tile(ref_tile, cand_tile, anchor_m, max_shift=24)
        warn = " [WARN: low corr/large shift]" if (corr < 0.78 or abs(dx) > 16 or abs(dy) > 16) else ""
        print(f"[register] {cat}/{asset_id}: shift=({dx:+d},{dy:+d}) corr={corr:.4f}{warn}")
    else:
        print(f"[register] {cat}/{asset_id}: skipped")

    # Place tile inside full 1408x2816 canvas backed by base_bald_fullbody
    ref_bald = load_master_rgb("base_bald_fullbody")
    cand_full = ref_bald.copy()
    cand_full[y0:y1, x0:x1] = cand_tile

    # Dispatch extractor
    if cat == "heads":
        _extract_head(cand_full, asset_id)
    elif cat == "eyes":
        _extract_eyes(cand_full, asset_id)
    elif cat == "eyebrows":
        _extract_eyebrows(cand_full, ref_bald, asset_id)
    elif cat == "noses":
        _extract_nose(cand_full, asset_id)
    elif cat == "mouths":
        _extract_mouth(cand_full, asset_id)
    elif cat == "hair":
        _extract_hair_from_pair(cand_full, ref_bald, asset_id, allow_back=True)
    elif cat == "beards":
        _extract_beard(cand_full, ref_bald, asset_id)
    elif cat == "jerseys":
        _extract_jersey(cand_full, asset_id)
    elif cat == "shorts":
        _extract_shorts(cand_full, asset_id)
    elif cat == "boots":
        _extract_boots(cand_full, asset_id)
    elif cat == "age":
        _extract_age(cand_full, ref_bald, asset_id)


def cmd_process_all_raw(args: argparse.Namespace) -> None:
    """Process all PNGs inside _raw/<cat>/ in deterministic order (heads first)."""
    order = [
        "heads",
        "eyes",
        "eyebrows",
        "noses",
        "mouths",
        "hair",
        "beards",
        "jerseys",
        "shorts",
        "boots",
        "age",
    ]
    count = 0
    for cat in order:
        cat_dir = RAW_DIR / cat
        if not cat_dir.exists():
            continue
        files = sorted(cat_dir.glob("*.png"))
        # Inside heads, always process head_01 first so it serves as reference
        if cat == "heads":
            files = sorted(files, key=lambda p: (0 if p.stem == "head_01" else 1, p.stem))
        for p in files:
            ns = argparse.Namespace(
                category=cat,
                asset_id=p.stem,
                input=str(p),
                no_register=args.no_register,
            )
            cmd_process_raw(ns)
            count += 1
    print(f"[process-all-raw] Processed {count} raw assets.")


# ---------------------------------------------------------------------------
# Subcommand 4: compose (full Z-index 0..12 compositor)
# ---------------------------------------------------------------------------

def composite_player(
    skin: str = "light_neutral",
    hair_color: str = "dark_brown",
    eye_color: str = "dark_brown",
    head: str = "head_01",
    eyes: Optional[str] = None,
    eyebrows: Optional[str] = None,
    nose: Optional[str] = None,
    mouth: Optional[str] = None,
    hair: Optional[str] = "hair_04",
    beard: Optional[str] = None,
    age: Optional[str] = None,
    jersey: str = "kit_01",
    shorts: str = "shorts_01",
    socks: str = "socks_01",
    boots: str = "boots_01",
    kit_style: str = "solid",
    primary: str = "#1E3A8A",
    secondary: str = "#FFFFFF",
    trim: str = "#FACC15",
    shorts_color: str = "#FFFFFF",
    socks_color: str = "#1E3A8A",
    bg_hex: Optional[str] = "#121212",
    ground_shadow: bool = True,
    use_bald_fallback_features: bool = False,
) -> Image.Image:
    """Compose a full-body 1408x2816 RGBA/RGB portrait."""
    skin_cfg = SKIN_PRESETS[skin]
    skin_stops = skin_cfg["stops"]
    hair_stops = HAIR_PRESETS[hair_color]
    iris_rgb = EYE_COLORS[eye_color]

    if bg_hex:
        bg_c = hex_to_rgb(bg_hex)
        canvas = np.zeros((MASTER_H, MASTER_W, 4), dtype=np.float32)
        canvas[..., :3] = bg_c
        canvas[..., 3] = 255.0
    else:
        canvas = np.zeros((MASTER_H, MASTER_W, 4), dtype=np.float32)

    # Z=0: ground_shadow
    if ground_shadow:
        sh_m = elliptical_feather(MASTER_H, MASTER_W, 704, 2662, 340, 44, feather=0.78) * 0.52
        alpha_over(canvas, np.zeros((MASTER_H, MASTER_W, 3), dtype=np.uint8), sh_m)

    # Z=1: hair_back
    if hair:
        hb_p = CATEGORY_OUT_DIR["hair"] / f"{hair}_back.png"
        if hb_p.exists():
            arr = load_layer_rgba(hb_p)
            rgb = apply_gradient_map_rgb(arr[..., 0], hair_stops)
            alpha_over(canvas, rgb, arr[..., 3] / 255.0)

    # Z=2: body_skin
    bs_p = CATEGORY_OUT_DIR["body"] / "body_skin_01.png"
    if bs_p.exists():
        arr = load_layer_rgba(bs_p)
        rgb = apply_gradient_map_rgb(arr[..., 0], skin_stops)
        alpha_over(canvas, rgb, arr[..., 3] / 255.0)

    def _draw_kit_piece(img_p: Path, mask_p: Path, prim_hex: str, sec_hex: Optional[str], trim_hex: str, pattern: Optional[str] = None, shadow_below_px: int = 0):
        if not img_p.exists():
            return
        arr = load_layer_rgba(img_p)
        gray = arr[..., 0]
        a = arr[..., 3] / 255.0
        # Subtle occlusion shadow directly below clothing hem onto skin
        if shadow_below_px > 0:
            sh = np.roll(a, shadow_below_px, axis=0)
            sh[:shadow_below_px, :] = 0.0
            sh = blur_mask(sh, 6.0) * (1.0 - a) * 0.28
            alpha_over(canvas, np.zeros((MASTER_H, MASTER_W, 3), dtype=np.uint8), sh)

        p_rgb = tint_cloth_luminosity(gray, hex_to_rgb(prim_hex))
        out_rgb = p_rgb.copy()

        if pattern and sec_hex and pattern != "solid":
            pat_p = CATEGORY_OUT_DIR["patterns"] / f"{pattern}_mask.png"
            if pat_p.exists():
                pat = load_layer_rgba(pat_p)
                pm = (pat[..., 3] / 255.0)[..., None]
                s_rgb = tint_cloth_luminosity(gray, hex_to_rgb(sec_hex))
                out_rgb = (out_rgb * (1.0 - pm) + s_rgb * pm).astype(np.uint8)

        if mask_p.exists():
            mk = load_layer_rgba(mask_p)
            tm = (mk[..., 2].astype(np.float32) / 255.0)[..., None]
            t_rgb = tint_cloth_luminosity(gray, hex_to_rgb(trim_hex))
            out_rgb = (out_rgb * (1.0 - tm) + t_rgb * tm).astype(np.uint8)

        alpha_over(canvas, out_rgb, a)

    # Z=3a: socks
    _draw_kit_piece(
        CATEGORY_OUT_DIR["socks_boots"] / f"{socks}.png",
        CATEGORY_OUT_DIR["socks_boots"] / f"{socks}_mask.png",
        socks_color,
        None,
        trim,
    )

    # Z=3b: boots
    bt_p = CATEGORY_OUT_DIR["socks_boots"] / f"{boots}.png"
    if bt_p.exists():
        arr = load_layer_rgba(bt_p)
        alpha_over(canvas, arr[..., :3], arr[..., 3] / 255.0)

    # Z=4: shorts
    _draw_kit_piece(
        CATEGORY_OUT_DIR["shorts"] / f"{shorts}.png",
        CATEGORY_OUT_DIR["shorts"] / f"{shorts}_mask.png",
        shorts_color,
        None,
        trim,
        shadow_below_px=10,
    )

    # Z=5: jersey
    _draw_kit_piece(
        CATEGORY_OUT_DIR["jerseys"] / f"{jersey}.png",
        CATEGORY_OUT_DIR["jerseys"] / f"{jersey}_mask.png",
        primary,
        secondary,
        trim,
        pattern=kit_style,
        shadow_below_px=10,
    )

    # Z=6: head_base
    hd_p = CATEGORY_OUT_DIR["heads"] / f"{head}.png"
    if hd_p.exists():
        arr = load_layer_rgba(hd_p)
        rgb = apply_gradient_map_rgb(arr[..., 0], skin_stops)
        alpha_over(canvas, rgb, arr[..., 3] / 255.0)
    elif use_bald_fallback_features:
        # Pilot convenience: extract temporary head from base_bald_fullbody
        bald = load_master_rgb("base_bald_fullbody")
        b_rgb, b_a = estimate_bg_and_matte(bald, tol_low=12, tol_high=26)
        yy = np.arange(MASTER_H, dtype=np.float32)[:, None]
        ha = b_a * np.clip((608.0 - yy) / 42.0, 0.0, 1.0)
        g = normalize_skin_to_gray(b_rgb, 158.0, (ha > 0.7) & (saturation(bald) > 18))
        alpha_over(canvas, apply_gradient_map_rgb(g, skin_stops), ha)

    # Z=7: age_details
    if age:
        ag_p = CATEGORY_OUT_DIR["age"] / f"{age}.png"
        if ag_p.exists():
            arr = load_layer_rgba(ag_p)
            alpha_over(canvas, arr[..., :3], arr[..., 3] / 255.0)

    # Z=8: nose + mouth (+ subtle lip tint)
    if nose:
        ns_p = CATEGORY_OUT_DIR["noses"] / f"{nose}.png"
        if ns_p.exists():
            arr = load_layer_rgba(ns_p)
            rgb = apply_gradient_map_rgb(arr[..., 0], skin_stops)
            alpha_over(canvas, rgb, arr[..., 3] / 255.0)
    if mouth:
        mt_p = CATEGORY_OUT_DIR["mouths"] / f"{mouth}.png"
        lm_p = CATEGORY_OUT_DIR["mouths"] / f"{mouth}_lipmask.png"
        if mt_p.exists():
            arr = load_layer_rgba(mt_p)
            rgb = apply_gradient_map_rgb(arr[..., 0], skin_stops)
            if lm_p.exists():
                lm = load_layer_rgba(lm_p)[..., 3:4].astype(np.float32) / 255.0
                lt = np.array(skin_cfg["lip_tint"], dtype=np.float32)
                s = float(skin_cfg["lip_strength"])
                # Tint preserving light/shadow shading of the lips
                shaded_lip = np.clip(rgb.astype(np.float32) * 0.45 + lt * 0.55, 0, 255)
                rgb = np.clip(rgb * (1.0 - lm * s) + shaded_lip * (lm * s), 0, 255).astype(np.uint8)
            alpha_over(canvas, rgb, arr[..., 3] / 255.0)

    # Z=9a/b/c: eyes (sclera -> iris -> eyelids)
    if eyes:
        sc_p = CATEGORY_OUT_DIR["eyes"] / f"{eyes}_sclera.png"
        ir_p = CATEGORY_OUT_DIR["eyes"] / f"{eyes}_iris.png"
        el_p = CATEGORY_OUT_DIR["eyes"] / f"{eyes}_eyelids.png"
        if sc_p.exists():
            arr = load_layer_rgba(sc_p)
            alpha_over(canvas, arr[..., :3], arr[..., 3] / 255.0)
        if ir_p.exists():
            arr = load_layer_rgba(ir_p)
            ig = arr[..., 0].astype(np.float32) / 255.0
            # Recolor iris preserving dark pupil (<0.18) and white catchlight (>0.78)
            ic = np.array(iris_rgb, dtype=np.float32)
            tinted = np.where((ig > 0.78)[..., None], ig[..., None] * 255.0, ic * (0.2 + 1.4 * ig[..., None]))
            alpha_over(canvas, np.clip(tinted, 0, 255).astype(np.uint8), arr[..., 3] / 255.0)
        if el_p.exists():
            arr = load_layer_rgba(el_p)
            rgb = apply_gradient_map_rgb(arr[..., 0], skin_stops)
            alpha_over(canvas, rgb, arr[..., 3] / 255.0)

    # Z=10: eyebrows
    if eyebrows:
        eb_p = CATEGORY_OUT_DIR["eyebrows"] / f"{eyebrows}.png"
        if eb_p.exists():
            arr = load_layer_rgba(eb_p)
            alpha_over(canvas, apply_gradient_map_rgb(arr[..., 0], hair_stops), arr[..., 3] / 255.0)

    # Z=11: beard
    if beard:
        bd_p = CATEGORY_OUT_DIR["beards"] / f"{beard}.png"
        if bd_p.exists():
            arr = load_layer_rgba(bd_p)
            alpha_over(canvas, apply_gradient_map_rgb(arr[..., 0], hair_stops), arr[..., 3] / 255.0)

    # Z=12: hair_front
    if hair:
        hf_p = CATEGORY_OUT_DIR["hair"] / f"{hair}_front.png"
        if hf_p.exists():
            arr = load_layer_rgba(hf_p)
            alpha_over(canvas, apply_gradient_map_rgb(arr[..., 0], hair_stops), arr[..., 3] / 255.0)

    out_arr = np.clip(canvas, 0, 255).astype(np.uint8)
    return Image.fromarray(out_arr, mode="RGBA" if bg_hex is None else "RGBA").convert("RGB" if bg_hex else "RGBA")


def cmd_compose(args: argparse.Namespace) -> None:
    im = composite_player(
        skin=args.skin,
        hair_color=args.hair_color,
        eye_color=args.eye_color,
        head=args.head,
        eyes=args.eyes,
        eyebrows=args.eyebrows,
        nose=args.nose,
        mouth=args.mouth,
        hair=args.hair if args.hair != "none" else None,
        beard=args.beard if args.beard != "none" else None,
        age=args.age if args.age != "none" else None,
        jersey=args.jersey,
        shorts=args.shorts,
        socks=args.socks,
        boots=args.boots,
        kit_style=args.kit_style,
        primary=args.primary,
        secondary=args.secondary,
        trim=args.trim,
        shorts_color=args.shorts_color,
        socks_color=args.socks_color,
        bg_hex=None if args.bg == "transparent" else args.bg,
    )
    out_p = Path(args.out)
    out_p.parent.mkdir(parents=True, exist_ok=True)
    if args.bust:
        im = im.crop(BUST_CROP_1408)
    if args.scale:
        im = im.resize((int(im.width * args.scale), int(im.height * args.scale)), Image.Resampling.LANCZOS)
    im.save(out_p)
    print(f"[compose] Saved {out_p} ({im.width}x{im.height})")


# ---------------------------------------------------------------------------
# Subcommand 5: qa-sheet
# ---------------------------------------------------------------------------

def _make_contact_sheet(panels: List[Tuple[str, Image.Image]], cols: int, out_path: Path, bg_rgb=(18, 18, 18), pad: int = 16) -> None:
    if not panels:
        print(f"[qa-sheet] No panels for {out_path}")
        return
    pw, ph = panels[0][1].size
    rows = (len(panels) + cols - 1) // cols
    label_h = 30
    cw = cols * pw + (cols + 1) * pad
    ch = rows * (ph + label_h) + (rows + 1) * pad
    sheet = Image.new("RGB", (cw, ch), bg_rgb)
    draw = ImageDraw.Draw(sheet)
    for i, (label, im) in enumerate(panels):
        r, c = divmod(i, cols)
        x = pad + c * (pw + pad)
        y = pad + r * (ph + label_h + pad)
        if im.mode == "RGBA":
            bg_tile = Image.new("RGB", im.size, bg_rgb)
            bg_tile.paste(im, (0, 0), im)
            sheet.paste(bg_tile, (x, y))
        else:
            sheet.paste(im, (x, y))
        draw.text((x + 4, y + ph + 6), label, fill=(230, 230, 230))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, format="PNG")
    print(f"[qa-sheet] Saved {out_path} ({sheet.width}x{sheet.height})")


def _list_ids(cat: str) -> List[str]:
    d = CATEGORY_OUT_DIR[cat]
    if not d.exists():
        return []
    ids = set()
    for p in d.glob("*.png"):
        stem = p.stem
        if cat == "eyes" and stem.endswith("_sclera"):
            ids.add(stem[:-7])
        elif cat == "hair" and stem.endswith("_front"):
            ids.add(stem[:-6])
        elif cat == "mouths" and not stem.endswith("_lipmask"):
            ids.add(stem)
        elif cat in ("jerseys", "shorts") and not stem.endswith("_mask"):
            ids.add(stem)
        elif cat == "socks_boots" and stem.startswith("boots_"):
            ids.add(stem)
        elif cat in ("heads", "eyebrows", "noses", "beards", "age"):
            ids.add(stem)
    return sorted(ids)


def cmd_qa_sheet(args: argparse.Namespace) -> None:
    kind = args.kind
    PREVIEWS_DIR.mkdir(parents=True, exist_ok=True)

    if kind == "pilot":
        configs = [
            ("Clara | kit_01 solid | hair_04", dict(skin="fair_rosy", hair_color="blonde", hair="hair_04", jersey="kit_01", kit_style="solid", primary="#B91C1C", secondary="#FFFFFF", trim="#FACC15", shorts_color="#FFFFFF", socks_color="#B91C1C")),
            ("Parda | kit_02 stripes | hair_09", dict(skin="tan_warm", hair_color="dark_brown", hair="hair_09", jersey="kit_02" if (CATEGORY_OUT_DIR["jerseys"] / "kit_02.png").exists() else "kit_01", kit_style="stripes", primary="#15803D", secondary="#FFFFFF", trim="#FACC15", shorts_color="#15803D", socks_color="#FFFFFF")),
            ("Negra | kit_02 sash | hair_09", dict(skin="dark_ebony", hair_color="black", hair="hair_09", jersey="kit_02" if (CATEGORY_OUT_DIR["jerseys"] / "kit_02.png").exists() else "kit_01", kit_style="sash", primary="#1E293B", secondary="#DC2626", trim="#F8FAFC", shorts_color="#1E293B", socks_color="#DC2626")),
        ]
        panels = []
        for label, kw in configs:
            full = composite_player(use_bald_fallback_features=True, **kw)
            fb = full.resize((360, 720), Image.Resampling.LANCZOS)
            bu = full.crop(BUST_CROP_1408).resize((360, 360), Image.Resampling.LANCZOS)
            card = Image.new("RGB", (732, 720), (18, 18, 18))
            card.paste(fb, (0, 0))
            card.paste(bu, (372, 180))
            panels.append((label, card))
        _make_contact_sheet(panels, cols=3, out_path=PREVIEWS_DIR / "pilot_test.png")

    elif kind == "vertical-slice":
        # 3x2 grid showcasing ALL available assets across all 6 skin tones, 4 heads,
        # 5 eyes + 5 eye colors, brow_01, nose_01, mouth_01, hair_04/09 + 6 hair colors,
        # kit_01/02, and all 4 kit styles (solid, stripes, hoops, sash).
        configs = [
            (
                "fair_rosy | head_01 | eyes_01 blue | kit_01 solid",
                dict(
                    skin="fair_rosy", head="head_01", eyes="eyes_01", eye_color="blue",
                    eyebrows="brow_01", nose="nose_01", mouth="mouth_01",
                    hair="hair_04", hair_color="blonde", jersey="kit_01", kit_style="solid",
                    primary="#B91C1C", secondary="#FFFFFF", trim="#FACC15",
                    shorts_color="#FFFFFF", socks_color="#B91C1C",
                ),
            ),
            (
                "light_neutral | head_02 | eyes_02 hazel | kit_02 stripes",
                dict(
                    skin="light_neutral", head="head_02", eyes="eyes_02", eye_color="hazel",
                    eyebrows="brow_01", nose="nose_01", mouth="mouth_01",
                    hair="hair_04", hair_color="ginger", jersey="kit_02", kit_style="stripes",
                    primary="#1D4ED8", secondary="#FFFFFF", trim="#FACC15",
                    shorts_color="#1D4ED8", socks_color="#FFFFFF",
                ),
            ),
            (
                "medium_olive | head_03 | eyes_03 green | kit_01 hoops",
                dict(
                    skin="medium_olive", head="head_03", eyes="eyes_03", eye_color="green",
                    eyebrows="brow_01", nose="nose_01", mouth="mouth_01",
                    hair="hair_04", hair_color="chestnut", jersey="kit_01", kit_style="hoops",
                    primary="#15803D", secondary="#FFFFFF", trim="#111827",
                    shorts_color="#FFFFFF", socks_color="#15803D",
                ),
            ),
            (
                "tan_warm | head_04 | eyes_04 amber | kit_02 sash",
                dict(
                    skin="tan_warm", head="head_04", eyes="eyes_04", eye_color="amber",
                    eyebrows="brow_01", nose="nose_01", mouth="mouth_01",
                    hair="hair_09", hair_color="dark_brown", jersey="kit_02", kit_style="sash",
                    primary="#F8FAFC", secondary="#DC2626", trim="#111827",
                    shorts_color="#111827", socks_color="#DC2626",
                ),
            ),
            (
                "brown_deep | head_01 | eyes_06 dark_brown | kit_02 solid",
                dict(
                    skin="brown_deep", head="head_01", eyes="eyes_06", eye_color="dark_brown",
                    eyebrows="brow_01", nose="nose_01", mouth="mouth_01",
                    hair="hair_09", hair_color="grey_veteran", jersey="kit_02", kit_style="solid",
                    primary="#7C2D12", secondary="#F59E0B", trim="#FFFFFF",
                    shorts_color="#7C2D12", socks_color="#F59E0B",
                ),
            ),
            (
                "dark_ebony | head_02 | eyes_01 dark_brown | kit_01 stripes",
                dict(
                    skin="dark_ebony", head="head_02", eyes="eyes_01", eye_color="dark_brown",
                    eyebrows="brow_01", nose="nose_01", mouth="mouth_01",
                    hair="hair_09", hair_color="black", jersey="kit_01", kit_style="stripes",
                    primary="#111827", secondary="#DC2626", trim="#FFFFFF",
                    shorts_color="#111827", socks_color="#111827",
                ),
            ),
        ]
        panels = []
        for label, kw in configs:
            full = composite_player(**kw)
            fb = full.resize((300, 600), Image.Resampling.LANCZOS)
            bu = full.crop(BUST_CROP_1408).resize((300, 300), Image.Resampling.LANCZOS)
            card = Image.new("RGB", (612, 600), (18, 18, 18))
            card.paste(fb, (0, 0))
            card.paste(bu, (312, 150))
            panels.append((label, card))
        _make_contact_sheet(panels, cols=3, out_path=PREVIEWS_DIR / "qa_vertical_slice.png")

    elif kind == "palettes-patterns":
        # Top: 12 skin tones (6x2), Bottom: 9 kit patterns (5x2) on #121212
        skin_panels = []
        for sk_id, sk_cfg in SKIN_PRESETS.items():
            full = composite_player(
                skin=sk_id,
                head="head_01",
                eyes="eyes_01" if (CATEGORY_OUT_DIR["eyes"] / "eyes_01_sclera.png").exists() else None,
                eyebrows="brow_01" if (CATEGORY_OUT_DIR["eyebrows"] / "brow_01.png").exists() else None,
                nose="nose_01" if (CATEGORY_OUT_DIR["noses"] / "nose_01.png").exists() else None,
                mouth="mouth_01" if (CATEGORY_OUT_DIR["mouths"] / "mouth_01.png").exists() else None,
                hair="hair_04",
                hair_color="dark_brown",
                jersey="kit_01",
                kit_style="solid",
                primary="#334155",
                secondary="#F8FAFC",
                trim="#94A3B8",
            )
            bu = full.crop(BUST_CROP_1408).resize((240, 240), Image.Resampling.LANCZOS)
            skin_panels.append((f"{sk_id} ({sk_cfg['label']})", bu))

        pat_panels = []
        for style in PATTERN_STYLES:
            full = composite_player(
                skin="light_neutral",
                head="head_01",
                jersey="kit_02" if (CATEGORY_OUT_DIR["jerseys"] / "kit_02.png").exists() else "kit_01",
                kit_style=style,
                primary="#1D4ED8",
                secondary="#FACC15",
                trim="#FFFFFF",
                shorts_color="#1D4ED8",
                socks_color="#FFFFFF",
            )
            tr = full.crop((144, 520, 1264, 1640)).resize((240, 240), Image.Resampling.LANCZOS)
            pat_panels.append((style, tr))

        pad = 16
        label_h = 28
        cols_s = 6
        rows_s = 2
        cols_p = 5
        rows_p = 2
        cw = max(cols_s, cols_p) * 240 + (max(cols_s, cols_p) + 1) * pad
        title_h = 38
        ch = title_h + rows_s * (240 + label_h + pad) + pad + title_h + rows_p * (240 + label_h + pad) + pad
        sheet = Image.new("RGB", (cw, ch), (18, 18, 18))
        draw = ImageDraw.Draw(sheet)

        draw.text((pad, 10), "SKIN PRESETS (12 GLOBAL TONES)", fill=(240, 240, 240))
        y_base = title_h
        for i, (lbl, im) in enumerate(skin_panels):
            r, c = divmod(i, cols_s)
            x = pad + c * (240 + pad)
            y = y_base + r * (240 + label_h + pad)
            sheet.paste(im, (x, y))
            draw.text((x + 2, y + 244), lbl, fill=(220, 220, 220))

        y_pat_title = y_base + rows_s * (240 + label_h + pad) + pad
        draw.text((pad, y_pat_title + 10), "KIT PATTERNS (SOLID + 8 MASKS)", fill=(240, 240, 240))
        y_base2 = y_pat_title + title_h
        for i, (lbl, im) in enumerate(pat_panels):
            r, c = divmod(i, cols_p)
            x = pad + c * (240 + pad)
            y = y_base2 + r * (240 + label_h + pad)
            sheet.paste(im, (x, y))
            draw.text((x + 2, y + 244), lbl, fill=(220, 220, 220))

        out_p = PREVIEWS_DIR / "qa_palettes_patterns.png"
        sheet.save(out_p, format="PNG")
        print(f"[qa-sheet] Saved {out_p} ({sheet.width}x{sheet.height})")

    elif kind == "gallery":
        # 12 diverse athletes showcasing the full catalog
        def pick(lst, i, fallback=None):
            return lst[i % len(lst)] if lst else fallback

        heads = _list_ids("heads")
        eyes = _list_ids("eyes")
        brows = _list_ids("eyebrows")
        noses = _list_ids("noses")
        mouths = _list_ids("mouths")
        hairs = _list_ids("hair")
        beards = _list_ids("beards")
        ages = _list_ids("age")
        jerseys = _list_ids("jerseys")
        shorts = _list_ids("shorts")
        boots = _list_ids("socks_boots")

        skins = list(SKIN_PRESETS.keys())
        hcols = list(HAIR_PRESETS.keys())
        ecols = list(EYE_COLORS.keys())
        styles = ["solid", "stripes", "hoops", "sash"]
        palettes = [
            ("#DC2626", "#FFFFFF", "#FACC15", "#FFFFFF", "#DC2626"),
            ("#1D4ED8", "#FACC15", "#FFFFFF", "#1D4ED8", "#FACC15"),
            ("#15803D", "#FFFFFF", "#111827", "#FFFFFF", "#15803D"),
            ("#111827", "#DC2626", "#FFFFFF", "#111827", "#111827"),
            ("#F8FAFC", "#0F172A", "#38BDF8", "#0F172A", "#F8FAFC"),
            ("#7C2D12", "#F59E0B", "#FFFFFF", "#7C2D12", "#F59E0B"),
        ]
        panels = []
        for i in range(12):
            p, s, t, shc, skc = palettes[i % len(palettes)]
            sk = skins[i % len(skins)]
            hc = hcols[i % len(hcols)]
            ec = ecols[i % len(ecols)]
            ks = styles[i % len(styles)]
            bd = pick(beards, i) if i % 3 != 0 else None
            ag = pick(ages, i // 4) if i >= 6 else None
            hr = pick(hairs, i)
            full = composite_player(
                skin=sk,
                hair_color=hc,
                eye_color=ec,
                head=pick(heads, i, "head_01"),
                eyes=pick(eyes, i),
                eyebrows=pick(brows, i),
                nose=pick(noses, i),
                mouth=pick(mouths, i),
                hair=hr,
                beard=bd,
                age=ag,
                jersey=pick(jerseys, i, "kit_01"),
                shorts=pick(shorts, i, "shorts_01"),
                boots=pick(boots, i, "boots_01"),
                kit_style=ks,
                primary=p,
                secondary=s,
                trim=t,
                shorts_color=shc,
                socks_color=skc,
            )
            fb = full.resize((280, 560), Image.Resampling.LANCZOS)
            bu = full.crop(BUST_CROP_1408).resize((240, 240), Image.Resampling.LANCZOS)
            card = Image.new("RGB", (532, 560), (18, 18, 18))
            card.paste(fb, (0, 0))
            card.paste(bu, (292, 160))
            lbl = f"#{i+1} {sk} | {hr} | {ks}"
            panels.append((lbl, card))
        _make_contact_sheet(panels, cols=4, out_path=PREVIEWS_DIR / "qa_gallery_12players.png")

    elif kind in CATEGORY_OUT_DIR:
        ids = _list_ids(kind)
        panels = []
        for aid in ids:
            if kind == "heads":
                im = composite_player(skin="tan_warm", head=aid, hair=None, jersey="kit_01")
                im = im.crop(BUST_CROP_1408).resize((280, 280), Image.Resampling.LANCZOS)
            elif kind == "eyes":
                im = composite_player(skin="light_neutral", head="head_01", eyes=aid, hair=None)
                im = im.crop((540, 320, 868, 490)).resize((328, 170), Image.Resampling.LANCZOS)
            elif kind == "eyebrows":
                im = composite_player(skin="light_neutral", head="head_01", eyes="eyes_01" if (CATEGORY_OUT_DIR["eyes"]/"eyes_01_sclera.png").exists() else None, eyebrows=aid, hair=None)
                im = im.crop((540, 300, 868, 470)).resize((328, 170), Image.Resampling.LANCZOS)
            elif kind == "noses":
                im = composite_player(skin="medium_olive", head="head_01", nose=aid, hair=None)
                im = im.crop((560, 340, 848, 560)).resize((288, 220), Image.Resampling.LANCZOS)
            elif kind == "mouths":
                im = composite_player(skin="medium_olive", head="head_01", mouth=aid, hair=None)
                im = im.crop((560, 420, 848, 590)).resize((288, 170), Image.Resampling.LANCZOS)
            elif kind == "hair":
                im = composite_player(skin="light_neutral", head="head_01", eyes="eyes_01" if (CATEGORY_OUT_DIR["eyes"]/"eyes_01_sclera.png").exists() else None, eyebrows="brow_01" if (CATEGORY_OUT_DIR["eyebrows"]/"brow_01.png").exists() else None, nose="nose_01" if (CATEGORY_OUT_DIR["noses"]/"nose_01.png").exists() else None, mouth="mouth_01" if (CATEGORY_OUT_DIR["mouths"]/"mouth_01.png").exists() else None, hair=aid, hair_color="dark_brown")
                im = im.crop(BUST_CROP_1408).resize((280, 280), Image.Resampling.LANCZOS)
            elif kind == "beards":
                im = composite_player(skin="light_neutral", head="head_01", eyes="eyes_01" if (CATEGORY_OUT_DIR["eyes"]/"eyes_01_sclera.png").exists() else None, eyebrows="brow_01" if (CATEGORY_OUT_DIR["eyebrows"]/"brow_01.png").exists() else None, nose="nose_01" if (CATEGORY_OUT_DIR["noses"]/"nose_01.png").exists() else None, mouth="mouth_01" if (CATEGORY_OUT_DIR["mouths"]/"mouth_01.png").exists() else None, beard=aid, hair="hair_04")
                im = im.crop(BUST_CROP_1408).resize((280, 280), Image.Resampling.LANCZOS)
            elif kind == "age":
                im = composite_player(skin="light_neutral", head="head_01", eyes="eyes_01" if (CATEGORY_OUT_DIR["eyes"]/"eyes_01_sclera.png").exists() else None, eyebrows="brow_01" if (CATEGORY_OUT_DIR["eyebrows"]/"brow_01.png").exists() else None, nose="nose_01" if (CATEGORY_OUT_DIR["noses"]/"nose_01.png").exists() else None, mouth="mouth_01" if (CATEGORY_OUT_DIR["mouths"]/"mouth_01.png").exists() else None, age=aid, hair="hair_04")
                im = im.crop(BUST_CROP_1408).resize((300, 300), Image.Resampling.LANCZOS)
            elif kind == "jerseys":
                im = composite_player(skin="light_neutral", head="head_01", jersey=aid, kit_style="stripes", primary="#1D4ED8", secondary="#FFFFFF", trim="#FACC15")
                im = im.crop((144, 520, 1264, 1640)).resize((320, 320), Image.Resampling.LANCZOS)
            elif kind == "shorts":
                im = composite_player(skin="light_neutral", shorts=aid, shorts_color="#1D4ED8", trim="#FFFFFF")
                im = im.crop((288, 1300, 1120, 2060)).resize((320, 293), Image.Resampling.LANCZOS)
            elif kind == "socks_boots":
                im = composite_player(skin="light_neutral", boots=aid)
                im = im.crop((288, 2260, 1120, 2720)).resize((360, 199), Image.Resampling.LANCZOS)
            else:
                continue
            panels.append((aid, im))
        cols = 3 if kind in ("heads", "age", "jerseys", "socks_boots") else 4
        if kind == "jerseys":
            cols = 5
        elif kind == "eyes" or kind == "eyebrows" or kind == "noses" or kind == "beards":
            cols = 3
        _make_contact_sheet(panels, cols=cols, out_path=PREVIEWS_DIR / f"qa_{kind}.png")
    else:
        raise ValueError(f"Unknown qa-sheet kind: {kind}")


# ---------------------------------------------------------------------------
# Subcommand 6: export (WebP 640x1280 + portrait_manifest.json)
# ---------------------------------------------------------------------------

def cmd_export(args: argparse.Namespace) -> None:
    EXPORT_DIR.mkdir(parents=True, exist_ok=True)
    export_folders = [
        "01_body",
        "02_heads",
        "03_eyes",
        "04_eyebrows",
        "05_noses",
        "06_mouths",
        "07_hair",
        "08_beards",
        "09_kits/jerseys",
        "09_kits/shorts",
        "09_kits/socks_boots",
        "09_kits/patterns",
        "10_age",
    ]

    exported_files: List[str] = []
    manifest_assets: Dict[str, List] = {}
    total_bytes = 0

    for rel in export_folders:
        src_d = MVP_DIR / rel
        if not src_d.exists():
            continue
        dst_d = EXPORT_DIR / rel
        dst_d.mkdir(parents=True, exist_ok=True)
        for p in sorted(src_d.glob("*.png")):
            im = Image.open(p).convert("RGBA")
            im_s = premult_resize(im, (EXPORT_W, EXPORT_H))
            out_p = dst_d / f"{p.stem}.webp"
            im_s.save(out_p, format="WEBP", quality=90, method=4)
            rel_webp = f"{rel}/{p.stem}.webp"
            exported_files.append(rel_webp)
            total_bytes += out_p.stat().st_size

    def _rel_if_exists(rel_path: str) -> Optional[str]:
        return rel_path if (EXPORT_DIR / rel_path).exists() else None

    # Build structured manifest
    eyes_list = []
    for eid in _list_ids("eyes"):
        eyes_list.append({
            "id": eid,
            "sclera": f"03_eyes/{eid}_sclera.webp",
            "iris": f"03_eyes/{eid}_iris.webp",
            "eyelids": f"03_eyes/{eid}_eyelids.webp",
        })

    mouths_list = []
    for mid in _list_ids("mouths"):
        mouths_list.append({
            "id": mid,
            "base": f"06_mouths/{mid}.webp",
            "lipMask": _rel_if_exists(f"06_mouths/{mid}_lipmask.webp"),
        })

    hair_list = []
    for hid in _list_ids("hair"):
        hair_list.append({
            "id": hid,
            "front": f"07_hair/{hid}_front.webp",
            "back": _rel_if_exists(f"07_hair/{hid}_back.webp"),
        })

    jerseys_list = []
    for jid in _list_ids("jerseys"):
        jerseys_list.append({
            "id": jid,
            "base": f"09_kits/jerseys/{jid}.webp",
            "mask": _rel_if_exists(f"09_kits/jerseys/{jid}_mask.webp"),
            "longSleeve": jid == "kit_05",
        })

    shorts_list = []
    for sid in _list_ids("shorts"):
        shorts_list.append({
            "id": sid,
            "base": f"09_kits/shorts/{sid}.webp",
            "mask": _rel_if_exists(f"09_kits/shorts/{sid}_mask.webp"),
        })

    scale_x = EXPORT_W / MASTER_W
    scale_y = EXPORT_H / MASTER_H

    manifest = {
        "version": 2,
        "format": "webp",
        "quality": 90,
        "canvas": {"width": EXPORT_W, "height": EXPORT_H},
        "sourceCanvas": {"width": MASTER_W, "height": MASTER_H},
        "bustCrop": {
            "x": round(BUST_CROP_1408[0] * scale_x),
            "y": round(BUST_CROP_1408[1] * scale_y),
            "width": round((BUST_CROP_1408[2] - BUST_CROP_1408[0]) * scale_x),
            "height": round((BUST_CROP_1408[3] - BUST_CROP_1408[1]) * scale_y),
        },
        "profileCrop": {
            "x": round(PROFILE_CROP_1408[0] * scale_x),
            "y": round(PROFILE_CROP_1408[1] * scale_y),
            "width": round((PROFILE_CROP_1408[2] - PROFILE_CROP_1408[0]) * scale_x),
            "height": round((PROFILE_CROP_1408[3] - PROFILE_CROP_1408[1]) * scale_y),
        },
        "anchorGrid": {k: round(v * (scale_x if k == "center_x" else scale_y)) for k, v in ANCHORS_1408.items()},
        "zOrder": [
            {"z": 0, "layer": "ground_shadow"},
            {"z": 1, "layer": "hair_back", "colorMap": "hair"},
            {"z": 2, "layer": "body_skin", "colorMap": "skin"},
            {"z": 3, "layer": "socks", "colorMap": "kit"},
            {"z": 4, "layer": "boots", "colorMap": "fixed"},
            {"z": 5, "layer": "shorts", "colorMap": "kit"},
            {"z": 6, "layer": "jersey", "colorMap": "kit"},
            {"z": 7, "layer": "head_base", "colorMap": "skin"},
            {"z": 8, "layer": "age_details", "colorMap": "fixed"},
            {"z": 9, "layer": "nose", "colorMap": "skin"},
            {"z": 10, "layer": "mouth", "colorMap": "skin+lipTint"},
            {"z": 11, "layer": "eyes_sclera", "colorMap": "fixed"},
            {"z": 12, "layer": "eyes_iris", "colorMap": "eye"},
            {"z": 13, "layer": "eyes_eyelids", "colorMap": "skin"},
            {"z": 14, "layer": "eyebrows", "colorMap": "hair"},
            {"z": 15, "layer": "beard", "colorMap": "hair"},
            {"z": 16, "layer": "hair_front", "colorMap": "hair"},
        ],
        "assets": {
            "body": ["01_body/body_skin_01.webp"],
            "heads": [f"02_heads/{i}.webp" for i in _list_ids("heads")],
            "eyes": eyes_list,
            "eyebrows": [f"04_eyebrows/{i}.webp" for i in _list_ids("eyebrows")],
            "noses": [f"05_noses/{i}.webp" for i in _list_ids("noses")],
            "mouths": mouths_list,
            "hair": hair_list,
            "beards": [f"08_beards/{i}.webp" for i in _list_ids("beards")],
            "jerseys": jerseys_list,
            "shorts": shorts_list,
            "socks": [{"id": "socks_01", "base": "09_kits/socks_boots/socks_01.webp", "mask": "09_kits/socks_boots/socks_01_mask.webp"}],
            "boots": [f"09_kits/socks_boots/{i}.webp" for i in _list_ids("socks_boots")],
            "patterns": {
                k: f"09_kits/patterns/{k}_mask.webp"
                for k in PATTERN_STYLES
                if k != "solid" and (EXPORT_DIR / f"09_kits/patterns/{k}_mask.webp").exists()
            },
            "age": [f"10_age/{i}.webp" for i in _list_ids("age")],
        },
        "assetMeta": ASSET_META,
        "palettes": {
            "skin": {
                k: {
                    "label": v["label"],
                    "stops": [[t, list(c)] for t, c in v["stops"]],
                    "lipTint": list(v["lip_tint"]),
                    "lipStrength": v["lip_strength"],
                }
                for k, v in SKIN_PRESETS.items()
            },
            "hair": {k: [[t, list(c)] for t, c in v] for k, v in HAIR_PRESETS.items()},
            "eyes": {k: list(v) for k, v in EYE_COLORS.items()},
        },
    }

    manifest_path = EXPORT_DIR / "portrait_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"[export] Exported {len(exported_files)} WebP files ({total_bytes / (1024*1024):.2f} MB) + portrait_manifest.json")

    if args.verify:
        errors = []
        def check_file(rel_p: Optional[str]):
            if not rel_p:
                return
            full_p = EXPORT_DIR / rel_p
            if not full_p.exists():
                errors.append(f"MISSING: {rel_p}")
                return
            im = Image.open(full_p)
            if im.size != (EXPORT_W, EXPORT_H):
                errors.append(f"BAD SIZE {im.size}: {rel_p}")
            if "A" not in im.getbands():
                errors.append(f"NO ALPHA: {rel_p}")

        a = manifest["assets"]
        for k in ("body", "heads", "eyebrows", "noses", "beards", "boots", "age"):
            for f in a[k]:
                check_file(f)
        for e in a["eyes"]:
            check_file(e["sclera"]); check_file(e["iris"]); check_file(e["eyelids"])
        for m in a["mouths"]:
            check_file(m["base"]); check_file(m["lipMask"])
        for h in a["hair"]:
            check_file(h["front"]); check_file(h["back"])
        for j in a["jerseys"]:
            check_file(j["base"]); check_file(j["mask"])
        for s in a["shorts"]:
            check_file(s["base"]); check_file(s["mask"])
        for sk in a["socks"]:
            check_file(sk["base"]); check_file(sk["mask"])
        for p in a["patterns"].values():
            check_file(p)

        if errors:
            print("[export --verify] ERRORS FOUND:")
            for er in errors:
                print("  -", er)
            sys.exit(1)
        print(f"[export --verify] OK — all manifest references valid, {EXPORT_W}x{EXPORT_H} with alpha.")

    if args.sync_desktop:
        if DESKTOP_PORTRAITS_DIR.exists():
            shutil.rmtree(DESKTOP_PORTRAITS_DIR)
        shutil.copytree(EXPORT_DIR, DESKTOP_PORTRAITS_DIR)
        print(f"[export --sync-desktop] Synced {EXPORT_DIR} -> {DESKTOP_PORTRAITS_DIR}")


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main() -> None:
    parser = argparse.ArgumentParser(description="Stadion Engine Modular Portrait Pipeline")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("init-masters")
    sub.add_parser("extract-base")

    pr = sub.add_parser("process-raw")
    pr.add_argument("category", choices=list(CATEGORY_TO_TILE.keys()))
    pr.add_argument("asset_id")
    pr.add_argument("--input", default=None)
    pr.add_argument("--no-register", action="store_true")

    par = sub.add_parser("process-all-raw")
    par.add_argument("--no-register", action="store_true")

    cp = sub.add_parser("compose")
    cp.add_argument("--skin", default="light_neutral", choices=list(SKIN_PRESETS.keys()))
    cp.add_argument("--hair-color", default="dark_brown", choices=list(HAIR_PRESETS.keys()))
    cp.add_argument("--eye-color", default="dark_brown", choices=list(EYE_COLORS.keys()))
    cp.add_argument("--head", default="head_01")
    cp.add_argument("--eyes", default=None)
    cp.add_argument("--eyebrows", default=None)
    cp.add_argument("--nose", default=None)
    cp.add_argument("--mouth", default=None)
    cp.add_argument("--hair", default="hair_04")
    cp.add_argument("--beard", default="none")
    cp.add_argument("--age", default="none")
    cp.add_argument("--jersey", default="kit_01")
    cp.add_argument("--shorts", default="shorts_01")
    cp.add_argument("--socks", default="socks_01")
    cp.add_argument("--boots", default="boots_01")
    cp.add_argument("--kit-style", default="solid", choices=PATTERN_STYLES)
    cp.add_argument("--primary", default="#1E3A8A")
    cp.add_argument("--secondary", default="#FFFFFF")
    cp.add_argument("--trim", default="#FACC15")
    cp.add_argument("--shorts-color", default="#FFFFFF")
    cp.add_argument("--socks-color", default="#1E3A8A")
    cp.add_argument("--bg", default="#121212")
    cp.add_argument("--bust", action="store_true")
    cp.add_argument("--scale", type=float, default=None)
    cp.add_argument("--out", required=True)

    qa = sub.add_parser("qa-sheet")
    qa.add_argument("kind")

    ex = sub.add_parser("export")
    ex.add_argument("--verify", action="store_true")
    ex.add_argument("--sync-desktop", action="store_true")

    args = parser.parse_args()
    if args.cmd == "init-masters":
        cmd_init_masters(args)
    elif args.cmd == "extract-base":
        cmd_extract_base(args)
    elif args.cmd == "process-raw":
        cmd_process_raw(args)
    elif args.cmd == "process-all-raw":
        cmd_process_all_raw(args)
    elif args.cmd == "compose":
        cmd_compose(args)
    elif args.cmd == "qa-sheet":
        cmd_qa_sheet(args)
    elif args.cmd == "export":
        cmd_export(args)


if __name__ == "__main__":
    main()
