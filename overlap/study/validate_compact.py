"""Cross-check the tiny lookup table against 106 full-corpus splits, twice.

The module droid_split must be on PYTHONPATH (one directory above the study).
"""

import json
from pathlib import Path
import numpy as np
import argparse
import droid_split as d


def verify(directory):
    cases = [
        json.loads((directory / name).read_bytes())["splits"]
        for name in ("motion.json", "task.json")
    ]
    links = d.decode(Path(d.__file__).resolve().with_name("matches.json"))
    population = set(range(d.N))

    def check(vals, field, i=None):
        s = dict(train=list(population.difference(vals)), validation=list(vals))
        r = d.check(s, links=links)
        for name, tab in zip(["motion", "motion_and_task"], cases):
            ok = tab[field] if i is None else tab[field][i]
            result = [r["validation_ids"]] + [
                r[name][k]
                for k in ("already_in_train", "additional_if_globbed", "combined")
            ]
            if result != ok:
                raise ValueError(f"{name} {field} {i} {result} != {ok}")

    check(range(d.N - 19132, d.N), "ordered")
    for i in range(5):
        check(range(i, d.N, 5), "mod", i)
    for i in range(100):
        vals = (
            np.random.Generator(np.random.PCG64(i)).permutation(d.N)[-19132:].tolist()
        )
        check(vals, "random", i)
    print("All 106 splits agree on both motion and motion with task ID.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    a = parser.parse_args()
    verify(a.directory)
