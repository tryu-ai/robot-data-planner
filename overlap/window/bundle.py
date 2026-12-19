"""Zip only the two local checks, tests and instructions."""

import io
import hashlib
from pathlib import Path
from zipfile import ZIP_STORED, ZipFile, ZipInfo
import argparse

HERE = Path(__file__).resolve().parent
FILES = (
    "START.md",
    "NOTICE",
    "LICENSE",
    "loaded_rows.py",
    "window_check.py",
    "test_loaded_rows.py",
    "test_window_check.py",
)


def bundle(check):
    stream = io.BytesIO()
    with ZipFile(stream, "w", compression=ZIP_STORED) as z:
        for name in FILES:
            raw = (HERE / name).read_bytes()
            member = ZipInfo(name, (2026, 12, 19, 0, 0, 0))
            member.create_system = 3
            member.external_attr = 0o100644 << 16
            z.writestr(member, raw)
    target = HERE / "window-check.zip"
    payload = stream.getvalue()
    print(len(payload), hashlib.sha256(payload).hexdigest())
    if check:
        if target.read_bytes() != payload:
            raise ValueError("rebuild window-check.zip")
    else:
        target.write_bytes(payload)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    bundle(p.parse_args().check)
