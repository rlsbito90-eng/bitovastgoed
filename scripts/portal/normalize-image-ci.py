#!/usr/bin/env python3
"""CI-only image normalization candidate. Not a malware scanner or a PDF parser.
Run only in an isolated worker with no production credentials/network.
Input and output are bytes on standard streams; no caller-supplied filenames.
"""
import io
import resource
import sys
import warnings

MAX_BYTES = 20 * 1024 * 1024
MAX_PIXELS = 20_000_000
MAX_EDGE = 8000

def normalize(data, kind):
    from PIL import Image, ImageFile, ImageOps
    if kind not in ("foto", "plattegrond") or not 8 <= len(data) <= MAX_BYTES:
        raise ValueError("input rejected")
    Image.MAX_IMAGE_PIXELS = MAX_PIXELS
    ImageFile.LOAD_TRUNCATED_IMAGES = False
    warnings.filterwarnings("error", category=Image.DecompressionBombWarning)
    formats = ["JPEG", "PNG", "WEBP"]
    def check(image):
        w, h = image.size
        if image.format not in formats or not (1 <= w <= MAX_EDGE and 1 <= h <= MAX_EDGE) or w * h > MAX_PIXELS:
            raise ValueError("image bounds or format rejected")
        if getattr(image, "n_frames", 1) != 1 or getattr(image, "is_animated", False):
            raise ValueError("animated image rejected")
    with Image.open(io.BytesIO(data), formats=formats) as source:
        check(source)
        source.verify()
    with Image.open(io.BytesIO(data), formats=formats) as source:
        check(source)
        source.load()
        # Apply orientation before discarding all source metadata.
        oriented = ImageOps.exif_transpose(source)
        transparent = "A" in oriented.getbands() or "transparency" in oriented.info
        mode = "RGBA" if transparent else "RGB"
        pixels = oriented.convert(mode)
        clean = Image.new(mode, pixels.size)
        clean.paste(pixels)
        out = io.BytesIO()
        if kind == "plattegrond" or transparent:
            clean.save(out, format="PNG", compress_level=6)
        else:
            clean.save(out, format="JPEG", quality=90, subsampling=0)
        result = out.getvalue()
    if not 8 <= len(result) <= MAX_BYTES:
        raise ValueError("output bounds rejected")
    # Verify our emitted bytes too. Source EXIF/XMP/ICC/text is never copied.
    with Image.open(io.BytesIO(result), formats=formats) as prepared:
        if prepared.format not in ("PNG", "JPEG") or getattr(prepared, "n_frames", 1) != 1:
            raise ValueError("output format rejected")
        prepared.load()
        if any(k in prepared.info for k in ("exif", "icc_profile", "xmp", "XML:com.adobe.xmp", "comment")) or getattr(prepared, "text", {}):
            raise ValueError("unexpected output metadata")
    return result

def main():
    # Bound one decoder process. These are resource caps, not OS isolation.
    resource.setrlimit(resource.RLIMIT_CPU, (10, 10))
    resource.setrlimit(resource.RLIMIT_AS, (768 * 1024 * 1024, 768 * 1024 * 1024))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    if len(sys.argv) != 2:
        return 2
    try:
        data = sys.stdin.buffer.read(MAX_BYTES + 1)
        result = normalize(data, sys.argv[1])
        sys.stdout.buffer.write(result)
        return 0
    except Exception:
        # Do not log filenames, image metadata, content or parser internals.
        sys.stderr.write("Image rejected\n")
        return 2

if __name__ == "__main__":
    sys.exit(main())
