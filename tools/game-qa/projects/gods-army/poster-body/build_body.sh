#!/bin/bash
# bash build_body.sh <fighter>  — needs <work>/body/<f>-{holy,fallen}-{front,back}.png from sheet.mjs (work = $POSTER_WORK, default ../warriors/poster-work)
set -e
F=$1
HERE="$(cd "$(dirname "$0")" && pwd)"; S="${POSTER_WORK:-$HERE/../warriors/poster-work}"
P="$(cd "$HERE/.." && pwd)"
W=$P/warriors; B=$W/$F; O="$S/out-$F"; BL="/c/Program Files/Blender Foundation/Blender 5.2/blender.exe"
HY="C:/Users/honey/.claude/tools/hunyuan3d"
mkdir -p "$B" "$O"
cp "$S/body/$F-holy-front.png" "$B/angel-front.png"; cp "$S/body/$F-holy-back.png" "$B/angel-back.png"
cp "$S/body/$F-fallen-front.png" "$B/demon-front.png"; cp "$S/body/$F-fallen-back.png" "$B/demon-back.png"
for p in angel-wings angel-gun demon-wings demon-gun; do cp "$W/$p.glb" "$W/$p.png" "$B/"; cp "$W/$p-raw.glb" "$B/"; done
rm -f "$B/angel-mesh-raw.glb" "$B/demon-mesh-raw.glb"
for s in angel demon; do (cd "$HY" && HF_HUB_OFFLINE=1 ./.venv/Scripts/python.exe scripts/shape.py "$B/$s-front.png" "$B/$s-mesh.glb" --model turbo --octree 384 --steps 5 --seed 3 2>&1 | grep -E "^shape"); done
"$BL" -b --python "$P/blender/clean_meshes.py" -- "$B" > "$B/clean.log" 2>&1
"$BL" -b --python "$P/blender/render_sil.py" -- "$B" > "$B/sil.log" 2>&1
(cd "$HY" && ./.venv/Scripts/python.exe "$P/blender/sheet_bbox.py" "$B" | grep -E "front|back")
"$BL" -b --python "$P/blender/build_warriors.py" -- "$P/mixamo" unused "$O" "$B" angel demon moves > "$B/build.log" 2>&1
grep -E "skinned|^BUILT" "$B/build.log"
for s in angel demon; do "$BL" -b --python "$HERE/probe_w.py" -- "$B/warrior-$s.blend" 2>&1 | grep -E "^H "; done
CLIP="$P/mixamo/unpacked/basic-shooter/rifle aiming idle.fbx"
for s in angel demon; do "$BL" -b --python "$P/blender/preview_fighter.py" -- "$O/warrior-$s.gltf" "$CLIP" "$O/prev-$s" 12 > /dev/null 2>&1; done
python - "$O" "$S/prev-$F.png" <<'PY'
import sys
from PIL import Image
o,out=sys.argv[1],sys.argv[2]
fs=['prev-angel-front-holy.png','prev-angel-back-holy.png','prev-demon-front-fallen.png','prev-demon-back-holy.png']
ims=[Image.open(f'{o}/{f}').convert('RGB') for f in fs]
h=480; ims=[i.resize((i.size[0]*h//i.size[1],h)) for i in ims]
s=Image.new('RGB',(sum(i.size[0] for i in ims),h)); x=0
for i in ims: s.paste(i,(x,0)); x+=i.size[0]
s.save(out); print('preview', out)
PY
