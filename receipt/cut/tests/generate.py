# SPDX-License-Identifier: Apache-2.0
"""Create two deliberately different H.264 stream-copy examples. No third-party media."""

import argparse, json, hashlib, tempfile, subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
FF = ["ffmpeg", "-nostdin", "-hide_banner", "-v", "error", "-xerror"]


def run(command):
    return subprocess.check_output(command, timeout=50)


def counter(file):
    b = run(
        FF
        + [
            "-threads",
            "1",
            "-i",
            str(file),
            "-map",
            "0:v:0",
            "-vf",
            "crop=256:2:0:28,format=gray",
            "-threads:v",
            "1",
            "-fps_mode",
            "passthrough",
            "-f",
            "rawvideo",
            "-",
        ]
    )
    if not b or len(b) % 512:
        raise ValueError("counter strip")
    result = []
    for offset in range(0, len(b), 512):
        word = 0
        for bit in range(8):
            x = offset + 34 + bit * 26
            samples = b[x - 4 : x + 5]
            if max(samples) < 138:
                continue
            if min(samples) < 183:
                raise ValueError("unclear bit")
            word += 1 << bit
        result.append(word)
    return result


def generate(dest):
    dest.mkdir(exist_ok=False)
    info = {}
    with tempfile.TemporaryDirectory() as tmp:
        raw = Path(tmp) / "frame.rgba"
        with raw.open("wb") as f:
            subprocess.run(
                ["node", str(HERE / "signal.cjs")], stdout=f, check=True, timeout=35
            )
        if raw.stat().st_size != 120 * 512 * 288 * 4:
            raise ValueError("input length")
        for name, gop, bframes in [("A", 28, 0), ("B", 30, 2)]:
            src = dest / (name + "-source.mp4")
            clip = dest / (name + "-clip.mp4")
            run(
                FF
                + [
                    "-f",
                    "rawvideo",
                    "-pix_fmt",
                    "rgba",
                    "-s",
                    "512x288",
                    "-r",
                    "30",
                    "-i",
                    str(raw),
                    "-frames:v",
                    "120",
                    "-pix_fmt",
                    "yuv420p",
                    "-vcodec",
                    "libx264",
                    "-g",
                    str(gop),
                    "-bf",
                    str(bframes),
                    "-x264-params",
                    "scenecut=0:open-gop=0:b-adapt=0",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "17",
                    "-threads:v",
                    "1",
                    "-n",
                    str(src),
                ]
            )
            run(
                FF
                + [
                    "-ss",
                    "1.000000",
                    "-i",
                    str(src),
                    "-t",
                    "1.000000",
                    "-c",
                    "copy",
                    "-avoid_negative_ts",
                    "1",
                    "-n",
                    str(clip),
                ]
            )
            seq = counter(clip)
            if (
                counter(src) != list(range(120))
                or len(seq) != 32
                or seq.count(30) != 1
                or seq.index(30) != (2 if name == "A" else 0)
                or seq[seq.index(30) :][:30] != list(range(30, 60))
            ):
                raise ValueError(
                    f"Unexpected encoding behavior. Check your version. {seq}"
                )
            info[name] = {
                "gop": gop,
                "maxB": bframes,
                "ids": seq,
                "sha256": {
                    p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                    for p in (src, clip)
                },
            }
    (dest / "ids.json").write_text(json.dumps(info, indent=2) + "\n", encoding="utf8")
    return info


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path, help="A new local folder")
    for k, v in generate(p.parse_args().directory).items():
        print(k, v["ids"])
