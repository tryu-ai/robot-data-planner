"""Estimate tensor payload for proposed torch.save calls. No files or pixels read.

    from saveplan import plan
    report = plan([[row] for row in batch])       # one sequence per file
    print(report)
    print(report.files[0].review_indices)         # zero-based entries to review in file 1
    print(report.to_json())                       # paste into the offline comparison
    print(plan([list(model.state_dict().values())]))

Each inner sequence is the full list of tensor occurrences in one planned file.
Use finite sequences of existing plain CPU tensors. See README for limitations.
SPDX-License-Identifier: Apache-2.0
"""
from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
import json


@dataclass(frozen=True)
class File:
    items: int
    stores: int
    original: int
    dense: int
    selective: int
    review_indices: tuple[int, ...]


@dataclass(frozen=True)
class Plan:
    files: tuple[File, ...]
    unique_stores: int
    together: int

    def total(self, field):
        if field not in ("items", "stores", "original", "dense", "selective"):
            raise ValueError("Unknown field")
        return sum(getattr(row, field) for row in self.files)

    def to_json(self):
        """Return only aggregate counts and byte sizes, in input order."""
        return json.dumps({
            "format": "saveplan-1",
            "stores": self.unique_stores,
            "together": self.together,
            "rows": [[r.items, r.stores, r.original, r.dense, r.selective] for r in self.files],
        }, separators=(",", ":"))

    def __str__(self):
        current = self.total("original")
        rows = sorted(enumerate(self.files, 1),
                      key=lambda it: it[1].selective - it[1].original)
        review = ", ".join(
            f"#{i} ({r.original - r.selective:,} B)" for i, r in rows[:3] if r.original > r.selective
        )
        return (
            f"{len(self.files):,} files / {self.total('items'):,} tensor occurrences\n"
            f"Estimated tensor payload only, before headers (bytes)\n"
            f"As planned:              {current:,}\n"
            f"Together in one file:    {self.together:,}\n"
            f"Dense copy per entry:    {self.total('dense'):,}\n"
            f"Smaller by storage/file: {self.total('selective'):,}\n"
            f"Check first: {review or 'no smaller per-storage copy'}\n"
            "Copies can change sharing and layout. Verify behavior before changing a save."
        )


def plan(groups) -> Plan:
    """Compare one default torch.save per group against three alternatives.

    Count one full underlying Torch storage per distinct storage per file.
    Dense means one independent contiguous clone per occurrence. Selective
    means choosing, within each file, the smaller of a whole storage or
    independent clones of every occurrence backed by that storage.
    review_indices are zero-based positions in each file that would need
    those clones. A shared group has to be considered together.
    No tensor is copied, changed, loaded or saved. All tensor and storage
    references held temporarily by this function are released on return.
    """
    import torch

    allowed = {torch.bool, torch.uint8, torch.int8, torch.int16, torch.int32,
               torch.int64, torch.float16, torch.bfloat16, torch.float32, torch.float64,
               torch.complex64, torch.complex128}
    if not isinstance(groups, Sequence) or isinstance(groups, (bytes, str)) or not groups:
        raise ValueError("Pass a nonempty list of files, each a list or tuple of tensors")
    if len(groups) > 10000:
        raise ValueError("Up to 10,000 files per comparison")
    safe = 2**53 - 1
    all_stores, types, reports = {}, {}, []
    total = 0
    for file, xs in enumerate(groups, 1):
        if type(xs) not in (tuple, list) or not xs:
            raise ValueError(f"File {file} needs a nonempty list or tuple of tensor occurrences")
        total += len(xs)
        if total > 100000:
            raise ValueError("Up to 100,000 tensor occurrences per comparison")
        per_storage = {}
        tokens = []
        for k, x in enumerate(xs, 1):
            if not (
                type(x) is torch.Tensor
                and x.device.type == "cpu" and x.layout == torch.strided
                and not x.is_quantized and not x.is_nested
                and x.dtype in allowed and not x.is_conj() and not x.is_neg()
                and not x.__dict__
            ):
                raise ValueError(f"File {file}, item {k} needs a plain dense CPU tensor")
            s = x.untyped_storage()
            ptr = s.data_ptr()
            if s.nbytes() and (not ptr or types.setdefault(ptr, x.dtype) != x.dtype):
                raise ValueError("Missing storage or mixed dtypes at a shared address")
            if s.nbytes() % x.element_size():
                raise ValueError("Backing size must be a multiple of the item size")
            # Keep the wrappers alive so Python cannot recycle an id between files.
            # Distinct from_numpy wrappers can share a pointer and serialize twice.
            token = id(s)
            all_stores[token] = s
            tokens.append(token)
            n = x.numel() * x.element_size()
            per_storage[token] = per_storage.get(token, 0) + n
        current = sum(all_stores[t].nbytes() for t in per_storage)
        dense = sum(per_storage.values())
        selective = sum(min(all_stores[t].nbytes(), n) for t, n in per_storage.items())
        smaller = {t for t, n in per_storage.items() if n < all_stores[t].nbytes()}
        review = tuple(i for i, token in enumerate(tokens) if token in smaller)
        reports.append(File(len(xs), len(per_storage), current, dense, selective, review))
    result = Plan(tuple(reports), len(all_stores), sum(s.nbytes() for s in all_stores.values()))
    if max(result.total("original"), result.total("dense")) > safe:
        raise ValueError("Total outside the exact integer range of the offline comparison")
    return result


if __name__ == "__main__":
    import torch
    demo = torch.arange(128 * 1024, dtype=torch.float32).reshape(128, 1024)
    print(plan([[row] for row in demo]))
