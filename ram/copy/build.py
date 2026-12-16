"""Build both editions from measured rows, using only Python's standard library."""
# SPDX-License-Identifier: Apache-2.0
import argparse
from base64 import b64encode
import csv
from hashlib import sha256
from html import escape
import json
from pathlib import Path
import re

HERE = Path(__file__).resolve().parent
RAM = "https://tryu-ai.github.io/robot-data-planner/ram/"
SITE = RAM + "copy/"
REPO = "https://github.com/tryu-ai/robot-data-planner/"
VERSIONS = ("2.15.0", "2.9.0", "2.8.0")
EXAMPLE = """import torch
from saveplan import plan

x = torch.zeros(128, 1024)
files = [[row] for row in x]
print(plan(files).to_json())"""
MIXED = dict(format="saveplan-1", stores=2, together=8208,
             rows=[[4, 2, 8208, 64, 32], [1, 1, 8192, 8, 8], [1, 1, 16, 16, 16]])


def read(name):
    return (HERE / name).read_text(encoding="utf-8")


def compact(value):
    return (json.dumps(value, ensure_ascii=False, separators=(",", ":"))
            .replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"))


def lab():
    disk = {}
    for v in VERSIONS:
        rows = list(csv.DictReader(read("study/export-" + v + ".csv").splitlines()))
        assert len(rows) == 27 and sum(int(r["calls"]) for r in rows) == 642
        disk[v] = {}
        for row in rows:
            assert row["torch"] == v
            key = row["case"] + "-" + row["grouping"]
            group = disk[v].setdefault(key, {"files": int(row["calls"])})
            assert group["files"] == int(row["calls"]) and row["method"] not in group
            group[row["method"]] = [int(row["payload"]), int(row["total"])]
        assert len(disk[v]) == 9 and all(
            sorted(d) == ["contiguous", "copy", "files", "view"] for d in disk[v].values()
        )
    return disk


def field_tables(points, zh):
    html = []
    for start, label in ((1, "进程内存" if zh else "Worker memory"),
                         (3, "引用的存储" if zh else "Storage held")):
        html.append(f"<table><caption>{label} · GB</caption><thead><tr>")
        for name in (["样本数", "视图", "复制"] if zh else ["Samples", "Views", "Copies"]):
            html.append(f'<th scope="col">{name}</th>')
        html.append("</tr></thead><tbody>")
        for p in points:
            html.append(f'<tr><th scope="row">{p[0]:,}</th>')
            for low, high in p[start:start + 2]:
                html.append(f"<td>{low:.1f}–{high:.1f}</td>")
            html.append("</tr>")
        html.append("</tbody></table>")
    return "".join(html)


def build(zh=False):
    body = read("src/page.html").replace("%next%", read("src/second.html"))
    body = re.sub(r"\[\[(.*?)\|(.*?)\]\]", lambda m: m.group(1 if zh else 2), body)
    assert "[[" not in body
    field = json.loads(read("study/field.json"))
    packet = dict(py=read("saveplan.py"), example=MIXED, field=field["points"],
                  ram=json.loads(read("study/ram.json")), disk=lab())
    url = SITE + ("zh/" if zh else "")
    title = "多复制一份，怎么还省了内存？" if zh else "How can an extra copy save memory?"
    desc = ("一次训练的主机内存峰值从 61.5 降到 36.8 GiB。试试让结果反过来，再用自己的 PyTorch 张量检查保存计划。"
            if zh else "Peak host memory fell from 61.5 to 36.8 GiB in a training comparison. Try making a copy cost more, then test your own PyTorch save plan offline.")
    for name, value in dict(
        lang="zh-Hans" if zh else "en", title=title, description=desc, url=url, site=SITE,
        other=SITE if zh else SITE + "zh/", ram=RAM + ("zh/" if zh else ""),
        cover=SITE + ("cover-zh.png" if zh else "cover.png"),
        src=REPO + "blob/main/ram/copy/", tree=REPO + "tree/main/ram/copy/",
        talk=REPO + "issues",
        style=read("src/look.css"), fieldtable=field_tables(field["points"], zh),
        versions="".join(f'<option value="{v}">{v}</option>' for v in VERSIONS),
        example=escape(EXAMPLE), squares="<i></i>" * 192,
        report=field["source"], hint=field["method"], sha="@@sha@@", js="@@js@@"
    ).items():
        assert "%" + name + "%" in body, name
        body = body.replace("%" + name + "%", value)
    assert not re.search(r"%[a-z]+%", body)
    code = (read("src/core.js") + "\n" +
            read("src/act.js").replace("__PACK__", compact(packet)).replace("__SHELL__", compact(body)))
    assert "</script" not in code.lower()
    digest = b64encode(sha256(code.encode()).digest()).decode()
    return body.replace("@@sha@@", digest).replace("@@js@@", code)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    checking = parser.parse_args().check
    for chinese in (False, True):
        dest = HERE / ("zh/index.html" if chinese else "index.html")
        result = build(chinese).encode()
        if checking:
            if dest.read_bytes() != result:
                raise SystemExit("Outdated " + str(dest.relative_to(HERE)))
        else:
            dest.parent.mkdir(exist_ok=True)
            dest.write_bytes(result)
        print(dest.relative_to(HERE), len(result), sha256(result).hexdigest()[:12])
