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

# Real parsed annotation and attachment fixture, not a string-prefix test.
# Attachment bytes are inert text; URL is non-routable and never followed.
def structured_pdf(javascript=False, extra_catalog=b'', extra_action=None):
    stream = b"0.1 0.3 0.7 rg 30 30 120 80 re f\n"
    attached = b"SYNTHETIC PRIVATE ATTACHMENT"
    extra = (b" /OpenAction 9 0 R" if javascript else b"") + extra_catalog
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R /Names << /EmbeddedFiles << /Names [(fixture.txt) 7 0 R] >> >>" + extra + b" >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 240 160] /Resources << >> /Contents 4 0 R /Annots [5 0 R] >>",
        b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"endstream",
        b"<< /Type /Annot /Subtype /Link /Rect [20 20 100 60] /A << /S /URI /URI (https://example.invalid/synthetic-link) >> >>",
        b"<< /Type /EmbeddedFile /Length " + str(len(attached)).encode() + b" >>\nstream\n" + attached + b"\nendstream",
        b"<< /Type /Filespec /F (fixture.txt) /EF << /F 6 0 R >> >>",
        b"<< /Title (SYNTHETIC PRIVATE TITLE) >>",
        extra_action or b"<< /S /JavaScript /JS (1+1) >>"
    ]
    if not javascript:
        objects.pop()
    result = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for i, obj in enumerate(objects, 1):
        offsets.append(len(result))
        result.extend(str(i).encode() + b" 0 obj\n" + obj + b"\nendobj\n")
    xref = len(result)
    result.extend(("xref\n0 %d\n0000000000 65535 f \n" % len(offsets)).encode())
    for offset in offsets[1:]:
        result.extend(("%010d 00000 n \n" % offset).encode())
    result.extend(("trailer\n<< /Size %d /Root 1 0 R /Info 8 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(offsets), xref)).encode())
    return bytes(result)
r = run(structured_pdf())
assert r.returncode == 0, r.stderr.decode()
assert b"SYNTHETIC PRIVATE ATTACHMENT" not in r.stdout and b"example.invalid" not in r.stdout
with tempfile.TemporaryDirectory() as d:
    p = pathlib.Path(d)
    source_path, output_path = p / "source.pdf", p / "output.pdf"
    source_path.write_bytes(structured_pdf())
    output_path.write_bytes(r.stdout)
    assert b"1 embedded files" in subprocess.check_output(["/usr/bin/pdfdetach","-list",str(source_path)],env=env)
    assert b"0 embedded files" in subprocess.check_output(["/usr/bin/pdfdetach","-list",str(output_path)],env=env)
    assert b"example.invalid" in subprocess.check_output(["/usr/bin/pdfinfo","-url",str(source_path)],env=env)
    assert b"example.invalid" not in subprocess.check_output(["/usr/bin/pdfinfo","-url",str(output_path)],env=env)
r = run(structured_pdf(javascript=True))
assert r.returncode != 0 and not r.stdout, "Reported JavaScript unexpectedly accepted"
print("PASS: actual embedded attachment and link omitted from derivative; reported JavaScript denied")

# Test the previous false-negative fixture unchanged and exercise an
# additional-action path separately from a document OpenAction.
r = run(structured_pdf(javascript=True, extra_action=b"<< /S /Java#53cript /J#53 (1+1) >>"))
assert r.returncode != 0 and not r.stdout, "Escaped PDF action name unexpectedly accepted"
r = run(structured_pdf(extra_catalog=b" /AA << /WC << /S /JavaScript /JS (1+1) >> >>"))
assert r.returncode != 0 and not r.stdout, "Additional action unexpectedly accepted"
r = run(structured_pdf(extra_catalog=b" /AcroForm << /Fields [] >>"))
assert r.returncode != 0 and not r.stdout, "Interactive form unexpectedly accepted"
with tempfile.TemporaryDirectory() as d:
    p = pathlib.Path(d)
    source_path, encrypted_path = p / "source.pdf", p / "encrypted.pdf"
    source_path.write_bytes(source)
    subprocess.run(["/usr/bin/qpdf","--encrypt","synthetic-user","synthetic-owner","256","--",str(source_path),str(encrypted_path)],check=True,env=env,capture_output=True)
    r = run(encrypted_path.read_bytes())
    assert r.returncode != 0 and not r.stdout, "Encrypted PDF unexpectedly accepted"
print("PASS: structured PDF actions, form and encrypted input rejected before rendering")


