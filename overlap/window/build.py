"""Compose two standalone offline pages. Only the standard library is needed."""

import argparse
from base64 import b64encode, b64decode
from hashlib import sha256
import json
from pathlib import Path
import re

HERE = Path(__file__).resolve().parent
BASE = "https://tryu-ai.github.io/robot-data-planner/overlap/"
SOURCE = "https://github.com/tryu-ai/robot-data-planner/blob/main/overlap/"
EXPECTED = "6f4b3cee4eb0bcc429542bf97fc2eeadc56427fc7b8a6403385c0bdd2b78307a"


def read(name):
    return (HERE / name).read_text(encoding="utf-8")


def pages():
    lang = read("page.template")
    kit = (HERE / "window-check.zip").read_bytes()
    if (
        sha256(kit).hexdigest()
        != "e6149e611214ab05dc2e4b2266c0bfeb9c684db7963f3d2c9635ffd4c80b6d64"
    ):
        raise ValueError(
            "Read and verify the Python kit before updating the pinned digest"
        )
    doc = json.loads(read("packed.json"))
    if sha256(b64decode(doc["packed"], validate=True)).hexdigest() != EXPECTED:
        raise ValueError("Unexpected table. See pack_rows.py")
    js = (
        "const BUNDLE="
        + json.dumps(doc, separators=(",", ":"), sort_keys=True)
        + ";\n"
        + read("lookup.js")
        + "\n"
        + read("panel.js")
    )
    if "</script" in js.lower():
        raise ValueError("script delimiter")
    csp = b64encode(sha256(js.encode()).digest()).decode()
    for zh in (False, True):
        suffix = "zh/" if zh else ""
        md = "README.zh.md" if zh else "README.md"
        localized = re.sub(r"\[\[(.*?)\|(.*?)\]\]", lambda m: m[2 if zh else 1], lang)
        if "[[" in localized or "]]" in localized:
            raise ValueError("untranslated label")
        subs = {
            "LANG": "zh" if zh else "en",
            "CSP": csp,
            "KIT": b64encode(kit).decode("ascii"),
            "BASE": BASE,
            "SELF": BASE + suffix,
            "OTHER": "../" if zh else "zh/",
            "SPLIT": SOURCE + md,
            "REPORT": SOURCE + "window/" + md,
            "STYLE": read("screen.css"),
            "SCRIPT": js,
        }
        page = re.sub(r"@@([A-Z]+)@@", lambda m: subs[m[1]], localized)
        if "@@" in page:
            raise ValueError("placeholder")
        yield HERE.parent / (suffix + "index.html"), page.encode()


def build(check):
    for p, s in pages():
        if check:
            if p.read_bytes() != s:
                raise SystemExit(str(p.name) + " differs. Rebuild first.")
        else:
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(s)
        print(p.relative_to(HERE.parent), len(s), sha256(s).hexdigest())


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--check", action="store_true")
    build(ap.parse_args().check)
