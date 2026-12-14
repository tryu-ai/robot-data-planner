# SPDX-License-Identifier: Apache-2.0
"""Optional offline replay using four functions from a trusted, pinned LeRobot source tree."""

import __future__
import argparse
import ast
from copy import deepcopy
from hashlib import sha256
from itertools import combinations
import json
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parent
# Fail closed on any source change, including line endings. No upstream files
# are downloaded or bundled. This runs Python code, so inspect it before use.
SOURCES = [
    (
        "configs/video.py",
        "8575fd0baabbc1c35acb7491871e4b146b9981c92686f4bc95721079f038f079",
        ["is_depth_map"],
    ),
    (
        "datasets/feature_utils.py",
        "e57c0c833d1cf440cf851bc4276a67b4085cdd0dd79b7446b1f1ac482e624163",
        ["canonicalize_depth_marker", "features_equal_for_merge"],
    ),
    (
        "datasets/aggregate.py",
        "2da9e5473aef0a3d51466fdb8a3c2154a606959ed9f4c92ad2cd11b249d59498",
        ["validate_all_metadata"],
    ),
]


def rules(tree):
    # Use the same six constant values as the pinned configs/video.py.
    namespace = {
        "__builtins__": dict(
            dict=dict, isinstance=isinstance, bool=bool, set=set, ValueError=ValueError
        ),
        "deepcopy": deepcopy,
        "tqdm": SimpleNamespace(tqdm=lambda it, **kw: it),
        "VIDEO_ENCODER_INFO_KEYS": frozenset(
            "video." + name
            for name in [
                "g",
                "crf",
                "preset",
                "fast_decode",
                "extra_options",
                "video_backend",
            ]
        ),
    }
    for source, digest, names in SOURCES:
        raw = (tree / "src" / "lerobot" / source).read_bytes()
        if sha256(raw).hexdigest() != digest:
            raise SystemExit(
                f"Different source for {source}. Check the pinned revision."
            )
        nodes = [
            n
            for n in ast.parse(raw).body
            if isinstance(n, ast.FunctionDef) and n.name in names
        ]
        if len(nodes) != len(names):
            raise SystemExit("Unexpected function definitions.")
        selected = ast.Module(body=nodes, type_ignores=[])
        code = compile(
            selected,
            source,
            "exec",
            flags=__future__.annotations.compiler_flag,
            dont_inherit=True,
        )
        exec(code, namespace)
    return namespace["validate_all_metadata"]


def checked(validate, a, b):
    try:
        validate([a, b])
        return "1"
    except ValueError:
        return "0"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="Metadata sample cache.")
    parser.add_argument(
        "--trusted-source",
        type=Path,
        required=True,
        help="Your reviewed LeRobot checkout at the pinned commit. Four functions from this tree will execute.",
    )
    args = parser.parse_args()
    validate = rules(args.trusted_source)
    data = {}
    for tag, _, _, expected, _ in json.loads((ROOT / "sources.json").read_bytes()):
        if not expected:
            continue
        if len(tag) != 4 or tag[0] not in "MXY" or not tag[1:].isdigit():
            raise SystemExit("Invalid tag.")
        raw = (args.directory / (tag + ".json")).read_bytes()
        if sha256(raw).hexdigest() != expected:
            raise SystemExit(f"Different input for {tag}.")
        x = json.loads(raw)
        data[tag] = SimpleNamespace(
            **{k: x.get(k) for k in ("robot_type", "fps", "features")}
        )
    count = 0
    for name, ref in json.loads((ROOT / "reference.json").read_bytes()).items():
        bits = "".join(
            checked(validate, data[a], data[b]) for a, b in combinations(ref["ids"], 2)
        )
        if bits != ref["outcomes"]:
            raise SystemExit(f"Divergent reference for {name}.")
        print(name, len(bits), "pairs,", bits.count("1"), "matched")
        count += len(bits)
    if count != 3936:
        raise SystemExit("Incomplete reference.")
    print(
        "Verified the frozen outcomes against four pinned functions on raw dictionaries."
    )


if __name__ == "__main__":
    main()
