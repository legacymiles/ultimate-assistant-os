#!/bin/bash
# bash run_all.sh <fighter>...  — sheets -> body -> installed in public/, one fighter after another.
# A fighter that fails is logged and skipped; the rest carry on.
HERE="$(cd "$(dirname "$0")" && pwd)"; S="${POSTER_WORK:-$HERE/../warriors/poster-work}"
PROMO="$HERE/../../../../../public/game-studio/assets/promo"; PUB="$HERE/../../../../../public/game-studio/assets/fighters"
mkdir -p "$S/body"
for F in "$@"; do
  echo "=== $F $(date +%T)"
  ok=1
  for side in holy fallen; do
    node "$HERE/sheet.mjs" "$S/body/$F-$side-front.png" front "$F" "$side" "$PROMO/$F-$side.webp" "" 11 || ok=0
    node "$HERE/sheet.mjs" "$S/body/$F-$side-back.png" back "$F" "$side" "$PROMO/$F-$side.webp" "$S/body/$F-$side-front.png" 23 || ok=0
  done
  [ $ok = 1 ] || { echo "FAIL $F sheets"; continue; }
  bash "$HERE/build_body.sh" "$F" || { echo "FAIL $F build"; continue; }
  python "$HERE/install.py" "$S/out-$F" "$PUB/$F" && cp "$PUB/bear/NOTICE-hunyuan3d.txt" "$PUB/$F/" && echo "DONE $F $(date +%T)"
done
