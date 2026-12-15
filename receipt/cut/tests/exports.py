# SPDX-License-Identifier: Apache-2.0
"""Produce two 30 fps exports in a new directory using a direct or 25 fps route."""

from pathlib import Path
import argparse
import json
import hashlib
import subprocess
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from generate import counter  # noqa: E402


def create(folder):
    folder.mkdir(exist_ok=False)
    src = HERE.parent / "examples/A-source.mp4"
    if counter(src) != list(range(120)):
        raise ValueError("Source counter changed")
    data = {}
    for i, filters in enumerate(["fps=30", "fps=25,fps=30"], start=1):
        target = folder / f"export-{i}.mp4"
        subprocess.run(
            [
                "ffmpeg",
                "-hide_banner",
                "-loglevel",
                "error",
                "-nostdin",
                "-xerror",
                "-n",
                "-ss",
                "1",
                "-i",
                str(src),
                "-t",
                "1",
                "-vf",
                filters,
                "-an",
                "-c:v",
                "libx264",
                "-threads:v",
                "1",
                "-pix_fmt",
                "yuv420p",
                str(target),
            ],
            check=True,
            timeout=30,
        )
        ids = counter(target)
        # The two expected sequences below are observations with FFmpeg 8.1.
        # No frames are selected, inserted or removed in Python.
        reference = list(range(30, 60))
        if i == 2:
            for k in range(3, 30, 6):
                reference[k] -= 1
        if ids != reference:
            raise ValueError(
                f"Review this build's fps rounding before comparing. Got {ids}"
            )
        data[target.name] = dict(
            filters=filters,
            ids=ids,
            sha256=hashlib.sha256(target.read_bytes()).hexdigest(),
        )
    (folder / "exports.json").write_text(
        json.dumps(data, indent=2) + "\n", encoding="utf8"
    )
    return data


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    print(create(p.parse_args().folder))
