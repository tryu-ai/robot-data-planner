# SPDX-License-Identifier: Apache-2.0
"""Offline outcome replay. Requires a reviewed local copy of pinned LeRobot source."""

import argparse
from hashlib import sha256
import json
from pathlib import Path
import re
import sys
from types import SimpleNamespace

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from reference import checked, rules  # noqa: E402


def decode(folder, listing, pattern):
    result = {}
    for tag, _, _, digest, _ in json.loads(listing.read_bytes()):
        if not re.fullmatch(pattern, tag):
            raise SystemExit("Invalid record label.")
        if not digest:
            continue
        src = folder / (tag + ".json")
        if src.is_symlink() or not src.is_file() or src.stat().st_size > 262144:
            raise SystemExit(f"Invalid input for {tag}.")
        raw = src.read_bytes()
        if sha256(raw).hexdigest() != digest:
            raise SystemExit(f"Unexpected file digest for {tag}.")
        obj = json.loads(raw)
        if obj["codebase_version"] != "v3.0":
            continue
        result[tag] = SimpleNamespace(
            **{k: obj.get(k) for k in ["robot_type", "fps", "features"]}
        )
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("references", type=Path)
    parser.add_argument("queries", type=Path)
    parser.add_argument(
        "--trusted-source",
        required=True,
        type=Path,
        help="Local LeRobot checkout at the pinned revision. Review the four functions before use. They will execute.",
    )
    args = parser.parse_args()
    first = decode(args.references, HERE.parent / "sources.json", r"[MXY][0-9]{3}")
    new = decode(args.queries, HERE / "queries.json", r"[SG][0-9]{3}")
    ref = json.loads((HERE / "outcomes.json").read_bytes())
    if (
        list(first) != ref["references"]
        or list(new) != list(ref["outcomes"])
        or (len(first), len(new)) != (152, 84)
    ):
        raise SystemExit("Incomplete sample or different version selection.")
    validate = rules(args.trusted_source)
    total = hits = 0
    for k, v in new.items():
        results = "".join(checked(validate, v, item) for item in first.values())
        if results != ref["outcomes"][k]:
            raise SystemExit(f"Unexpected outcome for {k}.")
        total += len(results)
        hits += results.count("1")
    if total != 12768 or hits != 147:
        raise SystemExit("Unexpected totals.")
    print(f"All {total:,} decisions reproduced. {hits} header pairs pass.")


if __name__ == "__main__":
    main()
