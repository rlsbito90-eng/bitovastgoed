#!/usr/bin/env python3
"""CI-only isolation rehearsal. No hosted deployment, credentials or CRM data.
Build from a deliberately tiny synthetic context; image tag/package resolution
is NOT a production supply-chain lock. Test real decoder execution offline.
"""
import io
import json
import os
import pathlib
import shutil
import subprocess
import tempfile
import uuid
from PIL import Image

assert os.environ.get("GITHUB_ACTIONS") == "true"
assert os.environ.get("GITHUB_HEAD_REF") == "feat/investeerdersportal-fundering"
ROOT = pathlib.Path(__file__).resolve().parent
LIMIT = 20 * 1024 * 1024
DOCKER = shutil.which("docker")
assert DOCKER
# No repository or home bind mount, no Docker socket, no env-file.
ENV = {"PATH": "/usr/bin:/bin", "HOME": os.environ["HOME"], "LANG": "C"}
with tempfile.TemporaryDirectory(prefix="bito-media-isolation-") as directory:
    context = pathlib.Path(directory)
    for name in ("normalize-image-ci.py", "normalize-pdf-ci.py"):
        shutil.copyfile(ROOT / name, context / name)
    (context / "Dockerfile").write_text("""FROM ubuntu:24.04
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends python3 python3-pil poppler-utils qpdf fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
COPY normalize-image-ci.py normalize-pdf-ci.py /opt/bito/
USER 65532:65532
WORKDIR /tmp
ENTRYPOINT ["/usr/bin/python3","-I"]
""")
    iid = context / "image-id"
    subprocess.run([DOCKER, "build", "--iidfile", str(iid), str(context)], check=True, timeout=360, env=ENV)
    image = iid.read_text().strip()
    assert image.startswith("sha256:") and len(image) == 71
    def run(args, data=b"", expect_success=True):
        assert len(data) <= LIMIT
        name = "bito-media-ci-" + uuid.uuid4().hex
        opts = ["--name", name, "--pull=never", "--network=none",
                "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges:true",
                "--user=65532:65532", "--pids-limit=32", "--memory=1g",
                "--memory-swap=1g", "--cpus=1", "--log-driver=none",
                "--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=128m,mode=1777",
                "--env=HOME=/tmp", "--env=LANG=C.UTF-8", "-i"]
        try:
            subprocess.run([DOCKER, "create", *opts, image, *args], check=True,
                           timeout=15, env=ENV, capture_output=True)
            record = json.loads(subprocess.check_output([DOCKER, "inspect", name], env=ENV, timeout=10))[0]
            host, config = record["HostConfig"], record["Config"]
            assert host["NetworkMode"] == "none" and host["ReadonlyRootfs"]
            assert host["Privileged"] is False and "ALL" in host["CapDrop"]
            assert any(x.startswith("no-new-privileges") for x in host["SecurityOpt"])
            assert host["Memory"] == 1073741824 and host["PidsLimit"] == 32
            assert host["MemorySwap"] == host["Memory"] and host["NanoCpus"] == 1000000000
            assert host["LogConfig"]["Type"] == "none"
            assert not host["Binds"] and not any(m["Type"] in ("bind", "volume") for m in record["Mounts"])
            assert config["User"] == "65532:65532"
            assert set(x.split("=", 1)[0] for x in config["Env"]) <= {"PATH", "HOME", "LANG"}
            # Synthetic data only; the eventual production transport must
            # bound streamed output and cancel the whole worker on deadline.
            result = subprocess.run([DOCKER, "start", "-ai", name], input=data,
                                    capture_output=True, timeout=75, env=ENV)
            assert len(result.stdout) <= LIMIT
            if expect_success:
                assert result.returncode == 0, "Isolated worker rejected fixture"
            else:
                assert result.returncode != 0 and not result.stdout
            return result.stdout
        finally:
            subprocess.run([DOCKER, "rm", "-f", name], capture_output=True, timeout=15, env=ENV)
    probe = """import os, pathlib, socket
assert os.getuid()==65532 and os.getgid()==65532
status=pathlib.Path('/proc/self/status').read_text()
assert 'CapEff:\\t0000000000000000' in status and 'NoNewPrivs:\\t1' in status
assert set(os.listdir('/sys/class/net')) <= {'lo'}
assert not pathlib.Path('/var/run/docker.sock').exists()
try:
 pathlib.Path('/opt/bito/forbidden').write_text('test')
except OSError:
 pass
else:
 raise AssertionError('root filesystem writable')
pathlib.Path('/tmp/ok').write_text('synthetic')
print('isolation-ok')
"""
    assert run(["-c", probe]).strip() == b"isolation-ok"
    fixture = Image.new("RGB", (120, 80), "navy")
    png, pdf = io.BytesIO(), io.BytesIO()
    fixture.save(png, "PNG")
    fixture.save(pdf, "PDF", resolution=144, title="SYNTHETIC PRIVATE TITLE")
    prepared_image = run(["/opt/bito/normalize-image-ci.py", "foto"], png.getvalue())
    assert prepared_image.startswith(bytes.fromhex("ffd8ff"))
    with Image.open(io.BytesIO(prepared_image)) as decoded:
        assert decoded.size == fixture.size
        decoded.load()
    prepared_pdf = run(["/opt/bito/normalize-pdf-ci.py"], pdf.getvalue())
    assert prepared_pdf.startswith(b"%PDF-") and b"SYNTHETIC PRIVATE TITLE" not in prepared_pdf
    run(["/opt/bito/normalize-pdf-ci.py"], b"%PDF-1.7\\ntruncated", expect_success=False)
    run(["/opt/bito/normalize-image-ci.py", "foto"], b"invalid image", expect_success=False)
    print("PASS: actual image/PDF decoder in non-root offline read-only disposable containers; production hosting and image pinning unapproved")
    png_file, pdf_file = context / "fixture.png", context / "fixture.pdf"
    png_file.write_bytes(png.getvalue())
    pdf_file.write_bytes(pdf.getvalue())
    # Host Node executable is from setup-node; no host environment is passed
    # to the isolated container. Only generated fixture bytes cross the boundary.
    node = shutil.which("node")
    assert node
    subprocess.run([node, str(ROOT.parent.parent / "portal-server" / "test-ci-docker-media-runner.mjs"),
                    image, str(png_file), str(pdf_file)], check=True, timeout=360,
                   env={**ENV, "GITHUB_ACTIONS": "true", "GITHUB_HEAD_REF": "feat/investeerdersportal-fundering"})

