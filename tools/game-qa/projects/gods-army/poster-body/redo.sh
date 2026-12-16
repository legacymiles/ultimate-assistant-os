#!/bin/bash
# bash redo.sh <fighter> <holy|fallen> <seed>  — redraw one side's front and back with a new seed and rebuild.
# For a side the arm probe flags (lower-body vertices weighted to an arm bone):
# those stretch into strands when the arm moves. A new drawing usually clears it.
HERE="$(cd "$(dirname "$0")" && pwd)"; S="${POSTER_WORK:-$HERE/../warriors/poster-work}"
PROMO="$HERE/../../../../../public/game-studio/assets/promo"; PUB="$HERE/../../../../../public/game-studio/assets/fighters"
F=$1; SIDE=$2; SEED=$3
node "$HERE/sheet.mjs" "$S/body/$F-$SIDE-front.png" front "$F" "$SIDE" "$PROMO/$F-$SIDE.webp" "" "$SEED" || exit 1
node "$HERE/sheet.mjs" "$S/body/$F-$SIDE-back.png" back "$F" "$SIDE" "$PROMO/$F-$SIDE.webp" "$S/body/$F-$SIDE-front.png" "$((SEED + 12))" || exit 1
bash "$HERE/build_body.sh" "$F" && python "$HERE/install.py" "$S/out-$F" "$PUB/$F" && echo "DONE $F"
