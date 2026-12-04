#!/usr/bin/env python3
"""Exercise the actual PDF renderer with synthetic inputs only."""
import io
import os
import pathlib
import subprocess
import sys
import tempfile
from PIL import Image, ImageChops, ImageDraw, ImageStat

assert os.environ.get("GITHUB_ACTIONS") == "true"
assert os.environ.get("GITHUB_HEAD_REF") == "feat/investeerdersportal-fundering"
script = pathlib.Path(__file__).with_name("normalize-pdf-ci.py")
env = {"PATH":"/usr/bin:/bin", "LANG":"C", "LC_ALL":"C"}
def run(data):
    return subprocess.run([sys.executable, "-I", str(script)], input=data, capture_output=True, timeout=60, env=env)
def pdf(pages, resolution=144):
    out = io.BytesIO()
    pages[0].save(out, "PDF", save_all=True, append_images=pages[1:], resolution=resolution, title="SYNTHETIC PRIVATE TITLE", author="SYNTHETIC PRIVATE AUTHOR")
    return out.getvalue()
a = Image.new("RGB", (480,320), "white")
b = Image.new("RGB", (320,480), "white")
for image in [a,b]:
    draw = ImageDraw.Draw(image)
    draw.rectangle((30,30,200,200), fill="navy")
    draw.text((40,220), "SYNTHETIC VISUAL PAGE", fill="black")
source = pdf([a,b])
r = run(source)
assert r.returncode == 0, r.stderr.decode()
assert r.stdout.startswith(b"%PDF-") and r.stdout != source
assert b"SYNTHETIC PRIVATE" not in r.stdout
with tempfile.TemporaryDirectory() as d:
    p = pathlib.Path(d)
    for name, data in [("source", source), ("prepared", r.stdout)]:
        path = p / (name + ".pdf")
        path.write_bytes(data)
        subprocess.run(["/usr/bin/pdftoppm","-r","144","-png",str(path),str(p/name)], check=True, env=env, capture_output=True)
    for i in [1,2]:
        with Image.open(p / ("source-%d.png" % i)) as before, Image.open(p / ("prepared-%d.png" % i)) as after:
            assert before.size == after.size
            # Lossy JPEG derivative, not a byte-identical/scaled original.
            diff = ImageStat.Stat(ImageChops.difference(before.convert("RGB"), after.convert("RGB")))
            assert max(diff.mean) < 3, "Unexpected visual deviation"
    extracted = subprocess.check_output(["/usr/bin/pdftotext",str(p/"prepared.pdf"),"-"], env=env)
    assert not extracted.strip(), "Derivative unexpectedly contains a text layer"
for data in [b"not a PDF",b"%PDF-1.7\ntruncated",source[:100],pdf([a]*11),pdf([a],resolution=10)]:
    r = run(data)
    assert r.returncode != 0 and not r.stdout, "Unsupported input accepted"
print("PASS: actual multi-page PDF rendering, geometry, visual comparison, metadata removal, no text layer, malformed and oversized document denial")
