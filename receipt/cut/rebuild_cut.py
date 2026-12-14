#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Preview verified replacement candidates. Only --write-to NEW_FOLDER writes video.

Use trusted local CSV and media only. Rebuild from a unique, complete run of
matching decoded frames in a clip. Keep originals. Numbered files are references,
not a dataset conversion. See README for codec and metadata limitations.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_cut as cc  # noqa: E402

MiB = 1024**2


def supported(file):
    probe = cc.tool(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "stream=codec_type,field_order,sample_aspect_ratio,pix_fmt,closed_captions:stream_side_data=side_data_type",
            "-of",
            "json",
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
        ],
        30,
    )
    items = json.loads(probe).get("streams", [])
    cc.require(len(items) == 1 and items[0].get("codec_type") == "video", "video_only")
    stream = items[0]
    cc.require(
        stream.get("sample_aspect_ratio") in (None, "1:1")
        and stream.get("field_order") in (None, "unknown", "progressive")
        and not stream.get("closed_captions")
        and not stream.get("side_data_list"),
        "display_metadata",
    )


def candidate(reference, clip, start, n, rate):
    item = cc.compare(reference, clip, start, n, rate)
    cc.require(item["source_matches_declared_fps"] is not False, "source_fps")
    if item["status"] == "exact":
        return None
    cc.require(
        item["status"] in ("extra_head", "extra_tail", "extra_both"), "not_extra_frames"
    )
    cc.require(item["expected_in_source"] == item["expected_in_clip"] == 1, "ambiguous")
    cc.require(item["color_tags_equal"], "color_tags")
    w, h, fmt = reference.geometry
    cc.require(
        fmt == "yuv420p" and w % 2 == h % 2 == 0 and w * h <= 4096 * 2160,
        "need_even_yuv420p",
    )
    cc.require(reference.origin == 0 and reference.step and n >= 2, "source_clock")
    fps = 1 / (reference.tick * reference.step)
    cc.require(
        1 <= fps <= 240 and fps.numerator <= 1_000_000 and fps.denominator <= 100_000,
        "source_clock",
    )
    first = item["expected_at"]
    cc.require(
        first is not None
        and clip.samples[first : first + n] == reference.samples[start : start + n],
        "interval",
    )
    return first, fps


def encode(file, out, first, n, fps, limited, budget):
    # Number in presentation order. Reset every timestamp to the source grid.
    video_filter = (
        f"trim=start_frame={first}:end_frame={first + n},"
        f"settb={fps.denominator}/{fps.numerator},setpts=N"
    )
    args = [
        "ffmpeg",
        "-nostdin",
        "-v",
        "error",
        "-hide_banner",
        "-xerror",
        "-n",
        "-protocol_whitelist",
        "file",
        "-f",
        "mov",
        "-enable_drefs",
        "0",
        "-use_absolute_path",
        "0",
        "-noautorotate",
        "-threads",
        "1",
        "-i",
        str(file),
        "-map",
        "0:v:0",
        "-an",
        "-sn",
        "-dn",
        "-map_metadata",
        "-1",
        "-map_metadata:s:v",
        "-1",
        "-map_chapters",
        "-1",
        "-vf",
        video_filter,
        "-pix_fmt",
        "+yuv420p",
        "-c:v",
        "libx264",
        "-threads:v",
        "1",
        "-preset",
        "veryfast",
        "-crf",
        "0",
        "-g",
        "12",
        "-bf",
        "0",
        "-a53cc",
        "0",
        "-udu_sei",
        "0",
        "-fps_mode",
        "cfr",
        "-r",
        str(fps),
        "-enc_time_base:v",
        "filter",
        "-video_track_timescale",
        str(fps.numerator),
        "-frames:v",
        str(n),
        "-fs",
        str(budget),
    ]
    if limited:
        args += ["-movflags", "+write_colr"]
    cc.tool(args + ["-f", "mp4", str(out)])
    cc.require(0 < out.stat().st_size <= budget, "storage_limit")


def run(jobs, folder, limit):
    if folder is not None:
        cc.require(not folder.exists() and not folder.is_symlink(), "choose_new_folder")
        folder.mkdir(mode=0o700)
        folder = folder.resolve(strict=True)
    ref = None
    previous = None
    total = 0
    code = 0
    for i, (source, path, start, n, rate) in enumerate(jobs, 1):
        result = {"row": i}
        try:
            a, b = cc.local_video(source), cc.local_video(path)
            key = (a, cc.signature(a))
            mark = cc.signature(b)
            if key != previous:
                ref = cc.read_video(a)
                previous = key
            clip = cc.read_video(b)
            proposed = candidate(ref, clip, start, n, rate)
            cc.require(cc.signature(a) == key[1] and cc.signature(b) == mark, "changed")
            if proposed is None:
                result.update(status="already_exact")
            else:
                first, fps = proposed
                supported(a)
                supported(b)
                result.update(start_in_clip=first, frames=n, fps=str(fps))
                if folder is None:
                    result.update(status="candidate")
                else:
                    budget = min(
                        limit - total, shutil.disk_usage(folder).free - 128 * MiB
                    )
                    cc.require(budget > 0, "storage_limit")
                    with tempfile.TemporaryDirectory(dir=folder) as stage:
                        dest = folder / f"row-{i:04d}.mp4"
                        tmp = Path(stage) / "candidate.mp4"
                        encode(b, tmp, first, n, fps, ref.colors[0] == "tv", budget)
                        check = cc.compare(ref, cc.read_video(tmp), start, n, rate)
                        cc.require(check["status"] == "exact", "verification")
                        supported(tmp)
                        cc.require(
                            cc.signature(a) == key[1] and cc.signature(b) == mark,
                            "changed",
                        )
                        size = tmp.stat().st_size
                        # Same-volume hard link. An existing name is never replaced.
                        os.link(tmp, dest)
                        total += size
                        result.update(status="verified_copy", bytes=size)
        except (
            OSError,
            cc.Refuse,
            ValueError,
            KeyError,
            ZeroDivisionError,
            TypeError,
        ) as exc:
            reason = str(exc) if isinstance(exc, cc.Refuse) else "local_io"
            result.update(status="no_copy", reason=reason)
            code = 1
        print(json.dumps(result, separators=(",", ":")), flush=True)
    return code


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "--manifest", type=Path, required=True, help="Same CSV as check_cut.py"
    )
    p.add_argument(
        "--write-to",
        type=Path,
        help="New private directory on a local filesystem with hard links. Omit to preview.",
    )
    p.add_argument(
        "--limit-mib",
        type=int,
        default=512,
        help="Maximum combined size of verified copies in MiB, 1-8192. Default 512.",
    )
    a = p.parse_args(argv)
    try:
        cc.require(1 <= a.limit_mib <= 8192, "storage_limit")
        return run(cc.batches(a.manifest), a.write_to, a.limit_mib * MiB)
    except (cc.Refuse, OSError, ValueError, csv.Error) as error:
        print(
            json.dumps(
                dict(
                    row=0,
                    status="no_copy",
                    reason=str(error) if isinstance(error, cc.Refuse) else "input",
                )
            )
        )
        return 2


if __name__ == "__main__":
    sys.exit(main())
