"""Restyle Female_Adult_03's web textures for Kaff's signer Hana:
restyle_signer.py <avatar web dir>

Run after tools/shrink_textures.py and before tools/build_signer.py. It edits
the 1024 px copies in place: a white top instead of purple, no arm tattoo,
slightly fairer skin, soft pink blush and lips, rose eyeshadow, and dark
brown hair instead of black. The same skin change goes on the head and the
body so the neck has no seam.
"""
import pathlib
import sys

import numpy as np
from PIL import Image, ImageFilter

web = pathlib.Path(sys.argv[1])


def load(name):
    im = Image.open(web / name)
    return im, np.asarray(im.convert("RGB"), dtype=np.float32) / 255


def hsv(rgb):
    mx, mn = rgb.max(-1), rgb.min(-1)
    sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    d = np.maximum(mx - mn, 1e-6)
    hue = np.where(mx == r, (g - b) / d % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return hue, sat, mx


def soft(mask, radius=2):
    """Feather a mask so edits blend in."""
    im = Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(radius))
    return np.asarray(im, dtype=np.float32)[..., None] / 255


def fairer(rgb):
    """Skin a little lighter and less saturated, keeping its shading."""
    hue, sat, val = hsv(rgb)
    skin = (hue > 5) & (hue < 40) & (sat > 0.18) & (sat < 0.65) & (val > 0.3)
    grey = rgb.mean(-1, keepdims=True)
    lighter = np.clip((rgb + (grey - rgb) * 0.15) * 1.08 + 0.02, 0, 1)
    m = soft(skin.astype(np.float32))
    return rgb * (1 - m) + lighter * m, skin


def browner(rgb, region=None):
    """Black hair to dark brown: dark, unsaturated pixels get a warm lift."""
    hue, sat, val = hsv(rgb)
    hair = (val < 0.32) & (sat < 0.6)
    if region is not None:
        hair &= region
    lum = rgb.mean(-1, keepdims=True)
    brown = np.clip(lum * np.array([1.55, 1.12, 0.82]) + np.array([0.035, 0.02, 0.008]), 0, 1)
    m = soft(hair.astype(np.float32), 1.5)
    return rgb * (1 - m) + brown * m


def save(im, rgb, name):
    out = Image.fromarray((np.clip(rgb, 0, 1) * 255).round().astype(np.uint8))
    if im.mode == "RGBA":
        out.putalpha(im.getchannel("A"))
        out.save(web / name, optimize=True)
    else:
        out.save(web / name, quality=88, optimize=True)


# ---------------------------------------------------------------- body
im, rgb = load("body_color.jpg")
h, w = rgb.shape[:2]
hue, sat, val = hsv(rgb)
# The purple top and shoes become a soft white, keeping their folds.
purple = (hue > 255) & (hue < 320) & (sat > 0.2)
shade = np.clip(val / np.percentile(val[purple], 90), 0, 1.1)[..., None]
white = np.array([0.96, 0.94, 0.91]) * (0.55 + 0.45 * shade)
m = soft(purple.astype(np.float32))
rgb = rgb * (1 - m) + white * m
# The dragon tattoo on the right upper arm: cover it with the arm's own skin
# from just beside it.
y0, y1, x0, x1 = int(0.33 * h), int(0.46 * h), int(0.23 * w), int(0.335 * w)
patch = rgb[y0:y1, x0 + int(0.09 * w):x1 + int(0.09 * w)].copy()
edge = np.zeros((y1 - y0, x1 - x0), np.float32)
edge[6:-6, 6:-6] = 1
edge = soft(edge, 4)
rgb[y0:y1, x0:x1] = rgb[y0:y1, x0:x1] * (1 - edge) + patch * edge
rgb, _ = fairer(rgb)
save(im, rgb, "body_color.jpg")

# ---------------------------------------------------------------- head
im, rgb = load("head_color.jpg")
h, w = rgb.shape[:2]
hue, sat, val = hsv(rgb)
yy, xx = np.mgrid[0:h, 0:w] / np.array([h, w])[:, None, None]
face = (yy > 0.2) & (yy < 0.48) & (xx > 0.3) & (xx < 0.7)
# Purple eyeshadow becomes a soft rose.
lids = face & (hue > 250) & (hue < 330) & (sat > 0.08)
rose = rgb.mean(-1, keepdims=True) * np.array([1.12, 0.9, 0.9])
m = soft(lids.astype(np.float32), 2)
rgb = rgb * (1 - m) + np.clip(rose, 0, 1) * m
rgb, skin = fairer(rgb)
# Blush high on both cheeks, and a little more colour in the lips.
pink = np.array([0.93, 0.52, 0.56])
for cx in (0.415, 0.595):
    d = ((xx - cx) / 0.05) ** 2 + ((yy - 0.355) / 0.035) ** 2
    a = (0.34 * np.exp(-d))[..., None]
    rgb = rgb * (1 - a) + (rgb * pink * 1.12) * a
lips = soft((((xx - 0.5) / 0.055) ** 2 + ((yy - 0.402) / 0.016) ** 2 < 1).astype(np.float32), 3) * 0.35
rgb = rgb * (1 - lips) + np.clip(rgb * np.array([1.15, 0.8, 0.84]), 0, 1) * lips
# Everything dark is hair or brows, except the eyeballs in the bottom corner.
eyes = (yy > 0.6) & (xx < 0.3)
rgb = browner(rgb, ~eyes & ~skin)
save(im, rgb, "head_color.jpg")

# ---------------------------------------------------------------- hair cards
im, rgb = load("opacity_color.png")
rgb = browner(rgb)
save(im, rgb, "opacity_color.png")
print("restyled", web)
