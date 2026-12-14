"""Recreate a single offline HTML file from the bundled aggregates."""

import argparse
import base64
import hashlib
import html
import json
import re
from pathlib import Path

D = Path(__file__).resolve().parent


def read(s):
    return (D / s).read_text(encoding="utf-8")


def portal():
    def both(m):
        cn, en = (html.escape(v, quote=True) for v in m.groups())
        return f'<span data-cn="{cn}" data-en="{en}">{en}</span>'

    rendered = re.sub(r"\[\[(.*?)\|(.*?)\]\]", both, read("start.html"))
    if "[[" in rendered:
        raise ValueError("Translation missing")
    return rendered


def page():
    data = {
        "grid": read("inventory.csv"),
        "small": read("tiny.csv"),
        "sweep": read("sweep.csv"),
        "quotes": read("quotes.csv"),
        "miniQuotes": read("tiny-quotes.csv"),
        "study": json.loads(read("study.json")),
    }
    code = (
        read("flow.js")
        + "\n"
        + read("order.js")
        + "\n"
        + read("offers.js")
        + "\n;(()=>{\nconst db="
        + json.dumps(data, separators=(",", ":"))
        + ";\n"
        + read("app.js")
        + "\n})();"
    )
    if "</script" in code.lower():
        raise ValueError("Invalid source")
    sha = base64.b64encode(hashlib.sha256(code.encode()).digest()).decode()
    return (
        read("page.html")
        .replace("::HASH::", sha)
        .replace(
            "::ORIGIN::",
            html.escape(
                "\n".join(read(x) for x in ("NOTICE", "LICENSE.OpenMDW-1.1", "LICENSE"))
            ),
        )
        .replace("::STYLE::", read("style.css"))
        .replace("::START::", portal())
        .replace("::CODE::", code)
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    if p.parse_args().check:
        if read("index.html") != page():
            p.exit(1, "Regenerate index.html")
        print("Offline page matches")
    else:
        (D / "index.html").write_text(page(), encoding="utf-8", newline="\n")
