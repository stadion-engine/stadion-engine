#!/usr/bin/env python3
"""
Script de pré-renderização headless em lote para Blender (`bpy`).
Lê o `manifest_fotos.json` gerado por `gerar_fotos_jogadores.py` e renderiza
retratos 3D semi-realistas/fotorrealistas com otimizações para jogos.

Uso básico (sempre após `--` para repassar argumentos ao Python do Blender):
  blender --background cena_base.blend --python render_pool_blender.py -- \
    --manifest manifest_fotos.json \
    --config cena_config.json \
    --output renders/heads \
    --modo cabeca \
    --engine cycles \
    --denoiser auto \
    --resolucao 512 \
    --samples 48 \
    --formato WEBP

Para gerar um arquivo de configuração base para adaptar ao seu `.blend`:
  python3 render_pool_blender.py --gerar-config-exemplo cena_config.json
"""

from __future__ import annotations

import argparse
import hashlib
import json
import random
import sys
import time
from pathlib import Path
from typing import Any

try:
    import bpy  # type: ignore
except ImportError:
    bpy = None


# ==============================================================================
# CONFIGURAÇÃO PADRÃO E PALETAS (mesmas chaves de gerar_fotos_jogadores.py)
# ==============================================================================

CONFIG_PADRAO: dict[str, Any] = {
    "camera_nome": "Camera",
    "lente_mm": 85.0,
    "objeto_cabeca": "Head_Base",
    "objeto_camisa": "Jersey_Base",
    "objeto_olhos": "Eyes_Base",
    "material_pele": "Mat_Skin",
    "material_cabelo": "Mat_Hair",
    "material_barba": "Mat_Beard",
    "material_iris": "Mat_Iris",
    "material_camisa": "Mat_Jersey",
    "colecoes": {
        "cabelo": "Hair_Styles",
        "barba": "Beard_Styles",
        "camisa": "Jersey_Styles",
    },
    # Mapeia o ID do DNA para o nome do objeto/coleção dentro do .blend
    "mapa_cabelos": {
        "careca": None,
        "raspado": "Hair_Buzz",
        "curto_classico": "Hair_ClassicShort",
        "curto_lateral": "Hair_FadeSide",
        "topete": "Hair_Quiff",
        "cacheado": "Hair_Curly",
        "afro": "Hair_Afro",
        "medio": "Hair_Medium",
        "moicano": "Hair_Mohawk",
    },
    "mapa_barbas": {
        "nenhuma": None,
        "por_fazer": "Beard_Stubble",
        "bigode": "Beard_Mustache",
        "cavanhaque": "Beard_Goatee",
        "barba_curta": "Beard_Short",
        "barba_cheia": "Beard_Full",
    },
    "mapa_camisas": {
        "lisa": "Jersey_Crew",
        "gola_v": "Jersey_VNeck",
        "listrada": "Jersey_Crew",
        "faixa": "Jersey_Crew",
    },
    # Shape keys opcionais na malha da cabeça (ajuste para o seu rig / MPFB2)
    "shape_keys": {
        "formato_rosto": {
            "oval": {"Jaw_Width": 0.0, "Face_Roundness": 0.0},
            "quadrado": {"Jaw_Width": 0.85, "Face_Roundness": 0.0},
            "redondo": {"Jaw_Width": 0.25, "Face_Roundness": 0.80},
        },
        "expressao": {
            "neutro": {"Smile": 0.0},
            "sorriso_leve": {"Smile": 0.35},
            "sorriso_confiante": {"Smile": 0.65},
        },
        # Variação sutil aleatória (determinística pela seed do DNA)
        "variacao_aleatoria": {
            "Nose_Width": [-0.35, 0.35],
            "Nose_Length": [-0.25, 0.25],
            "Brow_Height": [-0.25, 0.25],
            "Cheek_Volume": [-0.25, 0.25],
        },
        # Mapeamento linear por idade (min_age -> 0.0, max_age -> peso_max)
        "idade": {
            "Age_Wrinkles": {"min_idade": 24, "max_idade": 40, "peso_max": 0.85},
            "Face_Maturity": {"min_idade": 18, "max_idade": 34, "peso_max": 0.70},
        },
    },
    # Ativa variação leve de roughness/SSS conforme idade
    "envelhecimento_material": {
        "roughness_pele_base": 0.44,
        "roughness_pele_extra_veterano": 0.08,
        "sss_peso_base": 0.14,
    },
}

TONS_PELE_HEX = {
    "muito_clara": "#F2D4BE",
    "clara":       "#E8C1A0",
    "media_clara": "#D9A882",
    "parda":       "#C48D64",
    "morena":      "#9E6B47",
    "escura":      "#73472C",
    "retinta":     "#4E2E1D",
}

CORES_CABELO_HEX = {
    "preto":           "#181617",
    "castanho_escuro": "#2D211A",
    "castanho":        "#4E3624",
    "castanho_claro":  "#7A5434",
    "loiro":           "#C79E5C",
    "loiro_escuro":    "#9B7A43",
    "ruivo":           "#9B4424",
    "grisalho_escuro": "#5E6063",
    "grisalho":        "#92969B",
}

CORES_OLHOS_HEX = {
    "castanho_escuro": "#2E1E14",
    "castanho":        "#593922",
    "mel":             "#87602C",
    "verde":           "#4E7351",
    "azul":            "#4B769E",
    "cinza":           "#697682",
}


# ==============================================================================
# UTILITÁRIOS PUROS (CORES, ARGUMENTOS, CONFIG)
# ==============================================================================

def srgb_para_linear(canal: float) -> float:
    """Converte componente sRGB [0, 1] para linear (espaço interno de shaders do Blender)."""
    c = max(0.0, min(1.0, canal))
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_para_rgba_linear(cor_hex: str, alpha: float = 1.0) -> tuple[float, float, float, float]:
    h = cor_hex.strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    if len(h) != 6:
        raise ValueError(f"Cor hex inválida: {cor_hex}")
    r = srgb_para_linear(int(h[0:2], 16) / 255.0)
    g = srgb_para_linear(int(h[2:4], 16) / 255.0)
    b = srgb_para_linear(int(h[4:6], 16) / 255.0)
    return (r, g, b, alpha)


def calcular_peso_idade(idade: int, min_idade: int, max_idade: int, peso_max: float) -> float:
    if max_idade <= min_idade:
        return peso_max if idade >= max_idade else 0.0
    t = (idade - min_idade) / (max_idade - min_idade)
    return max(0.0, min(1.0, t)) * peso_max


def obter_seed_dna(dna: dict[str, Any]) -> int:
    if dna.get("seed") is not None:
        return int(dna["seed"])
    digest = hashlib.sha256(str(dna.get("id", "player")).encode("utf-8")).digest()
    return int.from_bytes(digest[:8], "big")


def extrair_args_cli(argv: list[str]) -> list[str]:
    """Quando chamado via `blender --background ... --python script.py -- <args>`."""
    if "--" in argv:
        return argv[argv.index("--") + 1 :]
    return argv[1:]


def carregar_config(caminho: str | None) -> dict[str, Any]:
    if not caminho:
        return CONFIG_PADRAO
    p = Path(caminho)
    if not p.exists():
        raise FileNotFoundError(f"Arquivo de configuração não encontrado: {p}")
    with open(p, encoding="utf-8") as f:
        user_cfg = json.load(f)
    merged = json.loads(json.dumps(CONFIG_PADRAO))
    for k, v in user_cfg.items():
        if isinstance(v, dict) and isinstance(merged.get(k), dict):
            merged[k].update(v)
        else:
            merged[k] = v
    return merged


def carregar_dnas_manifest(caminho: Path, limite: int | None, ids_filtro: set[str] | None) -> list[dict[str, Any]]:
    if not caminho.exists():
        raise FileNotFoundError(f"Manifesto não encontrado: {caminho}")
    with open(caminho, encoding="utf-8") as f:
        dados = json.load(f)

    lista_bruta = dados.get("jogadores", dados) if isinstance(dados, dict) else dados
    if not isinstance(lista_bruta, list):
        raise ValueError("Formato inválido de manifesto. Esperada lista em 'jogadores' ou na raiz.")

    dnas: list[dict[str, Any]] = []
    for item in lista_bruta:
        dna = dict(item["dna"]) if isinstance(item, dict) and isinstance(item.get("dna"), dict) else dict(item)
        if "id" not in dna and isinstance(item, dict) and "id" in item:
            dna["id"] = item["id"]
        if not dna.get("id"):
            continue
        if ids_filtro and str(dna["id"]) not in ids_filtro:
            continue
        dnas.append(dna)

    if limite is not None and limite > 0:
        dnas = dnas[:limite]
    return dnas


# ==============================================================================
# HELPERS DE COMPATIBILIDADE BLENDER 3.6 / 4.x / 5.x
# ==============================================================================

def _enum_disponiveis(prop_owner: Any, prop_name: str) -> set[str]:
    try:
        prop = prop_owner.bl_rna.properties[prop_name]
        return {item.identifier for item in prop.enum_items}
    except Exception:
        return set()


def _erro_de_denoiser(exc: Exception) -> bool:
    msg = str(exc).lower()
    padroes = (
        "openimagedenoise",
        "failed to denoise",
        "no device available to denoise",
        "denoise",
        "optix",
    )
    return any(p in msg for p in padroes)


def configurar_render_engine(
    scene: Any,
    engine_pref: str,
    samples: int,
    device: str,
    resolucao: int,
    formato: str,
    qualidade: int,
    denoiser_pref: str = "auto",
) -> tuple[str, str]:
    """Configura render engine, AgX/Filmic, Persistent Data, Denoise e formato WebP/PNG."""
    engines_ok = _enum_disponiveis(scene.render, "engine")

    if engine_pref == "cycles":
        engine = "CYCLES"
    elif engine_pref == "eevee":
        if "BLENDER_EEVEE_NEXT" in engines_ok:
            engine = "BLENDER_EEVEE_NEXT"
        else:
            engine = "BLENDER_EEVEE"
    else:  # auto: Cycles quando disponível, senão Eevee
        if not engines_ok or "CYCLES" in engines_ok:
            engine = "CYCLES"
        elif "BLENDER_EEVEE_NEXT" in engines_ok:
            engine = "BLENDER_EEVEE_NEXT"
        else:
            engine = "BLENDER_EEVEE"

    scene.render.engine = engine
    scene.render.resolution_x = resolucao
    scene.render.resolution_y = resolucao
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.use_file_extension = False

    # Formato de saída (WebP nativo desde Blender 3.5, com fallback para PNG)
    img_settings = scene.render.image_settings
    formatos_ok = _enum_disponiveis(img_settings, "file_format")
    fmt = formato.upper()
    if formatos_ok and fmt not in formatos_ok:
        print(f"[aviso] Formato '{fmt}' não disponível neste build do Blender; usando PNG.")
        fmt = "PNG"
    img_settings.file_format = fmt
    img_settings.color_mode = "RGBA"
    if fmt == "WEBP" and hasattr(img_settings, "quality"):
        img_settings.quality = qualidade
    elif fmt == "PNG" and hasattr(img_settings, "compression"):
        img_settings.compression = 15

    # Color Management: AgX (Blender 4.0+) dá roll-off muito mais natural na pele
    vts_ok = _enum_disponiveis(scene.view_settings, "view_transform")
    if "AgX" in vts_ok:
        scene.view_settings.view_transform = "AgX"
        try:
            scene.view_settings.look = "AgX - Medium High Contrast"
        except Exception:
            pass
    elif "Filmic" in vts_ok:
        scene.view_settings.view_transform = "Filmic"

    denoiser_status = "N/A"
    if engine == "CYCLES":
        scene.cycles.samples = samples
        scene.cycles.use_adaptive_sampling = True
        scene.cycles.adaptive_threshold = 0.02
        scene.cycles.max_bounces = 4
        scene.cycles.diffuse_bounces = 2
        scene.cycles.glossy_bounces = 2
        scene.cycles.transmission_bounces = 2
        scene.cycles.transparent_max_bounces = 6
        scene.render.use_persistent_data = True  # Reaproveita geometria/texturas entre jogadores

        if device in ("GPU", "CPU"):
            scene.cycles.device = device

        if denoiser_pref == "none":
            scene.cycles.use_denoising = False
            denoiser_status = "DESATIVADO"
        else:
            scene.cycles.use_denoising = True
            denoisers_ok = _enum_disponiveis(scene.cycles, "denoiser")
            alvo = "OPTIX" if denoiser_pref == "optix" else "OPENIMAGEDENOISE"
            if denoisers_ok and alvo not in denoisers_ok:
                print(f"[aviso] Denoiser '{alvo}' não aparece neste build do Blender.")
            try:
                scene.cycles.denoiser = alvo
            except Exception:
                pass
            if alvo == "OPENIMAGEDENOISE" and hasattr(scene.cycles, "denoising_input_passes"):
                try:
                    scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
                except Exception:
                    pass
            denoiser_status = f"{alvo} ({denoiser_pref})"
    else:
        # Eevee / Eevee Next
        if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
            scene.eevee.taa_render_samples = max(16, samples)

    return engine, denoiser_status


def renderizar_frame_seguro(
    scene: Any,
    destino: Path,
    denoiser_pref: str,
    estado_render: dict[str, Any],
) -> None:
    """
    Executa `bpy.ops.render.render(write_still=True)` com fallback automático no modo
    `--denoiser auto` caso o build do Blender não tenha OpenImageDenoise (ou OptiX) disponível.
    """
    scene.render.filepath = str(destino)

    for _ in range(3):
        try:
            bpy.ops.render.render(write_still=True)
            return
        except RuntimeError as exc:
            if (
                denoiser_pref != "auto"
                or scene.render.engine != "CYCLES"
                or not getattr(scene.cycles, "use_denoising", False)
                or not _erro_de_denoiser(exc)
            ):
                raise

            denoiser_atual = getattr(scene.cycles, "denoiser", "")
            denoisers_ok = _enum_disponiveis(scene.cycles, "denoiser")
            if (
                denoiser_atual != "OPTIX"
                and scene.cycles.device == "GPU"
                and "OPTIX" in denoisers_ok
                and not estado_render.get("tentou_optix")
            ):
                estado_render["tentou_optix"] = True
                print(
                    "[aviso] OpenImageDenoise indisponível neste build do Blender; "
                    "tentando fallback para OPTIX..."
                )
                try:
                    scene.cycles.denoiser = "OPTIX"
                    continue
                except Exception:
                    pass

            scene.cycles.use_denoising = False
            estado_render["denoise_desativado"] = True
            print(
                "[aviso] Denoiser indisponível neste build do Blender "
                f"({exc}). Desativando denoising e continuando sem filtro.\n"
                "        Dica: para fotos limpas com poucos samples, use o build oficial "
                "em blender.org (com OpenImageDenoise), ou aumente --samples (ex.: 128)."
            )
            continue

    raise RuntimeError(f"Não foi possível renderizar {destino.name} mesmo após fallback de denoiser.")


def encontrar_bsdf(material: Any) -> Any | None:
    if not material or not getattr(material, "use_nodes", False) or not material.node_tree:
        return None
    for node in material.node_tree.nodes:
        if getattr(node, "type", None) == "BSDF_PRINCIPLED":
            return node
    return None


def set_input_bsdf(bsdf: Any, nomes_candidatos: list[str], valor: Any) -> bool:
    """Define entrada do Principled BSDF suportando renomeações entre Blender 3.x e 4.x."""
    if not bsdf:
        return False
    for nome in nomes_candidatos:
        sock = bsdf.inputs.get(nome)
        if sock is not None:
            # Não sobrescreve sockets já conectados por texturas (exceto se quisermos ajustar via node)
            if not getattr(sock, "is_linked", False):
                sock.default_value = valor
                return True
            return False
    return False


def ocultar_colecao(nome_colecao: str | None, esconder: bool) -> None:
    if not nome_colecao:
        return
    col = bpy.data.collections.get(nome_colecao)
    if not col:
        return
    for obj in col.objects:
        obj.hide_render = esconder


def selecionar_unico_na_colecao(nome_colecao: str | None, nome_objeto_ativo: str | None) -> bool:
    if not nome_colecao:
        return False
    col = bpy.data.collections.get(nome_colecao)
    if not col:
        return False
    encontrou = False
    for obj in col.objects:
        ativo = bool(nome_objeto_ativo and obj.name == nome_objeto_ativo)
        obj.hide_render = not ativo
        if ativo:
            encontrou = True
    return encontrou


def aplicar_shape_keys(obj: Any, dna: dict[str, Any], cfg_sk: dict[str, Any]) -> None:
    if not obj or not getattr(obj, "data", None):
        return
    sk = getattr(obj.data, "shape_keys", None)
    if not sk or not sk.key_blocks:
        return
    blocks = sk.key_blocks

    # Zera shape keys configuráveis antes de aplicar o novo DNA
    chaves_gerenciadas: set[str] = set()
    for grupo in ("formato_rosto", "expressao"):
        for mapa in cfg_sk.get(grupo, {}).values():
            chaves_gerenciadas.update(mapa.keys())
    chaves_gerenciadas.update(cfg_sk.get("variacao_aleatoria", {}).keys())
    chaves_gerenciadas.update(cfg_sk.get("idade", {}).keys())

    for nome in chaves_gerenciadas:
        if nome in blocks:
            blocks[nome].value = 0.0

    # Formato do rosto e expressão
    for campo in ("formato_rosto", "expressao"):
        chave_dna = dna.get(campo)
        for sk_name, peso in cfg_sk.get(campo, {}).get(chave_dna, {}).items():
            if sk_name in blocks:
                blocks[sk_name].value = float(peso)

    # Variação determinística leve
    rng = random.Random(obter_seed_dna(dna))
    for sk_name, faixa in cfg_sk.get("variacao_aleatoria", {}).items():
        if sk_name in blocks and isinstance(faixa, list) and len(faixa) == 2:
            blocks[sk_name].value = rng.uniform(float(faixa[0]), float(faixa[1]))

    # Idade
    idade = int(dna.get("idade", 24))
    for sk_name, spec in cfg_sk.get("idade", {}).items():
        if sk_name in blocks:
            blocks[sk_name].value = calcular_peso_idade(
                idade,
                int(spec.get("min_idade", 20)),
                int(spec.get("max_idade", 38)),
                float(spec.get("peso_max", 0.8)),
            )


def aplicar_materiais(dna: dict[str, Any], cfg: dict[str, Any], camisa_neutra: bool = False) -> None:
    idade = int(dna.get("idade", 24))
    env = cfg.get("envelhecimento_material", {})

    # Pele
    mat_pele = bpy.data.materials.get(cfg.get("material_pele", ""))
    bsdf_pele = encontrar_bsdf(mat_pele)
    if bsdf_pele:
        cor_pele = TONS_PELE_HEX.get(dna.get("pele", "media_clara"), TONS_PELE_HEX["media_clara"])
        set_input_bsdf(bsdf_pele, ["Base Color"], hex_para_rgba_linear(cor_pele))
        rough_base = float(env.get("roughness_pele_base", 0.44))
        rough_extra = calcular_peso_idade(idade, 22, 40, float(env.get("roughness_pele_extra_veterano", 0.08)))
        set_input_bsdf(bsdf_pele, ["Roughness"], min(0.75, rough_base + rough_extra))
        set_input_bsdf(bsdf_pele, ["Subsurface Weight", "Subsurface"], float(env.get("sss_peso_base", 0.14)))

    # Cabelo e barba
    cor_cabelo_hex = CORES_CABELO_HEX.get(dna.get("cor_cabelo", "castanho_escuro"), CORES_CABELO_HEX["castanho_escuro"])
    cor_cabelo_lin = hex_para_rgba_linear(cor_cabelo_hex)
    for key in ("material_cabelo", "material_barba"):
        mat = bpy.data.materials.get(cfg.get(key, ""))
        bsdf = encontrar_bsdf(mat)
        if bsdf:
            set_input_bsdf(bsdf, ["Base Color"], cor_cabelo_lin)

    # Íris
    mat_iris = bpy.data.materials.get(cfg.get("material_iris", ""))
    bsdf_iris = encontrar_bsdf(mat_iris)
    if bsdf_iris:
        cor_olho = CORES_OLHOS_HEX.get(dna.get("cor_olhos", "castanho_escuro"), CORES_OLHOS_HEX["castanho_escuro"])
        set_input_bsdf(bsdf_iris, ["Base Color"], hex_para_rgba_linear(cor_olho))

    # Camisa (se não for modo neutro)
    mat_camisa = bpy.data.materials.get(cfg.get("material_camisa", ""))
    bsdf_camisa = encontrar_bsdf(mat_camisa)
    if bsdf_camisa:
        if camisa_neutra:
            set_input_bsdf(bsdf_camisa, ["Base Color"], hex_para_rgba_linear("#E6E6E6"))
        else:
            cor_cam = dna.get("cor_primaria") or "#1E3A8A"
            set_input_bsdf(bsdf_camisa, ["Base Color"], hex_para_rgba_linear(cor_cam))


def preparar_camera(scene: Any, cfg: dict[str, Any]) -> None:
    cam = bpy.data.objects.get(cfg.get("camera_nome", "Camera")) or scene.camera
    if cam:
        scene.camera = cam
        if getattr(cam, "data", None) and hasattr(cam.data, "lens"):
            cam.data.lens = float(cfg.get("lente_mm", 85.0))


def renderizar_templates_camisa(
    scene: Any,
    cfg: dict[str, Any],
    output_dir: Path,
    ext: str,
    forcar: bool,
    denoiser_pref: str,
    estado_render: dict[str, Any],
) -> list[str]:
    """
    Renderiza apenas os templates de camisa em cinza/branco neutro (com cabeça/cabelo/barba ocultos)
    para composição rápida por multiplicação de cor no backend Rust.
    """
    obj_cabeca = bpy.data.objects.get(cfg.get("objeto_cabeca", ""))
    obj_olhos = bpy.data.objects.get(cfg.get("objeto_olhos", ""))
    if obj_cabeca:
        obj_cabeca.hide_render = True
    if obj_olhos:
        obj_olhos.hide_render = True
    ocultar_colecao(cfg.get("colecoes", {}).get("cabelo"), True)
    ocultar_colecao(cfg.get("colecoes", {}).get("barba"), True)

    aplicar_materiais({"idade": 24}, cfg, camisa_neutra=True)
    col_camisas = cfg.get("colecoes", {}).get("camisa")
    unicos = sorted({v for v in cfg.get("mapa_camisas", {}).values() if v})
    if not unicos and cfg.get("objeto_camisa"):
        unicos = [cfg["objeto_camisa"]]

    gerados = []
    for nome_obj in unicos:
        destino = output_dir / f"template_{nome_obj}.{ext}"
        if not forcar and destino.exists() and destino.stat().st_size > 0:
            print(f"  [pulado] {destino}")
            gerados.append(str(destino))
            continue

        if col_camisas:
            selecionar_unico_na_colecao(col_camisas, nome_obj)
        else:
            obj_c = bpy.data.objects.get(nome_obj)
            if obj_c:
                obj_c.hide_render = False

        renderizar_frame_seguro(scene, destino, denoiser_pref, estado_render)
        print(f"  [camisa OK] {destino}")
        gerados.append(str(destino))
    return gerados


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Pré-renderização otimizada em lote de retratos 3D no Blender (headless)."
    )
    parser.add_argument("--manifest", default="manifest_fotos.json", help="Manifesto JSON vindo de gerar_fotos_jogadores.py.")
    parser.add_argument("--config", help="JSON mapeando objetos, coleções, materiais e shape keys do seu .blend.")
    parser.add_argument("--output", default="renders", help="Pasta de saída dos renders.")
    parser.add_argument("--modo", choices=["cabeca", "camisa", "completo"], default="cabeca",
                        help="'cabeca': só cabeça/pescoço transparente p/ compor camisa depois; 'camisa': templates neutros; 'completo': tudo junto.")
    parser.add_argument("--engine", choices=["auto", "cycles", "eevee"], default="auto", help="Engine de render.")
    parser.add_argument("--device", choices=["CPU", "GPU"], default="GPU", help="Dispositivo do Cycles (padrão: GPU).")
    parser.add_argument("--denoiser", choices=["auto", "oidn", "optix", "none"], default="auto",
                        help="Denoiser do Cycles: 'auto' (tenta OIDN, fallback OptiX/sem filtro), 'oidn', 'optix' ou 'none'.")
    parser.add_argument("--resolucao", type=int, default=512, help="Largura e altura quadrada em px (padrão: 512).")
    parser.add_argument("--samples", type=int, default=48, help="Amostras (Cycles com OIDN: 32–64 costuma bastar; sem denoiser: 128+).")
    parser.add_argument("--formato", choices=["WEBP", "PNG"], default="WEBP", help="Formato de saída (padrão: WEBP).")
    parser.add_argument("--qualidade", type=int, default=85, help="Qualidade WebP 1–100 (padrão: 85).")
    parser.add_argument("--limite", type=int, help="Limita quantidade de retratos (útil para teste de iluminação).")
    parser.add_argument("--ids", nargs="+", help="Renderiza apenas os IDs listados.")
    parser.add_argument("--forcar", action="store_true", help="Sobrescreve renders já existentes.")
    parser.add_argument("--gerar-config-exemplo", help="Grava um JSON modelo de mapeamento do .blend e sai.")
    args = parser.parse_args(extrair_args_cli(sys.argv))

    if args.gerar_config_exemplo:
        destino_cfg = Path(args.gerar_config_exemplo)
        destino_cfg.write_text(json.dumps(CONFIG_PADRAO, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Configuração de exemplo salva em: {destino_cfg}")
        return 0

    if bpy is None:
        print(
            "ERRO: Este script precisa ser executado pelo Blender para renderizar:\n"
            "  blender --background cena_base.blend --python render_pool_blender.py -- --manifest manifest_fotos.json",
            file=sys.stderr,
        )
        return 1

    cfg = carregar_config(args.config)
    output_dir = Path(args.output)
    output_dir.mkdir(parents=True, exist_ok=True)

    scene = bpy.context.scene
    preparar_camera(scene, cfg)
    engine_usada, denoiser_status = configurar_render_engine(
        scene,
        engine_pref=args.engine,
        samples=args.samples,
        device=args.device,
        resolucao=args.resolucao,
        formato=args.formato,
        qualidade=args.qualidade,
        denoiser_pref=args.denoiser,
    )
    ext = scene.render.image_settings.file_format.lower()
    print(
        f"Engine: {engine_usada} | Modo: {args.modo} | {args.resolucao}px | "
        f"{args.samples} samples | Denoiser: {denoiser_status} | Formato: {ext.upper()}"
    )

    estado_render: dict[str, Any] = {}
    t0 = time.perf_counter()
    if args.modo == "camisa":
        gerados = renderizar_templates_camisa(
            scene, cfg, output_dir, ext, args.forcar, args.denoiser, estado_render
        )
        print(f"Templates gerados: {len(gerados)} em {time.perf_counter() - t0:.1f}s")
        return 0

    ids_filtro = set(args.ids) if args.ids else None
    dnas = carregar_dnas_manifest(Path(args.manifest), args.limite, ids_filtro)
    print(f"Jogadores carregados para render: {len(dnas)}")

    obj_cabeca = bpy.data.objects.get(cfg.get("objeto_cabeca", ""))
    obj_olhos = bpy.data.objects.get(cfg.get("objeto_olhos", ""))
    obj_camisa_unica = bpy.data.objects.get(cfg.get("objeto_camisa", ""))
    col_cabelo = cfg.get("colecoes", {}).get("cabelo")
    col_barba = cfg.get("colecoes", {}).get("barba")
    col_camisa = cfg.get("colecoes", {}).get("camisa")

    if obj_cabeca:
        obj_cabeca.hide_render = False
    if obj_olhos:
        obj_olhos.hide_render = False

    if args.modo == "cabeca":
        ocultar_colecao(col_camisa, True)
        if obj_camisa_unica:
            obj_camisa_unica.hide_render = True

    renderizados = 0
    pulados = 0

    for idx, dna in enumerate(dnas, start=1):
        jid = str(dna["id"])
        destino = output_dir / f"{jid}.{ext}"
        if not args.forcar and destino.exists() and destino.stat().st_size > 0:
            pulados += 1
            continue

        aplicar_shape_keys(obj_cabeca, dna, cfg.get("shape_keys", {}))
        aplicar_materiais(dna, cfg, camisa_neutra=False)

        cabelo_obj = cfg.get("mapa_cabelos", {}).get(dna.get("cabelo", "curto_classico"))
        selecionar_unico_na_colecao(col_cabelo, cabelo_obj)

        barba_obj = cfg.get("mapa_barbas", {}).get(dna.get("barba", "nenhuma"))
        selecionar_unico_na_colecao(col_barba, barba_obj)

        if args.modo == "completo":
            camisa_obj = cfg.get("mapa_camisas", {}).get(dna.get("estilo_camisa", "lisa"))
            if col_camisa:
                selecionar_unico_na_colecao(col_camisa, camisa_obj)
            elif obj_camisa_unica:
                obj_camisa_unica.hide_render = False

        t_frame = time.perf_counter()
        renderizar_frame_seguro(scene, destino, args.denoiser, estado_render)
        renderizados += 1
        print(f"  [{idx}/{len(dnas)}] OK: {destino.name} ({time.perf_counter() - t_frame:.2f}s)")

    total_s = time.perf_counter() - t0
    if estado_render.get("denoise_desativado"):
        print("Nota: denoising foi desativado automaticamente porque o build não suporta OIDN/OptiX.")
    print(f"Concluído: {renderizados} renderizado(s), {pulados} pulado(s) em {total_s:.1f}s.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
