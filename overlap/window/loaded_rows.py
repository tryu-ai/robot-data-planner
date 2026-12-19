"""Check row identity in an already open LeRobot v3 dataset before training.

    from loaded_rows import check_loaded
    print(check_loaded(dataset))

The check covers the tabular rows before sampling. It does not inspect training
values or videos. See START.md for the scope of this audit.
"""

from __future__ import annotations
import hashlib
from numbers import Integral
from dataclasses import dataclass
import numpy as np
import pyarrow as pa

VERSION = "1"
COLUMNS = ("episode_index", "frame_index", "index")
META = ("episode_index", "length", "dataset_from_index", "dataset_to_index")
MAX = 2**63 - 1


class Unsupported(ValueError):
    """Cannot run the specified check on this object."""


@dataclass(frozen=True)
class Receipt:
    episodes: int
    expected: int
    loaded: int
    exposed: int
    identity_sha256: str
    problem: str | None

    @property
    def ok(self):
        return self.problem is None and self.expected == self.loaded == self.exposed

    def __str__(self):
        state = "OK" if self.ok else "CHECK"
        unit = "episode" if self.episodes == 1 else "episodes"
        msg = (
            f"{state} | {self.episodes:,} {unit} | {self.expected:,} expected"
            f" | {self.loaded:,} loaded | {self.exposed:,} exposed"
        )
        return (
            msg
            + (" | " + self.problem if self.problem else "")
            + " | ID-SHA256 "
            + self.identity_sha256
        )


class RowMismatch(ValueError):
    def __init__(self, receipt):
        super().__init__(str(receipt))
        self.receipt = receipt

    def __reduce__(self):
        return type(self), (self.receipt,)


def number(x):
    if (
        not isinstance(x, Integral)
        or isinstance(x, (bool, np.bool_))
        or not 0 <= int(x) <= MAX
    ):
        raise Unsupported("expected nonnegative integer IDs, counts and offsets")
    return int(x)


def stream(table, keys, batch):
    """Respect HF row selections. Avoid the backing .data table and Python media transforms."""
    names = getattr(table, "column_names", ())
    if not names or any(names.count(k) != 1 for k in keys):
        raise Unsupported("need unique columns " + ", ".join(keys))
    if isinstance(table, pa.Table):
        chunks = table.select(list(keys)).to_batches(max_chunksize=batch)
    elif callable(getattr(table, "select_columns", None)) and callable(
        getattr(table, "with_format", None)
    ):
        subset = table.select_columns(list(keys)).with_format("arrow")
        chunks = subset.iter(batch_size=batch)
    else:
        raise Unsupported(
            "need an in-memory or mapped Hugging Face Dataset or a PyArrow table"
        )
    for group in chunks:
        if not isinstance(group, (pa.Table, pa.RecordBatch)):
            raise Unsupported("expected Arrow output")
        fields = []
        for key in keys:
            a = group.column(key)
            if a.null_count or not pa.types.is_integer(a.type):
                raise Unsupported(f"{key}: expected integers without nulls")
            x = a.to_numpy(zero_copy_only=False)
            if len(x) and (
                np.any(x < 0) or (x.dtype.kind == "u" and int(x.max()) > MAX)
            ):
                raise Unsupported(f"{key}: outside nonnegative int64 range")
            fields.append(x.astype("<i8", copy=False))
        if group.num_rows:
            yield fields


def spans(metadata, n, rows, batch):
    result = {}
    pos = 0
    for cols in stream(metadata, META, batch):
        for i, length, a, b in zip(*cols, strict=True):
            i, length, a, b = map(int, (i, length, a, b))
            if i != len(result) or length < 1 or a != pos or b - a != length:
                raise Unsupported(
                    "metadata must list every episode once in order, with contiguous global spans"
                )
            result[i] = (a, length)
            pos = b
    if not result or len(result) != number(n) or pos != number(rows):
        raise Unsupported("episode metadata does not match its totals")
    return result


def choose(ids, layout):
    if ids is None:
        return layout
    seq = [number(i) for i in ids]
    if not seq or len(set(seq)) != len(seq) or any(i not in layout for i in seq):
        raise Unsupported("selection is empty, repeated or outside episode metadata")
    return {i: layout[i] for i in seq}


def inspect_loaded(dataset, *, batch_size=65536):
    """Return a receipt for a standard loaded v3 dataset. A mismatch is data, not an exception here."""
    if not 1 <= number(batch_size) <= 1048576:
        raise Unsupported("batch_size out of range")
    m = getattr(dataset, "meta", None)
    info = getattr(m, "info", None)
    tag = (
        info.get("codebase_version")
        if isinstance(info, dict)
        else getattr(info, "codebase_version", None)
    )
    if not str(tag).startswith("v3.") or not hasattr(dataset, "episodes"):
        raise Unsupported(
            "expected a LeRobot v3 dataset, before wrapping it in a sampler"
        )
    reader = getattr(dataset, "reader", None)
    # Accessing dataset.hf_dataset can itself open a new reader. Never do that here.
    frames = getattr(reader, "hf_dataset", None)
    if frames is None:
        raise Unsupported("need an already open tabular DatasetReader")
    plan = spans(m.episodes, m.total_episodes, m.total_frames, batch_size)
    requested = choose(dataset.episodes, plan)
    expected = sum(n for _, n in requested.values())
    exposed = number(len(dataset))
    h = hashlib.sha256(b"loaded-rows-v1:episode_index,frame_index,index:i64le\n")
    seen = set()
    prev = None
    pos = 0
    taken = 0
    problem = None
    for ids, fs, idx in stream(frames, COLUMNS, batch_size):
        h.update(
            np.column_stack((ids, fs, idx)).astype("<i8", copy=False).tobytes(order="C")
        )
        if not problem:
            edges = np.r_[0, np.flatnonzero(ids[1:] != ids[:-1]) + 1, len(ids)]
            for left, right in zip(edges[:-1], edges[1:], strict=True):
                lo, hi = int(left), int(right)
                i = int(ids[lo])
                if i != prev:
                    if prev is not None and taken != plan[prev][1]:
                        problem = f"episode {prev} ends early at row {pos + lo}"
                        break
                    if i not in requested:
                        problem = f"unexpected episode {i} at row {pos + lo}"
                        break
                    if i in seen:
                        problem = f"episode {i} starts again at row {pos + lo}"
                        break
                    seen.add(i)
                    prev = i
                    taken = 0
                start, n = plan[i]
                span = min(n - taken, hi - lo)
                wanted = np.arange(taken, taken + span, dtype=np.int64)
                wrong = (fs[lo : lo + span] != wanted) | (
                    idx[lo : lo + span] != wanted + start
                )
                if wrong.any():
                    j = int(wrong.argmax())
                    problem = (
                        f"row {pos + lo + j}, episode {i}: expected frame {taken + j}, index {start + taken + j}, "
                        f"got frame {int(fs[lo + j])}, index {int(idx[lo + j])}"
                    )
                    break
                if span < hi - lo:
                    problem = (
                        f"extra row {pos + lo + span} in episode {i} after {n} frames"
                    )
                    break
                taken += span
        pos += len(ids)
    if pos != len(frames):
        raise Unsupported("visible rows changed during inspection")
    if not problem:
        if prev is not None and taken != plan[prev][1]:
            problem = f"episode {prev} ends early after {taken} frames"
        elif len(seen) != len(requested):
            problem = f"missing episode {min(requested.keys() - seen)}"
        elif exposed != pos:
            problem = "dataset length differs from the loaded table"
    return Receipt(len(requested), expected, pos, exposed, h.hexdigest(), problem)


def check_loaded(dataset, *, batch_size=65536):
    """Fail before the first batch if the loaded IDs and metadata disagree."""
    report = inspect_loaded(dataset, batch_size=batch_size)
    if not report.ok:
        raise RowMismatch(report)
    return report
