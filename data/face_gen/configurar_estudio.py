#!/usr/bin/env python3
"""
Configura automaticamente enquadramento (câmera 85mm), iluminação de estúdio
3 pontos + kicker, World/HDRI opcional e ajustes de render Cycles/AgX/OIDN
sobre um personagem humano (ex.: MPFB2) já inserido no Blender 4.5 LTS.

Funciona de duas formas:
1. Na aba Scripting do Blender (GUI aberta): basta abrir o arquivo e clicar em Run.
   A câmera e as luzes são criadas/atualizadas na hora, a viewport vai para a câmera
   e o Blender permanece aberto (sem SystemExit).
2. Pelo terminal (headless):
   blender --background cena_base.blend --python configurar_estudio.py -- --salvar
   blender --background cena_base.blend --python configurar_estudio.py -- \
     --preset estudio_padrao --enquadramento busto --render-teste preview.png --salvar
"""

from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path
from typing import Any

try:
    import bpy  # type: ignore
    from mathutils import Vector  # type: ignore
except ImportError:
    bpy = None
    Vector = None


# ==============================================================================
# PRESETS DE ILUMINAÇÃO E ENQUADRAMENTO
# ==============================================================================

# Ângulos em graus:
#   azimuth: 0° = de frente (eixo da câmera), + = direita do observador,
#            - = esquerda do observador, ±180° = atrás do personagem.
#   elevation: graus acima da altura dos olhos.
#   energy_base: watts calibrados para um humano de 1.75m (escalados por (h/1.75)^2).
PRESETS_LUZ: dict[str, dict[str, Any]] = {
    "estudio_padrao": {
        "world_cor": (0.08, 0.085, 0.095, 1.0),
        "world_forca": 0.16,
        "luzes": [
            {
                "nome": "Studio_Key",
                "azimuth": 38.0,
                "elevation": 28.0,
                "distancia": 1.35,
                "energy_base": 72.0,
                "size_x": 0.85,
                "size_y": 1.05,
                "cor": (1.0, 0.96, 0.92),
                "spread_deg": 90.0,
            },
            {
                "nome": "Studio_Fill",
                "azimuth": -48.0,
                "elevation": 10.0,
                "distancia": 1.50,
                "energy_base": 26.0,
                "size_x": 1.30,
                "size_y": 1.40,
                "cor": (0.88, 0.93, 1.0),
                "spread_deg": 115.0,
            },
            {
                "nome": "Studio_Rim",
                "azimuth": -138.0,
                "elevation": 34.0,
                "distancia": 1.25,
                "energy_base": 82.0,
                "size_x": 0.50,
                "size_y": 0.85,
                "cor": (0.90, 0.95, 1.0),
                "spread_deg": 70.0,
            },
            {
                "nome": "Studio_Kicker",
                "azimuth": 146.0,
                "elevation": 20.0,
                "distancia": 1.30,
                "energy_base": 30.0,
                "size_x": 0.45,
                "size_y": 0.70,
                "cor": (0.95, 0.97, 1.0),
                "spread_deg": 75.0,
            },
        ],
    },
    "suave": {
        "world_cor": (0.10, 0.105, 0.115, 1.0),
        "world_forca": 0.24,
        "luzes": [
            {
                "nome": "Studio_Key",
                "azimuth": 32.0,
                "elevation": 24.0,
                "distancia": 1.45,
                "energy_base": 62.0,
                "size_x": 1.10,
                "size_y": 1.20,
                "cor": (1.0, 0.97, 0.94),
                "spread_deg": 100.0,
            },
            {
                "nome": "Studio_Fill",
                "azimuth": -42.0,
                "elevation": 12.0,
                "distancia": 1.45,
                "energy_base": 38.0,
                "size_x": 1.40,
                "size_y": 1.40,
                "cor": (0.92, 0.95, 1.0),
                "spread_deg": 120.0,
            },
            {
                "nome": "Studio_Rim",
                "azimuth": -135.0,
                "elevation": 32.0,
                "distancia": 1.30,
                "energy_base": 58.0,
                "size_x": 0.65,
                "size_y": 0.95,
                "cor": (0.92, 0.96, 1.0),
                "spread_deg": 80.0,
            },
            {
                "nome": "Studio_Kicker",
                "azimuth": 142.0,
                "elevation": 22.0,
                "distancia": 1.35,
                "energy_base": 24.0,
                "size_x": 0.55,
                "size_y": 0.80,
                "cor": (0.95, 0.97, 1.0),
                "spread_deg": 85.0,
            },
        ],
    },
    "dramatico": {
        "world_cor": (0.04, 0.045, 0.055, 1.0),
        "world_forca": 0.08,
        "luzes": [
            {
                "nome": "Studio_Key",
                "azimuth": 48.0,
                "elevation": 32.0,
                "distancia": 1.25,
                "energy_base": 92.0,
                "size_x": 0.65,
                "size_y": 0.85,
                "cor": (1.0, 0.95, 0.89),
                "spread_deg": 75.0,
            },
            {
                "nome": "Studio_Fill",
                "azimuth": -55.0,
                "elevation": 6.0,
                "distancia": 1.60,
                "energy_base": 15.0,
                "size_x": 1.30,
                "size_y": 1.30,
                "cor": (0.82, 0.89, 1.0),
                "spread_deg": 110.0,
            },
            {
                "nome": "Studio_Rim",
                "azimuth": -142.0,
                "elevation": 36.0,
                "distancia": 1.20,
                "energy_base": 108.0,
                "size_x": 0.40,
                "size_y": 0.80,
                "cor": (0.86, 0.93, 1.0),
                "spread_deg": 60.0,
            },
            {
                "nome": "Studio_Kicker",
                "azimuth": 150.0,
                "elevation": 18.0,
                "distancia": 1.28,
                "energy_base": 28.0,
                "size_x": 0.40,
                "size_y": 0.65,
                "cor": (0.94, 0.96, 1.0),
                "spread_deg": 65.0,
            },
        ],
    },
}

# Altura vertical visível no quadro e folga acima do crânio como fração da altura total.
ENQUADRAMENTOS: dict[str, dict[str, float]] = {
    "closeup": {"altura_frac": 0.215, "folga_topo_frac": 0.032},
    "busto": {"altura_frac": 0.275, "folga_topo_frac": 0.045},
    "meio_corpo": {"altura_frac": 0.360, "folga_topo_frac": 0.045},
}

EIXOS_FRENTE = {
    "-Y": (0.0, -1.0, 0.0),
    "+Y": (0.0, 1.0, 0.0),
    "-X": (-1.0, 0.0, 0.0),
    "+X": (1.0, 0.0, 0.0),
}

NOME_COLECAO_ESTUDIO = "Studio_Setup"

TOKENS_ACESSORIO_OU_ROUPA = (
    "brow", "lash", "teeth", "tongue", "beard", "mustache", "goatee", "facial",
    "cloth", "shirt", "tshirt", "t-shirt", "jersey", "polo", "hoodie", "sweater",
    "jacket", "coat", "vest", "suit", "dress", "skirt", "pant", "trouser", "jean",
    "short", "shoe", "boot", "sock", "glove", "hat", "cap", "glass", "mask",
    "hair", "cabelo", "barba", "camisa", "camiseta", "calca", "sapato",
    "sobranc", "cilio", "dente", "lingua", "olho", "eye", "high-poly", "low-poly",
    "high_poly", "low_poly", "proxy", "outfit", "top", "uniform",
)


# ==============================================================================
# UTILITÁRIOS PUROS (TESTÁVEIS SEM BPY)
# ==============================================================================

def extrair_args_cli(argv: list[str]) -> list[str]:
    """Extrai argumentos após `--` quando chamado via Blender CLI."""
    if "--" in argv:
        return argv[argv.index("--") + 1 :]
    exe = Path(argv[0]).name.lower() if argv else ""
    if "blender" in exe:
        return []
    return argv[1:]


def _enum_disponiveis(prop_owner: Any, prop_name: str) -> set[str]:
    try:
        prop = prop_owner.bl_rna.properties[prop_name]
        return {item.identifier for item in prop.enum_items}
    except Exception:
        return set()


def _eh_nome_olhos(nome: str) -> bool:
    n = nome.lower()
    if "eye" not in n and "olho" not in n:
        return False
    exclusoes = ("brow", "lash", "shadow", "lid", "liner", "make", "sobranc", "cilio")
    return not any(tok in n for tok in exclusoes)


def _eh_nome_acessorio(nome: str) -> bool:
    n = nome.lower()
    return any(tok in n for tok in TOKENS_ACESSORIO_OU_ROUPA)


def _eh_possivel_olhos_mpfb(
    nome: str,
    bmin: tuple[float, float, float],
    bmax: tuple[float, float, float],
    body_min: tuple[float, float, float],
    body_max: tuple[float, float, float],
) -> bool:
    """No MPFB2, os olhos da biblioteca costumam vir nomeados como `Human.high-poly` ou `High-poly`."""
    n = nome.lower()
    if "high-poly" not in n and "low-poly" not in n and "high_poly" not in n and "low_poly" not in n:
        return False
    h = max(0.05, body_max[2] - body_min[2])
    dz = bmax[2] - bmin[2]
    dx = bmax[0] - bmin[0]
    dy = bmax[1] - bmin[1]
    span_horiz = max(dx, dy)
    cz = (bmin[2] + bmax[2]) * 0.5
    return (
        0.005 * h <= dz <= 0.06 * h
        and 0.02 * h <= span_horiz <= 0.14 * h
        and (body_min[2] + 0.86 * h) <= cz <= (body_min[2] + 0.97 * h)
    )


def _eh_nome_cabelo(nome: str) -> bool:
    n = nome.lower()
    if "hair" not in n and "cabelo" not in n:
        return False
    exclusoes = (
        "brow", "lash", "facial", "beard", "mustache", "barba",
        "chest", "arm", "leg", "body", "pubic",
    )
    return not any(tok in n for tok in exclusoes)


def _eh_malha_no_topo_cabeca(
    bmin: tuple[float, float, float],
    bmax: tuple[float, float, float],
    body_min: tuple[float, float, float],
    body_max: tuple[float, float, float],
) -> bool:
    """Detecta cabelos do MPFB2 mesmo sem a palavra 'hair' no nome do objeto."""
    h = max(0.05, body_max[2] - body_min[2])
    bcx = (body_min[0] + body_max[0]) * 0.5
    bcy = (body_min[1] + body_max[1]) * 0.5
    ocx = (bmin[0] + bmax[0]) * 0.5
    ocy = (bmin[1] + bmax[1]) * 0.5
    largura = max(bmax[0] - bmin[0], bmax[1] - bmin[1])
    return (
        bmax[2] > body_max[2] + 0.005 * h
        and bmax[2] <= body_max[2] + 0.22 * h
        and largura <= 0.35 * h
        and abs(ocx - bcx) <= 0.10 * h
        and abs(ocy - bcy) <= 0.10 * h
    )


def calcular_vetores_base(frente_str: str) -> tuple[tuple[float, float, float], tuple[float, float, float], tuple[float, float, float]]:
    """
    Retorna `(cam_dir, view_right, up)` em espaço global.
    `cam_dir` aponta do personagem para a câmera.
    `view_right` aponta para a direita do observador ao olhar para o personagem.
    """
    cam_dir = EIXOS_FRENTE[frente_str]
    up = (0.0, 0.0, 1.0)
    look_x, look_y, look_z = -cam_dir[0], -cam_dir[1], -cam_dir[2]
    right = (
        look_y * up[2] - look_z * up[1],
        look_z * up[0] - look_x * up[2],
        look_x * up[1] - look_y * up[0],
    )
    return cam_dir, right, up


def calcular_geometria_enquadramento(
    bbox_min: tuple[float, float, float],
    bbox_max: tuple[float, float, float],
    eye_center: tuple[float, float, float] | None,
    hair_z_max: float | None,
    lente_mm: float,
    sensor_width_mm: float,
    resolucao_x: int,
    resolucao_y: int,
    enquadramento: str,
    dist_fator: float,
    frente_str: str,
) -> dict[str, Any]:
    """Calcula alvo, posição da câmera e escala energética a partir da bbox do humano."""
    cx = (bbox_min[0] + bbox_max[0]) * 0.5
    cy = (bbox_min[1] + bbox_max[1]) * 0.5
    z_min = bbox_min[2]
    z_max = bbox_max[2]
    altura = max(0.05, z_max - z_min)

    olhos_validos = (
        eye_center is not None
        and (z_min + 0.85 * altura) <= eye_center[2] <= (z_min + 0.98 * altura)
    )
    if olhos_validos and eye_center is not None:
        eye_x, eye_y, eye_z = eye_center
        if frente_str in ("-Y", "+Y"):
            cx = eye_x
        else:
            cy = eye_y
    else:
        eye_z = z_min + 0.93 * altura

    spec = ENQUADRAMENTOS[enquadramento]
    h_frame = altura * spec["altura_frac"] * dist_fator
    folga_topo = altura * spec["folga_topo_frac"]

    topo_ref = z_max + folga_topo
    if hair_z_max is not None and hair_z_max <= z_max + 0.30 * altura:
        topo_ref = max(topo_ref, hair_z_max + altura * 0.025)

    min_para_olhos = eye_z + (h_frame * 0.14)
    topo_ref = max(topo_ref, min_para_olhos)
    z_center = topo_ref - h_frame * 0.5
    z_bottom = z_center - h_frame * 0.5
    z_top = z_center + h_frame * 0.5

    if resolucao_y > resolucao_x:
        sensor_v = sensor_width_mm
    else:
        sensor_v = sensor_width_mm * (resolucao_y / max(1, resolucao_x))

    distancia = (h_frame * lente_mm) / max(1.0, sensor_v)
    cam_dir, view_right, up = calcular_vetores_base(frente_str)

    if frente_str == "-Y":
        anchor_y = eye_center[1] if (olhos_validos and eye_center is not None) else cy - altura * 0.045
        target = (cx, anchor_y, z_center)
        eye_pos = (cx, anchor_y, eye_z)
    elif frente_str == "+Y":
        anchor_y = eye_center[1] if (olhos_validos and eye_center is not None) else cy + altura * 0.045
        target = (cx, anchor_y, z_center)
        eye_pos = (cx, anchor_y, eye_z)
    elif frente_str == "-X":
        anchor_x = eye_center[0] if (olhos_validos and eye_center is not None) else cx - altura * 0.045
        target = (anchor_x, cy, z_center)
        eye_pos = (anchor_x, cy, eye_z)
    else:
        anchor_x = eye_center[0] if (olhos_validos and eye_center is not None) else cx + altura * 0.045
        target = (anchor_x, cy, z_center)
        eye_pos = (anchor_x, cy, eye_z)

    cam_loc = (
        target[0] + cam_dir[0] * distancia,
        target[1] + cam_dir[1] * distancia,
        eye_z + (z_center - eye_z) * 0.35,
    )

    return {
        "altura": altura,
        "escala_altura": altura / 1.75,
        "h_frame": h_frame,
        "z_bottom": z_bottom,
        "z_top": z_top,
        "olhos_validos": olhos_validos,
        "distancia": distancia,
        "target": target,
        "eye_pos": eye_pos,
        "cam_loc": cam_loc,
        "cam_dir": cam_dir,
        "view_right": view_right,
        "up": up,
    }


def calcular_posicao_luz(
    eye_pos: tuple[float, float, float],
    cam_dir: tuple[float, float, float],
    view_right: tuple[float, float, float],
    up: tuple[float, float, float],
    azimuth_deg: float,
    elevation_deg: float,
    distancia: float,
) -> tuple[float, float, float]:
    az = math.radians(azimuth_deg)
    el = math.radians(elevation_deg)
    horiz = distancia * math.cos(el)
    dz = distancia * math.sin(el)
    fwd_comp = horiz * math.cos(az)
    right_comp = horiz * math.sin(az)
    return (
        eye_pos[0] + cam_dir[0] * fwd_comp + view_right[0] * right_comp + up[0] * dz,
        eye_pos[1] + cam_dir[1] * fwd_comp + view_right[1] * right_comp + up[1] * dz,
        eye_pos[2] + cam_dir[2] * fwd_comp + view_right[2] * right_comp + up[2] * dz,
    )


# ==============================================================================
# INTEGRAÇÃO COM BLENDER (BPY)
# ==============================================================================

def obter_bbox_mundo(obj: Any) -> tuple[tuple[float, float, float], tuple[float, float, float]]:
    """Calcula AABB em coordenadas de mundo usando bound_box (compatível com modificadores/pose)."""
    pontos = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
    xs = [p.x for p in pontos]
    ys = [p.y for p in pontos]
    zs = [p.z for p in pontos]
    return (min(xs), min(ys), min(zs)), (max(xs), max(ys), max(zs))


def obter_ou_criar_colecao_estudio(scene: Any) -> Any:
    col = bpy.data.collections.get(NOME_COLECAO_ESTUDIO)
    if not col:
        col = bpy.data.collections.new(NOME_COLECAO_ESTUDIO)
        scene.collection.children.link(col)
    return col


def mover_para_colecao_unica(obj: Any, destino: Any) -> None:
    if obj.name not in destino.objects:
        destino.objects.link(obj)
    for col in list(obj.users_collection):
        if col != destino:
            col.objects.unlink(obj)


def eh_objeto_estudio(obj: Any) -> bool:
    return any(c.name == NOME_COLECAO_ESTUDIO for c in getattr(obj, "users_collection", []))


def detectar_humano_e_referencias(
    nome_alvo: str | None = None,
) -> tuple[Any, Any | None, list[Any], list[str]]:
    """
    Localiza o objeto principal do humano com proteção contra acessórios/roupas selecionados:
    --objeto-alvo > active_object (somente se for malha de corpo inteiro) > MPFB2 > maior malha.
    Retorna `(alvo, olhos, cabelos, avisos)`.
    """
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and not eh_objeto_estudio(o)]
    if not meshes:
        raise RuntimeError("Nenhuma malha encontrada na cena. Adicione o personagem humano antes de rodar este script.")

    bboxes = {o: obter_bbox_mundo(o) for o in meshes}
    alturas = {o: bboxes[o][1][2] - bboxes[o][0][2] for o in meshes}
    max_altura = max(alturas.values()) if alturas else 0.0
    avisos: list[str] = []

    alvo = None
    if nome_alvo:
        alvo = bpy.data.objects.get(nome_alvo)
        if not alvo or alvo.type != "MESH":
            raise RuntimeError(f"Objeto alvo '{nome_alvo}' não encontrado ou não é uma malha.")
    else:
        ativo = getattr(bpy.context, "active_object", None)
        if ativo and ativo.type == "MESH" and not eh_objeto_estudio(ativo):
            dz_ativo = alturas.get(ativo, 0.0)
            if _eh_nome_acessorio(ativo.name) or (max_altura > 0.0 and dz_ativo < 0.75 * max_altura):
                if ativo.parent and ativo.parent.type == "MESH" and not _eh_nome_acessorio(ativo.parent.name):
                    dz_pai = alturas.get(ativo.parent, 0.0)
                    if max_altura == 0.0 or dz_pai >= 0.75 * max_altura:
                        alvo = ativo.parent
                        avisos.append(
                            f"Objeto ativo '{ativo.name}' (h={dz_ativo:.2f}m) parece acessório/roupa; "
                            f"usando o pai '{alvo.name}' (h={dz_pai:.2f}m)."
                        )
                if alvo is None:
                    avisos.append(
                        f"Objeto ativo '{ativo.name}' (h={dz_ativo:.2f}m) ignorado por parecer "
                        f"acessório/roupa ou ser menor que 75% da maior malha ({max_altura:.2f}m)."
                    )
            else:
                alvo = ativo

    if alvo is None:
        candidatos_mpfb = []
        for obj in meshes:
            chaves_str = " ".join(str(k).lower() for k in obj.keys())
            nome_low = obj.name.lower()
            if ("mpfb" in chaves_str or "mh_" in chaves_str or nome_low == "human") and not _eh_nome_acessorio(obj.name):
                candidatos_mpfb.append((alturas[obj], len(obj.data.vertices), obj))
        if candidatos_mpfb:
            candidatos_mpfb.sort(key=lambda t: (t[0], t[1]), reverse=True)
            alvo = candidatos_mpfb[0][2]

    if alvo is None:
        candidatos_corpo = [
            (alturas[obj], len(obj.data.vertices), obj)
            for obj in meshes
            if not _eh_nome_acessorio(obj.name)
        ]
        if not candidatos_corpo:
            candidatos_corpo = [(alturas[obj], len(obj.data.vertices), obj) for obj in meshes]
        candidatos_corpo.sort(key=lambda t: (t[0], t[1]), reverse=True)
        alvo = candidatos_corpo[0][2]

    body_min, body_max = bboxes[alvo]

    olhos = None
    cabelos = []
    for obj in meshes:
        if obj == alvo:
            continue
        bmin, bmax = bboxes[obj]
        if _eh_nome_olhos(obj.name) or _eh_possivel_olhos_mpfb(obj.name, bmin, bmax, body_min, body_max):
            h = max(0.05, body_max[2] - body_min[2])
            cz = (bmin[2] + bmax[2]) * 0.5
            if (body_min[2] + 0.85 * h) <= cz <= (body_min[2] + 0.98 * h):
                if olhos is None or (
                    _eh_nome_olhos(obj.name) and not _eh_nome_olhos(olhos.name)
                ) or (
                    "high" in obj.name.lower() and "high" not in olhos.name.lower()
                ):
                    olhos = obj
        elif _eh_nome_cabelo(obj.name) or _eh_malha_no_topo_cabeca(bmin, bmax, body_min, body_max):
            cabelos.append(obj)

    return alvo, olhos, cabelos, avisos


def orientar_para_ponto(obj: Any, destino: tuple[float, float, float]) -> None:
    direcao = Vector(destino) - obj.location
    obj.rotation_euler = direcao.to_track_quat("-Z", "Y").to_euler()


def configurar_camera(
    scene: Any,
    col_estudio: Any,
    geo: dict[str, Any],
    lente_mm: float,
    usar_dof: bool,
    fstop: float,
    nome_camera: str = "Camera",
) -> tuple[Any, list[str]]:
    avisos: list[str] = []
    cam = bpy.data.objects.get(nome_camera)
    if cam is None or cam.type != "CAMERA":
        cam = scene.camera if (scene.camera and scene.camera.type == "CAMERA") else None
    if cam is None:
        cam_data = bpy.data.cameras.new(nome_camera)
        cam = bpy.data.objects.new(nome_camera, cam_data)
    else:
        cam.name = nome_camera

    mover_para_colecao_unica(cam, col_estudio)
    cam.hide_render = False
    cam.hide_viewport = False

    # Limpa parent, constraints, escala e shift residuais que poderiam desviar a mira
    if getattr(cam, "parent", None) is not None:
        avisos.append(f"Parent '{cam.parent.name}' removido de '{cam.name}' para garantir posição absoluta.")
        cam.parent = None
    constraints = getattr(cam, "constraints", None)
    if constraints and len(constraints) > 0:
        avisos.append(f"{len(constraints)} constraint(s) removida(s) de '{cam.name}'.")
        for c in list(constraints):
            constraints.remove(c)
    if hasattr(cam, "scale"):
        cam.scale = (1.0, 1.0, 1.0)

    cam.location = Vector(geo["cam_loc"])
    orientar_para_ponto(cam, geo["target"])

    cam_data = cam.data
    cam_data.type = "PERSP"
    cam_data.lens = float(lente_mm)
    cam_data.sensor_fit = "AUTO"
    cam_data.sensor_width = 36.0
    if hasattr(cam_data, "shift_x") and abs(float(cam_data.shift_x)) > 1e-4:
        avisos.append(f"shift_x ({cam_data.shift_x:.3f}) zerado em '{cam.name}'.")
        cam_data.shift_x = 0.0
    if hasattr(cam_data, "shift_y") and abs(float(cam_data.shift_y)) > 1e-4:
        avisos.append(f"shift_y ({cam_data.shift_y:.3f}) zerado em '{cam.name}'.")
        cam_data.shift_y = 0.0
    cam_data.clip_start = max(0.01, geo["altura"] * 0.02)
    cam_data.clip_end = max(100.0, geo["altura"] * 60.0)

    if hasattr(cam_data, "dof"):
        cam_data.dof.use_dof = bool(usar_dof)
        if usar_dof:
            cam_data.dof.focus_distance = (Vector(geo["eye_pos"]) - cam.location).length
            cam_data.dof.aperture_fstop = float(fstop)

    scene.camera = cam
    return cam, avisos


def configurar_luzes_estudio(
    col_estudio: Any,
    geo: dict[str, Any],
    preset_nome: str,
    escala_luz: float,
    manter_luzes_antigas: bool,
) -> list[Any]:
    preset = PRESETS_LUZ[preset_nome]
    escala_h = geo["escala_altura"]
    escala_e = (escala_h ** 2) * escala_luz

    if not manter_luzes_antigas:
        for obj in bpy.data.objects:
            if obj.type == "LIGHT" and not eh_objeto_estudio(obj):
                obj.hide_render = True
                obj.hide_viewport = True

    nomes_ativos = {spec["nome"] for spec in preset["luzes"]}
    for obj in list(col_estudio.objects):
        if obj.type == "LIGHT" and obj.name not in nomes_ativos:
            bpy.data.objects.remove(obj, do_unlink=True)

    criadas = []
    for spec in preset["luzes"]:
        nome = spec["nome"]
        lobj = bpy.data.objects.get(nome)
        if lobj is None or lobj.type != "LIGHT":
            ldata = bpy.data.lights.new(name=nome, type="AREA")
            lobj = bpy.data.objects.new(nome, ldata)
        else:
            ldata = lobj.data
            ldata.type = "AREA"

        mover_para_colecao_unica(lobj, col_estudio)
        lobj.hide_render = False
        lobj.hide_viewport = False

        ldata.shape = "RECTANGLE"
        ldata.size = spec["size_x"] * escala_h
        ldata.size_y = spec["size_y"] * escala_h
        ldata.energy = spec["energy_base"] * escala_e
        ldata.color = spec["cor"]
        if hasattr(ldata, "spread"):
            ldata.spread = math.radians(spec["spread_deg"])

        pos = calcular_posicao_luz(
            geo["eye_pos"],
            geo["cam_dir"],
            geo["view_right"],
            geo["up"],
            spec["azimuth"],
            spec["elevation"],
            spec["distancia"] * escala_h,
        )
        lobj.location = Vector(pos)
        orientar_para_ponto(lobj, geo["eye_pos"])
        criadas.append(lobj)

    return criadas


def configurar_world(
    scene: Any,
    preset_nome: str,
    hdri_path: str | None,
    hdri_forca: float,
    hdri_rotacao_deg: float,
) -> None:
    preset = PRESETS_LUZ[preset_nome]
    world = scene.world
    if world is None:
        world = bpy.data.worlds.new("Studio_World")
        scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    out.location = (420, 0)
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.location = (180, 0)
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    if hdri_path:
        p = Path(hdri_path).expanduser().resolve()
        if not p.exists():
            raise FileNotFoundError(f"HDRI não encontrado: {p}")
        tex_coord = nt.nodes.new("ShaderNodeTexCoord")
        tex_coord.location = (-620, 0)
        mapping = nt.nodes.new("ShaderNodeMapping")
        mapping.location = (-400, 0)
        mapping.inputs["Rotation"].default_value[2] = math.radians(hdri_rotacao_deg)
        env = nt.nodes.new("ShaderNodeTexEnvironment")
        env.location = (-140, 0)
        env.image = bpy.data.images.load(str(p), check_existing=True)
        bg.inputs["Strength"].default_value = float(hdri_forca)
        nt.links.new(tex_coord.outputs["Generated"], mapping.inputs["Vector"])
        nt.links.new(mapping.outputs["Vector"], env.inputs["Vector"])
        nt.links.new(env.outputs["Color"], bg.inputs["Color"])
    else:
        bg.inputs["Color"].default_value = preset["world_cor"]
        bg.inputs["Strength"].default_value = preset["world_forca"]


def configurar_render_estudio(
    scene: Any,
    resolucao: int,
    samples: int,
    device: str,
    formato: str,
    qualidade: int,
) -> None:
    scene.render.engine = "CYCLES"
    scene.render.resolution_x = resolucao
    scene.render.resolution_y = resolucao
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True

    img = scene.render.image_settings
    formatos_ok = _enum_disponiveis(img, "file_format")
    fmt = formato.upper()
    if formatos_ok and fmt not in formatos_ok:
        fmt = "PNG"
    img.file_format = fmt
    img.color_mode = "RGBA"
    if fmt == "WEBP" and hasattr(img, "quality"):
        img.quality = qualidade

    vts_ok = _enum_disponiveis(scene.view_settings, "view_transform")
    if "AgX" in vts_ok:
        scene.view_settings.view_transform = "AgX"
        try:
            scene.view_settings.look = "AgX - Medium High Contrast"
        except Exception:
            pass
    elif "Filmic" in vts_ok:
        scene.view_settings.view_transform = "Filmic"
    scene.view_settings.exposure = 0.0

    scene.cycles.device = device
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
    scene.cycles.transmission_bounces = 4
    scene.cycles.transparent_max_bounces = 8
    scene.render.use_persistent_data = True

    scene.cycles.use_denoising = True
    denoisers_ok = _enum_disponiveis(scene.cycles, "denoiser")
    if not denoisers_ok or "OPENIMAGEDENOISE" in denoisers_ok:
        try:
            scene.cycles.denoiser = "OPENIMAGEDENOISE"
        except Exception:
            pass
        if hasattr(scene.cycles, "denoising_input_passes"):
            try:
                scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
            except Exception:
                pass


def ativar_vista_camera_gui() -> None:
    """Se estiver na interface gráfica do Blender, aponta as Viewports 3D para a câmera."""
    wm = getattr(bpy.context, "window_manager", None)
    if not wm:
        return
    for window in wm.windows:
        screen = window.screen
        if not screen:
            continue
        for area in screen.areas:
            if area.type == "VIEW_3D":
                space = area.spaces.active
                if space and space.region_3d:
                    space.region_3d.view_perspective = "CAMERA"


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Aplica câmera 85mm, iluminação 3 pontos + kicker e ajustes de render Cycles/AgX em um humano MPFB2."
    )
    parser.add_argument("--objeto-alvo", help="Nome exato da malha humana principal (opcional; detecta automaticamente).")
    parser.add_argument("--preset", choices=sorted(PRESETS_LUZ.keys()), default="estudio_padrao", help="Preset de iluminação.")
    parser.add_argument("--enquadramento", choices=sorted(ENQUADRAMENTOS.keys()), default="busto", help="Plano da foto.")
    parser.add_argument("--lente", type=float, default=85.0, help="Distância focal em mm (padrão: 85).")
    parser.add_argument("--dist-fator", type=float, default=1.0, help="Multiplicador do enquadramento (>1 afasta, <1 aproxima).")
    parser.add_argument("--frente", choices=sorted(EIXOS_FRENTE.keys()), default="-Y", help="Para qual eixo o personagem está virado (MPFB2 padrão: -Y).")
    parser.add_argument("--escala-luz", type=float, default=1.0, help="Multiplicador global de energia das luzes.")
    parser.add_argument("--hdri", help="Caminho opcional para um HDRI 1K de estúdio (.hdr/.exr).")
    parser.add_argument("--hdri-forca", type=float, default=0.4, help="Força do HDRI (padrão: 0.4).")
    parser.add_argument("--hdri-rotacao", type=float, default=0.0, help="Rotação Z do HDRI em graus.")
    parser.add_argument("--dof", action="store_true", help="Ativa profundidade de campo suave focada nos olhos.")
    parser.add_argument("--fstop", type=float, default=5.6, help="Abertura da lente quando --dof está ativo (padrão: 5.6).")
    parser.add_argument("--resolucao", type=int, default=512, help="Resolução quadrada final em px (padrão: 512).")
    parser.add_argument("--samples", type=int, default=48, help="Samples do Cycles (padrão: 48).")
    parser.add_argument("--device", choices=["GPU", "CPU"], default="GPU", help="Dispositivo do Cycles (padrão: GPU).")
    parser.add_argument("--formato", choices=["WEBP", "PNG"], default="WEBP", help="Formato de saída padrão.")
    parser.add_argument("--qualidade", type=int, default=85, help="Qualidade WebP (padrão: 85).")
    parser.add_argument("--manter-luzes-antigas", action="store_true", help="Não oculta luzes que já existiam fora de Studio_Setup.")
    parser.add_argument("--nao-configurar-render", action="store_true", help="Aplica apenas câmera e luzes sem mexer nas configs de render.")
    parser.add_argument("--salvar", action="store_true", help="Salva o arquivo .blend atual ao terminar.")
    parser.add_argument("--salvar-como", help="Salva o resultado em outro caminho .blend.")
    parser.add_argument("--render-teste", help="Renderiza uma imagem de prévia para validar enquadramento e luz.")
    args = parser.parse_args(extrair_args_cli(sys.argv))

    if bpy is None or Vector is None:
        print(
            "ERRO: Execute este script dentro do Blender (aba Scripting ou via terminal):\n"
            "  blender --background cena_base.blend --python configurar_estudio.py -- --salvar",
            file=sys.stderr,
        )
        return 1

    scene = bpy.context.scene
    bpy.context.view_layer.update()

    meshes_cena = [o for o in bpy.data.objects if o.type == "MESH" and not eh_objeto_estudio(o)]
    if len(meshes_cena) > 1:
        print("Malhas detectadas na cena:")
        for m in meshes_cena:
            mn, mx = obter_bbox_mundo(m)
            print(f"  - {m.name}: Z=[{mn[2]:.3f}, {mx[2]:.3f}] (h={mx[2] - mn[2]:.3f}m, verts={len(m.data.vertices)})")

    alvo, olhos, cabelos, avisos_deteccao = detectar_humano_e_referencias(args.objeto_alvo)
    for aviso in avisos_deteccao:
        print(f"[aviso] {aviso}")

    bbox_min, bbox_max = obter_bbox_mundo(alvo)

    eye_center = None
    if olhos is not None:
        emin, emax = obter_bbox_mundo(olhos)
        eye_center = (
            (emin[0] + emax[0]) * 0.5,
            (emin[1] + emax[1]) * 0.5,
            (emin[2] + emax[2]) * 0.5,
        )

    hair_z_max = None
    if cabelos:
        hair_z_max = max(obter_bbox_mundo(c)[1][2] for c in cabelos)

    res_x = int(scene.render.resolution_x) if args.nao_configurar_render else args.resolucao
    res_y = int(scene.render.resolution_y) if args.nao_configurar_render else args.resolucao

    geo = calcular_geometria_enquadramento(
        bbox_min=bbox_min,
        bbox_max=bbox_max,
        eye_center=eye_center,
        hair_z_max=hair_z_max,
        lente_mm=args.lente,
        sensor_width_mm=36.0,
        resolucao_x=res_x,
        resolucao_y=res_y,
        enquadramento=args.enquadramento,
        dist_fator=args.dist_fator,
        frente_str=args.frente,
    )

    col_estudio = obter_ou_criar_colecao_estudio(scene)
    cam, avisos_cam = configurar_camera(scene, col_estudio, geo, args.lente, args.dof, args.fstop, nome_camera="Camera")
    for aviso in avisos_cam:
        print(f"[aviso] {aviso}")

    luzes = configurar_luzes_estudio(col_estudio, geo, args.preset, args.escala_luz, args.manter_luzes_antigas)
    configurar_world(scene, args.preset, args.hdri, args.hdri_forca, args.hdri_rotacao)

    if not args.nao_configurar_render:
        configurar_render_estudio(scene, args.resolucao, args.samples, args.device, args.formato, args.qualidade)

    ativar_vista_camera_gui()

    print(f"Alvo detectado: {alvo.name} | Z=[{bbox_min[2]:.3f}, {bbox_max[2]:.3f}] (altura: {geo['altura']:.2f} m)")
    print(
        f"Olhos usados: {olhos.name if (olhos and geo['olhos_validos']) else 'estimados (93% da altura)'} "
        f"| Z_olhos={geo['eye_pos'][2]:.3f}m"
    )
    print(f"Cabelos considerados: {[c.name for c in cabelos] if cabelos else 'nenhum (folga padrão aplicada)'}")
    print(
        f"Câmera '{cam.name}': {args.lente:.0f}mm | dist={geo['distancia']:.2f}m | "
        f"loc=({cam.location.x:.2f}, {cam.location.y:.2f}, {cam.location.z:.2f}) | "
        f"Z_visível=[{geo['z_bottom']:.3f}, {geo['z_top']:.3f}] | enquadramento={args.enquadramento} | res={res_x}x{res_y}"
    )
    print(f"Luzes criadas em '{NOME_COLECAO_ESTUDIO}': {[l.name for l in luzes]} (preset: {args.preset})")

    if args.salvar_como:
        destino = Path(args.salvar_como).expanduser().resolve()
        bpy.ops.wm.save_as_mainfile(filepath=str(destino))
        print(f"Cena salva em: {destino}")
    elif args.salvar:
        if not bpy.data.filepath:
            raise RuntimeError("O arquivo ainda não foi salvo. Use --salvar-como cena_base.blend ou salve antes pelo Ctrl+S.")
        bpy.ops.wm.save_mainfile()
        print(f"Cena salva em: {bpy.data.filepath}")

    if args.render_teste:
        preview_path = Path(args.render_teste).expanduser().resolve()
        preview_path.parent.mkdir(parents=True, exist_ok=True)
        ext_orig = scene.render.image_settings.file_format
        if preview_path.suffix.lower() == ".png":
            scene.render.image_settings.file_format = "PNG"
        elif preview_path.suffix.lower() == ".webp":
            scene.render.image_settings.file_format = "WEBP"
        scene.render.filepath = str(preview_path)
        bpy.ops.render.render(write_still=True)
        scene.render.image_settings.file_format = ext_orig
        print(f"Prévia renderizada em: {preview_path}")

    return 0


if __name__ == "__main__":
    rc = main()
    # Na aba Scripting (GUI aberta), SystemExit fecha o processo principal do Blender!
    em_gui = bpy is not None and not getattr(bpy.app, "background", True)
    if not em_gui and rc != 0:
        raise SystemExit(rc)
