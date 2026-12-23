import bpy
import json

relatorio = {
    "colecoes": {c.name: [o.name for o in c.objects] for c in bpy.data.collections},
    "objetos": [],
    "materiais": {},
}

for obj in bpy.data.objects:
    if obj.type != "MESH":
        continue
    sk = []
    if obj.data and obj.data.shape_keys:
        sk = [kb.name for kb in obj.data.shape_keys.key_blocks]
    relatorio["objetos"].append({
        "nome": obj.name,
        "colecoes": [c.name for c in obj.users_collection],
        "materiais": [slot.material.name for slot in obj.material_slots if slot.material],
        "total_shape_keys": len(sk),
        "shape_keys_amostra": sk[:40],
    })

for mat in bpy.data.materials:
    nos_imagem = []
    bsdf_links = {}
    if mat.use_nodes and mat.node_tree:
        for n in mat.node_tree.nodes:
            if n.type == "TEX_IMAGE" and n.image:
                nos_imagem.append({"node": n.name, "arquivo": n.image.name})
            elif n.type == "BSDF_PRINCIPLED":
                for inp in n.inputs:
                    if inp.is_linked:
                        bsdf_links[inp.name] = [l.from_node.name for l in inp.links]
    relatorio["materiais"][mat.name] = {
        "imagens": nos_imagem,
        "bsdf_links": bsdf_links,
    }

print("=== INSPECAO_JSON ===")
print(json.dumps(relatorio, ensure_ascii=False, indent=2))