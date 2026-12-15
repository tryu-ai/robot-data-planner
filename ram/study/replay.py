"""Generate a CPU-only storage accounting fixture with optional video decoding.

One synthetic camera. Frames enter a shuffle buffer in groups. A new group
is decoded when its first member is needed. Frames are sampled without
replacement. The latest complete group and last output remain referenced.
The demo models ownership only. No GPU, model, training loop or network.
"""

from __future__ import annotations
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from framehold import measure  # noqa: E402

FRAME = 128 * 192 * 3
COUNT = 1152
DEFAULT = (192, 96, 7)
GRID = [
    (n, cap, seed)
    for n, cap in [(192, 96), (192, 24), (48, 96), (12, 96)]
    for seed in (7, 71, 2026)
]


def schedule(n, cap, seed):
    """Record the IDs to admit and the slot to remove. IDs start at zero."""
    rng = np.random.default_rng(seed)
    for step in range(1, COUNT + 1):
        slots = min(cap, cap // 4 + step - 1)
        admitted = slots + step - 1
        yield admitted, int(rng.integers(slots))


def decode(n, video):
    if video is None:
        return np.empty((n, 128, 192, 3), np.uint8)
    from torchcodec.decoders import VideoDecoder

    decoder = VideoDecoder(
        str(video), device="cpu", dimension_order="NHWC", num_ffmpeg_threads=1
    )
    batch = decoder.get_frames_at(indices=np.arange(n)).data.numpy()
    assert batch.dtype == np.uint8 and batch.shape == (n, 128, 192, 3)
    return batch


def frames(n, video, detached):
    while True:
        batch = decode(n, video)
        # Each selected source frame occurs once per group here.
        if detached:
            entries = [x.copy() for x in batch]
            del batch
        else:
            entries = list(batch)
            del batch
        yield entries
        del entries


def trials(config, detached, video, write=None):
    n, cap, seed = config
    supply = frames(n, video, detached)
    latest = None
    allocated = 0
    slots = []
    window = []
    digest = sha256()
    for step, (admitted, pick) in enumerate(schedule(*config), 1):
        while allocated < admitted:
            if allocated % n == 0:
                latest = next(supply)
            slots.append((allocated, latest[allocated % n]))
            allocated += 1
        out_key, out = slots[pick]
        tail = slots.pop()
        if pick < len(slots):
            slots[pick] = tail
        del tail
        if video is not None:
            digest.update(out.tobytes())
        # A is the shuffle buffer, B the latest loaded group plus the consumed output.
        stats = measure((entry for _, entry in slots), (*latest, out))
        if write is not None:
            stats.write(write, step)
        by_id = Counter(key // n for key, _ in slots)
        groups = set(by_id)
        current = (allocated - 1) // n
        assert len(slots) == stats.a_count and stats.a_logical == len(slots) * FRAME
        assert not stats.a_skipped and not stats.b_skipped
        assert stats.a_held == (len(slots) if detached else len(groups) * n) * FRAME
        expected = (
            (len(slots) - by_id[current])
            if detached
            else n * len(groups - {current, out_key // n})
        )
        assert stats.a_only == expected * FRAME
        window.append(
            [step, allocated, pick, stats.a_logical, stats.a_held, stats.a_only]
        )
    return window, digest.hexdigest() if video is not None else None


def collect(video, full, folder):
    folder.mkdir(exist_ok=True, parents=True)
    summary = []
    for config in GRID if full else (DEFAULT,):
        n, cap, seed = config
        runs = []
        for detached in (False, True):
            label = "copied" if detached else "views"
            if config == DEFAULT:
                with (folder / f"{label}.csv").open(
                    "w", encoding="utf8", newline=""
                ) as f:
                    rows, check = trials(config, detached, video, f)
            else:
                rows, check = trials(config, detached, video)
            runs.append((rows, check))
        (a, digest), (b, copied) = runs
        assert digest == copied and all(x[:4] == y[:4] for x, y in zip(a, b))
        if config == DEFAULT:
            assert a[678][3:] == [7004160, 70778880, 56623104]
            assert b[678][3:] == [7004160, 7004160, 6635520]
            page = {
                "size": n,
                "cap": cap,
                "seed": seed,
                "bytes": FRAME,
                "steps": [[x[1], x[2]] for x in a],
            }
            (folder / "moves.json").write_text(
                json.dumps(page, separators=(",", ":")) + "\n", encoding="utf-8"
            )
        summary.append(
            dict(
                group=n,
                cap=cap,
                seed=seed,
                steps=len(a),
                maximum_bytes=max(x[4] for x in a),
                detached_maximum_bytes=max(y[4] for y in b),
                served_sha256=digest,
            )
        )
    dest = folder / ("decoded.json" if video else "synthetic.json")
    dest.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print("Checked", len(summary) * COUNT * 2, "snapshots ·", dest.name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=HERE / "rerun")
    parser.add_argument(
        "--video", type=Path, help="A trusted, generated 192-frame 192 × 128 video"
    )
    parser.add_argument(
        "--full",
        action="store_true",
        help="Check 12 combinations, each with views and copies",
    )
    args = parser.parse_args()
    if not __debug__:
        raise SystemExit("Use regular Python with assertions enabled.")
    collect(args.video, args.full, args.output)
