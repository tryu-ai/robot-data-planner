"""Count storage bytes in local torch.save ZIPs. Python 3.10+, no install.

    python ptbytes.py ./features --each 4096x4
    python ptbytes.py ./features --like known-good.pt
    python ptbytes.py good.pt --show-blocks
    python ptbytes.py ./features --blocks 8192+401408
    python ptbytes.py feature.pt

A folder check covers .pt and .pth in that folder, ignoring case. No recursion.
Use your own trusted outputs. --each is the expected number of uncompressed
storage bytes in ONE file. For 4096 float32 values it is 4096 x 4. This is
a ZIP directory check. Shapes, values and integrity remain unverified.
--like compares the sorted storage lengths, including repeats. If the
reference is in the folder its number is reserved and its bytes excluded.
--blocks takes a list of byte lengths, including repeats and zero. All
files in the target are checked. The order of the lengths does not matter.
--show-blocks prints only these lengths from one file. They can reveal
dimensions. Check before sharing. Frame 10 / tryu-ai.
Exit codes: 0 checked, 1 size mismatch, 2 incomplete. SPDX-License-Identifier: Apache-2.0
"""

import argparse
import json
import math
from pathlib import Path
import re
import struct
import zipfile

_META = {
    "data.pkl",
    "version",
    "byteorder",
    ".format_version",
    ".storage_alignment",
    ".data/serialization_id",
}


class NotCounted(ValueError):
    """A file was not a supported torch.save ZIP."""


def storage_units(path):
    """Sorted lengths. Two equal storages count twice, even when empty."""
    with zipfile.ZipFile(path) as archive:
        root = None
        seen = set()
        sizes = []
        for entry in archive.infolist():
            folder, _, name = entry.filename.partition("/")
            if root is None:
                root = folder
            if (
                not root
                or root != folder
                or name in seen
                or entry.flag_bits & 1
                or entry.compress_type != zipfile.ZIP_STORED
                or entry.compress_size != entry.file_size
            ):
                raise NotCounted
            seen.add(name)
            if re.fullmatch("data/[0-9]+", name):
                sizes.append(entry.file_size)
            elif name not in _META:
                raise NotCounted
        if not {"data.pkl", "version"} <= seen or not sizes:
            raise NotCounted
        return tuple(sorted(sizes))


def storage_bytes(path):
    """Return (storage data bytes, number of storage entries), without unpickling."""
    sizes = storage_units(path)
    return sum(sizes), len(sizes)


def _read(path):
    try:
        if path.is_symlink() or not path.is_file():
            raise NotCounted
        length = path.stat().st_size
        sizes = storage_units(path)
        if sum(sizes) > length:
            raise NotCounted
        return length, sizes
    except (
        ValueError,
        OSError,
        EOFError,
        zipfile.BadZipFile,
        zipfile.LargeZipFile,
        struct.error,
        NotImplementedError,
        OverflowError,
    ):
        raise NotCounted from None


def expected(value):
    if len(value) > 120 or not re.fullmatch(r"[0-9]+(?:[xX*][0-9]+)*", value):
        raise argparse.ArgumentTypeError("use bytes or a product like 4096x4")
    return math.prod(int(x) for x in re.split(r"[xX*]", value))


_BLOCKS_HELP = "use byte counts joined by +, e.g. 8192+401408 (up to 1024 blocks / 4096 characters)"


def _units(items):
    if (
        not 1 <= len(items) <= 1024
        or any(type(i) is not int or i < 0 for i in items)
        or sum(items) > 2**53 - 1
        or len("+".join(map(str, items))) > 4096
    ):
        raise ValueError(_BLOCKS_HELP)
    return tuple(sorted(items))


def blocks(value):
    """Parse the same small, decimal-only notation as the offline sheet."""
    if len(value) > 4096:
        raise ValueError(_BLOCKS_HELP)
    parts = value.split("+")
    if any(not re.fullmatch(r"0|[1-9][0-9]{0,15}", item) for item in parts):
        raise ValueError(_BLOCKS_HELP)
    return _units(tuple(map(int, parts)))


def _blocks_argument(value):
    try:
        return blocks(value)
    except ValueError as exc:
        raise argparse.ArgumentTypeError(_BLOCKS_HELP) from exc


def collect(source, each=None, names=False, like=None, blocks=None):
    """Inspect one file or the .pt and .pth files directly inside one directory."""
    reference = None
    if sum(v is not None for v in (each, like, blocks)) > 1:
        raise ValueError("choose one comparison")
    if blocks is not None:
        reference = _units(blocks)
        each = sum(reference)
    if like is not None:
        _, reference = _read(like)
        each = sum(reference)
    if source.is_symlink():
        raise NotCounted
    if source.is_dir():
        files = sorted(
            (p for p in source.iterdir() if p.suffix.lower() in (".pt", ".pth")),
            key=lambda p: p.name,
        )
    else:
        files = [source]
    if not files:
        raise NotCounted
    sizes = []
    entries = total = below = above = skipped = 0
    example = first_size = ref_no = None
    changed = 0
    first_skip = None
    for number, path in enumerate(files, 1):
        try:
            if like is not None and not path.is_symlink() and path.samefile(like):
                if ref_no is not None:
                    # A second directory entry for the same reference is ambiguous.
                    raise NotCounted
                ref_no = number
                continue
            length, units = _read(path)
        except (NotCounted, OSError):
            skipped += 1
            if first_skip is None:
                first_skip = path.name if names else number
            continue
        size = sum(units)
        sizes.append(size)
        total += length
        entries += len(units)
        moved = reference is not None and size == each and units != reference
        if each is not None and (size != each or moved):
            changed += int(moved)
            below += int(size < each)
            above += int(size > each)
            if example is None:
                example = path.name if names else number
                first_size = size
    if ref_no is not None and not (sizes or skipped):
        raise NotCounted
    result = dict(
        checked=len(sizes),
        skipped=skipped,
        file_bytes=total,
        storage_bytes=sum(sizes),
        storage_entries=entries,
        min_bytes=min(sizes, default=None),
        max_bytes=max(sizes, default=None),
    )
    if first_skip is not None:
        result.update(first_skipped=first_skip)
    if each is not None:
        result.update(
            expected_each=each, below=below, above=above, first_difference=example
        )
    if reference is not None:
        result.update(
            reference_file=ref_no,
            reference_entries=len(reference),
            same_total_changed=changed,
            matching=len(sizes) - above - below - changed,
            first_difference_bytes=first_size,
        )
    return result


def show(stats):
    out = [f"Checked {stats['checked']} | skipped {stats['skipped']}"]
    if stats["checked"]:
        out.append(
            f"Storage {stats['storage_bytes']:,} B | files {stats['file_bytes']:,} B"
        )
        out.append(
            f"Per file {stats['min_bytes']:,} to {stats['max_bytes']:,} B of storage"
        )
    if "reference_entries" in stats:
        out.append(
            f"Reference {stats['expected_each']:,} B in {stats['reference_entries']:,} block(s)"
        )
        if stats["reference_file"] is not None:
            out.append(f"Excluded reference file #{stats['reference_file']}")
        out.append(
            f"{stats['above']} over, {stats['below']} under, "
            f"{stats['same_total_changed']} same total but different blocks, "
            f"{stats['matching']} match"
        )
        base = stats["expected_each"]
        size = stats["first_difference_bytes"]
        if size is not None and base and size > base and size % base == 0:
            out.append(f"First mismatch uses {size // base}x the reference storage")
    elif "expected_each" in stats:
        out.append(
            f"Expected {stats['expected_each']:,} B each | {stats['above']} over, {stats['below']} under"
        )
        size = stats["min_bytes"]
        budget = stats["expected_each"]
        if (
            budget
            and size is not None
            and size == stats["max_bytes"]
            and size > budget
            and size % budget == 0
        ):
            ratio = size // budget
            out.append(
                f"{ratio}x in each checked file. Does a saved row still share its batch?"
            )
    for key, label in [
        ("first_difference", "First mismatch"),
        ("first_skipped", "First skipped"),
    ]:
        if stats.get(key) is not None:
            item = stats[key]
            ref = f"file #{item}" if type(item) is int else json.dumps(item)
            out.append(label + ": " + ref)
    if stats["skipped"]:
        out.append("Incomplete. Check the file format and read permissions.")
    return "\n".join(out)


def main():
    p = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
        allow_abbrev=False,
    )
    p.add_argument(
        "source", type=Path, help="one file, or a folder of .pt and .pth files (no subfolders)"
    )
    comparison = p.add_mutually_exclusive_group()
    comparison.add_argument(
        "--like", type=Path, help="compare against one known good .pt or .pth file"
    )
    comparison.add_argument(
        "--each", type=expected, help="storage bytes per file, e.g. 16384 or 4096x4"
    )
    comparison.add_argument("--blocks", type=_blocks_argument, help=_BLOCKS_HELP)
    comparison.add_argument(
        "--show-blocks", action="store_true", help="print reusable sizes from one file"
    )
    p.add_argument("--json", action="store_true", help="machine-readable counts")
    p.add_argument(
        "--names",
        action="store_true",
        help="show local file names instead of file numbers",
    )
    args = p.parse_args()
    if args.show_blocks:
        if args.json or args.names:
            p.error("--show-blocks prints only byte counts")
        try:
            _, units = _read(args.source)
            print("+".join(map(str, _units(units))))
        except (ValueError, OSError):
            p.error("use one supported local file within the --blocks limits")
        return 0
    try:
        stats = collect(args.source, args.each, args.names, args.like, args.blocks)
    except (OSError, ValueError):
        if args.like is not None:
            p.error(
                "use a readable reference and at least one other .pt or .pth file, without links"
            )
        p.error("supply one local file or a folder with .pt or .pth files, without links")
    print(json.dumps(stats) if args.json else show(stats))
    return 2 if stats["skipped"] else int(stats.get("first_difference") is not None)


if __name__ == "__main__":
    raise SystemExit(main())
