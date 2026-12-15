#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Check a local export of Cut Check's numbered 512x288 calibration card.

Only for these test inputs, never arbitrary video. Verify the expected IDs and
30 fps clock, counting from zero. The CLI reads trusted local MP4s, writes
nothing, and returns 0 for a complete match, 1 for a discrepancy, or 2 for
an unreadable card or unsupported file. Requires recent ffmpeg and ffprobe.
"""

from __future__ import annotations

import argparse
from collections import Counter
from fractions import Fraction
import json
from pathlib import Path
import subprocess
import sys

WIDTH = 512
HEIGHT = 288
LIMIT = 240
DIGITS = [
    [14, 17, 17, 17, 17, 17, 14],
    [4, 12, 4, 4, 4, 4, 14],
    [30, 1, 1, 14, 16, 16, 31],
    [30, 1, 1, 14, 1, 1, 30],
    [18, 18, 18, 31, 2, 2, 2],
    [31, 16, 16, 30, 1, 1, 30],
    [14, 16, 16, 30, 17, 17, 14],
    [31, 1, 2, 4, 8, 8, 8],
    [14, 17, 17, 14, 17, 17, 14],
    [14, 17, 17, 15, 1, 1, 14],
]


class Invalid(Exception):
    pass


def require(test, reason):
    if not test:
        raise Invalid(reason)


def read_card(gray):
    """Five-pixel luma crosses in the eight counter cells and all 105 digit cells."""
    if len(gray) != WIDTH * HEIGHT:
        return None

    def cell(x, y):
        p = y * WIDTH + x
        return (
            gray[p]
            + gray[p - 2]
            + gray[p + 2]
            + gray[p - 2 * WIDTH]
            + gray[p + 2 * WIDTH]
        ) / 5

    dark, light = cell(15, 45), cell(503, 128)
    if dark > 83 or light - dark < 86 or abs(cell(20, 128) - light) > 38:
        return None
    value = 0
    for bit in range(8):
        level = cell(34 + 26 * bit, 28)
        if 127 < level < 176:
            return None
        if level >= 176:
            value |= 1 << bit
    if value >= 120:
        return None
    for d, digit in enumerate(f"{value:03d}"):
        for row, bits in enumerate(DIGITS[int(digit)]):
            for col in range(5):
                level = cell(132 + 132 * d + 22 * col, 75 + 22 * row)
                expected = dark if bits & (16 >> col) else light
                if abs(level - expected) > 0.36 * (light - dark):
                    return None
    return value


def process(command):
    try:
        p = subprocess.run(
            command,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=35,
        )
    except FileNotFoundError:
        raise Invalid("need_ffmpeg_and_ffprobe") from None
    except subprocess.TimeoutExpired:
        raise Invalid("timeout") from None
    require(p.returncode == 0, "decode")
    return p.stdout


def read_export(f):
    require(
        f.suffix.lower() == ".mp4"
        and f.is_file()
        and not f.is_symlink()
        and 0 < f.stat().st_size <= 32 * 1024**2,
        "small_local_mp4",
    )
    file = f.resolve(strict=True)

    def signature():
        x = file.stat()
        return (x.st_dev, x.st_ino, x.st_mtime_ns, x.st_size)

    before = signature()
    source = [
        "-protocol_whitelist",
        "file",
        "-f",
        "mov",
        "-enable_drefs",
        "0",
        "-use_absolute_path",
        "0",
        "-i",
        str(file),
    ]
    probe = json.loads(
        process(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "v",
                "-show_entries",
                "stream=codec_name,width,height,sample_aspect_ratio,nb_frames,time_base:stream_side_data=side_data_type",
                "-of",
                "json",
                *source,
            ]
        )
    )
    tracks = probe.get("streams", [])
    require(len(tracks) == 1, "single_video")
    v = tracks[0]
    require(
        v["codec_name"] in ("h264", "hevc", "av1", "vp9", "mpeg4")
        and not v.get("side_data_list"),
        "format",
    )
    w, h = v["width"], v["height"]
    require(
        256 <= w <= 1920
        and w * 9 == h * 16
        and v.get("sample_aspect_ratio") in (None, "1:1"),
        "card_shape",
    )
    total = int(v.get("nb_frames", 0))
    require(1 <= total <= LIMIT, "input_count")
    pts = json.loads(
        process(
            [
                "ffprobe",
                "-v",
                "error",
                "-threads",
                "1",
                "-select_streams",
                "v:0",
                "-read_intervals",
                "%+#241",
                "-show_entries",
                "frame=pts",
                "-of",
                "json",
                *source,
            ]
        )
    )["frames"]
    raw = process(
        [
            "ffmpeg",
            "-v",
            "error",
            "-nostdin",
            "-xerror",
            "-threads",
            "1",
            "-noautorotate",
            *source,
            "-map",
            "0:v:0",
            "-an",
            "-sn",
            "-dn",
            "-vf",
            "scale=512:288:flags=bilinear,format=gray",
            "-threads:v",
            "1",
            "-frames:v",
            str(LIMIT + 1),
            "-fps_mode",
            "passthrough",
            "-f",
            "rawvideo",
            "-",
        ]
    )
    size = WIDTH * HEIGHT
    require(signature() == before, "changed")
    require(len(pts) == total and len(raw) == total * size, "input_count")
    tick = Fraction(v["time_base"])
    require(tick > 0, "clock")
    timing = total > 1 and all(
        int(item["pts"]) * tick * 30 == k for k, item in enumerate(pts)
    )
    ids = [read_card(memoryview(raw)[i : i + size]) for i in range(0, len(raw), size)]
    return ids, timing


def assess(ids, start, n, clock):
    require(
        type(start) is int and type(n) is int and 0 <= start < start + n <= 120,
        "target_range",
    )
    require(
        0 < len(ids) <= LIMIT
        and all(i is None or type(i) is int and 0 <= i < 120 for i in ids),
        "ids",
    )
    want = list(range(start, start + n))
    counts = Counter(ids)
    unreadable = [i for i, x in enumerate(ids) if x is None]
    first = next((k for k, (a, b) in enumerate(zip(ids, want)) if a != b), None)
    if first is None and len(ids) != n:
        first = min(n, len(ids))
    status = (
        "unreadable"
        if unreadable
        else "different"
        if first is not None
        else "timing"
        if not clock
        else "match"
    )
    return {
        "schema": 1,
        "status": status,
        "requested_start": start,
        "requested_frames": n,
        "actual_frames": len(ids),
        "frame_ids": ids,
        "clock_30fps": clock,
        "first_difference": first if not unreadable else None,
        "unreadable": unreadable,
        "missing": None if unreadable else [i for i in want if not counts[i]],
        "repeated": sorted(x for x, t in counts.items() if x is not None and t > 1),
        "outside": sorted(
            x for x in counts if x is not None and not start <= x < start + n
        ),
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "file", type=Path, help="Export of A-source.mp4 or B-source.mp4"
    )
    parser.add_argument(
        "--start", type=int, default=30, help="First card number (default 30)"
    )
    parser.add_argument(
        "--frames", type=int, default=30, help="How many consecutive cards (default 30)"
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Machine-readable result, no filenames or pixels",
    )
    args = parser.parse_args(argv)
    try:
        require(0 <= args.start < args.start + args.frames <= 120, "target_range")
        seq, time = read_export(args.file)
        report = assess(seq, args.start, args.frames, time)
        code = (
            0
            if report["status"] == "match"
            else 2
            if report["status"] == "unreadable"
            else 1
        )
    except (
        Invalid,
        OSError,
        ValueError,
        KeyError,
        TypeError,
        ZeroDivisionError,
        IndexError,
    ) as exc:
        report = {
            "schema": 1,
            "status": "unavailable",
            "reason": str(exc) if isinstance(exc, Invalid) else "input",
        }
        code = 2
    if args.json:
        print(json.dumps(report, separators=(",", ":")))
    elif report["status"] == "unavailable":
        print("unavailable", report["reason"])
    elif report["status"] == "unreadable":
        print("unreadable at output indices", *report["unreadable"])
    else:
        print(
            report["status"],
            "| count",
            len(seq),
            "/",
            args.frames,
            "| 30 fps clock",
            "ok" if time else "review",
        )
        if report["first_difference"] is not None:
            print("first difference at output index", report["first_difference"])
        for k in ["missing", "repeated", "outside"]:
            if report[k]:
                print(k, *report[k])
    return code


if __name__ == "__main__":
    sys.exit(main())
