# SPDX-License-Identifier: Apache-2.0
"""Build two single-file editions from local inputs only."""

import argparse
from base64 import b64encode
from hashlib import sha256
from html import escape
import json
from pathlib import Path
import re

HERE = Path(__file__).resolve().parent
HOME = "https://tryu-ai.github.io/robot-data-planner/"
REPO = "https://github.com/tryu-ai/robot-data-planner/tree/main/windows"
SITE = HOME + "windows/"
TITLES = [
    "多切几段？从逐帧标志算到可用片段 · Clip Yield",
    "Clip Yield · Plan usable clips from frame flags",
]


def read(name):
    return (HERE / name).read_text(encoding="utf-8")


def js(x):
    return (
        json.dumps(x, ensure_ascii=False, separators=(",", ":"))
        .replace("<", "\\u003c")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )


def build(zh):
    words = []

    def tag(m, aria=False):
        w = list(m.groups())
        text = escape(w[0 if zh else 1])
        i = len(words)
        words.append(w)
        if aria:
            return f'data-aria="{i}" aria-label="{text}"'
        return f'<span data-t="{i}">{text}</span>'

    page = read("src/page.html")
    page = re.sub(r'aria-label="\[\[(.*?)\|(.*?)\]\]"', lambda m: tag(m, True), page)
    page = re.sub(r"\[\[(.*?)\|(.*?)\]\]", tag, page)
    assert "[[" not in page
    worker = "\n;\n".join(
        read(x)
        for x in (
            "../merge/src/header.js",
            "../receipt/vendor/columns.js",
            "../receipt/src/reader.js",
            "src/core.js",
            "src/parquet.js",
            "src/worker.js",
        )
    )
    licenses = "\n\n".join(
        read(p)
        for p in [
            "NOTICE",
            "../receipt/vendor/HYPARQUET-MIT.txt",
            "../receipt/vendor/FZSTD-MIT.txt",
            "../LICENSE",
        ]
    )
    attrs = dict(
        lang="zh-Hans" if zh else "en",
        title=TITLES[0 if zh else 1],
        url=SITE + ("zh/" if zh else ""),
        home=HOME,
        repo=REPO,
        base=SITE,
        notice=REPO.replace("/tree/", "/blob/") + "/NOTICE",
        description="输入逐帧 0/1 标志或失效区间，计算能切出多少互不重叠的片段。保留合格旧片，按可替换的数量生成清单。支持本地 CSV 和 Parquet。"
        if zh
        else "Count non-overlapping clips from frame flags or gaps. Keep passing grid clips, limit recuts and download a plan. Works offline with CSV and Parquet.",
        poster="cover-zh.png" if zh else "cover.png",
        alt="第 0 帧不合格。把起点移动到第 1 帧，取到完整两秒。"
        if zh
        else "A missing hand flag at frame 0. Start at frame 1 to keep two seconds.",
        licenses=licenses.replace("--", "- -"),
        css=read("src/page.css"),
    )
    for key, value in attrs.items():
        assert "@" + key + "@" in page, key
        page = page.replace("@" + key + "@", value)
    assert re.findall(r"@[a-z]+@", page) == ["@sha@", "@app@"]
    sources = {
        "INITIAL_ZH": zh,
        "TITLES": TITLES,
        "WORDS": words,
        "HOME": HOME,
        "WORKER": worker,
        "DATA": json.loads(read("study/steps.json")),
        "ORIGINAL": page,
    }
    program = (
        '"use strict";\n'
        + "\n".join(
            "const " + name + "=" + js(value) + ";" for name, value in sources.items()
        )
        + "\n"
        + read("src/core.js")
        + "\n"
        + read("src/ui.js")
    )
    assert "</script" not in program.lower()
    assert not re.search(
        r"\b(fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource|localStorage|indexedDB|importScripts|serviceWorker|WebTransport)\b",
        program,
    )
    digest = b64encode(sha256(program.encode()).digest()).decode("ascii")
    return page.replace("@sha@", digest).replace("@app@", program)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    opts = parser.parse_args()
    for zh in (False, True):
        p = HERE / ("zh/index.html" if zh else "index.html")
        page = build(zh).encode("utf-8")
        if opts.check:
            if page != p.read_bytes():
                raise SystemExit(f"{p.name} differs")
        else:
            p.parent.mkdir(exist_ok=True)
            p.write_bytes(page)
        print(p.relative_to(HERE), len(page), sha256(page).hexdigest()[:12])
