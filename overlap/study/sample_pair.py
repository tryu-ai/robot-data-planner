"""Fetch numeric columns for the two observed IDs. Nothing here downloads video."""

import argparse
from pathlib import Path
import os
import httpx
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq
from confirm import COLS
from read_slices import projected

FEATURES = COLS + ["index"]
ID1, ID2 = 52973, 53014


def get_pair(output):
    with httpx.Client(timeout=60, follow_redirects=True) as client:
        for k, take in [(47, [ID1, ID2]), (86, [ID1])]:
            rel = "data/chunk-000/file-%03i.parquet" % k
            part, desc = projected(client, rel, FEATURES)
            view = part.filter(
                pc.is_in(part["episode_index"], value_set=pa.array(take))
            )
            if view.num_rows != (887 if k == 47 else 632):
                raise ValueError("Unexpected length")
            out = output / rel
            out.parent.mkdir(parents=True, exist_ok=True)
            # Remove all optional application-specific metadata, including the full source schema.
            with out.open("xb") as handle:
                pq.write_table(view.replace_schema_metadata(None), handle)
            print(rel, view.num_rows, desc["partial_sha256"])


if __name__ == "__main__":
    os.umask(0o077)
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("output", type=Path)
    arg = p.parse_args()
    arg.output.mkdir(exist_ok=False)
    get_pair(arg.output)
