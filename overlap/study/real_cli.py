"""Reduce ID label vocabulary to two. Keep vectors, file numbers, counts and per-frame index unchanged."""

import json
import pyarrow as pa
import pyarrow.parquet as pq
from pathlib import Path
from tempfile import TemporaryDirectory
import episode_overlap as e


def main():
    with TemporaryDirectory() as temp:
        root = Path(temp)
        par = root / "meta/episodes/chunk-000"
        raw = root / "data/chunk-000"
        par.mkdir(parents=True)
        raw.mkdir(parents=True)
        (root / "meta/info.json").write_text(
            json.dumps(
                dict(
                    codebase_version="v3.0",
                    total_episodes=2,
                    total_frames=887,
                    data_path=e.LAYOUT,
                )
            )
        )
        pq.write_table(
            pa.table(
                dict(
                    zip(
                        e.META,
                        [[0, 1], [0, 0], [47, 47], [255, 632], [0, 255], [255, 887]],
                    )
                )
            ),
            par / "file-000.parquet",
        )
        output = []
        for k in (47, 86):
            rel = f"data/chunk-000/file-{k:03d}.parquet"
            tab = pq.read_table(Path("two_real") / rel)
            ep = tab["episode_index"].to_numpy()
            assert set(ep).issubset({52973, 53014})
            vals = pa.array((ep == 53014).astype("int64"))
            d = tab.set_column(
                tab.schema.get_field_index("episode_index"), "episode_index", vals
            )
            pq.write_table(d, root / rel, row_group_size=137)
            for field in e.DROID:
                assert d[field].equals(tab[field])
            checks = [
                e.check(
                    root,
                    {"train": [0], "validation": [1]},
                    columns=e.DROID,
                    batch_size=bs,
                )
                for bs in (1, 2, 5, 33, 137, 255, 256, 632, 887, 32768)
            ]
            assert all(r == checks[0] for r in checks)
            output.append(checks[0])
        assert [r["combined"] for r in output] == [0, 1]
        assert output[1]["examples_additional"][0]["frames"] == 632
        print(json.dumps(output, indent=2))


if __name__ == "__main__":
    main()
