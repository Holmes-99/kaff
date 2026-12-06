"""Make a signer model smaller without changing how it looks up close:
  python tools/shrink_glb.py <in.glb> <out.glb>

Pictures with no transparency become JPEG, pictures that need it are reduced
to a 256-colour palette, and textures only used on the shoes (never on screen)
drop to 256 pixels. Geometry, bones and face shapes are copied as they are.
"""
import io
import json
import struct
import sys

from PIL import Image

src, out = sys.argv[1], sys.argv[2]
b = open(src, "rb").read()
n = struct.unpack("<I", b[12:16])[0]
j = json.loads(b[20:20 + n])
start = 20 + n + 8
views = j["bufferViews"]

users = {}
for m in j["materials"]:
    for k, v in list(m.get("pbrMetallicRoughness", {}).items()) + list(m.items()):
        if isinstance(v, dict) and "index" in v:
            users.setdefault(j["textures"][v["index"]]["source"], []).append((m.get("name", ""), k))


def raw(view):
    o = start + view.get("byteOffset", 0)
    return b[o:o + view["byteLength"]]


new_bytes = {}
for i, im in enumerate(j["images"]):
    pic = Image.open(io.BytesIO(raw(views[im["bufferView"]])))
    used = users.get(i, [])
    if used and all(name.startswith("avaturn_shoes") for name, _ in used):
        pic = pic.resize((256, 256), Image.LANCZOS)
    alpha = pic.mode in ("RGBA", "LA") and pic.getchannel("A").getextrema()[0] < 250
    buf = io.BytesIO()
    if alpha:
        pic.convert("RGBA").quantize(256, method=Image.Quantize.FASTOCTREE).save(buf, "PNG", optimize=True)
        mime = "image/png"
    else:
        normal = any(k == "normalTexture" for _, k in used)
        pic.convert("RGB").save(buf, "JPEG", quality=92 if normal else 88, optimize=True)
        mime = "image/jpeg"
    data = buf.getvalue()
    if len(data) < views[im["bufferView"]]["byteLength"]:
        new_bytes[im["bufferView"]] = data
        im["mimeType"] = mime

blob = bytearray()
for vi, view in enumerate(views):
    data = new_bytes.get(vi, raw(view))
    while len(blob) % 4:
        blob.append(0)
    view["byteOffset"] = len(blob)
    view["byteLength"] = len(data)
    view["buffer"] = 0
    blob += data
while len(blob) % 4:
    blob.append(0)
j["buffers"] = [{"byteLength": len(blob)}]

text = json.dumps(j, separators=(",", ":")).encode()
text += b" " * (-len(text) % 4)
total = 12 + 8 + len(text) + 8 + len(blob)
with open(out, "wb") as f:
    f.write(struct.pack("<III", 0x46546C67, 2, total))
    f.write(struct.pack("<II", len(text), 0x4E4F534A) + text)
    f.write(struct.pack("<II", len(blob), 0x004E4942) + blob)
print(f"{len(b):,} -> {total:,} bytes")
