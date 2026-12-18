"""Compile one self-contained Frame 10 handout from verified CPU archives."""

from base64 import b64encode
from hashlib import sha256
from html import escape
from io import BytesIO
from itertools import groupby
import json
from pathlib import Path
import re
import sys
import zipfile
import zlib

BASE = Path(__file__).resolve().parent


def encode(x):
    return b64encode(x).decode("ascii")


def blob(path):
    return (BASE / path).read_bytes()


def source(path):
    return blob(path).decode("utf-8")


def encode_frames(raw):
    b = bytearray()
    for c, g in groupby(raw):
        n = sum(1 for _ in g)
        while n > 0:
            chunk = min(n, 255)
            b.extend([chunk, c])
            n -= chunk
    return encode(b)


def pack():
    files = [
        "README.md",
        "experiment.py",
        "frames.gray",
        "measured.json",
        "ptbytes.py",
        "where.py",
        "verify.py",
        "LICENSE",
        "NOTICE",
    ]
    sources = {k: blob(k) for k in files}
    envelope = BytesIO()
    sources["SHA256SUMS"] = "".join(
        sha256(v).hexdigest() + "  " + k + "\n" for k, v in sources.items()
    ).encode()
    with zipfile.ZipFile(envelope, "w") as archive:
        for k, v in sources.items():
            inf = zipfile.ZipInfo("frame10/" + k, (2026, 12, 18, 0, 0, 0))
            inf.external_attr = 0o100644 << 16
            archive.writestr(inf, v, zipfile.ZIP_DEFLATED, compresslevel=9)
    return envelope.getvalue()


def archive_data(study, folder):
    acc = bytearray()
    for obj in study["outputs"]:
        head = b""
        assert obj["mode"] in ("view", "copy", "cast") and len(obj["results"]) == 18
        for j, row in enumerate(obj["results"]):
            name = "original" if not j else "repeat" if j == 1 else f"change-{j - 1:02}"
            assert row["name"] == name
            raw = (folder / obj["mode"] / name / "10.pt").read_bytes()
            assert sha256(raw).hexdigest() == row["sha256"] and len(raw) == obj["file"]
            if j:
                block = bytes(a ^ b for a, b in zip(raw, head, strict=True))
            else:
                head = raw
                block = raw
            acc.extend(block)
    assert len(acc) == 9407556
    return encode(zlib.compress(acc, 9))


def word(m):
    a, b = [escape(k.strip(), quote=True) for k in m.groups()]
    return f'<span data-zh="{a}" data-en="{b}">{a}</span>'


def build(folder, path):
    if path.exists():
        raise FileExistsError(path)
    study = json.loads(blob("measured.json"))
    frames = blob("frames.gray")
    assert (
        len(frames) == 230400
        and sha256(frames).hexdigest() == study["frames"]
        and min(frames) > 0
    )
    html = source("card.html").replace("__LOCAL__", source("local.html"))
    html = re.sub(r"\[\[([^|\n]+)\|([^\]\n]+)\]\]", word, html)
    assert "[[" not in html
    parts = {
        "CSS": source("local.css") + source("page.css"),
        "DIRECTORY": source("directory.js"),
        "LOCALJS": source("local.js"),
        "STUDY": json.dumps(study, separators=(",", ":")),
        "FRAMES": encode_frames(frames),
        "PAYLOAD": archive_data(study, folder),
        "SCRIPT": source("recover.js") + source("card.js"),
        "DISK": encode(blob("ptbytes.py")),
        "KIT": encode(pack()),
    }
    for k, v in parts.items():
        token = "__" + k + "__"
        assert html.count(token) == 1 and "</script" not in v.lower(), k
        html = html.replace(token, v)
    assert not re.search(r"__[A-Z]{3,}__", html)
    with path.open("x", encoding="utf8", newline="\n") as f:
        f.write(html)
    print(path.name, len(path.read_bytes()), sha256(path.read_bytes()).hexdigest())


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Use Python with assertions enabled.")
    build(Path(sys.argv[1]), Path(sys.argv[2]))
