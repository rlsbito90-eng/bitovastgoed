#!/usr/bin/env python3
"""Synthetic CI decoder regressions. No external files or actual dossier data."""
import io
import os
import pathlib
import struct
import subprocess
import sys
import zlib
from PIL import Image, PngImagePlugin

assert os.environ.get("GITHUB_ACTIONS") == "true"
assert os.environ.get("GITHUB_HEAD_REF") == "feat/investeerdersportal-fundering"
script = pathlib.Path(__file__).with_name("normalize-image-ci.py")
def run(data, kind="foto"):
    return subprocess.run([sys.executable, "-I", str(script), kind], input=data, capture_output=True, timeout=15, env={"PATH":"/usr/bin:/bin", "LANG":"C.UTF-8"})
def fixture(mode, size, fmt, **kwargs):
    out = io.BytesIO()
    Image.new(mode, size, (30, 80, 120, 128) if mode == "RGBA" else (30, 80, 120)).save(out, fmt, **kwargs)
    return out.getvalue()
def inspect(data, fmt, size):
    with Image.open(io.BytesIO(data)) as im:
        im.load()
        assert im.format == fmt and im.size == size
        assert not any(key in im.info for key in ("exif", "icc_profile", "xmp", "comment"))
        assert not getattr(im, "text", {})
metadata = PngImagePlugin.PngInfo()
metadata.add_text("Comment", "SYNTHETIC METADATA CANARY")
png = fixture("RGB", (16, 12), "PNG", pnginfo=metadata)
r = run(png + b"TRAILING SYNTHETIC CANARY")
assert r.returncode == 0
inspect(r.stdout, "JPEG", (16, 12))
assert b"CANARY" not in r.stdout
r = run(png, "plattegrond")
assert r.returncode == 0
inspect(r.stdout, "PNG", (16, 12))
assert b"CANARY" not in r.stdout
r = run(fixture("RGBA", (16, 12), "PNG"))
assert r.returncode == 0
inspect(r.stdout, "PNG", (16, 12))
with Image.open(io.BytesIO(r.stdout)) as im:
    assert im.getpixel((0,0))[3] == 128
exif = Image.Exif()
exif[274] = 6
r = run(fixture("RGB", (16, 12), "JPEG", exif=exif))
assert r.returncode == 0
inspect(r.stdout, "JPEG", (12, 16))
def chunk(name, data):
    return struct.pack(">I", len(data)) + name + data + struct.pack(">I", zlib.crc32(name + data) & 0xffffffff)
oversized = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 8000, 8000, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(b"\0")) + chunk(b"IEND", b"")
animated = io.BytesIO()
Image.new("RGB", (4,4), "red").save(animated, "PNG", save_all=True, append_images=[Image.new("RGB",(4,4),"blue")], duration=100)
for data, kind in [(b"%PDF-1.7\nthis is not an image","foto"),(png[:25],"foto"),(oversized,"foto"),(animated.getvalue(),"foto"),(png,"document"),(fixture("RGB",(4,4),"GIF"),"foto")]:
    r = run(data, kind)
    assert r.returncode != 0 and not r.stdout, "Unexpected acceptance of invalid/unsupported fixture"
print("PASS: actual image decoding, bounds, animation denial, orientation, transparency, metadata stripping and re-encoding; PDF denied")
