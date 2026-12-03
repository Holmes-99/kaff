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
        im = im.convert("RGBA")
        # Hidden pixels are white in Rocketbox's files. Scaled down for distance,
        # that white mixes into the hair and turns dark hair grey, so the hidden
        # pixels take the hair's own average colour instead.
        alpha = im.getchannel("A")
        seen = alpha.point(lambda a: 255 if a > 128 else 0)
        stat = Image.new("RGB", im.size)
        stat.paste(im.convert("RGB"), mask=seen)
        count = max(1, seen.histogram()[255])
        mean = tuple(round(sum(i * n for i, n in enumerate(stat.getchannel(c).histogram())) / count) for c in range(3))
        filled = Image.new("RGB", im.size, mean)
        filled.paste(im.convert("RGB"), mask=seen)
        filled.putalpha(alpha)
        filled.save(out / f"{name}.png", optimize=True)
    else:
        im.convert("RGB").save(out / f"{name}.jpg", quality=84, optimize=True)
    print(name, im.mode, (out / f"{name}.{'png' if name == 'opacity_color' else 'jpg'}").stat().st_size)
