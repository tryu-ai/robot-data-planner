# SPDX-License-Identifier: Apache-2.0
"""Rebuild or verify both self-contained pages using the Python standard library."""

from pathlib import Path
from base64 import b64encode
from hashlib import sha256
from zipfile import ZipFile, ZipInfo, ZIP_STORED
from html import escape
from collections import Counter
import io, re, csv, json, argparse

HERE = Path(__file__).resolve().parent
SITE = "https://tryu-ai.github.io/robot-data-planner/receipt/cut/"
REPO = "https://github.com/tryu-ai/robot-data-planner"


def load(name):
    return (HERE / name).read_text(encoding="utf-8")


def check(value):
    if not value:
        raise ValueError("Check study data and inputs")


def js(v):
    return json.dumps(v, ensure_ascii=False, separators=(",", ":")).replace(
        "<", "\\u003c"
    )


def b64(blob):
    return b64encode(blob).decode("ascii")


def kit():
    answers = json.loads(load("examples/ids.json"))
    items = {f: (HERE / f).read_bytes() for f in ("check_cut.py", "make_manifest.py", "rebuild_cut.py", "check_card.py", "NOTICE")}
    items["LICENSE"] = (HERE.parents[1] / "LICENSE").read_bytes()
    for name in ["pairs.csv", "ids.json", "START.txt", "exports.json"]:
        items[name] = (HERE / "examples" / name).read_bytes()
    for key in ("A", "B"):
        row = answers[key]
        check(
            len(row["ids"]) == 32 and row["ids"].index(30) == (2 if key == "A" else 0)
        )
        for k in ("source", "clip"):
            name = f"{key}-{k}.mp4"
            blob = (HERE / "examples" / name).read_bytes()
            check(sha256(blob).hexdigest() == row["sha256"][name])
            items[name] = blob
    reference = json.loads(items["exports.json"])
    for i in (1, 2):
        key = f"export-{i}.mp4"
        data = (HERE / "examples" / key).read_bytes()
        ids = list(range(30, 60))
        if i == 2:
            for k in range(3, 30, 6):
                ids[k] -= 1
        check(reference[key]["ids"] == ids)
        check(sha256(data).hexdigest() == reference[key]["sha256"])
        items[key] = data
    buf = io.BytesIO()
    spans = {}
    with ZipFile(buf, "w") as z:
        for name, v in sorted(items.items()):
            info = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.compress_type = ZIP_STORED
            info.external_attr = 0o100644 << 16
            z.writestr(info, v)
            if name.endswith(".mp4"):
                spans[name] = [buf.tell() - len(v), buf.tell()]
    raw = buf.getvalue()
    for k, (a, b) in spans.items():
        check(raw[a:b] == items[k])
    return answers, spans, raw


def tables():
    def rows(name):
        return list(csv.DictReader(io.StringIO(load("study/" + name + ".csv"))))

    cameras = rows("cameras")
    generated = rows("synthetic")
    cross = rows("positions")
    check((len(cameras), len(generated), len(cross)) == (102, 780, 822))
    check(all(r["on_grid"] == "True" and not r["error"] for r in cameras + generated))
    check(
        sum(r["whole_ok"] == "True" for r in generated if r["method"] == "control")
        == 60
    )
    study = {
        (r["source"], r["id"]): r for r in cameras + generated if r["method"] == "copy"
    }
    check(len(study) == len(cross) == len({(r["source"], r["id"]) for r in cross}))
    for r in cross:
        z = study[r["source"], r["id"]]
        check(
            r["decoded_first"] == r["shown_first"]
            and r["packet_count"] == r["clip_frames"] == z["actual"]
        )
        check(
            r["whole_equal"] == z["whole_ok"].lower()
            and r["clock_equal"] == z["aligned_pts"].lower()
        )
        check(
            int(r["clip_frames"])
            == int(r["prefix_frames"]) + int(z["length"]) + int(r["suffix_frames"])
        )
    check(
        Counter(r["condition"] for r in cross if not r["source"].startswith("cam"))
        == {"exact": 104, "extra_head": 316, "extra_tail": 15, "extra_both": 285}
    )
    seen = {}
    for r in cameras:
        check(
            r["constant_step"] == r["aligned_pts"] == "True"
            and r["full_matches"] == "1"
        )
        check(
            r["frame_delta"] in ("-1", "0")
            and int(r["actual"]) == int(r["length"]) - int(r["frame_delta"])
        )
        c, file = r["source"].split("-")
        e = [
            int(r[k]) for k in ("id", "start", "length", "source_at_zero", "actual")
        ] + [int(file)]
        seen.setdefault(e[0], {})[c] = e
    check(len(seen) == 51 and all(t["cam1"] == t["cam2"] for t in seen.values()))
    out = [v["cam1"] for k, v in sorted(seen.items())]
    check(
        sum(row[1] != row[3] for row in out) == 23
        and out[3] == [3, 843, 285, 842, 286, 0]
    )
    return out


def render(zh, cameras, kitdata):
    answers, spans, raw = kitdata
    self = SITE + ("zh/" if zh else "")
    lang = SITE + ("" if zh else "zh/")
    future = SITE.split("receipt/")[0] + ("#tools-zh" if zh else "#tools-en")
    page = load("src/page.html").replace("@calibrate@", load("src/calibrate.html"))

    def localize(s):
        return re.sub(
            r"\[\[([^\[\]|]+)\|([^\[\]|]+)\]\]", lambda m: m.group(1 if zh else 2), s
        )

    cards = "".join(
        load("src/card.html").replace("@name@", k).replace("@tag@", k.lower())
        for k in ("A", "B")
    )
    drops = "".join(
        load("src/drop.html").replace("@num@", str(k + 1)).replace("@label@", v)
        for k, v in enumerate(["原片", "切片"] if zh else ["Source", "Clip"])
    )
    page = localize(page.replace("@cards@", cards).replace("@files@", drops))
    core = load("src/track.js").strip()
    blob = core + "\n" + load("src/worker.js").strip()
    model = dict(
        kit=b64(raw),
        answers=answers,
        spans=spans,
        cameras=cameras,
        parent=future,
        language=lang,
    )
    code = "\n".join(
        [
            core,
            load("src/card.js").strip(),
            "const release=" + js(model) + ";",
            "const workerBody=" + js(blob) + ";",
            load("src/pattern.js").strip(),
            load("src/calibrate.js").strip(),
            load("src/ui.js").strip(),
        ]
    )
    check("</script" not in code.lower())
    attrs = {
        "css": load("src/style.css").strip(),
        "digest": b64(sha256(code.encode()).digest()),
        "self": self,
        "site": SITE,
        "repo": REPO,
        "other": "../index.html" if zh else "zh/index.html",
        "locate": SITE.replace("cut/", "locate/") + ("zh/" if zh else "") + "#after-3",
        "parent": ("../../../" if zh else "../../")
        + "index.html"
        + ("#tools-zh" if zh else "#tools-en"),
        "kb": str((len(raw) + 500) // 1000),
        "notice": escape(load("NOTICE") + "\n" + load("../../LICENSE")),
    }
    for k, v in attrs.items():
        page = page.replace("@" + k + "@", v)
    check(
        page.count("@script@") == 1
        and not re.search("@[a-z]+@", page.replace("@script@", ""))
        and "[[" not in page
    )
    return page.replace("@script@", code).encode("utf-8")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    opts = cli.parse_args()
    cameras = tables()
    pair = kit()
    for zh in (True, False):
        dst = HERE / ("zh/index.html" if zh else "index.html")
        output = render(zh, cameras, pair)
        if opts.check:
            check(dst.read_bytes() == output)
        else:
            dst.parent.mkdir(exist_ok=True)
            dst.write_bytes(output)
        print(dst.relative_to(HERE), len(output), sha256(output).hexdigest())
    print("ZIP", len(pair[-1]), sha256(pair[-1]).hexdigest())


if __name__ == "__main__":
    main()
