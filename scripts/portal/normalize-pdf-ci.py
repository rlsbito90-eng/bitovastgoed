#!/usr/bin/env python3
"""CI-only PDF visual derivative, never an original legal/scale document.
Poppler renders page pixels; Pillow constructs a new image-only PDF. This
removes original PDF object graphs, links, forms, metadata and attachments
from the derivative, not necessarily every visible sensitive detail. Not a
malware scanner, full PDF security audit, or OS sandbox.
"""
import io
import json
import os
import pathlib
import re
import resource
import subprocess
import sys
import tempfile
from PIL import Image

MAX_BYTES = 20 * 1024 * 1024
MAX_PAGES = 10
DPI = 144
MAX_EDGE_PT = 1000
MAX_TOTAL_PIXELS = 30_000_000
ENV = {"PATH": "/usr/bin:/bin", "LANG": "C", "LC_ALL": "C"}

def command(args, cwd, timeout=12):
    # No shell and no input-derived command or filename. A parser warning
    # fails closed rather than treating a repaired document as approved.
    r = subprocess.run(args, cwd=cwd, env=ENV, capture_output=True, timeout=timeout)
    if r.returncode or r.stderr or len(r.stdout) > 100_000:
        raise ValueError("PDF parser rejected")
    return r.stdout.decode("utf-8", errors="replace")

# Inspect parsed PDF names, including objects hidden in object streams.
# This is an intentionally conservative policy for visual copies, not a
# guarantee that a parser is safe against all hostile files.
ACTIVE_NAMES = frozenset({
    "/OpenAction", "/AA", "/JS", "/JavaScript", "/AcroForm", "/XFA",
    "/Launch", "/SubmitForm", "/ImportData", "/GoToR", "/GoToE",
    "/RichMedia", "/Rendition", "/Movie", "/Sound", "/3D",
    "/Sig", "/ByteRange", "/Encrypt", "/UserUnit"
})
DERIVATIVE_NAMES = ACTIVE_NAMES | {
    "/Annots", "/EmbeddedFiles", "/EmbeddedFile", "/Filespec", "/AF",
    "/URI", "/Metadata", "/OCProperties", "/OCG"
}

def inspect_structure(path, root, derivative=False):
    # qpdf JSON v2 represents resolved PDF names and object dictionaries.
    # Do not request decoded stream payloads. Bound the JSON file itself.
    graph = pathlib.Path(root) / "structure.json"
    try:
        with graph.open("wb") as out:
            r = subprocess.run(
                ["/usr/bin/qpdf", "--json=2", "--json-key=qpdf",
                 "--json-stream-data=none", str(path)],
                cwd=root, env=ENV, stdout=out, stderr=subprocess.PIPE,
                timeout=12
            )
        if r.returncode != 0 or r.stderr or not 1 <= graph.stat().st_size <= 8 * 1024 * 1024:
            raise ValueError("PDF structure rejected")
        document = json.loads(graph.read_bytes())
        qpdf = document.get("qpdf")
        if document.get("version") != 2 or not isinstance(qpdf, list) or len(qpdf) != 2 or not isinstance(qpdf[1], dict) or "trailer" not in qpdf[1]:
            raise ValueError("PDF structure unavailable")
        forbidden = DERIVATIVE_NAMES if derivative else ACTIVE_NAMES
        stack = [qpdf[1]]
        count = 0
        while stack:
            value = stack.pop()
            count += 1
            if count > 250_000:
                raise ValueError("PDF object budget exceeded")
            if isinstance(value, dict):
                if any(k in forbidden for k in value):
                    raise ValueError("PDF interactive or restricted structure rejected")
                stack.extend(value.values())
            elif isinstance(value, list):
                stack.extend(value)
            elif isinstance(value, str) and value in forbidden:
                raise ValueError("PDF restricted object rejected")
    finally:
        graph.unlink(missing_ok=True)

def field(info, name):
    m = re.search(r"^" + re.escape(name) + r":\s*([^\n]+)$", info, re.M)
    if not m:
        raise ValueError("PDF information incomplete")
    return m.group(1).strip()

def normalize(data):
    if not 8 <= len(data) <= MAX_BYTES or not data.startswith(b"%PDF-"):
        raise ValueError("PDF input rejected")
    Image.MAX_IMAGE_PIXELS = MAX_TOTAL_PIXELS
    with tempfile.TemporaryDirectory(prefix="bito-pdf-ci-") as root:
        base = pathlib.Path(root)
        source = base / "source.pdf"
        source.write_bytes(data)
        inspect_structure(source, root)
        info = command(["/usr/bin/pdfinfo", str(source)], root)
        pages = int(field(info, "Pages"))
        if not 1 <= pages <= MAX_PAGES or field(info, "Encrypted") != "no":
            raise ValueError("PDF page count or encryption rejected")
        # Conservatively deny explicitly reported interactive inputs. This
        # is not an exhaustive active-content/attachment detector.
        if field(info, "Form") != "none" or field(info, "JavaScript") != "no":
            raise ValueError("Interactive PDF rejected")
        detail = command(["/usr/bin/pdfinfo", "-f", "1", "-l", str(pages), "-box", str(source)], root)
        sizes = re.findall(r"^Page\s+(\d+)\s+size:\s*([0-9.]+) x ([0-9.]+) pts", detail, re.M)
        if len(sizes) != pages or [int(x[0]) for x in sizes] != list(range(1, pages + 1)):
            raise ValueError("Page geometry unavailable")
        total = 0
        for _, w, h in sizes:
            w, h = float(w), float(h)
            if not (1 <= w <= MAX_EDGE_PT and 1 <= h <= MAX_EDGE_PT):
                raise ValueError("Page geometry rejected")
            total += (int(w * 2) + 1) * (int(h * 2) + 1)
        if total > MAX_TOTAL_PIXELS:
            raise ValueError("PDF pixel budget exceeded")
        images = []
        try:
            actual = 0
            for n in range(1, pages + 1):
                prefix = base / "page"
                png = prefix.with_suffix(".png")
                command(["/usr/bin/pdftoppm", "-f", str(n), "-l", str(n), "-r", str(DPI), "-singlefile", "-hide-annotations", "-png", str(source), str(prefix)], root)
                if not 1 <= png.stat().st_size <= MAX_BYTES:
                    raise ValueError("Rendered page size rejected")
                with Image.open(png, formats=["PNG"]) as img:
                    w, h = img.size
                    actual += w * h
                    if not (1 <= w <= MAX_EDGE_PT * 2 + 1 and 1 <= h <= MAX_EDGE_PT * 2 + 1) or actual > MAX_TOTAL_PIXELS:
                        raise ValueError("Rendered pixel budget exceeded")
                    img.load()
                    clean = Image.new("RGB", img.size, "white")
                    clean.paste(img.convert("RGB"))
                    images.append(clean)
                png.unlink()
            result_path = base / "prepared.pdf"
            images[0].save(result_path, "PDF", save_all=True, append_images=images[1:], resolution=DPI, title="Bito Connect - visuele kopie", author="", subject="", creator="Bito Connect", producer="Bito Connect")
            if not 8 <= result_path.stat().st_size <= MAX_BYTES:
                raise ValueError("PDF output bounds rejected")
            inspect_structure(result_path, root, derivative=True)
            after = command(["/usr/bin/pdfinfo", str(result_path)], root)
            if int(field(after, "Pages")) != pages or field(after, "Encrypted") != "no" or field(after, "Form") != "none" or field(after, "JavaScript") != "no":
                raise ValueError("PDF derivative rejected")
            # Verify renderer can open every new page, not just its header.
            command(["/usr/bin/pdftoppm", "-r", "20", "-png", str(result_path), str(base / "check")], root)
            if len(list(base.glob("check-*.png"))) != pages:
                raise ValueError("PDF derivative render incomplete")
            return result_path.read_bytes()
        finally:
            for im in images:
                im.close()

def main():
    resource.setrlimit(resource.RLIMIT_CPU, (25, 25))
    resource.setrlimit(resource.RLIMIT_AS, (768 * 1024 * 1024, 768 * 1024 * 1024))
    resource.setrlimit(resource.RLIMIT_FSIZE, (MAX_BYTES, MAX_BYTES))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    try:
        if len(sys.argv) != 1:
            raise ValueError("Unexpected arguments")
        data = sys.stdin.buffer.read(MAX_BYTES + 1)
        sys.stdout.buffer.write(normalize(data))
        return 0
    except Exception:
        sys.stderr.write("PDF rejected\n")
        return 2

if __name__ == "__main__":
    sys.exit(main())
