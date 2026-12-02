"""Shrink a Rocketbox avatar's TGA textures for the web: shrink_textures.py <Textures dir> <out dir>"""
import pathlib, sys
from PIL import Image
src, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
for name in ["body_color", "body_normal", "head_color", "head_normal", "opacity_color"]:
    p = next(src.glob(f"*_{name}.tga"))
    im = Image.open(p)
    im = im.resize((1024, 1024), Image.LANCZOS)
    if name == "opacity_color":
        im.convert("RGBA").save(out / f"{name}.png", optimize=True)
    else:
        im.convert("RGB").save(out / f"{name}.jpg", quality=84, optimize=True)
    print(name, im.mode, (out / f"{name}.{'png' if name == 'opacity_color' else 'jpg'}").stat().st_size)
