#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Make a new Cut Check CSV for local LeRobot v3 -> v2.1 video exports.

Example: python3 -I make_manifest.py --root . --source demo_v30 --converted demo --episodes 0-3,7
Run check_cut.py --manifest pairs.csv from the same root. Requires PyArrow.
Both inputs must be trusted local copies with standard layouts and unchanged
episode numbers. The CSV contains relative paths. Keep it local. No upload.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import math
import re
import sys
from fractions import Fraction
from pathlib import Path

V3 = "videos/{video_key}/chunk-{chunk_index:03d}/file-{file_index:03d}.mp4"
V21 = "videos/chunk-{episode_chunk:03d}/{video_key}/episode_{episode_index:06d}.mp4"
LIMIT = 1000
GRID = Fraction(1, 1000)  # in frames, not seconds
SAFE = r"[A-Za-z0-9_][A-Za-z0-9_.-]{0,150}"
MAX_FRAMES = 400_000


class Stop(Exception):
    pass


def check(condition, reason):
    if not condition:
        raise Stop(reason)


def number(value, minimum=0, maximum=99_999_999):
    check(type(value) is int and minimum <= value <= maximum, "invalid index or count")
    return value


def inside(base, name, file=True):
    p = base
    for token in name.split("/"):
        check(
            re.fullmatch(SAFE, token) and not token.endswith("."),
            "unsupported path component",
        )
        p = p / token
        check(not p.is_symlink(), "symlink in input")
    check(p.is_file() if file else p.is_dir(), "missing file or directory")
    check(p.resolve(strict=True).is_relative_to(base), "path outside root")
    return p


def selection(text):
    if text is None:
        return None
    wanted = set()
    check(1 <= len(text) <= 12000, "invalid episode selection")
    for item in text.split(","):
        check(re.fullmatch(r"[0-9]{1,8}(-[0-9]{1,8})?", item), "use ranges like 2-4,7")
        limits = list(map(int, item.split("-")))
        size = limits[-1] - limits[0] + 1
        check(
            0 < size <= LIMIT - len(wanted),
            "select up to 1000 episodes, ascending bounds",
        )
        batch = range(limits[0], limits[-1] + 1)
        check(wanted.isdisjoint(batch), "duplicate episode in selection")
        wanted.update(batch)
    return wanted


def scalar(value):
    check(
        type(value) in (int, float) and 0 <= value <= 1e9 and math.isfinite(value),
        "invalid timestamp or rate",
    )
    return Fraction(str(value))


def on_grid(seconds, fps):
    value = scalar(seconds) * fps
    i = round(value)
    check(
        abs(i - value) <= GRID and i <= MAX_FRAMES,
        "timestamp off frame grid or exceeds limit",
    )
    return i


def unique(items):
    out = dict(items)
    check(len(out) == len(items), "duplicate metadata key")
    return out


def metadata(folder, version, layout):
    f = inside(folder, "meta/info.json")
    check(f.stat().st_size <= 4_194_304, "oversized metadata")
    info = json.loads(f.read_text(encoding="utf-8"), object_pairs_hook=unique)
    check(
        info.get("codebase_version") == version and info.get("video_path") == layout,
        "unexpected dataset version or video template",
    )
    fps = scalar(info["fps"])
    check(
        0 < fps <= 1000
        and re.fullmatch(r"[0-9]{1,4}(\.[0-9]{1,8})?", str(info["fps"])),
        "unsupported fps",
    )
    cameras = set()
    for name, feature in info["features"].items():
        if feature.get("dtype") != "video":
            continue
        check(re.fullmatch(SAFE, name), "unsupported video key")
        for value in (feature.get("fps"), feature.get("info", {}).get("video.fps")):
            if value is not None:
                check(scalar(value) == fps, "camera fps differs from dataset")
        cameras.add(name)
    check(1 <= len(cameras) <= 64, "expected 1-64 video keys")
    return (
        number(info["total_episodes"], 1),
        number(info["chunks_size"], 1),
        str(info["fps"]),
        cameras,
    )


def shards(source):
    base = inside(source, "meta/episodes", False)
    found = []
    # Refuse unfamiliar layouts rather than silently skipping a partition.
    for d in sorted(base.iterdir()):
        if d.name == ".DS_Store":
            continue
        check(re.fullmatch(r"chunk-[0-9]{3,8}", d.name), "bad episode partition")
        inside(base, d.name, False)
        for f in sorted(d.iterdir()):
            if f.name == ".DS_Store":
                continue
            check(
                re.fullmatch(r"file-[0-9]{3,8}\.parquet", f.name), "bad episode shard"
            )
            file = inside(d, f.name)
            check(
                file.stat().st_size <= 256 * 1024**2 and len(found) < 4096,
                "metadata shard limit",
            )
            found.append(file)
    check(found, "no episode partitions")
    return found


def rows(source, keys):
    try:
        import pyarrow.parquet as pq
    except ImportError:
        raise Stop("install PyArrow to read local episode metadata") from None
    fields = ["episode_index", "length"] + [
        f"videos/{key}/{kind}"
        for key in keys
        for kind in ("chunk_index", "file_index", "from_timestamp", "to_timestamp")
    ]
    total = 0
    for f in shards(source):
        pf = pq.ParquetFile(f)
        try:
            names = pf.schema_arrow.names
            check(
                set(fields) <= set(names) and len(names) == len(set(names)),
                "unsupported episode columns",
            )
            total += pf.metadata.num_rows
            check(total <= 2_000_000, "episode index too large")
            for b in pf.iter_batches(columns=fields, batch_size=256, use_threads=False):
                yield from b.to_pylist()
        finally:
            pf.close()


def plan(root, src, dst, selected=None, camera=None):
    a, b = inside(root, src, False), inside(root, dst, False)
    check(not a.samefile(b), "expected two datasets")
    count, chunk_size, fps_text, keys = metadata(a, "v3.0", V3)
    count2, chunks2, fps2, keys2 = metadata(b, "v2.1", V21)
    fps = Fraction(fps_text)
    check(
        (count, chunk_size, fps, keys) == (count2, chunks2, Fraction(fps2), keys2),
        "dataset metadata mismatch",
    )
    if camera is not None:
        check(camera in keys, "unknown camera")
        keys = {camera}
    keys = sorted(keys)
    n = count if selected is None else len(selected)
    check(
        0 < n * len(keys) <= LIMIT,
        "choose a smaller --episodes range or one --camera (max 1000 pairs)",
    )
    seen = set()
    out = []
    for row in rows(a, keys):
        e = number(row["episode_index"])
        if selected is not None and e not in selected:
            continue
        check(e < count and e not in seen, "duplicate or out-of-range episode")
        seen.add(e)
        size = number(row["length"], 1, MAX_FRAMES)
        for i, key in enumerate(keys, 1):
            tag = f"videos/{key}/"
            try:
                c, f = (number(row[tag + k + "_index"]) for k in ("chunk", "file"))
                start, end = (
                    on_grid(row[tag + k + "_timestamp"], fps) for k in ("from", "to")
                )
                check(
                    end - start == size, "end minus start differs from episode length"
                )
                original = inside(
                    a, V3.format(video_key=key, chunk_index=c, file_index=f)
                )
                cut = inside(
                    b,
                    V21.format(
                        video_key=key, episode_chunk=e // chunk_size, episode_index=e
                    ),
                )
                check(not original.samefile(cut), "same input twice")
                check(
                    0 < original.stat().st_size <= 64 * 1024**3
                    and 0 < cut.stat().st_size <= 64 * 1024**3,
                    "empty or oversize MP4",
                )
                out.append(
                    (
                        original.relative_to(root).as_posix(),
                        cut.relative_to(root).as_posix(),
                        start,
                        size,
                        fps_text,
                    )
                )
            except Stop as exc:
                raise Stop(f"episode {e}, camera {i}: {exc}") from None
    check(
        len(seen) == n and (selected is None or seen == selected),
        "incomplete episode selection",
    )
    s = io.StringIO(newline="")
    writer = csv.writer(s)
    writer.writerow(["source", "clip", "start", "frames", "fps"])
    writer.writerows(sorted(out, key=lambda x: (x[0], x[2], x[1])))
    encoded = s.getvalue().encode("utf-8")
    check(len(encoded) <= 1_048_576, "CSV too large, choose fewer pairs")
    return encoded, len(out)


def main(argv=None):
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument(
        "--root",
        type=Path,
        default=Path("."),
        help="Common directory. The new CSV will appear here.",
    )
    args.add_argument("--source", required=True, help="v3.0 subdirectory")
    args.add_argument("--converted", required=True, help="v2.1 subdirectory")
    args.add_argument("--episodes", help="Inclusive ranges, e.g. 0-3,7. Default: all.")
    args.add_argument("--camera", help="Exact video key. Default: all.")
    args.add_argument(
        "--output", default="pairs.csv", help="New CSV file name under root"
    )
    opt = args.parse_args(argv)
    try:
        root = opt.root.resolve(strict=True)
        check(root.is_dir() and not opt.root.is_symlink(), "invalid root")
        check(
            re.fullmatch(SAFE, opt.output) and opt.output.endswith(".csv"),
            "expected simple .csv name",
        )
        target = root / opt.output
        check(
            not target.exists() and not target.is_symlink(),
            "CSV exists. Choose a new --output name",
        )
        content, n = plan(
            root, opt.source, opt.converted, selection(opt.episodes), opt.camera
        )
        with target.open("xb") as s:
            s.write(content)
        print(
            f"Wrote {n} pairs. Run check_cut.py --manifest on the new CSV. Keep paths private."
        )
        return 0
    except Stop as exc:
        print("Cannot prepare manifest:", str(exc), file=sys.stderr)
    except Exception:
        print(
            "Cannot prepare manifest. Check local copies, permissions and metadata.",
            file=sys.stderr,
        )
    return 2


if __name__ == "__main__":
    sys.exit(main())
