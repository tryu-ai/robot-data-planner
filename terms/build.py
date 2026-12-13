"""Build the standalone trial calculator. Reads only the packaged aggregates."""

import argparse
import base64
import csv
import hashlib
import html
import json
from io import StringIO
from pathlib import Path

D = Path(__file__).resolve().parent


def read(name):
    return (D / name).read_text(encoding="utf8")


def page():
    data = {
        "example": read("example.csv"),
        "cuts": read("cuts.csv"),
        "p": json.loads(read("pilots.json")),
    }
    for item in ["decisions", "comparisons", "held", "trials"]:
        lines = csv.DictReader(StringIO(read(item + ".csv")))
        data[item] = [
            {k: (int(v) if v.isdecimal() else v) for k, v in row.items()}
            for row in lines
        ]
    code = (
        read("core.js")
        + "\n"
        + read("cuts.js")
        + "\n;(()=>{\nconst db="
        + json.dumps(data, separators=(",", ":"))
        + ";\n"
        + read("app.js")
        + "\n})();"
    )
    if "</script" in code.lower():
        raise ValueError("Script")
    digest = base64.b64encode(hashlib.sha256(code.encode()).digest()).decode()
    origin = html.escape(read("NOTICE") + "\n" + read("../LICENSE"))
    return (
        read("page.html")
        .replace("::HASH::", digest)
        .replace("::STYLE::", read("../style.css") + "\n" + read("style.css"))
        .replace("::ORIGIN::", origin)
        .replace("::CODE::", code)
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    if p.parse_args().check:
        if page() != read("index.html"):
            p.exit(1, "Regenerate terms/index.html")
        print("Trial ledger matches")
    else:
        (D / "index.html").write_text(page(), encoding="utf8", newline="\n")
