# SPDX-License-Identifier: Apache-2.0
"""Check exactly five content-addressed study files. No network unless --hub is explicit."""

import argparse, hashlib, json, subprocess, tempfile, os, time
from pathlib import Path
from urllib.parse import urlsplit
from email.parser import BytesHeaderParser

HERE = Path(__file__).resolve().parent
DIGEST = "aec4e3730258c3972436faa088af11693333ddffe1f1fed9f36061b24d8d43a4"
LIMIT = 125 * 1024**2
LOCAL = [
    "episodes.parquet",
    "cam1-first.mp4",
    "cam1-last.mp4",
    "cam2-first.mp4",
    "cam2-last.mp4",
]


def guard(t, problem):
    if not t:
        raise ValueError(problem)


def sha(p):
    with p.open("rb") as b:
        h = hashlib.sha256()
        for a in iter(lambda: b.read(1024 * 1024), b""):
            h.update(a)
    return h.hexdigest()


def inventory():
    p = HERE / "sources.json"
    guard(sha(p) == DIGEST, "Inventory checksum mismatch")
    v = json.loads(p.read_bytes())
    guard(
        len(v["files"]) == len(LOCAL) and sum(t["size"] for t in v["files"]) <= LIMIT,
        "size",
    )
    return v


def get(dest, info):
    p = info["source"]
    n = info["size"]
    u = (
        "https://huggingface.co/datasets/lerobot/libero/resolve/a1aaacb7f6cd6ee5fb43120f673cebb0cfea7dd4/"
        + p
    )
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        t = Path(tmp)
        headers = t / "headers"
        part = t / "bytes"
        for _ in range(5):
            parsed = urlsplit(u)
            host = parsed.hostname or ""
            guard(
                parsed.scheme == "https"
                and not parsed.port
                and not parsed.username
                and not parsed.password
                and (host == "huggingface.co" or host.endswith(".hf.co"))
                and not any(ord(c) < 33 or c in '"\\' for c in u),
                "Unexpected redirect",
            )
            a = [
                "curl",
                "-q",
                "--silent",
                "--fail",
                "--proto",
                "=https",
                "--max-time",
                "100",
                "--connect-timeout",
                "10",
                "--max-filesize",
                str(n),
                "--write-out",
                "%{http_code}",
                "--output",
                str(part),
                "--dump-header",
                str(headers),
                "-A",
                "RobotDataPlanner-public-study/1",
                "--header",
                "Accept-Encoding: identity",
                "--config",
                "-",
            ]
            q = subprocess.run(
                a,
                input=('url = "' + u + '"\n').encode(),
                capture_output=True,
                timeout=105,
            )
            status = int(q.stdout or "0")
            guard(
                not q.returncode,
                f"Network error {status}. Stop and check the public URL later.",
            )
            if status in (301, 302, 303, 307, 308):
                v = (
                    headers.read_bytes()
                    .strip()
                    .split(b"\r\n\r\n")[-1]
                    .split(b"\r\n", 1)[1]
                )
                d = BytesHeaderParser().parsebytes(v)
                guard(len(d.get_all("Location", [])) == 1, "missing location")
                u = str(d["Location"])
                if u.startswith("/") and not u.startswith("//"):
                    u = "https://" + host + u
                continue
            guard(
                status == 200
                and part.stat().st_size == n
                and sha(part) == info["sha256"],
                "File does not match pinned source",
            )
            os.link(part, dest)
            return
        raise ValueError("Too many redirects")


def files(root, hub=False):
    info = inventory()
    out = []
    if hub:
        root.mkdir(mode=0o700, exist_ok=True)
    for j, r in enumerate(info["files"]):
        f = root / LOCAL[j]
        if not f.exists() and hub:
            time.sleep(1.2)
            get(f, r)
        guard(
            not f.is_symlink()
            and f.is_file()
            and f.stat().st_size == r["size"]
            and sha(f) == r["sha256"],
            "Missing or changed study file " + LOCAL[j],
        )
        out.append(f)
        if hub:
            print("verified", r["source"], r["size"], flush=True)
    return out


def samples(root):
    import pyarrow.parquet as pq

    source = files(root)
    keys = ["videos/observation.images.image/", "videos/observation.images.image2/"]
    columns = ["episode_index", "length"] + [
        s + k
        for s in keys
        for k in ("chunk_index", "file_index", "from_timestamp", "to_timestamp")
    ]
    reader = pq.ParquetFile(
        source[0],
        pre_buffer=False,
        arrow_extensions_enabled=False,
        page_checksum_verification=True,
        thrift_string_size_limit=12000000,
        thrift_container_size_limit=200000,
        schema_depth_limit=36,
    )
    rows = reader.read(columns=columns, use_threads=False).to_pylist()
    guard(
        len(rows) == 1693 and [r["episode_index"] for r in rows] == list(range(1693)),
        "episode ids",
    )
    out = []
    for i, k in enumerate(keys):
        for f, idx in enumerate([0, 36]):
            shots = []
            for row in rows:
                if row[k + "file_index"] != idx:
                    continue
                guard(row[k + "chunk_index"] == 0, "wrong chunk")
                a = row[k + "from_timestamp"]
                end = row[k + "to_timestamp"]
                n = row["length"]
                guard(0 <= a < end <= 86400 and n > 0, "metadata")
                shots.append((row["episode_index"], round(a * 10), n, a, end - a))
            out.append((source[1 + i * 2 + f], f"cam{i + 1}-{idx:03d}", shots))
    guard(0 < sum(len(a[2]) for a in out) <= 256, "too many clips")
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument(
        "--hub",
        action="store_true",
        help="Allow HTTPS downloads from the public study dataset.",
    )
    ap.add_argument("directory", type=Path)
    opt = ap.parse_args()
    files(opt.directory, opt.hub)
    print([(label, len(cuts)) for _, label, cuts in samples(opt.directory)])
