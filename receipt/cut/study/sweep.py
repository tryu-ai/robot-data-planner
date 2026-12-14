# SPDX-License-Identifier: Apache-2.0
"""Run the predefined stream-copy study on synthetic video or a pinned local public sample.
Requires FFmpeg, ffprobe and Python 3.10+. Only the public study needs PyArrow and five local files.
This script never fetches from the network. Do not supply untrusted media. Use a new output directory.
"""

from pathlib import Path
from fractions import Fraction
import csv, sys, hashlib, json, subprocess, argparse, tempfile, collections, itertools, concurrent.futures

if not __debug__:
    raise RuntimeError("Use Python without -O")
EXE = ["ffmpeg", "-nostdin", "-hide_banner", "-v", "error", "-xerror"]
DECODE = ["-threads", "1", "-protocol_whitelist", "file", "-f", "mov", "-noautorotate"]
ENC = (
    [("h264", g, 0) for g in (1, 2, 12, 30, 60)]
    + [("h264", g, 2) for g in (12, 30, 60)]
    + [("hevc", g, 2) for g in (12, 30)]
    + [("av1", g, None) for g in (16, 32)]
)


def run(command):
    v = subprocess.run(command, capture_output=True, timeout=150)
    if v.returncode:
        raise ValueError(
            "local process returned "
            + str(v.returncode)
            + " "
            + v.stderr.decode(errors="replace")[-240:]
        )
    return v.stdout


def unique_label(kind, gop, b):
    return f"{kind}-g{gop}" + (f"-b{b}" if b is not None else "")


def generate(path, kind, gop, b):
    # Eight black or white bits on a black strip are an input-frame counter, independent of container timestamps.
    bars = ["drawbox=x=0:y=0:w=256:h=34:color=black:t=fill"]
    for i in range(8):
        bars.append(
            f"drawbox=x={6 + i * 31}:y=5:w=23:h=23:color=white:t=fill:enable='eq(mod(floor(n/{1 << i}),2),1)'"
        )
    if kind == "h264":
        enc = [
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-bf",
            str(b),
            "-x264-params",
            "scenecut=0:open-gop=0",
            "-crf",
            "21",
        ]
    elif kind == "hevc":
        enc = [
            "-c:v",
            "libx265",
            "-preset",
            "veryfast",
            "-bf",
            str(b),
            "-x265-params",
            "pools=none:frame-threads=1:scenecut=0:open-gop=0:log-level=error",
            "-crf",
            "21",
            "-tag:v",
            "hvc1",
        ]
    elif kind == "av1":
        enc = [
            "-c:v",
            "libsvtav1",
            "-preset",
            "10",
            "-crf",
            "32",
            "-svtav1-params",
            "lp=2",
        ]
    else:
        raise ValueError(kind)
    run(
        EXE
        + [
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=256x144:rate=30:duration=4",
            "-vf",
            ",".join(bars),
            "-frames:v",
            "120",
            "-pix_fmt",
            "yuv420p",
            *enc,
            "-g",
            str(gop),
            "-threads",
            "1",
            "-n",
            str(path),
        ]
    )


def counter(path):
    raw = run(
        EXE
        + DECODE
        + [
            "-i",
            str(path),
            "-map",
            "0:v:0",
            "-vf",
            "crop=256:2:0:14,format=gray",
            "-threads:v",
            "1",
            "-fps_mode",
            "passthrough",
            "-f",
            "rawvideo",
            "-",
        ]
    )
    assert not len(raw) % 512
    ids = []
    for frame in range(0, len(raw), 512):
        id = 0
        for i in range(8):
            px = raw[frame + 11 + 31 * i : frame + 21 + 31 * i]
            m = sum(px) / len(px)
            assert m < 50 or m > 205, (frame, i, m)
            id += int(m > 128) << i
        ids.append(id)
    return ids


def frames(path):
    raw = run(
        EXE
        + ["-copyts"]
        + DECODE
        + [
            "-i",
            str(path),
            "-map",
            "0:v:0",
            "-pix_fmt",
            "yuv420p",
            "-c:v",
            "rawvideo",
            "-fps_mode",
            "passthrough",
            "-enc_time_base:v",
            "demux",
            "-threads:v",
            "1",
            "-f",
            "framehash",
            "-hash",
            "sha256",
            "-",
        ]
    ).decode()
    tb = next(
        Fraction(l.split(":")[1].strip())
        for l in raw.splitlines()
        if l.startswith("#tb 0:")
    )
    result = []
    pts = []
    for l in raw.splitlines():
        if not l or l.startswith("#"):
            continue
        idx, dts, p, dur, size, h = map(str.strip, l.split(","))
        assert int(idx) == 0 and len(h) == 64
        pts.append(int(p) * tb)
        result.append(h)
    assert result and len(pts) == len(result)
    return result, pts


def keyframes(path, source_pts):
    lines = run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-threads",
            "1",
            "-protocol_whitelist",
            "file",
            "-f",
            "mov",
            "-show_streams",
            "-show_frames",
            "-show_entries",
            "frame=key_frame,pts:stream=time_base,codec_name,width,height,pix_fmt",
            "-of",
            "json",
            str(path),
        ]
    )
    obj = json.loads(lines)
    s = obj["streams"][0]
    tb = Fraction(s["time_base"])
    frm = obj["frames"]
    assert s["pix_fmt"] == "yuv420p" and [int(x["pts"]) * tb for x in frm] == source_pts
    return [i for i, t in enumerate(frm) if t["key_frame"]], s


def clip(src, dest, start, l, dur, a, method):
    if method == "copy":
        # Stream-copy options mirror the pinned issue's command. No imported dataset converter.
        run(
            EXE
            + [
                "-ss",
                f"{a:.6f}",
                *DECODE,
                "-i",
                str(src),
                "-t",
                f"{dur:.6f}",
                "-c",
                "copy",
                "-avoid_negative_ts",
                "1",
                "-n",
                str(dest),
            ]
        )
    elif method == "control":
        run(
            EXE
            + DECODE
            + [
                "-i",
                str(src),
                "-map",
                "0:v:0",
                "-vf",
                f"trim=start_frame={start}:end_frame={start + l},setpts=PTS-STARTPTS",
                "-pix_fmt",
                "yuv420p",
                "-c:v",
                "libx264",
                "-preset",
                "ultrafast",
                "-crf",
                "0",
                "-threads:v",
                "1",
                "-fps_mode",
                "passthrough",
                "-n",
                str(dest),
            ]
        )
    else:
        raise ValueError(method)


def digest(seq):
    return hashlib.sha256("".join(seq).encode()).hexdigest()


def check_series(src, tag, fps, cuts, temp, out, method="copy"):
    hashes, pts = frames(src)
    keys, info = keyframes(src, pts)
    synthetic = fps == 30
    if synthetic:
        assert (
            len(pts) == 120
            and counter(src) == list(range(120))
            and len(set(hashes)) == 120
        )
    occurrences = collections.defaultdict(list)
    for i, h in enumerate(hashes):
        occurrences[h].append(i)
    grid_ok = all(t * fps == i for i, t in enumerate(pts))
    meta = dict(
        tag=tag,
        frames=len(pts),
        fps=fps,
        unique=len(occurrences),
        source_grid=grid_ok,
        key_indices=keys,
        stream=info,
        method=method,
        decoded_sha=digest(hashes),
        encoded_sha=hashlib.sha256(src.read_bytes()).hexdigest(),
    )
    rows = []
    for ep, start, n, a, dur in cuts:
        expected = hashes[start : start + n]
        assert start >= 0 and len(expected) == n and dur > 0
        item = dict(
            source=tag,
            id=ep,
            method=method,
            fps=fps,
            start=start,
            length=n,
            declared_s=f"{a:.6f}",
            duration_s=f"{dur:.6f}",
            on_grid=abs(a * fps - start) < 1e-6 and abs(dur * fps - n) < 1e-6,
            key=start in keys,
        )
        target = temp / "trial.mp4"
        try:
            clip(src, target, start, n, dur, a, method)
            raw, stamp = frames(target)
            offsets = occurrences.get(raw[0], [])
            full = [s for s in offsets if hashes[s : s + len(raw)] == raw]
            exact_count = len(raw) == n
            same = expected == raw
            prefix = expected == raw[:n]
            if synthetic:
                numbered = counter(target)
                assert len(numbered) == len(raw) and all(
                    num in range(120) and hashes[num] == h
                    for num, h in zip(numbered, raw)
                )
            first_bad = next(
                (
                    j
                    for j, (x, y) in enumerate(itertools.zip_longest(raw, expected))
                    if x != y
                ),
                None,
            )
            item.update(
                actual=len(raw),
                count_ok=exact_count,
                first_ok=raw[0] == expected[0],
                prefix_ok=prefix,
                whole_ok=same,
                first_difference=first_bad,
                first_matches=len(offsets),
                full_matches=len(full),
                source_at_zero=full[0] if len(full) == 1 else None,
                frame_delta=full[0] - start if len(full) == 1 else None,
                aligned_pts=all(t * fps == i for i, t in enumerate(stamp)),
                constant_step=all(
                    (t - stamp[0]) * fps == i for i, t in enumerate(stamp)
                ),
                t0=str(stamp[0]),
                clip_sha=digest(raw),
                expected_sha=digest(expected),
                error="",
            )
        except Exception as exc:
            item["error"] = type(exc).__name__
            print(
                "Check failed:", tag, ep, type(exc).__name__, str(exc)[:200], flush=True
            )
        finally:
            target.unlink(missing_ok=True)
        rows.append(item)
    result = {"metadata": meta, "trials": rows}
    (out / (tag + "-" + method + ".json")).write_text(
        json.dumps(result, indent=2) + "\n"
    )
    print(
        tag,
        method,
        len(rows),
        "keys",
        len(keys),
        "ok",
        sum(q.get("whole_ok", False) for q in rows),
        "errors",
        sum(bool(q["error"]) for q in rows),
        flush=True,
    )
    return result


def synthetic(cfg, out):
    tag = unique_label(*cfg)
    with tempfile.TemporaryDirectory() as folder:
        p = Path(folder)
        src = p / "source.mp4"
        generate(src, *cfg)
        starts = [(i, i, 30, i / 30, 1.0) for i in range(60)]
        result = [check_series(src, tag, 30, starts, p, out)]
        if cfg == ("h264", 30, 0):
            result.append(check_series(src, tag, 30, starts, p, out, "control"))
        return result


def public(config, out):
    src, tag, samples = config
    with tempfile.TemporaryDirectory() as d:
        return [check_series(src, tag, 10, samples, Path(d), out)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--public",
        type=Path,
        help="Use previously verified public files from this folder in place of synthetic video.",
    )
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--jobs", choices=[1, 2], type=int, default=1)
    parser.add_argument(
        "--one", action="store_true", help="Synthetic smoke test: H.264 g=30 b=0."
    )
    args = parser.parse_args()
    if args.public:
        if args.one:
            parser.error("Unsupported combination")
        from fixture_ids import samples

        runs = samples(args.public)
        func = public
    else:
        func = synthetic
        runs = [("h264", 30, 0)] if args.one else ENC
    out = args.out
    out.mkdir(exist_ok=False)
    versions = {
        prog: run([prog, "-version"]).decode().splitlines()[0]
        for prog in ("ffmpeg", "ffprobe")
    }
    (out / "versions.json").write_text(json.dumps(versions, indent=2) + "\n")
    results = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.jobs) as pool:
        tasks = [pool.submit(func, v, out) for v in runs]
        for f in tasks:
            results.extend(f.result())
    rows = [r for group in results for r in group["trials"]]
    fields = list(dict.fromkeys(k for r in rows for k in r))
    with (out / "trials.csv").open("w", newline="") as handle:
        w = csv.DictWriter(handle, fields, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
    return 1 if any(r["error"] for r in rows) else 0


if __name__ == "__main__":
    sys.exit(main())
