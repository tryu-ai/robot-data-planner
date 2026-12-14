# SPDX-License-Identifier: Apache-2.0
"""Build four standalone pages, without network access or a package manager."""

import argparse
from base64 import b64encode
from hashlib import sha256
from html import escape
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
BASE = "https://tryu-ai.github.io/robot-data-planner/merge/"
REPO = "https://github.com/tryu-ai/robot-data-planner/tree/main/merge"


def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


def compact(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace(
        "<", "\\u003c"
    )


def render(zh, online):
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
    summary = json.loads(read("study/summary.json"))
    revision = summary["version"]
    data = summary["groups"]["latest"]["main"]
    assert data["shape"] == data["labels"] and data["labelsMatch"] == data["match"]
    sha = {s[0]: s[1:3] for s in json.loads(read("study/sources.json"))}
    sample = [sha[t] for t in ("M007", "M009", "M015")] if online else []
    constants = dict(
        WORDS=words,
        INITIAL_ZH=zh,
        HAS_NETWORK=online,
        FIXED_PUBLIC=sample,
        STUDY=data,
        FROZEN_HEADERS=json.loads(read("study/find/catalog.json")),
    )
    prefix = '"use strict";\n' + "\n".join(
        "const " + k + "=" + compact(v) + ";" for k, v in constants.items()
    )
    app = read("src/app.js")
    if online:
        app = app.replace("REQUEST_PUBLIC", "fetch")
    else:
        start = app.index("async function fromHub()")
        end = app.index("// End online loader.", start)
        app = app[:start] + "function fromHub(){}\n" + app[end:]
    main = "\n".join(
        [
            prefix,
            read("src/header.js"),
            read("src/finder.js"),
            read("src/panel.js"),
            read("src/sample.js"),
            read("src/hub.js") if online else "",
            app,
        ]
    )
    assert "</script" not in main.lower() and "REQUEST_PUBLIC" not in main
    assert online or not re.search(
        r"\b(fetch|XMLHttpRequest|sendBeacon|PublicInfo)\b", main
    )
    sha = b64encode(sha256(main.encode()).digest()).decode("ascii")
    title = (
        "这些 LeRobot 数据能合并吗？" if zh else "Can these LeRobot datasets merge?"
    ) + " · Robot Data Planner"
    desc = (
        "只读 meta/info.json，比较采样频率、机器人和特征。先看动作顺序、相机字段和编码差异，再决定是否下载视频。支持离线。"
        if zh
        else "Compare LeRobot v3.0 metadata before downloading videos. Group matching headers and check action order, camera keys and encoder settings. Works offline."
    )
    url = BASE + ("zh/" if zh else "")
    notice = read("NOTICE") + "\n" + read("../LICENSE")
    assert "</script" not in notice.lower()
    values = dict(
        language="zh-Hans" if zh else "en",
        url=url,
        home=BASE,
        local="offline.html",
        file="lerobot-merge-" + ("zh" if zh else "en") + ".html",
        title=title,
        description=desc,
        repo=REPO,
        cover="cover-zh.png" if zh else "cover.png",
        connect="https://huggingface.co/datasets/" if online else "'none'",
        upstream=f"https://github.com/huggingface/lerobot/blob/{revision}/src/lerobot/datasets/aggregate.py#L123-L157",
        css=read("src/screen.css") + "\n" + read("src/find.css"),
        license=notice,
        main=main,
        hash=sha,
    )
    assert set(re.findall(r"@([a-z]+)@", page)) == set(values)
    return re.sub(r"@([a-z]+)@", lambda m: values[m[1]], page)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    for zh in [False, True]:
        for online in [False, True]:
            target = (
                ROOT
                / ("zh" if zh else "")
                / ("index.html" if online else "offline.html")
            )
            source = render(zh, online).encode()
            if args.check:
                if not target.is_file() or target.read_bytes() != source:
                    raise SystemExit(f"Out of date: {target.name}")
            else:
                target.parent.mkdir(exist_ok=True)
                target.write_bytes(source)
    print(
        "Verified four standalone pages."
        if args.check
        else "Built four standalone pages."
    )


if __name__ == "__main__":
    main()
