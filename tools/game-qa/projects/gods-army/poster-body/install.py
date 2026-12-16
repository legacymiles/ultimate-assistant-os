"""Copy a built poster body into the game: install.py <out-<fighter> dir> <public/game-studio/assets/fighters/<fighter>>

build_warriors.py names everything after the warriors (warrior-angel.gltf,
textures/WarriorAngelMat_base.jpg); every fighter would overwrite the others'
textures, so each side is renamed holy/fallen and its textures prefixed.
"""
import json, os, shutil, sys

o, d = sys.argv[1], sys.argv[2]
os.makedirs(os.path.join(d, "textures"), exist_ok=True)
for side, name in (("angel", "holy"), ("demon", "fallen")):
    g = json.load(open(f"{o}/warrior-{side}.gltf", encoding="utf-8"))
    for b in g["buffers"]:
        b["uri"] = f"{name}.bin"
    for im in g.get("images", []):
        dst = f"textures/{name}-{os.path.basename(im['uri'])}"
        shutil.copyfile(f"{o}/{im['uri']}", f"{d}/{dst}")
        im["uri"] = dst
    json.dump(g, open(f"{d}/{name}.gltf", "w", encoding="utf-8"), separators=(",", ":"))
    shutil.copyfile(f"{o}/warrior-{side}.bin", f"{d}/{name}.bin")
    shutil.copyfile(f"{o}/moves-warrior-{side}.glb", f"{d}/moves-{name}.glb")
print("installed", d)
