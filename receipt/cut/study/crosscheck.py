# SPDX-License-Identifier: Apache-2.0
"""Repeat the cuts in scratch space. Compare the decoded sequence, CLI and JS.
Requires Node 22+, the sweep dependencies and a local sweep.py output directory.
Writes a CSV to stdout. Does not download or retain media. Run without -O.
"""

from pathlib import Path
import argparse
import concurrent.futures
import collections
import csv
import json
import shutil
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import sweep as sw  # noqa: E402
from fixture_ids import samples  # noqa: E402


def replay(root, task):
    source, name, cuts, ref, config = task
    src = root / source
    if config is not None:
        sw.generate(src, *config)
    baseline = json.loads((ref / (name + "-copy.json")).read_bytes())
    h, t = sw.frames(src)
    assert sw.digest(h) == baseline["metadata"]["decoded_sha"]
    assert baseline["metadata"]["source_grid"]
    rows = []
    for (ep, start, count, a, duration), r in zip(
        cuts, baseline["trials"], strict=True
    ):
        assert (r["id"], r["start"], r["length"], r["error"]) == (ep, start, count, "")
        clip = f"pairs/{name}-{ep}.mp4"
        target = root / clip
        sw.clip(src, target, start, count, duration, a, "copy")
        pixels, pts = sw.frames(target)
        assert sw.digest(pixels) == r["clip_sha"] and len(pixels) == r["actual"]
        if config is None:
            # Camera runs in this study each had one complete decoded match.
            assert r["full_matches"] == 1
            first = r["source_at_zero"]
            ids = list(range(first, first + len(pixels)))
        else:
            ids = sw.counter(target)
        assert pixels == [h[i] for i in ids]
        assert r["aligned_pts"] == all(ti * r["fps"] == i for i, ti in enumerate(pts))
        rows.append(
            dict(
                tag=name,
                ep=ep,
                src=source,
                clip=clip,
                actual=len(ids),
                expected=start,
                length=count,
                observed=ids,
                expected_sha=r["expected_sha"],
                aligned=r["aligned_pts"],
                first=r["first_ok"],
                prefix=r["prefix_ok"],
                whole=r["whole_ok"],
            )
        )
    print(name, len(rows), "cuts decoded", file=sys.stderr, flush=True)
    return rows


def check(root, rows):
    assert 0 < len(rows) <= 1000
    (root / "pairs/expected.json").write_text(json.dumps(rows), encoding="utf-8")
    manifest = root / "multi.csv"
    with manifest.open("w", encoding="utf-8", newline="") as w:
        writer = csv.writer(w)
        writer.writerow(["source", "clip", "start", "frames"])
        for r in rows:
            writer.writerow([r["src"], r["clip"], r["expected"], r["length"]])
    call = subprocess.run(
        [
            sys.executable,
            "-BI",
            str(HERE.parent / "check_cut.py"),
            "--manifest",
            str(manifest),
            "--json",
        ],
        stdout=subprocess.PIPE,
        timeout=2400,
    )
    assert call.returncode in (0, 1)
    parsed = json.loads(call.stdout)["results"]
    for r, d in zip(rows, parsed, strict=True):
        assert (
            d["clip"]["frames"] == r["actual"]
            and d["first_source_frame"] == r["observed"][0]
        )
        assert d["whole_equal"] == r["whole"] and d["prefix_equal"] == r["prefix"]
        assert d["clock_equal"] == r["aligned"] and d["first_equal"] == r["first"]
        assert (d["status"] == "exact") == r["whole"]
    (root / "multi.json").write_bytes(call.stdout)
    result = subprocess.run(
        ["node", str(HERE.parent / "tests" / "compare.cjs"), str(root)],
        check=True,
        stdout=subprocess.PIPE,
        timeout=600,
    )
    sys.stdout.buffer.write(result.stdout)
    labels = {r["tag"] for r in rows}
    archive = (HERE / "positions.csv").read_text(encoding="utf-8").splitlines()
    subset = [archive[0]] + [s for s in archive[1:] if s.partition(",")[0] in labels]
    if result.stdout.decode("ascii").splitlines() != subset:
        print(
            "Decoded and packet checks agree here, but differ from the archived run. Compare environment and output.",
            file=sys.stderr,
        )
        return 1
    print(len(rows), "positions match the archived run", file=sys.stderr)
    return 0


def verify_copies(root, rows):
    """Post-hoc check. Extra frames only. Never modify or retain any input or output."""
    dest = root / "references"
    call = subprocess.run(
        [
            sys.executable,
            "-BI",
            str(HERE.parent / "rebuild_cut.py"),
            "--manifest",
            str(root / "multi.csv"),
            "--write-to",
            str(dest),
            "--limit-mib",
            "1024",
        ],
        stdout=subprocess.PIPE,
        check=True,
        timeout=3600,
    )
    outputs = [json.loads(line) for line in call.stdout.splitlines()]
    groups = collections.defaultdict(collections.Counter)
    for i, (r, item) in enumerate(zip(rows, outputs, strict=True), 1):
        out = dest / f"row-{i:04d}.mp4"
        assert item["row"] == i and r["whole"] == (item["status"] == "already_exact")
        assert out.exists() != r["whole"]
        if r["whole"]:
            continue
        assert item["status"] == "verified_copy"
        data, pts = sw.frames(out)
        cam = r["src"].startswith("inputs/")
        fps = 10 if cam else 30
        assert len(data) == r["length"] and all(t * fps == k for k, t in enumerate(pts))
        assert sw.digest(data) == r["expected_sha"]
        if not cam:
            assert sw.counter(out) == list(
                range(r["expected"], r["expected"] + len(data))
            )
        v = groups["cameras" if cam else "synthetic"]
        v["copies"] += 1
        v["frames"] += len(data)
        v["before_bytes"] += (root / r["clip"]).stat().st_size
        v["after_bytes"] += out.stat().st_size
    print("Reference check", json.dumps(groups), file=sys.stderr, flush=True)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "--synthetic", type=Path, help="Output folder from the synthetic sweep"
    )
    p.add_argument("--one", action="store_true", help="Only synthetic h264-g30-b0")
    p.add_argument("--public", type=Path, help="Output folder from the camera sweep")
    p.add_argument(
        "--inputs",
        type=Path,
        help="Five previously verified files for the camera sweep",
    )
    p.add_argument("--jobs", type=int, choices=(1, 2), default=1)
    p.add_argument(
        "--rebuild",
        action="store_true",
        help="Also make decoded reference copies in temporary space. Requires libx264 and at least 1.5 GiB free.",
    )
    a = p.parse_args()
    if (
        bool(a.public) != bool(a.inputs)
        or not (a.public or a.synthetic)
        or (a.one and not a.synthetic)
    ):
        p.error(
            "Pass --synthetic [folder] and/or --public [folder] --inputs [folder]. --one requires --synthetic."
        )
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp).resolve()
        (root / "pairs").mkdir()
        tasks = []
        if a.public:
            (root / "inputs").mkdir()
            for original, tag, cuts in samples(a.inputs):
                name = "inputs/" + original.name
                shutil.copyfile(original, root / name)
                tasks.append((name, tag, cuts, a.public, None))
        if a.synthetic:
            tests = [("h264", 30, 0)] if a.one else sw.ENC
            for cfg in tests:
                tag = sw.unique_label(*cfg)
                tasks.append(
                    (
                        "pairs/" + tag + ".mp4",
                        tag,
                        [(k, k, 30, k / 30, 1.0) for k in range(60)],
                        a.synthetic,
                        cfg,
                    )
                )
        with concurrent.futures.ThreadPoolExecutor(max_workers=a.jobs) as pool:
            futures = [pool.submit(replay, root, v) for v in tasks]
            all_rows = [r for f in futures for r in f.result()]
        result = check(root, all_rows)
        if a.rebuild:
            verify_copies(root, all_rows)
        return result


if __name__ == "__main__":
    sys.exit(main())
