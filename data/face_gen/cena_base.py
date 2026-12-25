from pathlib import Path
import bpy
import bmesh
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def criar_colecao(nome):
    col = bpy.data.collections.new(nome)
    scene.collection.children.link(col)
    return col

def criar_material(nome, cor_rgba=(0.8, 0.8, 0.8, 1.0), roughness=0.45):
    mat = bpy.data.materials.new(name=nome)
    mat.use_nodes = True
    for node in mat.node_tree.nodes:
        if node.type == "BSDF_PRINCIPLED":
            node.inputs["Base Color"].default_value = cor_rgba
            node.inputs["Roughness"].default_value = roughness
            break
    return mat

def criar_esfera(nome, col, loc, escala, mat, u=32, v=16):
    mesh = bpy.data.meshes.new(nome)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1.0)
    for vert in bm.verts:
        vert.co.x *= escala[0]
        vert.co.y *= escala[1]
        vert.co.z *= escala[2]
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(nome, mesh)
    obj.location = Vector(loc)
    obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj

def criar_luz(nome, loc, alvo, energy, size):
    ldata = bpy.data.lights.new(name=nome, type="AREA")
    ldata.energy = energy
    ldata.size = size
    lobj = bpy.data.objects.new(nome, ldata)
    scene.collection.objects.link(lobj)
    lobj.location = Vector(loc)
    lobj.rotation_euler = (Vector(alvo) - lobj.location).to_track_quat("-Z", "Y").to_euler()

# Materiais compatíveis com cena_config.json
mat_skin = criar_material("Mat_Skin", (0.75, 0.52, 0.38, 1.0), 0.44)
mat_hair = criar_material("Mat_Hair", (0.08, 0.06, 0.05, 1.0), 0.55)
mat_beard = criar_material("Mat_Beard", (0.08, 0.06, 0.05, 1.0), 0.65)
mat_iris = criar_material("Mat_Iris", (0.18, 0.10, 0.05, 1.0), 0.15)
mat_jersey = criar_material("Mat_Jersey", (0.85, 0.85, 0.85, 1.0), 0.72)

# Coleções esperadas
col_hair = criar_colecao("Hair_Styles")
col_beard = criar_colecao("Beard_Styles")
col_jersey = criar_colecao("Jersey_Styles")

# Cabeça placeholder + shape keys mínimas
head = criar_esfera("Head_Base", scene.collection, (0.0, 0.0, 1.66), (0.09, 0.105, 0.125), mat_skin)
head.shape_key_add(name="Basis", from_mix=False)
for sk_name in [
    "Jaw_Width", "Face_Roundness", "Smile", "Nose_Width",
    "Nose_Length", "Brow_Height", "Cheek_Volume", "Age_Wrinkles", "Face_Maturity",
]:
    head.shape_key_add(name=sk_name, from_mix=False)

# Olhos em um único objeto Eyes_Base
eyes_mesh = bpy.data.meshes.new("Eyes_Base")
bm = bmesh.new()
for lado in (-1, 1):
    ret = bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=0.014)
    for vert in ret["verts"]:
        vert.co += Vector((lado * 0.032, -0.095, 1.682))
bm.to_mesh(eyes_mesh)
bm.free()
for poly in eyes_mesh.polygons:
    poly.use_smooth = True
eyes = bpy.data.objects.new("Eyes_Base", eyes_mesh)
eyes.data.materials.append(mat_iris)
scene.collection.objects.link(eyes)

# Placeholders de cabelo, barba e camisa
for h_name in [
    "Hair_Buzz", "Hair_ClassicShort", "Hair_FadeSide", "Hair_Quiff",
    "Hair_Curly", "Hair_Afro", "Hair_Medium", "Hair_Mohawk",
]:
    criar_esfera(h_name, col_hair, (0.0, 0.008, 1.745), (0.094, 0.106, 0.068), mat_hair)

for b_name in [
    "Beard_Stubble", "Beard_Mustache", "Beard_Goatee", "Beard_Short", "Beard_Full",
]:
    criar_esfera(b_name, col_beard, (0.0, -0.068, 1.585), (0.065, 0.048, 0.045), mat_beard)

criar_esfera("Jersey_Crew", col_jersey, (0.0, 0.01, 1.38), (0.24, 0.11, 0.17), mat_jersey)
criar_esfera("Jersey_VNeck", col_jersey, (0.0, 0.01, 1.38), (0.24, 0.11, 0.17), mat_jersey)

# Câmera 85mm e luz de estúdio 3 pontos
cam_data = bpy.data.cameras.new("Camera")
cam_data.lens = 85.0
cam_obj = bpy.data.objects.new("Camera", cam_data)
scene.collection.objects.link(cam_obj)
cam_obj.location = Vector((0.0, -1.25, 1.66))
cam_obj.rotation_euler = (Vector((0.0, 0.0, 1.62)) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
scene.camera = cam_obj

alvo = (0.0, 0.0, 1.62)
criar_luz("Key_Light", (0.95, -1.15, 2.15), alvo, energy=85.0, size=0.8)
criar_luz("Fill_Light", (-1.15, -1.05, 1.75), alvo, energy=28.0, size=1.2)
criar_luz("Rim_Light", (-0.35, 1.25, 2.25), alvo, energy=65.0, size=0.6)

saida = Path("cena_base.blend").resolve()
bpy.ops.wm.save_as_mainfile(filepath=str(saida))
print(f"Cena base salva em: {saida}")