#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Compare the intended source interval to every decoded frame in a local MP4 clip.

Trusted local files only. Requires ffmpeg and ffprobe. No uploads or media writes.
Frame numbers are zero-based presentation order. Give a start index and a length.
The exit code is 0 for a unique exact sequence with a matching clock, 1 for review,
or 2 for an unreadable, unsupported or invalid input. Does not inspect audio.
"""

from __future__ import annotations
import argparse
import csv
import json
import re
import subprocess
import sys
from pathlib import Path
from dataclasses import dataclass
from fractions import Fraction

MAX_FRAMES = 400_000
MAX_ROWS = 1000
FORMATS = r"(yuvj?(420|422|444)p((9|10|12|14|16)le)?|gray(10le|16le)?|rgb24|bgr24|gbrp(10le|12le|16le)?)"
FIELDS = ("source", "clip", "start", "frames")


class Refuse(Exception):
    pass


def require(ok, reason):
    if not ok:
        raise Refuse(reason)


def tool(args, limit=180):
    try:
        p = subprocess.run(
            args,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=limit,
        )
    except FileNotFoundError:
        raise Refuse("need_ffmpeg_and_ffprobe") from None
    except subprocess.TimeoutExpired:
        raise Refuse("timeout") from None
    require(p.returncode == 0, "decoder")
    return p.stdout


@dataclass(frozen=True)
class Video:
    samples: tuple[bytes, ...]
    tick: Fraction
    origin: int
    step: int | None
    geometry: tuple
    colors: tuple

    def public(self):
        return {
            "frames": len(self.samples),
            "size": list(self.geometry[:2]),
            "format": self.geometry[2],
            "t0_seconds": str(self.origin * self.tick),
            "seconds_per_frame": str(self.step * self.tick) if self.step else None,
        }


def signature(file):
    st = file.stat()
    return (st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns)


def local_video(file):
    v = Path(file)
    require(v.is_file() and not v.is_symlink(), "local_file")
    v = v.resolve(strict=True)
    require(
        v.suffix.lower() == ".mp4" and 0 < v.stat().st_size <= 64 * 1024**3, "mp4_limit"
    )
    return v


def read_video(file):
    path = local_video(file)
    before = signature(path)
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
        str(path),
    ]
    info = json.loads(
        tool(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "v",
                "-show_entries",
                "stream=codec_name,width,height,pix_fmt,color_range,color_primaries,color_space,color_transfer",
                "-of",
                "json",
                *source,
            ],
            30,
        )
    )
    tracks = info.get("streams", [])
    require(len(tracks) == 1, "one_video_track")
    v = tracks[0]
    fmt = v.get("pix_fmt", "")
    width = v["width"]
    height = v["height"]
    require(v.get("codec_name") in ("h264", "hevc", "av1", "vp9", "mpeg4"), "codec")
    require(
        bool(re.fullmatch(FORMATS, fmt)) and 0 < width <= 8192 and 0 < height <= 8192,
        "format",
    )
    raw = tool(
        [
            "ffmpeg",
            "-nostdin",
            "-hide_banner",
            "-loglevel",
            "error",
            "-xerror",
            "-threads",
            "1",
            "-copyts",
            "-noautorotate",
            *source,
            "-map",
            "0:v:0",
            "-pix_fmt",
            "+" + fmt,
            "-c:v",
            "rawvideo",
            "-fps_mode",
            "passthrough",
            "-enc_time_base:v",
            "demux",
            "-threads:v",
            "1",
            "-frames:v",
            str(MAX_FRAMES + 1),
            "-f",
            "framehash",
            "-hash",
            "sha256",
            "-",
        ]
    )
    require(signature(path) == before, "changed")
    tick = origin = last = delta = None
    uniform = True
    values = []
    size = None
    for line in raw.splitlines():
        if line.startswith(b"#tb 0:"):
            tick = Fraction(line.partition(b":")[2].strip().decode("ascii"))
        elif line and not line.startswith(b"#"):
            stream, dts, ts, dur, num, encoded = [i.strip() for i in line.split(b",")]
            require(stream == b"0" and len(encoded) == 64, "hash_frame")
            pts = int(ts)
            if last is None:
                origin = pts
                size = int(num)
            else:
                step = pts - last
                if delta is None:
                    delta = step
                if step != delta or step <= 0:
                    uniform = False
            require(int(num) == size, "shape_change")
            last = pts
            values.append(bytes.fromhex(encoded.decode("ascii")))
    require(
        tick is not None and tick > 0 and 0 < len(values) <= MAX_FRAMES, "decoded_count"
    )
    return Video(
        tuple(values),
        tick,
        origin,
        delta if uniform else None,
        (width, height, fmt),
        tuple(
            v.get(k)
            for k in ("color_range", "color_primaries", "color_space", "color_transfer")
        ),
    )


def occurrence(hay, needle):
    """Count overlapping occurrences in linear time. Never pick a winner in a tie."""
    if not needle or len(hay) < len(needle):
        return (0, None)
    count = 0
    start = None
    j = 0
    back = [0] * len(needle)
    for i in range(1, len(needle)):
        while j and needle[i] != needle[j]:
            j = back[j - 1]
        if needle[i] == needle[j]:
            j += 1
        back[i] = j
    j = 0
    for i, value in enumerate(hay):
        while j and needle[j] != value:
            j = back[j - 1]
        if needle[j] == value:
            j += 1
            if j == len(needle):
                count += 1
                start = i - j + 1
                j = back[j - 1]
    return count, start if count == 1 else None


def compare(source, clip, start, n, fps=None):
    a, b = source.samples, clip.samples
    require(
        type(start) is int and type(n) is int and 0 <= start < start + n <= len(a),
        "range",
    )
    require(clip.geometry == source.geometry, "different_geometry")
    expected = a[start : start + n]
    clock = bool(
        source.origin == 0
        and clip.origin == 0
        and source.step
        and clip.step
        and source.tick * source.step == clip.tick * clip.step
    )
    rate_match = (
        None
        if fps is None
        else bool(source.step and source.step * source.tick * fps == 1)
    )
    tags = source.colors == clip.colors
    first_hits, anchor = occurrence(a, b[:1])
    count, found = occurrence(a, b)
    slots, loc = occurrence(b, expected)
    multiplicity, _ = occurrence(a, expected)
    exact = b == expected
    prefix = b[:n] == expected
    different = next((i for i, (v, w) in enumerate(zip(b, expected)) if v != w), None)
    if different is None and len(b) != n:
        different = min(n, len(b))
    basis = (
        "unique_run"
        if found is not None
        else "first_frame_only"
        if anchor is not None
        else "unresolved"
    )
    first = found if found is not None else anchor
    if exact:
        if count != 1:
            status = "multiple_locations"
        elif rate_match is False:
            status = "check_source_fps"
        elif not clock:
            status = "check_timing"
        elif not tags:
            status = "check_color_metadata"
        else:
            status = "exact"
    elif count > 1 or slots > 1:
        status = "multiple_locations"
    elif prefix:
        status = "extra_tail"
    elif loc is not None:
        status = "extra_head" if loc + n == len(b) else "extra_both"
    elif found is not None and found != start:
        status = "early" if found < start else "late"
    elif len(b) < n and b == expected[: len(b)]:
        status = "short"
    else:
        status = "review_pixels"
    return dict(
        status=status,
        source=source.public(),
        clip=clip.public(),
        requested_start=start,
        requested_frames=n,
        delta_frames=len(b) - n,
        first_equal=b[0] == expected[0],
        prefix_equal=prefix,
        whole_equal=exact,
        first_difference=different,
        clock_equal=clock,
        declared_fps=str(fps) if fps is not None else None,
        source_matches_declared_fps=rate_match,
        color_tags_equal=tags,
        first_frame_matches=first_hits,
        full_clip_matches=count,
        first_source_frame=first,
        first_source_basis=basis,
        offset_frames=first - start if first is not None else None,
        expected_in_source=multiplicity,
        expected_in_clip=slots,
        expected_at=loc,
    )


def count(v):
    require(isinstance(v, str) and bool(re.fullmatch(r"[0-9]{1,7}", v)), "integer")
    return int(v)


def rate(v):
    require(isinstance(v, str) and re.fullmatch(r"[0-9]{1,4}(\.[0-9]{1,8})?", v), "fps")
    parsed = Fraction(v)
    require(0 < parsed <= 1000, "fps")
    return parsed


def batch_file(root, name):
    require(
        isinstance(name, str)
        and 0 < len(name) <= 4096
        and not any(ord(c) < 32 or c in "\\:" for c in name)
        and not name.startswith("/"),
        "relative_path",
    )
    require(
        all(part not in ("", ".", "..") for part in name.split("/")), "relative_path"
    )
    p = root
    for part in name.split("/"):
        p = p / part
        require(not p.is_symlink(), "relative_path")
    require(p.resolve(strict=True).is_relative_to(root), "relative_path")
    return p


def batches(manifest):
    require(
        manifest.is_file()
        and not manifest.is_symlink()
        and manifest.stat().st_size <= 1_048_576,
        "manifest",
    )
    root = manifest.resolve().parent
    with manifest.open(encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        require(reader.fieldnames in (list(FIELDS), [*FIELDS, "fps"]), "header")
        rows = []
        for r in reader:
            require(
                len(rows) < MAX_ROWS and set(r) == set(reader.fieldnames),
                "batch_size_or_columns",
            )
            src = batch_file(root, r["source"])
            clip = batch_file(root, r["clip"])
            rows.append(
                (
                    src,
                    clip,
                    count(r["start"]),
                    count(r["frames"]),
                    rate(r["fps"]) if "fps" in r else None,
                )
            )
        require(rows, "empty")
        return rows


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", nargs="?", type=Path)
    parser.add_argument("clip", nargs="?", type=Path)
    parser.add_argument("--start", help="First source frame, starting at zero")
    parser.add_argument("--frames", help="Number of source frames to compare")
    parser.add_argument("--fps", help="Optional expected source frame rate, e.g. 30")
    parser.add_argument(
        "--manifest",
        type=Path,
        help="CSV with source,clip,start,frames or source,clip,start,frames,fps. Use relative paths, one source per block.",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Machine-readable report without paths, hashes or images",
    )
    args = parser.parse_args(argv)
    direct = [args.source, args.clip, args.start, args.frames]
    report = []
    code = 0
    try:
        if args.manifest:
            require(args.fps is None and all(x is None for x in direct), "mixed_args")
            jobs = batches(args.manifest)
        else:
            require(all(x is not None for x in direct), "need_source_clip_start_frames")
            jobs = [
                (
                    args.source,
                    args.clip,
                    count(args.start),
                    count(args.frames),
                    rate(args.fps) if args.fps is not None else None,
                )
            ]
        previous = None
        ref = None
        for i, (src, clip, start, n, fps) in enumerate(jobs, 1):
            try:
                p = local_video(src)
                key = (p, signature(p))
                if previous != key:
                    ref = read_video(p)
                    previous = key
                item = compare(ref, read_video(clip), start, n, fps)
                require(signature(p) == key[1], "changed")
                if item["status"] != "exact":
                    code = max(code, 1)
            except (Refuse, OSError, ValueError, KeyError, ZeroDivisionError) as e:
                item = {
                    "status": "unavailable",
                    "reason": str(e) if isinstance(e, Refuse) else "input",
                }
                code = 2
            report.append({"row": i, **item})
    except (Refuse, OSError, ValueError, csv.Error) as e:
        report = [
            {
                "row": 0,
                "status": "unavailable",
                "reason": str(e) if isinstance(e, Refuse) else "input",
            }
        ]
        code = 2
    if args.json:
        print(
            json.dumps(
                {"schema": 1, "results": report},
                ensure_ascii=True,
                separators=(",", ":"),
            )
        )
    else:
        for item in report:
            if "reason" in item:
                print(item["row"], "unavailable", item["reason"])
                continue
            x = item
            print(
                x["row"],
                x["status"],
                "| start",
                x["requested_start"],
                "| first source index",
                x["first_source_frame"]
                if x["first_source_frame"] is not None
                else "unknown",
                "(" + x["first_source_basis"] + ")",
                "| frames",
                x["clip"]["frames"],
                "/",
                x["requested_frames"],
                "| expected interval starts at clip index",
                x["expected_at"]
                if x["expected_at"] is not None
                else "not unique or absent",
                "| clock",
                "matches" if x["clock_equal"] else "review",
                "| declared fps",
                {None: "not supplied", True: "matches", False: "review"}[
                    x["source_matches_declared_fps"]
                ],
            )
    return code


if __name__ == "__main__":
    sys.exit(main())
