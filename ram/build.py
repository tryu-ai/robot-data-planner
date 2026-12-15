# SPDX-License-Identifier: Apache-2.0
"""Build local, offline-capable single-file tools."""

import argparse
from base64 import b64encode
from hashlib import sha256
from html import escape
import json
from pathlib import Path
import re

HERE = Path(__file__).resolve().parent
HOME = "https://tryu-ai.github.io/robot-data-planner/"
SITE = HOME + "ram/"
REPO = "https://github.com/tryu-ai/robot-data-planner/tree/main/ram"


def read(name):
    return (HERE / name).read_text(encoding="utf-8")


def j(value):
    return (
        json.dumps(value, ensure_ascii=False, separators=(",", ":"))
        .replace("<", "\\u003c")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )


def build(zh):
    body = re.sub(
        r"\[\[(.*?)\|(.*?)\]\]",
        lambda m: m.group(1 if zh else 2),
        read("src/page.html"),
    )
    assert "[[" not in body
    title = (
        "95 帧，怎么占了 960 帧的内存？ · FrameHold"
        if zh
        else "How can 95 frames hold 960? · FrameHold"
    )
    desc = (
        "回放最后一帧，检查 NumPy 或 PyTorch 队列引用的 CPU 存储。自动去重，比较两组引用，估算复制代价。可离线使用。"
        if zh
        else "See how one frame holds an entire decode. Compare two NumPy or PyTorch queues, count shared CPU storage once and estimate copy costs offline."
    )
    for name, value in dict(
        lang="zh-Hans" if zh else "en",
        title=title,
        desc=desc,
        home=HOME,
        site=SITE,
        url=SITE + ("zh/" if zh else ""),
        poster="cover-zh.png" if zh else "cover.png",
        other=SITE + ("" if zh else "zh/"),
        repo=REPO,
        source=REPO.replace("/tree/", "/blob/") + "/framehold.py",
        css=read("src/ui.css"),
        example=escape(read("example.py").rstrip()),
        notice=escape(read("NOTICE") + "\n" + read("../LICENSE")),
    ).items():
        body = body.replace("%" + name + "%", value)
    assert re.findall(r"%[a-z]+%", body) == ["%digest%", "%script%"]
    app = "\n;\n".join(
        [
            read("src/core.js"),
            "const MOVES="
            + j(json.loads(read("study/moves.json")))
            + ", PROBE="
            + j(read("framehold.py"))
            + ", ORIGINAL="
            + j(body)
            + ";",
            read("src/ui.js"),
        ]
    )
    assert "</script" not in app.lower()
    digest = b64encode(sha256(app.encode()).digest()).decode()
    return body.replace("%digest%", digest).replace("%script%", app)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    for lang in (False, True):
        dest = HERE / ("zh/index.html" if lang else "index.html")
        output = build(lang).encode()
        if args.check:
            if output != dest.read_bytes():
                raise SystemExit(f"Outdated: {dest.name}")
        else:
            dest.parent.mkdir(exist_ok=True)
            dest.write_bytes(output)
        print(dest.relative_to(HERE), len(output), sha256(output).hexdigest()[:12])
