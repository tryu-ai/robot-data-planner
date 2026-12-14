# SPDX-License-Identifier: Apache-2.0
"""Rebuild the invented exercise for the standalone page with PyArrow 26.0.1."""

import argparse
from base64 import b64encode
import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("fixture_source", HERE / "fixtures.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def generate():
    with TemporaryDirectory() as d:
        root = Path(d)
        m.generate(root, "swap")
        files = {
            p.relative_to(root).as_posix(): b64encode(p.read_bytes()).decode("ascii")
            for p in sorted(root.rglob("*"))
            if p.is_file()
        }
    if len(files) != 4:
        raise ValueError("Unexpected files")
    return (json.dumps(files, indent=2) + "\n").encode("utf-8")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    path = HERE / "exercise.json"
    data = generate()
    if args.check:
        if data != path.read_bytes():
            raise SystemExit("Exercise changed")
    else:
        path.write_bytes(data)
