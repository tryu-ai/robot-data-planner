# SPDX-License-Identifier: Apache-2.0
"""Build two self-contained, network-free episode finders."""

import argparse
from base64 import b64encode
from hashlib import sha256
from html import escape
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
BASE = "https://tryu-ai.github.io/robot-data-planner/receipt/locate/"
REPO = "https://github.com/tryu-ai/robot-data-planner/tree/main/receipt/locate"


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
            "../../merge/src/header.js",
            "../vendor/columns.js",
            "../src/reader.js",
            "../src/audit.js",
            "../src/footer.js",
            "src/locations.js",
            "src/read.js",
            "src/worker.js",
        )
    )
    main = "\n".join(
        [
            '"use strict";',
            "const WORDS=" + compact(words) + ";",
            "const INITIAL_ZH=" + compact(zh) + ";",
            "const WORKER=" + compact(worker) + ";",
            "const DATA=" + compact(json.loads(read("study/map.json"))) + ";",
            "const VERSIONS=" + compact(json.loads(read("study/versions.json"))) + ";",
            "const EXERCISE=" + compact(json.loads(read("tests/exercise.json"))) + ";",
            read("src/locations.js"),
            read("src/public.js"),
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
            "../vendor/HYPARQUET-MIT.txt",
            "../vendor/FZSTD-MIT.txt",
            "../../LICENSE",
        )
    )
    values = dict(
        lang="zh-Hans" if zh else "en",
        sha=b64encode(sha256(main.encode()).digest()).decode("ascii"),
        title="这条轨迹在哪个文件？" if zh else "Which file holds this episode?",
        description="输入 LIBERO 轨迹编号，查到实际的 Parquet 文件和行号。也能在本机查自己的 LeRobot v3.0 数据。"
        if zh
        else "Look up an episode in the HuggingFaceVLA LIBERO conversion. Get its Parquet path and row range, or compare your own LeRobot v3.0 files locally.",
        alt="轨迹 3 的 285 行出现在 file-001，索引指向 file-000。"
        if zh
        else "The index lists file-000. The 285 rows for ID 3 are in file-001.",
        pinurl="https://huggingface.co/datasets/HuggingFaceVLA/libero/tree/86958911c0f959db2bbbdb107eb3e17c5f9c798e",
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
