# SPDX-License-Identifier: Apache-2.0
"""Build two self-contained, network-free LeRobot index checkers."""

import argparse
from base64 import b64encode
from hashlib import sha256
from html import escape
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
BASE = "https://tryu-ai.github.io/robot-data-planner/receipt/"
REPO = "https://github.com/tryu-ai/robot-data-planner/tree/main/receipt"


def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


def compact(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace(
        "<", "\\u003c"
    )


def render(zh):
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
            "vendor/columns.js",
            "src/reader.js",
            "src/audit.js",
            "src/footer.js",
            "src/worker.js",
        )
    )
    main = "\n".join(
        [
            '"use strict";',
            "const WORDS=" + compact(words) + ";",
            "const INITIAL_ZH=" + compact(zh) + ";",
            "const READER=" + compact(worker) + ";",
            read("src/audit.js"),
            read("src/footer.js"),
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
            "vendor/HYPARQUET-MIT.txt",
            "vendor/FZSTD-MIT.txt",
            "../LICENSE",
        )
    )
    values = dict(
        lang="zh-Hans" if zh else "en",
        sha=b64encode(sha256(main.encode()).digest()).decode("ascii"),
        title="这批轨迹有多少帧？" if zh else "Do the frame counts add up?",
        description="在本机核对 LeRobot v3.0 的表头与轨迹索引。查重复编号、重叠位置和空缺，比较四种计数结果。可下载离线使用。"
        if zh
        else "Reconcile LeRobot v3.0 episode counts locally. Find repeated IDs, overlaps and gaps. Compare four ways of counting frames without uploading data.",
        alt="四条轨迹，六行索引。按行加得 630 帧，同号取首得 400 帧，取末得 430 帧。"
        if zh
        else "Four IDs and six rows. Sum all lengths for 630 frames, keep the first row per ID for 400 or the last for 430.",
        url=BASE + ("zh/" if zh else ""),
        base=BASE,
        repo=REPO,
        poster="cover-zh.png" if zh else "cover.png",
        css=read("src/page.css"),
        notice=escape(notice),
        script=main,
    )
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
