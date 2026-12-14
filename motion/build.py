# SPDX-License-Identifier: Apache-2.0
"""Build two self-contained, network-free LeRobot zero-run checkers."""

import argparse
from base64 import b64encode
from hashlib import sha256
from html import escape
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
BASE = "https://tryu-ai.github.io/robot-data-planner/motion/"
REPO = "https://github.com/tryu-ai/robot-data-planner/tree/main/motion"


def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


def compact(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace(
        "<", "\\u003c"
    )


def render(zh, embedded=None):
    words = []

    def label(m, aria=False):
        w = list(m.groups())
        text = escape(w[0 if zh else 1])
        pos = len(words)
        words.append(w)
        if aria:
            return f'data-aria="{pos}" aria-label="{text}"'
        return f'<span data-t="{pos}">{text}</span>'

    page = read("src/page.html")
    page = re.sub(r'aria-label="\[\[(.*?)\|(.*?)\]\]"', lambda m: label(m, True), page)
    page = re.sub(r"\[\[(.*?)\|(.*?)\]\]", label, page)
    assert "[[" not in page
    worker = "\n;\n".join(
        read(f)
        for f in (
            "../merge/src/header.js",
            "../receipt/vendor/columns.js",
            "../receipt/src/reader.js",
            "src/zero.js",
            "src/frame.js",
            "src/worker.js",
        )
    )
    main = "\n".join(
        [
            '"use strict";',
            "const WORDS=" + compact(words) + ";",
            "const INITIAL_ZH=" + compact(zh) + ";",
            "const READER=" + compact(worker) + ";",
            "const PUBLIC_CASE=" + compact(json.loads(read("study/rows.json"))) + ";",
            "const SEPARATE="
            + compact(json.loads(read("study/comparison.json")))
            + ";",
            "const EMBEDDED=" + compact(embedded) + ";",
            read("src/zero.js"),
            read("src/ui.js"),
        ]
    )
    assert "</script" not in main.lower()
    assert not re.search(
        r"\b(fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource|localStorage|indexedDB|importScripts|serviceWorker|WebTransport)\b",
        main,
    )
    notice = "\n\n".join(
        read(p)
        for p in (
            "NOTICE",
            "../receipt/NOTICE",
            "../receipt/vendor/HYPARQUET-MIT.txt",
            "../receipt/vendor/FZSTD-MIT.txt",
            "../LICENSE",
        )
    )
    values = dict(
        lang="zh-Hans" if zh else "en",
        sha=b64encode(sha256(main.encode()).digest()).decode("ascii"),
        title="只查整条全零，会漏掉多少？"
        if zh
        else "What does an all-zero check miss?",
        description="逐帧复算 1,200 条机器人轨迹，定位左臂的连续零值。用自己的 LeRobot v3.0 数据离线复核。"
        if zh
        else "Replay 1,200 robot episodes. Find partial zero runs a whole-episode check misses. Inspect your own LeRobot v3.0 frame tables offline.",
        alt="左臂第六个关节的 39 条长区间中，21 条整条为零，18 条部分为零。"
        if zh
        else "For left joint 6, 21 entire episodes and 18 partial runs meet a 300-sample threshold.",
        url=BASE + ("zh/" if zh else ""),
        base=BASE,
        repo=REPO,
        poster="cover-zh.png" if zh else "cover.png",
        css=read("src/page.css"),
        notice=escape(notice),
        script=main,
    )
    if embedded is not None:
        page = page.replace(
            "<head>", '<head><meta name="robots" content="noindex,nofollow">'
        )
        for k in ("title", "description", "alt"):
            values[k] = "本地连续零值复核" if zh else "Local zero run review"
    assert set(re.findall(r"@([a-z]+)@", page)) == set(values)
    return re.sub(r"@([a-z]+)@", lambda m: values[m[1]], page)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    verify = p.parse_args().check
    for zh in [False, True]:
        dst = ROOT / ("zh" if zh else "") / "index.html"
        data = render(zh).encode("utf-8")
        if verify:
            if not dst.is_file() or dst.read_bytes() != data:
                raise SystemExit("Out of date: " + str(dst.name))
        else:
            dst.parent.mkdir(exist_ok=True)
            dst.write_bytes(data)
    print("Verified two standalone pages." if verify else "Built two standalone pages.")


if __name__ == "__main__":
    main()
