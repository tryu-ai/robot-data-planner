"""Audit requested starts AND the rows that follow, using an open LeRobot v3 reader.

    from window_check import inspect_windows
    result = inspect_windows(dataset, width=93)
    print(result)

This projects three integer columns. No media, prompts or task values are read.
It assumes consecutive offsets 0..width-1, no initial cut and a final cut of
'width' (one extra frame is deliberately left unused). Audit before wrapping.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from numbers import Integral

import numpy as np
from loaded_rows import (
    COLUMNS,
    MAX,
    Receipt,
    Unsupported,
    choose,
    inspect_loaded,
    number,
    spans,
    stream,
)

HIT = 1
CONFLICT = 2
SHADOW = 4
NO_MAP = object()


@dataclass(frozen=True)
class First:
    episode: int
    start_frame: int
    step: int
    requested_index: int
    missing: bool
    different_label: bool
    duplicate_key: bool


@dataclass(frozen=True)
class Windows:
    rows: Receipt
    width: int
    possible: int
    review: int
    after_start_only: int
    missing_keys: int
    different_labels: int
    duplicate_keys: int
    first: First | None

    @property
    def ok(self):
        return self.rows.ok and self.possible > 0 and self.review == 0

    def __str__(self):
        flag = "OK" if self.ok else "CHECK"
        return (
            f"{self.rows}\n{flag} | width {self.width} | {self.possible:,} starts | "
            f"{self.review:,} windows to check | {self.after_start_only:,} after step one only"
            f"\nKeys in selected episodes: {self.missing_keys:,} unresolved, "
            f"{self.different_labels:,} conflicting, {self.duplicate_keys:,} duplicated"
            + (f"\n{self.first}" if self.first is not None else "")
        )


def mapped(lookup, key):
    x = lookup.get(key, NO_MAP)
    if x is NO_MAP:
        return -1
    if type(x) is int and 0 <= x <= MAX:
        return x
    if not isinstance(x, Integral):
        raise Unsupported("mapping values must be integer row positions")
    return number(x)


def mark(frames, lookup, ids, low, high, base, flags, batch):
    pos = 0
    for episode, frame, index in stream(frames, COLUMNS, batch):
        physical = np.arange(pos, pos + len(index), dtype=np.int64)
        pos += len(index)
        # Without explicit episodes the sampler uses global positions directly.
        requested = physical if lookup is None else index
        slot = np.searchsorted(low, requested, side="right") - 1
        use = (slot >= 0) & (requested < high[slot])
        if not use.any():
            continue
        s = slot[use]
        g = requested[use]
        offset = g - low[s]
        wrong = (episode[use] != ids[s]) | (frame[use] != offset) | (index[use] != g)
        result = np.where(wrong, HIT | CONFLICT, HIT).astype(np.uint8)
        if lookup is not None:
            selected = np.fromiter(
                (mapped(lookup, k) for k in g.tolist()), dtype=np.int64, count=len(g)
            )
            result[selected != physical[use]] = SHADOW
        # A duplicate can straddle Arrow batch boundaries.
        np.bitwise_or.at(flags, base[s] + offset, result)
    if pos != len(frames):
        raise Unsupported("visible table changed during the audit")


def flag_counts(flags, chunk=65536):
    result = np.zeros(8, dtype=np.int64)
    for p in range(0, len(flags), chunk):
        result += np.bincount(flags[p : p + chunk], minlength=8)
    return result


def summarize(receipt, ids, lengths, low, flags, width):
    p = 0
    possible = 0
    starts = 0
    total = 0
    first = None
    for i, length, a in zip(ids, lengths, low, strict=True):
        n = int(length) - width
        block = flags[p : p + length]
        p += int(length)
        if n <= 0:
            continue
        possible += n
        if not np.any(block[:-1] != HIT):
            continue
        bad = block != HIT
        prefix = np.r_[0, np.cumsum(bad, dtype=np.int64)]
        total += int(np.count_nonzero(prefix[width:-1] != prefix[:n]))
        starts += int(np.count_nonzero(bad[:n]))
        if first is None:
            f = int(np.argmax(bad))
            start = max(0, f - width + 1)
            code = int(block[f])
            first = First(
                int(i),
                start,
                f - start + 1,
                int(a + f),
                not bool(code & HIT),
                bool(code & CONFLICT),
                bool(code & HIT and code & SHADOW),
            )
    # np.bincount promotes uint8 input to native integers. Keep that scratch
    # allocation below a MiB even on very large datasets.
    count = flag_counts(flags)
    return Windows(
        receipt,
        width,
        possible,
        total,
        total - starts,
        int(count[0] + count[SHADOW]),
        int(count[HIT | CONFLICT] + count[HIT | CONFLICT | SHADOW]),
        int(count[HIT | SHADOW] + count[HIT | SHADOW | CONFLICT]),
        first,
    )


def inspect_windows(dataset, *, width=93, batch_size=65536, max_frames=100_000_000):
    """Return conservative counts, including duplicate keys with identical labels.

    Counts refer to the *requested* windows before any episode clamping. One
    extra byte is used per selected frame, plus per-episode and batch buffers.
    max_frames bounds only the audit bitmap; the reader owns its own mapping.
    """
    width = number(width)
    if width < 1:
        raise Unsupported("width must be positive")
    receipt = inspect_loaded(dataset, batch_size=batch_size)
    if receipt.expected > number(max_frames):
        raise Unsupported("selection exceeds max_frames for the audit bitmap")
    reader = dataset.reader
    lookup = getattr(reader, "absolute_to_relative_idx", NO_MAP)
    if dataset.episodes is None:
        if lookup is not None:
            raise Unsupported("unfiltered reader must use direct integer positions")
    elif not isinstance(lookup, Mapping):
        raise Unsupported("expected the reader's absolute-to-relative mapping")
    m = dataset.meta
    chosen = choose(
        dataset.episodes,
        spans(m.episodes, m.total_episodes, m.total_frames, batch_size),
    )
    ids = np.asarray(sorted(chosen), dtype=np.int64)
    low, lengths = np.asarray([chosen[k] for k in ids], dtype=np.int64).T
    if receipt.expected != int(lengths.sum()):
        raise Unsupported("selection changed during audit")
    base = np.cumsum(lengths) - lengths
    flags = np.zeros(receipt.expected, dtype=np.uint8)
    mark(reader.hf_dataset, lookup, ids, low, low + lengths, base, flags, batch_size)
    return summarize(receipt, ids, lengths, low, flags, width)
