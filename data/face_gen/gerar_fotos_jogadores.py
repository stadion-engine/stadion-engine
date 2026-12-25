#!/usr/bin/env python3
"""
Gerador modular de fotos/retratos de jogadores de futebol em Python.

Suporta 3 modos no mesmo script:
1. `procedural` (padrão): gera retratos estilizados em busto usando apenas Pillow.
   - Rápido, offline, sem necessidade de GPU e determinístico via seed/id.
   - Pinta a camisa automaticamente com as cores do clube (`cor_primaria`, `cor_secundaria`).
   - Ajusta distribuição visual (tons de pele, cabelos, grisalhos, barba) por país e idade.
2. `camadas`: combina sprites PNG transparentes organizados por pasta (estilo paperdoll/NewGAN),
   com tintura automática da camisa e suporte a fallback para `procedural` se faltar camada.
3. `sd`: gera retratos fotorrealistas localmente via IA (Hugging Face `diffusers` + `torch`),
   ideal para montar um banco/pool reutilizável de rostos (importação opcional/lazy).

Dependências:
  - Modos `procedural` e `camadas`: pip install pillow
  - Modo `sd`: pip install torch diffusers transformers accelerate safetensors pillow
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import random
import sys
from pathlib import Path
from typing import Any

try:
    from PIL import Image, ImageDraw, ImageFilter
except ImportError:
    print(
        "ERRO: Pillow não está instalado. Instale com: pip install pillow",
        file=sys.stderr,
    )
    raise SystemExit(1)

RESAMPLE_LANCZOS = getattr(Image, "Resampling", Image).LANCZOS


# ==============================================================================
# PALETAS E PERFIS DE DISTRIBUIÇÃO
# ==============================================================================

# Tons de pele ordenados do mais claro ao mais retinto
TONS_PELE = {
    "muito_clara": {"base": "#F2D4BE", "sombra": "#DCB49A", "luz": "#FBE5D4", "labio": "#C98C82"},
    "clara":       {"base": "#E8C1A0", "sombra": "#CE9F7B", "luz": "#F4D5BA", "labio": "#C18276"},
    "media_clara": {"base": "#D9A882", "sombra": "#BD875F", "luz": "#E7BC9B", "labio": "#B07163"},
    "parda":       {"base": "#C48D64", "sombra": "#A66E47", "luz": "#D3A17B", "labio": "#9A5E4F"},
    "morena":      {"base": "#9E6B47", "sombra": "#7F5031", "luz": "#B27E58", "labio": "#7D483A"},
    "escura":      {"base": "#73472C", "sombra": "#58341E", "luz": "#89593B", "labio": "#5B3224"},
    "retinta":     {"base": "#4E2E1D", "sombra": "#381F12", "luz": "#633D28", "labio": "#3E2016"},
}

CORES_CABELO = {
    "preto":            "#181617",
    "castanho_escuro":  "#2D211A",
    "castanho":         "#4E3624",
    "castanho_claro":   "#7A5434",
    "loiro":            "#C79E5C",
    "loiro_escuro":     "#9B7A43",
    "ruivo":            "#9B4424",
    "grisalho_escuro":  "#5E6063",
    "grisalho":         "#92969B",
}

CORES_OLHOS = {
    "castanho_escuro": "#2E1E14",
    "castanho":        "#593922",
    "mel":             "#87602C",
    "verde":           "#4E7351",
    "azul":            "#4B769E",
    "cinza":           "#697682",
}

ESTILOS_CABELO = [
    "careca",
    "raspado",
    "curto_classico",
    "curto_lateral",
    "topete",
    "cacheado",
    "afro",
    "medio",
    "moicano",
]

ESTILOS_BARBA = [
    "nenhuma",
    "por_fazer",
    "bigode",
    "cavanhaque",
    "barba_curta",
    "barba_cheia",
]

CORES_CAMISA_PADRAO = [
    ("#1E3A8A", "#FFFFFF"),
    ("#991B1B", "#FDE047"),
    ("#166534", "#FFFFFF"),
    ("#1F2937", "#38BDF8"),
    ("#FFFFFF", "#DC2626"),
    ("#FACC15", "#1E293B"),
    ("#581C87", "#FFFFFF"),
    ("#0F766E", "#F8FAFC"),
    ("#EA580C", "#111827"),
    ("#0284C7", "#FFFFFF"),
]

# Perfis simplificados por grupo regional (pesos aproximados para variedade visual)
PERFIS_REGIAO: dict[str, dict[str, dict[str, int]]] = {
    "europa_norte": {
        "pele": {"muito_clara": 40, "clara": 42, "media_clara": 10, "parda": 4, "morena": 2, "escura": 2},
        "cabelo_cor": {"loiro": 30, "loiro_escuro": 22, "castanho_claro": 20, "castanho": 16, "ruivo": 7, "castanho_escuro": 3, "preto": 2},
        "olhos": {"azul": 42, "verde": 18, "cinza": 14, "mel": 12, "castanho": 10, "castanho_escuro": 4},
        "cabelo_estilo": {"careca": 6, "raspado": 10, "curto_classico": 22, "curto_lateral": 24, "topete": 18, "cacheado": 8, "medio": 8, "moicano": 3, "afro": 1},
    },
    "europa_sul": {
        "pele": {"muito_clara": 15, "clara": 40, "media_clara": 32, "parda": 8, "morena": 3, "escura": 2},
        "cabelo_cor": {"preto": 26, "castanho_escuro": 38, "castanho": 22, "castanho_claro": 8, "loiro_escuro": 4, "loiro": 1, "ruivo": 1},
        "olhos": {"castanho_escuro": 30, "castanho": 38, "mel": 14, "verde": 10, "azul": 6, "cinza": 2},
        "cabelo_estilo": {"careca": 7, "raspado": 10, "curto_classico": 20, "curto_lateral": 24, "topete": 18, "cacheado": 10, "medio": 6, "moicano": 4, "afro": 1},
    },
    "america_sul_misto": {
        "pele": {"muito_clara": 6, "clara": 20, "media_clara": 22, "parda": 26, "morena": 14, "escura": 8, "retinta": 4},
        "cabelo_cor": {"preto": 42, "castanho_escuro": 32, "castanho": 16, "castanho_claro": 5, "loiro_escuro": 2, "loiro": 2, "ruivo": 1},
        "olhos": {"castanho_escuro": 42, "castanho": 34, "mel": 12, "verde": 7, "azul": 4, "cinza": 1},
        "cabelo_estilo": {"careca": 5, "raspado": 14, "curto_classico": 14, "curto_lateral": 24, "topete": 14, "cacheado": 12, "afro": 7, "medio": 4, "moicano": 6},
    },
    "america_sul_andino": {
        "pele": {"clara": 12, "media_clara": 34, "parda": 36, "morena": 14, "escura": 3, "retinta": 1},
        "cabelo_cor": {"preto": 55, "castanho_escuro": 32, "castanho": 10, "castanho_claro": 2, "loiro_escuro": 1},
        "olhos": {"castanho_escuro": 58, "castanho": 30, "mel": 8, "verde": 3, "azul": 1},
        "cabelo_estilo": {"careca": 4, "raspado": 14, "curto_classico": 20, "curto_lateral": 24, "topete": 14, "cacheado": 8, "medio": 8, "moicano": 6, "afro": 2},
    },
    "africa_subsaariana": {
        "pele": {"morena": 12, "escura": 44, "retinta": 44},
        "cabelo_cor": {"preto": 90, "castanho_escuro": 10},
        "olhos": {"castanho_escuro": 82, "castanho": 16, "mel": 2},
        "cabelo_estilo": {"careca": 12, "raspado": 32, "curto_lateral": 18, "afro": 22, "cacheado": 8, "moicano": 6, "curto_classico": 2},
    },
    "norte_africa_oriente": {
        "pele": {"clara": 18, "media_clara": 38, "parda": 30, "morena": 10, "escura": 4},
        "cabelo_cor": {"preto": 52, "castanho_escuro": 34, "castanho": 10, "castanho_claro": 3, "loiro_escuro": 1},
        "olhos": {"castanho_escuro": 50, "castanho": 32, "mel": 10, "verde": 5, "azul": 3},
        "cabelo_estilo": {"careca": 6, "raspado": 14, "curto_classico": 20, "curto_lateral": 24, "topete": 16, "cacheado": 14, "medio": 4, "moicano": 2},
    },
    "asia_leste": {
        "pele": {"muito_clara": 26, "clara": 48, "media_clara": 22, "parda": 4},
        "cabelo_cor": {"preto": 82, "castanho_escuro": 16, "castanho": 2},
        "olhos": {"castanho_escuro": 78, "castanho": 20, "mel": 2},
        "cabelo_estilo": {"careca": 3, "raspado": 8, "curto_classico": 26, "curto_lateral": 24, "topete": 18, "medio": 17, "cacheado": 2, "moicano": 2},
    },
    "asia_sul": {
        "pele": {"media_clara": 16, "parda": 40, "morena": 32, "escura": 12},
        "cabelo_cor": {"preto": 86, "castanho_escuro": 12, "castanho": 2},
        "olhos": {"castanho_escuro": 74, "castanho": 22, "mel": 4},
        "cabelo_estilo": {"careca": 6, "raspado": 14, "curto_classico": 24, "curto_lateral": 22, "topete": 18, "cacheado": 8, "medio": 6, "moicano": 2},
    },
    "global": {
        "pele": {"muito_clara": 12, "clara": 22, "media_clara": 20, "parda": 18, "morena": 12, "escura": 10, "retinta": 6},
        "cabelo_cor": {"preto": 42, "castanho_escuro": 24, "castanho": 14, "castanho_claro": 8, "loiro_escuro": 4, "loiro": 5, "ruivo": 3},
        "olhos": {"castanho_escuro": 38, "castanho": 28, "mel": 10, "verde": 9, "azul": 12, "cinza": 3},
        "cabelo_estilo": {"careca": 7, "raspado": 14, "curto_classico": 18, "curto_lateral": 22, "topete": 14, "cacheado": 10, "afro": 5, "medio": 6, "moicano": 4},
    },
}

PAIS_PARA_PERFIL: dict[str, str] = {
    # Europa Norte/Centro
    "GER": "europa_norte", "ENG": "europa_norte", "SCO": "europa_norte", "WAL": "europa_norte",
    "NIR": "europa_norte", "IRL": "europa_norte", "NED": "europa_norte", "BEL": "europa_norte",
    "DEN": "europa_norte", "SWE": "europa_norte", "NOR": "europa_norte", "FIN": "europa_norte",
    "ISL": "europa_norte", "POL": "europa_norte", "CZE": "europa_norte", "SVK": "europa_norte",
    "AUT": "europa_norte", "SUI": "europa_norte", "UKR": "europa_norte", "RUS": "europa_norte",
    "BLR": "europa_norte", "EST": "europa_norte", "LVA": "europa_norte", "LTU": "europa_norte",
    "HUN": "europa_norte", "ROU": "europa_norte", "AUS": "europa_norte", "NZL": "europa_norte",
    # Europa Sul/Oeste
    "POR": "europa_sul", "ESP": "europa_sul", "ITA": "europa_sul", "FRA": "europa_sul",
    "GRE": "europa_sul", "CRO": "europa_sul", "SRB": "europa_sul", "SVN": "europa_sul",
    "BIH": "europa_sul", "MNE": "europa_sul", "MKD": "europa_sul", "ALB": "europa_sul",
    "BUL": "europa_sul", "TUR": "europa_sul", "CYP": "europa_sul", "MLT": "europa_sul",
    "ARG": "europa_sul", "URU": "europa_sul",
    # América Latina mista
    "BRA": "america_sul_misto", "COL": "america_sul_misto", "VEN": "america_sul_misto",
    "PAN": "america_sul_misto", "CRC": "america_sul_misto", "CUB": "america_sul_misto",
    "DOM": "america_sul_misto", "PUR": "america_sul_misto", "USA": "america_sul_misto",
    "CAN": "america_sul_misto",
    # Andino/Central
    "PER": "america_sul_andino", "BOL": "america_sul_andino", "ECU": "america_sul_andino",
    "CHI": "america_sul_andino", "PAR": "america_sul_andino", "MEX": "america_sul_andino",
    "GUA": "america_sul_andino", "HON": "america_sul_andino", "SLV": "america_sul_andino",
    "NCA": "america_sul_andino",
    # África Subsaariana
    "NGA": "africa_subsaariana", "SEN": "africa_subsaariana", "GHA": "africa_subsaariana",
    "CMR": "africa_subsaariana", "CIV": "africa_subsaariana", "MLI": "africa_subsaariana",
    "ANG": "africa_subsaariana", "MOZ": "africa_subsaariana", "CPV": "africa_subsaariana",
    "GNB": "africa_subsaariana", "RSA": "africa_subsaariana", "COD": "africa_subsaariana",
    "CGO": "africa_subsaariana", "GAB": "africa_subsaariana", "KEN": "africa_subsaariana",
    "ETH": "africa_subsaariana", "TAN": "africa_subsaariana", "UGA": "africa_subsaariana",
    "ZAM": "africa_subsaariana", "ZIM": "africa_subsaariana", "JAM": "africa_subsaariana",
    "HAI": "africa_subsaariana", "TRI": "africa_subsaariana",
    # Norte da África / Oriente Médio
    "MAR": "norte_africa_oriente", "ALG": "norte_africa_oriente", "TUN": "norte_africa_oriente",
    "EGY": "norte_africa_oriente", "LBY": "norte_africa_oriente", "KSA": "norte_africa_oriente",
    "QAT": "norte_africa_oriente", "UAE": "norte_africa_oriente", "IRN": "norte_africa_oriente",
    "IRQ": "norte_africa_oriente", "JOR": "norte_africa_oriente", "SYR": "norte_africa_oriente",
    "LBN": "norte_africa_oriente", "ISR": "norte_africa_oriente",
    # Ásia Leste / Sudeste
    "JPN": "asia_leste", "KOR": "asia_leste", "PRK": "asia_leste", "CHN": "asia_leste",
    "TPE": "asia_leste", "HKG": "asia_leste", "MAC": "asia_leste", "THA": "asia_leste",
    "VIE": "asia_leste", "IDN": "asia_leste", "MAS": "asia_leste", "SIN": "asia_leste",
    "PHI": "asia_leste", "MYA": "asia_leste", "CAM": "asia_leste",
    # Ásia Sul
    "IND": "asia_sul", "PAK": "asia_sul", "BAN": "asia_sul", "SRI": "asia_sul",
    "NEP": "asia_sul", "AFG": "asia_sul",
}


# ==============================================================================
# UTILITÁRIOS DE COR E ALEATORIEDADE DETERMINÍSTICA
# ==============================================================================

def hex_para_rgb(cor_hex: str) -> tuple[int, int, int]:
    h = cor_hex.strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    if len(h) != 6:
        raise ValueError(f"Cor hexadecimal inválida: {cor_hex}")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def hex_para_rgba(cor_hex: str, alpha: int = 255) -> tuple[int, int, int, int]:
    r, g, b = hex_para_rgb(cor_hex)
    return (r, g, b, alpha)


def ajustar_brilho(rgb: tuple[int, int, int], fator: float) -> tuple[int, int, int]:
    return (
        max(0, min(255, int(rgb[0] * fator))),
        max(0, min(255, int(rgb[1] * fator))),
        max(0, min(255, int(rgb[2] * fator))),
    )


def misturar_cores(
    c1: tuple[int, int, int],
    c2: tuple[int, int, int],
    peso_c2: float,
) -> tuple[int, int, int]:
    p = max(0.0, min(1.0, peso_c2))
    return (
        int(c1[0] * (1 - p) + c2[0] * p),
        int(c1[1] * (1 - p) + c2[1] * p),
        int(c1[2] * (1 - p) + c2[2] * p),
    )


def seed_estavel(texto: str) -> int:
    digest = hashlib.sha256(texto.encode("utf-8")).digest()
    return int.from_bytes(digest[:8], "big")


def escolher_ponderado(rng: random.Random, pesos: dict[str, int]) -> str:
    chaves = list(pesos.keys())
    valores = list(pesos.values())
    return rng.choices(chaves, weights=valores, k=1)[0]


def gerar_dna_jogador(jogador: dict[str, Any], seed_base: int = 0) -> dict[str, Any]:
    """Gera atributos visuais determinísticos a partir dos metadados do jogador."""
    jid = str(jogador.get("id", "player"))
    seed_val = jogador.get("seed")
    if seed_val is None:
        seed_val = seed_estavel(f"{seed_base}:{jid}")
    else:
        seed_val = int(seed_val)
    rng = random.Random(seed_val)

    pais = str(jogador.get("pais", "")).upper()
    perfil_nome = jogador.get("perfil") or PAIS_PARA_PERFIL.get(pais, "global")
    perfil = PERFIS_REGIAO.get(perfil_nome, PERFIS_REGIAO["global"])

    idade = int(jogador.get("idade", rng.randint(17, 36)))
    pele_id = jogador.get("pele") or escolher_ponderado(rng, perfil["pele"])
    if pele_id not in TONS_PELE:
        pele_id = "media_clara"

    cabelo_cor_id = jogador.get("cor_cabelo") or escolher_ponderado(rng, perfil["cabelo_cor"])
    if cabelo_cor_id not in CORES_CABELO:
        cabelo_cor_id = "castanho_escuro"

    # Chances sutis de cabelos grisalhos em atletas mais experientes
    if not jogador.get("cor_cabelo"):
        if idade >= 35 and rng.random() < 0.35:
            cabelo_cor_id = "grisalho" if rng.random() < 0.35 else "grisalho_escuro"
        elif idade >= 31 and rng.random() < 0.14:
            cabelo_cor_id = "grisalho_escuro"

    olhos_id = jogador.get("cor_olhos") or escolher_ponderado(rng, perfil["olhos"])
    if olhos_id not in CORES_OLHOS:
        olhos_id = "castanho_escuro"

    cabelo_estilo = jogador.get("cabelo") or escolher_ponderado(rng, perfil["cabelo_estilo"])
    if cabelo_estilo not in ESTILOS_CABELO:
        cabelo_estilo = "curto_lateral"

    # Barba conforme idade
    if jogador.get("barba") in ESTILOS_BARBA:
        barba = jogador["barba"]
    else:
        if idade < 19:
            barba_pesos = {"nenhuma": 82, "por_fazer": 14, "bigode": 2, "cavanhaque": 2}
        elif idade < 24:
            barba_pesos = {"nenhuma": 48, "por_fazer": 26, "bigode": 5, "cavanhaque": 6, "barba_curta": 12, "barba_cheia": 3}
        else:
            barba_pesos = {"nenhuma": 28, "por_fazer": 24, "bigode": 6, "cavanhaque": 8, "barba_curta": 22, "barba_cheia": 12}
        barba = escolher_ponderado(rng, barba_pesos)

    cor_primaria, cor_secundaria = jogador.get("cor_primaria"), jogador.get("cor_secundaria")
    if not cor_primaria:
        par = rng.choice(CORES_CAMISA_PADRAO)
        cor_primaria = par[0]
        cor_secundaria = cor_secundaria or par[1]
    elif not cor_secundaria:
        cor_secundaria = "#FFFFFF"

    estilo_camisa = jogador.get("estilo_camisa") or rng.choice(["lisa", "lisa", "listrada", "faixa", "gola_v"])
    formato_rosto = jogador.get("formato_rosto") or rng.choice(["oval", "oval", "quadrado", "redondo"])
    expressao = jogador.get("expressao") or rng.choice(["neutro", "sorriso_leve", "sorriso_leve", "sorriso_confiante"])
    espessura_sobrancelha = rng.randint(6, 10)
    largura_rosto = rng.randint(-6, 6)
    largura_ombros = rng.randint(-12, 14)

    return {
        "id": jid,
        "seed": seed_val,
        "pais": pais or None,
        "perfil": perfil_nome,
        "idade": idade,
        "pele": pele_id,
        "cor_cabelo": cabelo_cor_id,
        "cor_olhos": olhos_id,
        "cabelo": cabelo_estilo,
        "barba": barba,
        "formato_rosto": formato_rosto,
        "expressao": expressao,
        "cor_primaria": cor_primaria,
        "cor_secundaria": cor_secundaria,
        "estilo_camisa": estilo_camisa,
        "espessura_sobrancelha": espessura_sobrancelha,
        "largura_rosto": largura_rosto,
        "largura_ombros": largura_ombros,
    }


# ==============================================================================
# MODO 1: RENDERIZADOR PROCEDURAL (PILLOW COM 2X SUPERSAMPLING)
# ==============================================================================

def criar_fundo(tamanho: int, cor_fundo: str, transparente: bool) -> Image.Image:
    if transparente:
        return Image.new("RGBA", (tamanho, tamanho), (0, 0, 0, 0))

    base_rgb = hex_para_rgb(cor_fundo)
    topo_rgb = ajustar_brilho(base_rgb, 1.45)
    fundo = Image.new("RGBA", (tamanho, tamanho), (*base_rgb, 255))
    draw = ImageDraw.Draw(fundo)

    # Gradiente vertical sutil
    for y in range(tamanho):
        t = y / max(1, tamanho - 1)
        cor = misturar_cores(topo_rgb, base_rgb, t ** 0.9)
        draw.line([(0, y), (tamanho, y)], fill=(*cor, 255))

    # Vinheta/brilho central discreto atrás da cabeça
    glow = Image.new("RGBA", (tamanho, tamanho), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    r = int(tamanho * 0.42)
    cx, cy = tamanho // 2, int(tamanho * 0.43)
    gd.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(255, 255, 255, 24))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=tamanho * 0.12))
    fundo = Image.alpha_composite(fundo, glow)
    return fundo


def _desenhar_camisa(canvas: Image.Image, dna: dict[str, Any], cx: int, s: int) -> None:
    primaria = hex_para_rgb(dna["cor_primaria"])
    secundaria = hex_para_rgb(dna["cor_secundaria"])
    sombra_camisa = ajustar_brilho(primaria, 0.72)
    luz_camisa = ajustar_brilho(primaria, 1.12)
    ombro_extra = dna["largura_ombros"]

    # Máscara da silhueta do tronco/ombros
    mask = Image.new("L", (s, s), 0)
    md = ImageDraw.Draw(mask)
    x_esq = cx - (176 + ombro_extra)
    x_dir = cx + (176 + ombro_extra)
    y_ombro = int(s * 0.70)
    md.pieslice((x_esq - 12, y_ombro, x_dir + 12, int(s * 1.48)), start=180, end=360, fill=255)
    md.rectangle((x_esq - 12, int(s * 0.88), x_dir + 12, s + 10), fill=255)

    camisa_layer = Image.new("RGBA", (s, s), (*primaria, 255))
    cd = ImageDraw.Draw(camisa_layer)

    estilo = dna["estilo_camisa"]
    if estilo == "listrada":
        for i in range(-4, 5):
            if i % 2 == 0:
                bx = cx + i * 38
                cd.rectangle((bx - 16, y_ombro - 10, bx + 16, s + 10), fill=(*secundaria, 255))
    elif estilo == "faixa":
        cd.polygon(
            [(cx - 180, s + 20), (cx + 120, y_ombro - 10), (cx + 185, y_ombro - 10), (cx - 115, s + 20)],
            fill=(*secundaria, 255),
        )

    # Sombreado lateral de volume nos ombros
    sombra = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sombra)
    sd.ellipse((cx - 210, y_ombro - 15, cx - 80, s + 60), fill=(*luz_camisa, 42))
    sd.ellipse((cx + 75, y_ombro - 5, cx + 220, s + 60), fill=(*sombra_camisa, 115))
    camisa_layer = Image.alpha_composite(camisa_layer, sombra)

    # Aplica usando a máscara do tronco
    base = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    base.paste(camisa_layer, (0, 0), mask)
    canvas.alpha_composite(base)

    # Gola na cor secundária
    d = ImageDraw.Draw(canvas)
    if estilo == "gola_v":
        d.polygon(
            [(cx - 58, int(s * 0.695)), (cx + 58, int(s * 0.695)), (cx, int(s * 0.845))],
            fill=(*secundaria, 255),
        )
        d.polygon(
            [(cx - 46, int(s * 0.69)), (cx + 46, int(s * 0.69)), (cx, int(s * 0.81))],
            fill=(*hex_para_rgb(TONS_PELE[dna["pele"]]["sombra"]), 255),
        )
    else:
        d.ellipse((cx - 58, int(s * 0.665), cx + 58, int(s * 0.775)), fill=(*secundaria, 255))
        d.ellipse((cx - 45, int(s * 0.665), cx + 45, int(s * 0.752)), fill=(*hex_para_rgb(TONS_PELE[dna["pele"]]["sombra"]), 255))

    # Pequeno escudo genérico decorativo no peito
    sx, sy = cx + 62, int(s * 0.845)
    d.polygon(
        [(sx - 14, sy - 14), (sx + 14, sy - 14), (sx + 12, sy + 6), (sx, sy + 18), (sx - 12, sy + 6)],
        fill=(*secundaria, 235),
        outline=(*ajustar_brilho(secundaria, 0.75), 255),
    )


def _desenhar_cabelo_tras(canvas: Image.Image, dna: dict[str, Any], cx: int, cy: int, rx: int, ry: int, cor: tuple[int, int, int]) -> None:
    estilo = dna["cabelo"]
    sombra = ajustar_brilho(cor, 0.72)
    d = ImageDraw.Draw(canvas)

    if estilo == "afro":
        r_afro = rx + 34
        d.ellipse((cx - r_afro, cy - ry - 30, cx + r_afro, cy + 16), fill=(*cor, 255))
        for ang_deg in range(160, 381, 24):
            ang = math.radians(ang_deg)
            bx = cx + int(math.cos(ang) * (rx + 18))
            by = cy - 16 + int(math.sin(ang) * (ry + 6))
            d.ellipse((bx - 28, by - 28, bx + 28, by + 28), fill=(*cor, 255))
    elif estilo == "medio":
        d.rounded_rectangle(
            (cx - rx - 16, cy - ry - 12, cx + rx + 16, cy + ry - 10),
            radius=64,
            fill=(*sombra, 255),
        )
    elif estilo == "cacheado":
        for ang_deg in range(175, 366, 22):
            ang = math.radians(ang_deg)
            bx = cx + int(math.cos(ang) * (rx + 4))
            by = cy - 10 + int(math.sin(ang) * (ry - 2))
            d.ellipse((bx - 24, by - 24, bx + 24, by + 24), fill=(*sombra, 255))


def _desenhar_cabelo_frente(
    canvas: Image.Image,
    dna: dict[str, Any],
    cx: int,
    cy: int,
    rx: int,
    ry: int,
    head_mask: Image.Image,
    cor: tuple[int, int, int],
) -> None:
    estilo = dna["cabelo"]
    luz = ajustar_brilho(cor, 1.28)
    d = ImageDraw.Draw(canvas)

    if estilo == "careca":
        brilho = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        bd = ImageDraw.Draw(brilho)
        bd.ellipse((cx - rx + 18, cy - ry + 12, cx + 10, cy - ry + 48), fill=(255, 255, 255, 42))
        brilho = brilho.filter(ImageFilter.GaussianBlur(radius=6))
        canvas.alpha_composite(brilho)
        return

    if estilo == "raspado":
        cap = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        cd = ImageDraw.Draw(cap)
        cd.rectangle((cx - rx - 6, cy - ry - 10, cx + rx + 6, cy - 42), fill=(*cor, 170))
        # Recorta respeitando o contorno da cabeça
        recortado = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        recortado.paste(cap, (0, 0), head_mask)
        canvas.alpha_composite(recortado)
        return

    if estilo == "curto_classico":
        d.chord((cx - rx - 6, cy - ry - 18, cx + rx + 6, cy + 8), start=175, end=365, fill=(*cor, 255))
        d.ellipse((cx - rx + 2, cy - ry - 20, cx + rx - 2, cy - 28), fill=(*cor, 255))
        # Costeletas discretas
        d.rectangle((cx - rx - 2, cy - 30, cx - rx + 11, cy + 12), fill=(*cor, 255))
        d.rectangle((cx + rx - 11, cy - 30, cx + rx + 2, cy + 12), fill=(*cor, 255))
        d.arc((cx - rx + 16, cy - ry - 8, cx + rx - 20, cy - 16), start=205, end=325, fill=(*luz, 110), width=5)

    elif estilo == "curto_lateral":
        # Laterais baixas (efeito degradê)
        fade = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        fd = ImageDraw.Draw(fade)
        fd.rectangle((cx - rx - 6, cy - ry - 10, cx + rx + 6, cy + 4), fill=(*cor, 115))
        rec = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        rec.paste(fade, (0, 0), head_mask)
        canvas.alpha_composite(rec)
        # Topo penteado
        d.polygon(
            [
                (cx - rx + 6, cy - 48),
                (cx - rx + 14, cy - ry - 14),
                (cx + 8, cy - ry - 24),
                (cx + rx - 8, cy - ry - 8),
                (cx + rx - 10, cy - 52),
                (cx + 18, cy - 68),
            ],
            fill=(*cor, 255),
        )
        d.arc((cx - rx + 20, cy - ry - 14, cx + rx - 22, cy - 30), start=200, end=320, fill=(*luz, 110), width=5)

    elif estilo == "topete":
        fade = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        fd = ImageDraw.Draw(fade)
        fd.rectangle((cx - rx - 6, cy - ry - 10, cx + rx + 6, cy + 2), fill=(*cor, 105))
        rec = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        rec.paste(fade, (0, 0), head_mask)
        canvas.alpha_composite(rec)
        d.ellipse((cx - rx + 10, cy - ry - 40, cx + rx - 6, cy - 36), fill=(*cor, 255))
        d.polygon(
            [(cx - rx + 12, cy - 56), (cx + rx - 12, cy - 56), (cx + rx - 18, cy - ry - 18), (cx - rx + 24, cy - ry - 26)],
            fill=(*cor, 255),
        )
        d.arc((cx - 42, cy - ry - 32, cx + 48, cy - 42), start=200, end=325, fill=(*luz, 120), width=6)

    elif estilo == "cacheado":
        for i in range(-3, 4):
            bx = cx + i * 22
            by = cy - ry + abs(i) * 8
            r = 22 - abs(i)
            d.ellipse((bx - r, by - r, bx + r, by + r), fill=(*cor, 255))
        for i in range(-2, 3):
            bx = cx + i * 24
            by = cy - ry + 20 + abs(i) * 6
            d.ellipse((bx - 18, by - 16, bx + 18, by + 16), fill=(*ajustar_brilho(cor, 1.12), 255))

    elif estilo == "afro":
        d.chord((cx - rx - 8, cy - ry - 20, cx + rx + 8, cy - 30), start=180, end=360, fill=(*cor, 255))
        d.arc((cx - rx + 10, cy - ry - 12, cx + rx - 10, cy - 18), start=205, end=315, fill=(*luz, 80), width=7)

    elif estilo == "medio":
        d.chord((cx - rx - 16, cy - ry - 22, cx + rx + 16, cy + 10), start=175, end=365, fill=(*cor, 255))
        # Franja repartida de leve
        d.polygon(
            [(cx - rx - 10, cy - 36), (cx - 10, cy - 46), (cx + 12, cy - 70), (cx - 8, cy - ry - 8)],
            fill=(*cor, 255),
        )
        d.polygon(
            [(cx + 8, cy - 68), (cx + rx + 10, cy - 34), (cx + rx + 8, cy - ry + 4)],
            fill=(*cor, 255),
        )
        d.arc((cx - rx + 16, cy - ry - 10, cx + rx - 16, cy - 28), start=205, end=325, fill=(*luz, 100), width=5)

    elif estilo == "moicano":
        fade = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        fd = ImageDraw.Draw(fade)
        fd.rectangle((cx - rx - 4, cy - ry - 4, cx + rx + 4, cy - 8), fill=(*cor, 75))
        rec = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        rec.paste(fade, (0, 0), head_mask)
        canvas.alpha_composite(rec)
        d.polygon(
            [(cx - 24, cy - 52), (cx - 34, cy - ry - 22), (cx, cy - ry - 42), (cx + 34, cy - ry - 22), (cx + 24, cy - 52)],
            fill=(*cor, 255),
        )


def _desenhar_barba(
    canvas: Image.Image,
    dna: dict[str, Any],
    cx: int,
    cy: int,
    rx: int,
    ry: int,
    head_mask: Image.Image,
    cor_cabelo: tuple[int, int, int],
) -> None:
    barba = dna["barba"]
    if barba == "nenhuma":
        return

    y_mouth = cy + 50
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    bd = ImageDraw.Draw(layer)

    if barba == "por_fazer":
        bd.chord((cx - rx + 6, cy + 4, cx + rx - 6, cy + ry + 6), start=15, end=165, fill=(*cor_cabelo, 68))
        bd.rectangle((cx - 26, y_mouth - 14, cx + 26, y_mouth - 4), fill=(*cor_cabelo, 62))
        rec = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        rec.paste(layer, (0, 0), head_mask)
        canvas.alpha_composite(rec)

    elif barba == "bigode":
        bd.pieslice((cx - 28, y_mouth - 16, cx + 28, y_mouth + 4), start=185, end=355, fill=(*cor_cabelo, 235))
        canvas.alpha_composite(layer)

    elif barba == "cavanhaque":
        bd.pieslice((cx - 27, y_mouth - 16, cx + 27, y_mouth + 4), start=185, end=355, fill=(*cor_cabelo, 240))
        bd.ellipse((cx - 24, y_mouth + 12, cx + 24, cy + ry - 2), fill=(*cor_cabelo, 240))
        canvas.alpha_composite(layer)

    elif barba == "barba_curta":
        bd.chord((cx - rx + 2, cy - 8, cx + rx - 2, cy + ry + 6), start=8, end=172, fill=(*cor_cabelo, 230))
        # Abertura limpa ao redor da boca
        bd.ellipse((cx - 30, y_mouth - 10, cx + 30, y_mouth + 18), fill=(0, 0, 0, 0))
        bd.pieslice((cx - 29, y_mouth - 16, cx + 29, y_mouth + 4), start=185, end=355, fill=(*cor_cabelo, 235))
        rec = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        rec.paste(layer, (0, 0), head_mask)
        canvas.alpha_composite(rec)

    elif barba == "barba_cheia":
        bd.ellipse((cx - rx + 2, cy + 4, cx + rx - 2, cy + ry + 20), fill=(*cor_cabelo, 245))
        bd.rectangle((cx - rx + 2, cy + 4, cx + rx - 2, cy + 44), fill=(*cor_cabelo, 245))
        bd.ellipse((cx - 30, y_mouth - 10, cx + 30, y_mouth + 18), fill=(0, 0, 0, 0))
        bd.pieslice((cx - 30, y_mouth - 17, cx + 30, y_mouth + 4), start=185, end=355, fill=(*cor_cabelo, 250))
        # Sombra leve no contorno inferior
        canvas.alpha_composite(layer)


def renderizar_retrato_procedural(
    dna: dict[str, Any],
    tamanho_final: int = 256,
    cor_fundo: str = "#161B22",
    transparente: bool = False,
) -> Image.Image:
    """Desenha o retrato em 2x (supersampling) e reduz com LANCZOS para bordas suaves."""
    s = max(256, tamanho_final * 2)
    escala = s / 512.0
    canvas = criar_fundo(s, cor_fundo, transparente)

    # Trabalha sempre no espaço lógico 512x512 e depois redimensiona
    base = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    cx, cy = 256, 212
    rx = 80 + dna["largura_rosto"]
    ry = 100

    pele = TONS_PELE[dna["pele"]]
    cor_pele = hex_para_rgb(pele["base"])
    cor_sombra = hex_para_rgb(pele["sombra"])
    cor_labio = hex_para_rgb(pele["labio"])
    cor_cabelo = hex_para_rgb(CORES_CABELO[dna["cor_cabelo"]])
    cor_olho = hex_para_rgb(CORES_OLHOS[dna["cor_olhos"]])

    # 1. Camisa e ombros
    _desenhar_camisa(base, dna, cx, 512)

    # 2. Cabelo de fundo (para estilos volumosos/compridos)
    _desenhar_cabelo_tras(base, dna, cx, cy, rx, ry, cor_cabelo)

    d = ImageDraw.Draw(base)

    # 3. Pescoço + sombra do queixo
    d.rounded_rectangle((cx - 38, cy + 68, cx + 38, 376), radius=18, fill=(*cor_pele, 255))
    d.ellipse((cx - 42, cy + 64, cx + 42, cy + 128), fill=(*cor_sombra, 190))

    # 4. Orelhas
    for lado in (-1, 1):
        ex = cx + lado * (rx - 2)
        d.ellipse((ex - 15, cy - 16, ex + 15, cy + 28), fill=(*cor_pele, 255))
        d.ellipse((ex - 8, cy - 8, ex + 8, cy + 20), fill=(*cor_sombra, 175))

    # 5. Máscara e desenho da cabeça
    head_mask = Image.new("L", (512, 512), 0)
    hmd = ImageDraw.Draw(head_mask)
    formato = dna["formato_rosto"]
    if formato == "quadrado":
        hmd.rounded_rectangle((cx - rx, cy - ry, cx + rx, cy + ry), radius=48, fill=255)
    elif formato == "redondo":
        hmd.ellipse((cx - rx - 4, cy - ry + 4, cx + rx + 4, cy + ry - 2), fill=255)
    else:  # oval
        hmd.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=255)

    head_layer = Image.new("RGBA", (512, 512), (*cor_pele, 255))
    hd = ImageDraw.Draw(head_layer)
    # Volume facial sutil (sombra direita)
    hd.ellipse((cx - rx + 10, cy - ry - 10, cx + rx + 70, cy + ry + 30), fill=(*cor_sombra, 55))
    head_comp = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    head_comp.paste(head_layer, (0, 0), head_mask)
    base.alpha_composite(head_comp)

    # 6. Barba (abaixo da boca/olhos, dentro da cabeça)
    _desenhar_barba(base, dna, cx, cy, rx, ry, head_mask, cor_cabelo)

    d = ImageDraw.Draw(base)

    # 7. Olhos e sobrancelhas
    y_eye = cy - 8
    eye_dx = 32
    brow_h = dna["espessura_sobrancelha"]
    for lado in (-1, 1):
        ex = cx + lado * eye_dx
        # Sobrancelha
        d.line(
            [(ex - 20, y_eye - 22), (ex + 20, y_eye - 24 - lado * 1)],
            fill=(*ajustar_brilho(cor_cabelo, 0.9), 235),
            width=brow_h,
        )
        # Esclera
        d.ellipse((ex - 16, y_eye - 10, ex + 16, y_eye + 10), fill=(244, 243, 239, 255))
        # Íris + pupila + brilho
        d.ellipse((ex - 8, y_eye - 8, ex + 8, y_eye + 8), fill=(*cor_olho, 255))
        d.ellipse((ex - 4, y_eye - 4, ex + 4, y_eye + 4), fill=(20, 20, 20, 255))
        d.ellipse((ex - 5, y_eye - 6, ex - 1, y_eye - 2), fill=(255, 255, 255, 230))
        # Linha superior da pálpebra
        d.arc((ex - 17, y_eye - 11, ex + 17, y_eye + 11), start=190, end=350, fill=(*ajustar_brilho(cor_sombra, 0.6), 255), width=3)

    # 8. Nariz
    d.line([(cx + 1, y_eye + 6), (cx + 2, cy + 20)], fill=(*cor_sombra, 145), width=4)
    d.arc((cx - 12, cy + 14, cx + 12, cy + 32), start=25, end=155, fill=(*cor_sombra, 210), width=4)

    # 9. Boca
    y_mouth = cy + 50
    expr = dna["expressao"]
    if expr == "sorriso_confiante":
        d.arc((cx - 24, y_mouth - 14, cx + 24, y_mouth + 14), start=15, end=165, fill=(*cor_labio, 255), width=6)
    elif expr == "sorriso_leve":
        d.arc((cx - 21, y_mouth - 10, cx + 21, y_mouth + 10), start=15, end=165, fill=(*cor_labio, 245), width=5)
    else:
        d.line([(cx - 18, y_mouth), (cx + 18, y_mouth)], fill=(*cor_labio, 240), width=5)

    # 10. Cabelo frontal (desenhado por cima da testa)
    _desenhar_cabelo_frente(base, dna, cx, cy, rx, ry, head_mask, cor_cabelo)

    if math.isclose(escala, 1.0):
        canvas.alpha_composite(base)
    else:
        base_scaled = base.resize((s, s), RESAMPLE_LANCZOS)
        canvas.alpha_composite(base_scaled)

    return canvas.resize((tamanho_final, tamanho_final), RESAMPLE_LANCZOS)


# ==============================================================================
# MODO 2: COMPOSIÇÃO POR CAMADAS PNG (PAPERDOLL / NEWGAN)
# ==============================================================================

ORDEM_CAMADAS = ["fundo", "camisa", "pescoco", "rosto", "olhos", "nariz", "boca", "barba", "cabelo"]


def tingir_imagem_rgba(img: Image.Image, cor_hex: str) -> Image.Image:
    """Multiplica canais RGB de um PNG branco/cinza pela cor desejada preservando o canal alpha."""
    rgba = img.convert("RGBA")
    r_tint, g_tint, b_tint = hex_para_rgb(cor_hex)
    r, g, b, a = rgba.split()
    r = r.point(lambda v: int(v * r_tint / 255))
    g = g.point(lambda v: int(v * g_tint / 255))
    b = b.point(lambda v: int(v * b_tint / 255))
    return Image.merge("RGBA", (r, g, b, a))


def renderizar_por_camadas(
    dna: dict[str, Any],
    pasta_camadas: Path,
    tamanho_final: int = 256,
    cor_fundo: str = "#161B22",
    transparente: bool = False,
) -> Image.Image:
    """
    Espera subpastas dentro de `pasta_camadas` (ex.: rosto/, olhos/, nariz/, boca/, cabelo/, barba/, camisa/).
    Arquivos PNG neutros em `camisa/` recebem tintura automática com `dna["cor_primaria"]`.
    """
    rng = random.Random(dna["seed"])
    canvas = criar_fundo(tamanho_final, cor_fundo, transparente)

    arquivos_encontrados = 0
    for camada in ORDEM_CAMADAS:
        subdir = pasta_camadas / camada
        if not subdir.is_dir():
            continue
        pngs = sorted(p for p in subdir.iterdir() if p.suffix.lower() == ".png")
        if not pngs:
            continue

        escolhido = rng.choice(pngs)
        img = Image.open(escolhido).convert("RGBA")
        if img.size != (tamanho_final, tamanho_final):
            img = img.resize((tamanho_final, tamanho_final), RESAMPLE_LANCZOS)

        if camada == "camisa":
            img = tingir_imagem_rgba(img, dna["cor_primaria"])

        canvas.alpha_composite(img)
        arquivos_encontrados += 1

    if arquivos_encontrados == 0:
        raise FileNotFoundError(
            f"Nenhum PNG encontrado nas subpastas de '{pasta_camadas}'. "
            f"Esperado: {', '.join(ORDEM_CAMADAS)}."
        )

    return canvas


# ==============================================================================
# MODO 3: IA LOCAL VIA DIFFUSERS (STABLE DIFFUSION / SDXL-TURBO)
# ==============================================================================

def montar_prompt_sd(dna: dict[str, Any]) -> str:
    pele_desc = {
        "muito_clara": "very fair skin",
        "clara": "fair skin",
        "media_clara": "light olive skin",
        "parda": "tan brown skin",
        "morena": "medium-dark brown skin",
        "escura": "dark brown skin",
        "retinta": "deep dark skin",
    }.get(dna["pele"], "medium skin")

    cabelo_desc = {
        "careca": "bald head",
        "raspado": "buzz cut hair",
        "curto_classico": "short classic hair",
        "curto_lateral": "short faded haircut",
        "topete": "short stylish quiff hair",
        "cacheado": "curly short hair",
        "afro": "short afro hair",
        "medio": "medium length hair",
        "moicano": "short mohawk haircut",
    }.get(dna["cabelo"], "short hair")

    barba_desc = {
        "nenhuma": "clean shaven",
        "por_fazer": "light stubble",
        "bigode": "mustache",
        "cavanhaque": "goatee",
        "barba_curta": "short trimmed beard",
        "barba_cheia": "full beard",
    }.get(dna["barba"], "clean shaven")

    cor_cabelo_desc = dna["cor_cabelo"].replace("_", " ")
    return (
        f"studio sports headshot portrait of a {dna['idade']} year old male football player, "
        f"{pele_desc}, {cor_cabelo_desc} {cabelo_desc}, {barba_desc}, "
        f"wearing a football jersey in color {dna['cor_primaria']}, "
        "neutral dark slate studio background, sharp focus, centered face, soft even lighting, realistic photography"
    )


def gerar_lote_sd(
    jogadores_dna: list[dict[str, Any]],
    pasta_saida: Path,
    model_id: str,
    device: str,
    steps: int,
    guidance: float,
    tamanho: int,
    dry_run: bool,
    forcar: bool,
) -> list[dict[str, Any]]:
    registros = []
    if dry_run:
        for dna in jogadores_dna:
            destino = pasta_saida / f"{dna['id']}.png"
            registros.append({
                "id": dna["id"],
                "arquivo": str(destino),
                "prompt": montar_prompt_sd(dna),
                "seed": dna["seed"],
                "dry_run": True,
            })
        return registros

    try:
        import torch
        from diffusers import AutoPipelineForText2Image
    except ImportError as exc:
        raise RuntimeError(
            "Para usar --modo sd, instale: pip install torch diffusers transformers accelerate safetensors"
        ) from exc

    if device == "auto":
        device = "cuda" if torch.cuda.is_available() else "cpu"
    dtype = torch.float16 if device == "cuda" else torch.float32

    pipe = AutoPipelineForText2Image.from_pretrained(model_id, torch_dtype=dtype)
    pipe = pipe.to(device)
    if device == "cuda":
        pipe.enable_attention_slicing()

    negative_prompt = (
        "blurry, distorted face, extra limbs, watermark, text, logo, helmet, sunglasses, "
        "cartoon, anime, cropped forehead, side profile"
    )

    for idx, dna in enumerate(jogadores_dna, start=1):
        destino = pasta_saida / f"{dna['id']}.png"
        if not forcar and destino.exists() and destino.stat().st_size > 0:
            registros.append({"id": dna["id"], "arquivo": str(destino), "pulado": True})
            continue

        prompt = montar_prompt_sd(dna)
        gen = torch.Generator(device=device).manual_seed(dna["seed"] % (2**31 - 1))
        imagem = pipe(
            prompt=prompt,
            negative_prompt=negative_prompt,
            num_inference_steps=steps,
            guidance_scale=guidance,
            width=tamanho,
            height=tamanho,
            generator=gen,
        ).images[0]
        imagem.save(destino, format="PNG")
        print(f"  [{idx}/{len(jogadores_dna)}] SD OK: {destino}")
        registros.append({"id": dna["id"], "arquivo": str(destino), "seed": dna["seed"], "prompt": prompt})

    return registros


# ==============================================================================
# CLI E ORQUESTRAÇÃO
# ==============================================================================

def carregar_jogadores(args: argparse.Namespace) -> list[dict[str, Any]]:
    if args.input:
        caminho = Path(args.input)
        if not caminho.exists():
            raise FileNotFoundError(f"Arquivo de entrada não encontrado: {caminho}")
        with open(caminho, encoding="utf-8") as f:
            dados = json.load(f)
        if not isinstance(dados, list):
            raise ValueError("O JSON de entrada deve ser uma lista de objetos de jogadores.")
        return dados

    # Modo pool/lote sintético
    return [
        {
            "id": f"{args.prefixo}_{i:04d}",
            "pais": args.pais or "",
            "perfil": args.perfil or "",
            "cor_primaria": args.cor_primaria,
            "cor_secundaria": args.cor_secundaria,
        }
        for i in range(1, args.quantidade + 1)
    ]


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Gera fotos/retratos de jogadores de futebol (procedural, camadas PNG ou IA local via diffusers)."
    )
    parser.add_argument(
        "--modo",
        choices=["procedural", "camadas", "sd"],
        default="procedural",
        help="Motor de geração (padrão: procedural).",
    )
    parser.add_argument(
        "--input",
        help="JSON com lista de jogadores (campos opcionais: id, pais, idade, cor_primaria, cor_secundaria, cabelo, barba, pele, seed).",
    )
    parser.add_argument(
        "--quantidade",
        type=int,
        default=10,
        help="Quantidade de retratos ao gerar um pool sem --input (padrão: 10).",
    )
    parser.add_argument("--prefixo", default="player", help="Prefixo dos IDs no modo pool (padrão: player).")
    parser.add_argument("--pais", help="Código de 3 letras (ex.: BRA, ENG, JPN) para calibrar a distribuição no modo pool.")
    parser.add_argument("--perfil", choices=sorted(PERFIS_REGIAO.keys()), help="Força um perfil visual específico.")
    parser.add_argument("--cor-primaria", help="Cor hex primária da camisa no modo pool (ex.: #0055A4).")
    parser.add_argument("--cor-secundaria", help="Cor hex secundária da camisa no modo pool (ex.: #FFFFFF).")
    parser.add_argument("--output", default="portraits", help="Pasta de saída (padrão: portraits).")
    parser.add_argument("--tamanho", type=int, default=256, help="Largura/altura final em pixels (padrão: 256).")
    parser.add_argument("--bg-cor", default="#161B22", help="Cor de fundo hex (padrão: #161B22).")
    parser.add_argument("--transparente", action="store_true", help="Salva com fundo transparente (RGBA).")
    parser.add_argument("--seed", type=int, default=42, help="Seed base determinística (padrão: 42).")
    parser.add_argument("--manifest", default="manifest_fotos.json", help="Arquivo JSON de saída com o mapeamento.")
    parser.add_argument("--forcar", action="store_true", help="Sobrescreve imagens já existentes.")

    # Opções do modo camadas
    parser.add_argument("--pasta-camadas", default="layers", help="Pasta base com subpastas de PNGs (modo camadas).")

    # Opções do modo sd (IA local)
    parser.add_argument("--model-id", default="stabilityai/sdxl-turbo", help="ID do modelo Hugging Face (modo sd).")
    parser.add_argument("--device", choices=["auto", "cuda", "cpu"], default="auto", help="Dispositivo PyTorch (modo sd).")
    parser.add_argument("--steps", type=int, default=4, help="Passos de inferência (modo sd).")
    parser.add_argument("--guidance", type=float, default=0.0, help="Guidance scale (0.0 para modelos turbo).")
    parser.add_argument("--dry-run", action="store_true", help="Apenas gera o manifesto/prompts sem criar imagens.")

    args = parser.parse_args()

    try:
        jogadores = carregar_jogadores(args)
    except (FileNotFoundError, ValueError) as exc:
        print(f"ERRO: {exc}", file=sys.stderr)
        return 1

    output_dir = Path(args.output)
    if not args.dry_run:
        output_dir.mkdir(parents=True, exist_ok=True)

    dnas = [gerar_dna_jogador(j, seed_base=args.seed) for j in jogadores]
    manifest: dict[str, Any] = {
        "modo": args.modo,
        "tamanho": args.tamanho,
        "total": len(dnas),
        "jogadores": [],
    }

    if args.modo == "sd":
        try:
            manifest["jogadores"] = gerar_lote_sd(
                dnas,
                output_dir,
                model_id=args.model_id,
                device=args.device,
                steps=args.steps,
                guidance=args.guidance,
                tamanho=args.tamanho,
                dry_run=args.dry_run,
                forcar=args.forcar,
            )
        except RuntimeError as exc:
            print(f"ERRO: {exc}", file=sys.stderr)
            return 1
    else:
        pasta_camadas = Path(args.pasta_camadas)
        for idx, dna in enumerate(dnas, start=1):
            destino = output_dir / f"{dna['id']}.png"
            if args.dry_run:
                manifest["jogadores"].append({"id": dna["id"], "arquivo": str(destino), "dna": dna, "dry_run": True})
                continue

            if not args.forcar and destino.exists() and destino.stat().st_size > 0:
                manifest["jogadores"].append({"id": dna["id"], "arquivo": str(destino), "dna": dna, "pulado": True})
                continue

            try:
                if args.modo == "procedural":
                    img = renderizar_retrato_procedural(
                        dna,
                        tamanho_final=args.tamanho,
                        cor_fundo=args.bg_cor,
                        transparente=args.transparente,
                    )
                else:
                    img = renderizar_por_camadas(
                        dna,
                        pasta_camadas=pasta_camadas,
                        tamanho_final=args.tamanho,
                        cor_fundo=args.bg_cor,
                        transparente=args.transparente,
                    )
            except FileNotFoundError as exc:
                print(f"ERRO: {exc}", file=sys.stderr)
                return 1

            img.save(destino, format="PNG")
            manifest["jogadores"].append({"id": dna["id"], "arquivo": str(destino), "dna": dna})
            if idx % 50 == 0 or idx == len(dnas):
                print(f"  Progresso: {idx}/{len(dnas)} retrato(s) salvo(s).")

    manifest_path = Path(args.manifest)
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    print(f"Concluído ({args.modo}): {len(dnas)} registro(s). Manifesto: {manifest_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
