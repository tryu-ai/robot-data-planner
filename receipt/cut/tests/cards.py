# SPDX-License-Identifier: Apache-2.0
"""Recreate and verify 144 calibration-card cases. Temporary material stays local.

Requires Python 3.10+, FFmpeg with libx264 and ffprobe. Pass a browser
name to test the shipped offline page with Playwright instead of the CLI.
"""

import argparse
import concurrent.futures
import hashlib
import json
import random
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path

here = Path(__file__).resolve().parent
where = here.parent
SEED = 1005161636832630282


def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def run(*args, data=None):
    return subprocess.run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-xerror", "-n", *args],
        input=data,
        stdout=subprocess.PIPE,
        check=True,
        timeout=40,
    ).stdout


def generate(folder, seed):
    rng = random.Random(seed)
    cases = []
    unit = 512 * 288 * 3 // 2
    source = {}
    for name in "AB":
        images = run(
            "-i",
            str(where / f"examples/{name}-source.mp4"),
            "-f",
            "rawvideo",
            "-pix_fmt",
            "yuv420p",
            "-",
        )
        assert len(images) == 120 * unit
        source[name] = [images[i * unit : (i + 1) * unit] for i in range(120)]
    groups = [
        "good",
        "replaced",
        "swapped",
        "short",
        "long",
        "timing",
        "covered",
        "conflict",
        "other",
    ]
    for tag in groups:
        count = 24 if tag in groups[:3] else 12
        for k in range(count):
            cases.append(tag)
    rng.shuffle(cases)
    tests = []
    for i, tag in enumerate(cases):
        name = f"p{i:03d}.mp4"
        n = rng.randint(12, 54)
        start = rng.randint(0, 120 - n)
        ids = list(range(start, start + n))
        p = rng.randrange(2, n - 2)
        if tag == "replaced":
            ids[p] = ids[p + rng.choice([-1, 1])]
        if tag == "swapped":
            ids[p], ids[p + 1] = ids[p + 1], ids[p]
        if tag == "short":
            ids.pop()
        if tag == "long":
            ids.append(ids[-1] + 1 if ids[-1] < 119 else ids[-1])
        if tag in ("covered", "conflict"):
            ids[p] = None
        if tag == "other":
            ids = [None] * n
        status = (
            "match"
            if tag == "good"
            else "unreadable"
            if None in ids
            else "timing"
            if tag == "timing"
            else "different"
        )
        tests.append(
            dict(
                source="AB"[i % 2],
                case=name,
                tag=tag,
                at=p,
                start=start,
                n=n,
                speed=25 if tag == "timing" else 30,
                width=rng.choice([256, 512, 1024]),
                gop=rng.choice([12, 24, 30, 60]),
                crf=rng.choice([18, 30, 36]),
                refs=ids,
                status=status,
            )
        )
    print(
        "Expected IDs SHA-256", hashlib.sha256(json.dumps(tests).encode()).hexdigest()
    )

    def export(r):
        frames = source[r["source"]]
        items = []
        for j, x in enumerate(r["refs"]):
            if x is not None:
                items.append(frames[x])
            elif r["tag"] == "covered":
                selected = bytearray(frames[r["start"] + j])
                selected[: 48 * 512] = bytes([235]) * (48 * 512)
                items.append(bytes(selected))
            elif r["tag"] == "conflict":
                fnum = r["start"] + j
                items.append(frames[fnum + 1][: 48 * 512] + frames[fnum][48 * 512 :])
        w = r["width"]
        opts = [
            "-vf",
            f"scale={w}:{w * 9 // 16}:flags=bilinear",
            "-pix_fmt",
            "yuv420p",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-g",
            str(r["gop"]),
            "-bf",
            "2",
            "-threads:v",
            "1",
            "-crf",
            str(r["crf"]),
            str(folder / r["case"]),
        ]
        if r["tag"] == "other":
            run(
                "-f",
                "lavfi",
                "-i",
                "testsrc2=s=512x288:r=30",
                "-frames:v",
                str(r["n"]),
                *opts,
            )
        else:
            run(
                "-f",
                "rawvideo",
                "-pixel_format",
                "yuv420p",
                "-s",
                "512x288",
                "-framerate",
                str(r["speed"]),
                "-i",
                "-",
                *opts,
                data=b"".join(items),
            )
        return [r["case"], r["start"], r["n"], sha(folder / r["case"])]

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
        public = list(ex.map(export, tests))
    assert len(public) == 144
    print(
        "Encoded set fingerprint",
        hashlib.sha256(json.dumps(public, indent=2).encode()).hexdigest(),
    )
    return tests, public


def cli(folder, rows):
    def evaluate(row):
        name, start, n, digest = row
        file = folder / name
        assert sha(file) == digest
        result = subprocess.run(
            [
                sys.executable,
                "-BI",
                where / "check_card.py",
                file,
                "--start",
                str(start),
                "--frames",
                str(n),
                "--json",
            ],
            capture_output=True,
            timeout=85,
        )
        output = json.loads(result.stdout)
        assert (
            result.returncode
            == {
                "unavailable": 2,
                "unreadable": 2,
                "timing": 1,
                "different": 1,
                "match": 0,
            }[output["status"]]
        )
        return name, output

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        return dict(pool.map(evaluate, rows))


def browser(folder, rows, engine):
    from playwright.sync_api import sync_playwright

    with sync_playwright() as pw:
        b = (
            pw.chromium.launch(channel="chrome")
            if engine == "chrome"
            else getattr(pw, engine).launch()
        )
        context = b.new_context(offline=True)
        p = context.new_page()
        issues = []
        p.on("pageerror", lambda e: issues.append(str(e)))
        p.goto((where / "index.html").as_uri())
        p.evaluate("""() => {
           const picker=document.createElement('input');
           picker.type='file';
           picker.multiple=true;
           picker.id='calibration-runner';
           document.body.append(picker);
        }""")
        results = []
        for offset in range(0, len(rows), 12):
            group = rows[offset : offset + 12]
            p.locator("#calibration-runner").set_input_files(
                [folder / x[0] for x in group]
            )
            results += p.evaluate(
                """async batch=>{
                const src=Array.from(document.querySelector('#calibration-runner').files);
                const results=[];
                for(const [name,start,count] of batch) {
                    const f=src.find(v=>v.name===name);
                    if(!f)throw new Error("Missing input");
                    const controller=new AbortController();
                    const timeout=setTimeout(()=>controller.abort(),20000);
                    try{
                       const {ids,clock}=await ExportCard.decode(f,controller.signal);
                       results.push([name,ExportCard.assess(ids,start,count,clock)]);
                    }catch(e){
                       results.push([name,{status:"unavailable",reason:e.key||e.reason||e.name}]);
                    }finally{clearTimeout(timeout)}
                }
                return results;
            }""",
                group,
            )
        print(engine, b.version)
        b.close()
        assert not issues, issues[:2]
        return dict(results)


def expected(x):
    ids = x["refs"]
    start = x["start"]
    n = x["n"]
    wanted = set(range(start, start + n))
    received = set(ids) - {None}
    missing = None if None in ids else sorted(wanted - received)
    repeated = sorted(v for v, a in Counter(ids).items() if v is not None and a > 1)
    diff = [
        i
        for i in range(max(n, len(ids)))
        if i >= n or i >= len(ids) or ids[i] != i + start
    ]
    return dict(
        schema=1,
        frame_ids=ids,
        requested_start=start,
        requested_frames=n,
        actual_frames=len(ids),
        missing=missing,
        repeated=repeated,
        outside=sorted(received - wanted),
        status=x["status"],
        first_difference=diff[0] if diff and None not in ids else None,
        clock_30fps=x["speed"] == 30,
        unreadable=[i for i, v in enumerate(ids) if v is None],
    )


def verify(gold, results):
    if len(gold) != len(results):
        raise RuntimeError("Incomplete results")
    failures = 0
    counts = Counter()
    for x in gold:
        name = x["case"]
        y = results[name]
        counts[y["status"]] += 1
        reference = expected(x)
        if y != reference:
            failures += 1
            if failures <= 6:
                fields = [k for k in reference if reference[k] != y.get(k)]
                print(name, x["tag"], y["status"], y.get("reason", ""), fields)
    signature = hashlib.sha256(
        json.dumps(results, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()
    print("Readings SHA-256", signature)
    print("Outputs", dict(counts), "/ cases with discrepancies", failures)
    return int(failures != 0)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--engine",
        choices=("cli", "chrome", "chromium", "firefox", "webkit"),
        default="cli",
    )
    parser.add_argument("--seed", type=int, default=SEED)
    opt = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        gold, rows = generate(folder, opt.seed)
        answers = (
            cli(folder, rows)
            if opt.engine == "cli"
            else browser(folder, rows, opt.engine)
        )
    return verify(gold, answers)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run without -O")
    sys.exit(main())
