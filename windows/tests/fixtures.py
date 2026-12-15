"""Create small invented Parquet files in a fresh output directory. Requires PyArrow."""

import argparse
from pathlib import Path
import pyarrow as pa
import pyarrow.parquet as pq


def fixtures(d):
    d.mkdir()

    def write(
        k,
        *,
        ids=None,
        indices=None,
        flags=None,
        kind=pa.int8(),
        codec="snappy",
        size=2,
        hand=False,
    ):
        if ids is None:
            ids = [2, 2, 2, 2, 7, 7, 7, 7, 7]
        if indices is None:
            indices = [0, 1, 2, 3, 0, 1, 2, 3, 4]
        if flags is None:
            flags = [0, 1, 1, 1, 1, 1, 0, 1, 1]
        data = pa.table(
            {
                "episode_index": pa.array(ids, pa.int64()),
                "unused": pa.array([b"do-not-read" * 2222] * 9),
                "frame_index": pa.array(indices, pa.int32()),
                "another": pa.array([[1.0, 2.0, 3.0]] * 9),
                "observation.hands.valid" if hand else "usable": pa.array(flags, kind),
            }
        )
        pq.write_table(
            data,
            d / (k + ".parquet"),
            use_dictionary=False,
            row_group_size=size,
            compression=codec,
        )

    for k, codec in [("plain", None), ("snappy", "snappy"), ("zstd", "zstd")]:
        write(k, codec=codec)
        write(
            k + "_vector",
            codec=codec,
            flags=[[1], [0], [0], [0], [0], [0], [1], [0], [0]],
            kind=pa.list_(pa.float32(), 1),
        )
        write(
            k + "_bool",
            codec=codec,
            flags=[False, True, True, True, True, True, False, True, True],
            kind=pa.bool_(),
        )
        write(
            k + "_hands",
            codec=codec,
            flags=[
                [0, 0],
                [0, 1],
                [1, 0],
                [1, 1],
                [1, 1],
                [0, 1],
                [0, 0],
                [1, 0],
                [1, 1],
            ],
            kind=pa.list_(pa.float32(), 2),
            hand=True,
        )
    write("nonbinary", flags=[0, 1, 2, 1, 1, 1, 0, 1, 1])
    write("missing", flags=[0, 1, None, 1, 1, 1, 0, 1, 1])
    write("repeat", indices=[0, 1, 1, 2, 0, 1, 2, 3, 4])
    write(
        "ragged",
        flags=[[0, 0], [1], [1, 0, 1], [1, 1], [1, 1], [0, 1], [0, 0], [1, 0], [1, 1]],
        kind=pa.list_(pa.float32()),
        hand=True,
    )
    write("short", indices=[1, 2, 3, 4, 0, 1, 2, 3, 4])
    write("unknown", codec="gzip")
    write("missing_episode", ids=[None, 2, 2, 2, 7, 7, 7, 7, 7])
    (d / "empty.parquet").write_bytes(b"")
    (d / "noheader.parquet").write_bytes(b"demo" * 30)
    (d / "withheld.csv").write_text(
        "episode,frames,bad_from,bad_until\n735190487,53,0,1\n617384065,207,10,25\n",
        encoding="utf8",
    )
    print(len(list(d.glob("*.parquet"))), "Parquet fixtures")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    fixtures(parser.parse_args().out)
