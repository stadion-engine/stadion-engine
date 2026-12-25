#!/usr/bin/env python3
"""
Abaixa os braços de um rig MPFB2/MakeHuman usando rotação em espaço GLOBAL
(evita erros de bone roll local que levantam o braço para frente).

Uso no terminal:
  blender --background cena_base.blend --python baixar_bracos.py -- --angulo 55 --salvar
"""

import argparse
import math
import sys
import bpy
from mathutils import Matrix, Vector


def extrair_args(argv):
    if "--" in argv:
        return argv[argv.index("--") + 1 :]
    return []


def rotacionar_em_torno_eixo_global(arm, bone, eixo_global, angulo_rad):
    """Aplica rotação no espaço do mundo, preservando a posição do osso."""
    rot_mundo = Matrix.Rotation(angulo_rad, 4, Vector(eixo_global).normalized())
    # Converte a matriz de pose do osso para o mundo, gira e volta para o espaço do Armature
    mat_mundo = arm.matrix_world @ bone.matrix
    pos = mat_mundo.translation.copy()
    mat_mundo.translation = Vector((0.0, 0.0, 0.0))
    mat_nova_mundo = rot_mundo @ mat_mundo
    mat_nova_mundo.translation = pos
    bone.matrix = arm.matrix_world.inverted() @ mat_nova_mundo


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--angulo", type=float, default=55.0,
                        help="Graus para descer os braços (geralmente 45 a 65).")
    parser.add_argument("--cotovelo", type=float, default=6.0,
                        help="Leve flexão para dentro nos antebraços em graus.")
    parser.add_argument("--salvar", action="store_true")
    args = parser.parse_args(extrair_args(sys.argv))

    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if not arm:
        print("ERRO: Nenhum Armature encontrado.")
        return

    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")

    pb = arm.pose.bones
    # Limpa rotações anteriores de testes para não acumular
    for bone in pb:
        bone.rotation_mode = "XYZ"
        bone.rotation_euler = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()

    # Suporta Default/Standard rig e Game Engine rig do MPFB2
    pares_braco = [
        ("upperarm01.L", "upperarm01.R"),
        ("upperarm_l", "upperarm_r"),
        ("LeftArm", "RightArm"),
    ]
    pares_antebraco = [
        ("lowerarm01.L", "lowerarm01.R"),
        ("lowerarm_l", "lowerarm_r"),
        ("LeftForeArm", "RightForeArm"),
    ]

    rad_braco = math.radians(args.angulo)
    rad_cot = math.radians(args.cotovelo)

    achou = False
    for nome_l, nome_r in pares_braco:
        if nome_l in pb and nome_r in pb:
            # Personagem virado para -Y:
            # Braço esquerdo (+X) desce com rotação positiva no eixo Y global
            # Braço direito (-X) desce com rotação negativa no eixo Y global
            rotacionar_em_torno_eixo_global(arm, pb[nome_l], (0.0, 1.0, 0.0), rad_braco)
            rotacionar_em_torno_eixo_global(arm, pb[nome_r], (0.0, 1.0, 0.0), -rad_braco)
            achou = True
            print(f"Braços rotacionados (global Y): {nome_l} (+{args.angulo}°), {nome_r} (-{args.angulo}°)")
            break

    bpy.context.view_layer.update()

    if not achou:
        print("Par de braço não encontrado. Ossos disponíveis (amostra):", list(pb.keys())[:30])
    else:
        for nome_l, nome_r in pares_antebraco:
            if nome_l in pb and nome_r in pb:
                rotacionar_em_torno_eixo_global(arm, pb[nome_l], (1.0, 0.0, 0.0), -rad_cot)
                rotacionar_em_torno_eixo_global(arm, pb[nome_r], (1.0, 0.0, 0.0), -rad_cot)
                print(f"Antebraços flexionados: {nome_l}, {nome_r}")
                break

    bpy.context.view_layer.update()
    bpy.ops.object.mode_set(mode="OBJECT")

    if args.salvar and bpy.data.filepath:
        bpy.ops.wm.save_mainfile()
        print(f"Cena salva em: {bpy.data.filepath}")


if __name__ == "__main__":
    main()
