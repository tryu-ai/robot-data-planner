# SPDX-License-Identifier: Apache-2.0
"""Build a two-language offline lesson. Python standard library only."""

from base64 import b64encode, b64decode
from hashlib import sha256
from html import escape
from io import BytesIO
from pathlib import Path
import argparse
import json
import re
from zipfile import ZIP_STORED, ZipFile, ZipInfo

HERE = Path(__file__).resolve().parent
PARENT = HERE.parent
URL = "https://tryu-ai.github.io/robot-data-planner/receipt/locate/"
CODE = "https://github.com/tryu-ai/robot-data-planner/tree/main/receipt/locate"
MANIFEST = "meta/episodes/chunk-000/file-000.parquet"
DATA = {f"data/chunk-000/file-{i:03}.parquet" for i in (0, 1)}


def data(path):
    return json.loads(path.read_text(encoding="utf-8"))


def inputs():
    a = data(PARENT / "tests/exercise.json")
    b = data(HERE / "src/corrected.json")
    if set(a) != DATA | {MANIFEST, "meta/info.json"} or set(b) != {MANIFEST}:
        raise ValueError("Fixture paths")
    if a[MANIFEST] == b[MANIFEST]:
        raise ValueError("Need two distinct indexes")
    pair = {
        f"{key}/{name}": b64decode(value, validate=True)
        for key, files in [("A", a), ("B", a | b)]
        for name, value in files.items()
    }
    for path, blob in pair.items():
        if path.endswith(".parquet") and not (blob[:4] == blob[-4:] == b"PAR1"):
            raise ValueError("Fixture format")
    pair["README.txt"] = (HERE / "src/pair.txt").read_bytes()
    pair["LICENSE"] = (PARENT.parents[1] / "LICENSE").read_bytes()
    return pair


def as_zip(files):
    buf = BytesIO()
    with ZipFile(buf, "w") as z:
        for path, value in sorted(files.items()):
            info = ZipInfo(path, date_time=(2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.compress_type = ZIP_STORED
            info.external_attr = 0o100644 << 16
            z.writestr(info, value)
    return buf.getvalue()


def check_source():
    x = data(PARENT / "study/map.json")
    y = data(PARENT / "study/versions.json")
    if not (
        x["sha"].startswith("8695891")
        and y["before"].startswith("1595a93")
        and y["after"].startswith("a1aaacb")
    ):
        raise ValueError("Pinned revisions changed")
    loc = x["locations"]
    where = [r[2] for r in loc]
    named = [r[1] for r in loc]
    if y["previous"] != named or y["fixed"] != where or loc[807] != [143, 37, 211, 626]:
        raise ValueError("Pointers changed")
    pool = set(named)
    if not (
        len(loc) == 1693
        and len(pool) == 69
        and len(set(where)) == 377
        and sum(i == j for i, j in zip(named, where, strict=True)) == 3
        and sum(i in pool for i in where) == 175
        and [i for i, f in enumerate(where) if f == 37] == list(range(90, 93))
        and [i for i, f in enumerate(where) if f == 211] == list(range(801, 808))
    ):
        raise ValueError("Recheck counts")


def render(zh, pair):
    template = (HERE / "src/page.html").read_text(encoding="utf-8")
    papers = (HERE / "src/papers.html").read_text(encoding="utf-8")
    tables = (HERE / "src/tables.html").read_text(encoding="utf-8")
    a, r, f = re.split(r"<!--(?:rows|foot)-->", tables)
    papers = (
        papers.replace("@assignments@", a)
        .replace("@rows@", r)
        .replace("@paperfoot@", f)
    )
    template = template.replace("@papers@", papers)

    def translate(m):
        return escape(m.group(1 if zh else 2))

    page = re.sub(r"\[\[([^|\[\]]+)\|([^\[\]]+)\]\]", translate, template)
    js = (HERE / "src/lesson.js").read_text(encoding="utf-8").strip()
    script = b64encode(sha256(js.encode()).digest()).decode()
    attrs = {
        "@lang@": "zh-Hans" if zh else "en",
        "@style@": (HERE / "src/page.css").read_text(encoding="utf-8").strip(),
        "@sha@": script,
        "@code@": js,
        "@url@": URL + "lab/",
        "@repo@": CODE,
        "@parent@": "../../zh/index.html" if zh else "../index.html",
        "@self@": URL + "lab/" + ("zh/" if zh else ""),
        "@qr@": data(HERE / "src/qr.json")[URL + "lab/" + ("zh/" if zh else "")],
        "@alt@": "../index.html" if zh else "zh/index.html",
        "@paired@": b64encode(pair).decode(),
        "@hash@": sha256(pair).hexdigest(),
        "@weight@": str((len(pair) + 500) // 1000),
    }
    for k, v in attrs.items():
        page = page.replace(k, v)
    if (
        re.search(r"@[a-z]+@", page)
        or "[[" in page.split("<body>")[1].split("<script>")[0]
    ):
        raise ValueError("Missing token")
    return page.encode()


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    check_source()
    pair = as_zip(inputs())
    for zh in (True, False):
        dst = HERE / ("zh/index.html" if zh else "index.html")
        raw = render(zh, pair)
        if args.check:
            if raw != dst.read_bytes():
                raise SystemExit(f"Outdated {dst.name}")
        else:
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.write_bytes(raw)
    print("Both pages OK. A/B sample SHA-256", sha256(pair).hexdigest())


if __name__ == "__main__":
    main()
