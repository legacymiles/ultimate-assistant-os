"""Turn the drawn posters (promo-src/*.jpg) into what the game ships:
public/game-studio/assets/promo/<id>-<side>.webp (832x1216) and
public/game-studio/assets/promo/thumb/<id>-<side>.webp (288x420).

    python tools/game-qa/projects/gods-army/publish-promo.py
"""
import pathlib
from PIL import Image

here = pathlib.Path(__file__).resolve().parent
root = here.parents[3]
src = here / "promo-src"
out = root / "public" / "game-studio" / "assets" / "promo"
(out / "thumb").mkdir(parents=True, exist_ok=True)

total = 0
for f in sorted(src.glob("*.jpg")):
    im = Image.open(f).convert("RGB")
    full = out / f"{f.stem}.webp"
    im.save(full, "WEBP", quality=80, method=6)
    th = im.resize((288, 420), Image.LANCZOS)
    thumb = out / "thumb" / f"{f.stem}.webp"
    th.save(thumb, "WEBP", quality=74, method=6)
    total += full.stat().st_size + thumb.stat().st_size
    print(f.stem, full.stat().st_size // 1024, "KB", thumb.stat().st_size // 1024, "KB")
print("total", total // 1024, "KB")
