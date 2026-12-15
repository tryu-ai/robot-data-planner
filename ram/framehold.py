"""Compare CPU storage behind two groups of live frames, without reading pixels.

    from framehold import measure
    print(measure(my_buffer, still_pending))
    # optional: with open("trace.csv", "w", newline="") as f:
    #     measure(my_buffer, still_pending).write(f, step=10)

Pass finite iterables of existing NumPy arrays or CPU PyTorch tensors.
Reports describe the supplied references in one process, not RSS or the heap.
SPDX-License-Identifier: Apache-2.0
"""

from __future__ import annotations

import csv
from dataclasses import dataclass
import sys


@dataclass(frozen=True)
class Report:
    """A is the target group. B is an optional comparison group. Units are bytes."""

    a_count: int
    b_count: int
    a_skipped: int
    b_skipped: int
    a_logical: int
    b_logical: int
    a_held: int
    b_held: int
    shared: int

    @property
    def combined(self) -> int:
        return self.a_held + self.b_held - self.shared

    @property
    def a_only(self) -> int:
        return self.a_held - self.shared

    @property
    def copy_delta(self) -> int | None:
        """Final change if A gets one new dense copy per occurrence and only B remains."""
        if self.a_skipped or self.b_skipped:
            return None
        return self.a_logical - self.a_only

    def write(self, stream, step: int) -> None:
        """Append one numeric record. Open a seekable text file with newline=''."""
        if type(step) is not int or not 0 <= step <= 2**53 - 1:
            raise ValueError("step must be a nonnegative safe integer")
        values = [getattr(self, k) for k in self.__dataclass_fields__]
        for value in (*values, self.combined, self.a_logical + self.b_held):
            if type(value) is not int or not 0 <= value <= 2**53 - 1:
                raise ValueError(
                    "Cannot log counts or byte totals outside the safe integer range"
                )
        writer = csv.writer(stream, lineterminator="\n")
        if stream.tell() == 0:
            writer.writerow(("step", *self.__dataclass_fields__))
        writer.writerow((step, *values))

    def __str__(self):
        extra = self.copy_delta
        delta = "unknown" if extra is None else f"{extra:+,}"
        return (
            f"A {self.a_count:,} entries ({self.a_skipped:,} skipped), "
            f"B {self.b_count:,} entries ({self.b_skipped:,} skipped)\n"
            f"Bytes for supported entries · A logical {self.a_logical:,}, "
            f"A backing {self.a_held:,}, B backing {self.b_held:,}, "
            f"shared {self.shared:,}, A only {self.a_only:,}, union {self.combined:,}\n"
            f"Copy A once per entry · hypothetical byte change {delta} "
            "(only these roots, ignores copy peak)"
        )


def _extent(x, np, torch):
    # Retain full intervals only inside the call. Do not read or serialize values.
    if np is not None and isinstance(x, np.ndarray):
        logical = int(x.nbytes)
        while isinstance(x, np.ndarray):
            if type(x) is not np.ndarray or x.dtype.hasobject:
                return None
            if x.base is None:
                if not x.flags.owndata or not (
                    x.flags.c_contiguous or x.flags.f_contiguous
                ):
                    return None
                return logical, x.__array_interface__["data"][0], int(x.nbytes)
            x = x.base
    elif torch is not None and type(x) is torch.Tensor:
        logical = x.numel() * x.element_size()
    else:
        return None
    if torch is not None and type(x) is torch.Tensor:
        if (
            x.device.type != "cpu"
            or x.layout != torch.strided
            or x.is_nested
            or x.is_quantized
        ):
            return None
        storage = x.untyped_storage()
        return logical, storage.data_ptr(), storage.nbytes()
    return None


def _union(ranges):
    total = end = 0
    for start, stop in sorted(ranges):
        if stop > end:
            total += stop - max(start, end)
            end = stop
    return total


def measure(a, b=(), *, limit=100000) -> Report:
    """Compare up to limit references across A and B. Inputs must stay stable.

    Use live arrays, not a generator decoding new data. Unknown owners, memmaps,
    object arrays, custom subclasses and non-CPU tensors count as skipped. The
    returned report holds numbers only. A torch storage can be a partial view
    of an external allocation. Hidden parent objects are outside this estimate.
    """
    np = sys.modules.get("numpy")
    torch = sys.modules.get("torch")
    if type(limit) is not int or limit < 1:
        raise ValueError("limit must be a positive integer")
    live = []

    def collect(items):
        if (
            (np is not None and isinstance(items, np.ndarray))
            or (torch is not None and isinstance(items, torch.Tensor))
            or isinstance(items, (str, bytes, bytearray, memoryview, dict))
        ):
            raise TypeError(
                "Pass an iterable of frames, e.g. [frame] or mapping.values()"
            )
        ranges = []
        count = skipped = logical = 0
        for frame in items:
            if len(live) >= limit:
                raise ValueError("frame count exceeds limit")
            live.append(frame)  # prevent address reuse while reading generators
            count += 1
            try:
                item = _extent(frame, np, torch)
            except (
                TypeError,
                ValueError,
                RuntimeError,
                AttributeError,
                NotImplementedError,
            ):
                item = None
            if item is None:
                skipped += 1
                continue
            size, begin, extent = item
            if extent and not begin:
                skipped += 1
                continue
            logical += size
            if extent:
                ranges.append((begin, begin + extent))
        return count, skipped, logical, ranges

    na, sa, la, ra = collect(a)
    nb, sb, lb, rb = collect(b)
    held_a, held_b = _union(ra), _union(rb)
    return Report(
        na, nb, sa, sb, la, lb, held_a, held_b, held_a + held_b - _union(ra + rb)
    )


if __name__ == "__main__":
    import numpy as np

    batch = np.zeros((192, 128, 192, 3), dtype=np.uint8)
    view = batch[7]
    print("Only the selected frame in A")
    print(measure([view]))
    print("\nA sibling from the same batch also lives in B")
    print(measure([view], [batch[8]]))
