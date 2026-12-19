"""Slow reference for the four presets, using real frame rows in file order.

The browser counts intervals. Here we write each candidate to its global slot,
then move a window along the resulting array. Uses the projection from
../study/project.py and the selection bits in packed.json.
"""

from pathlib import Path
import argparse
from collections import Counter
import json
from base64 import b64decode
import numpy as np
import pyarrow.parquet as pq

from pack_rows import REVISION, digest

D = 93
HERE = Path(__file__).resolve().parent


def objects(source):
    doc = json.loads((HERE / "packed.json").read_bytes())
    code = b64decode(doc["packed"], validate=True)
    assert doc["packed_sha256"] == digest(code)
    slots = np.frombuffer(code, dtype="<u2")
    meta = pq.read_table(source / "meta/episodes")
    assert np.array_equal(meta["episode_index"].to_numpy(), np.arange(len(slots)))
    lo = meta["dataset_from_index"].to_numpy()
    hi = meta["dataset_to_index"].to_numpy()
    assert np.array_equal(hi - lo, slots & 32767)
    assert lo[0] == 0 and np.array_equal(lo[1:], hi[:-1])
    selected = slots >= 32768
    manifest = json.loads((source / "projection.json").read_bytes())
    assert manifest["revision"] == REVISION == doc["revision"]
    paths = sorted(manifest["parts"], key=lambda x: x["path"])
    other = np.full(hi[-1], -1, dtype=np.int32)
    frames = np.full(hi[-1], -1, dtype=np.int32)
    for no, item in enumerate(paths[:156]):
        assert item["path"] == f"data/chunk-000/file-{no:03d}.parquet"
        path = source / item["path"]
        assert digest(path.read_bytes()) == item["local_sha256"]
        data = pq.read_table(path, columns=["index", "episode_index", "frame_index"])
        g, e, k = [c.to_numpy() for c in data.columns]
        assert not any(c.null_count for c in data.columns)
        assert np.all(np.diff(g) == 1)
        if no < 86:
            assert np.all(g == lo[e] + k) and np.all(g < hi[e])
        else:
            assert np.all(other[g] == -1)
            other[g] = e
            frames[g] = k
    return lo, hi, selected, other, frames


def sweep(low, high, mask, owner, frame, direct):
    results = Counter(
        {
            key: 0
            for key in (
                "starts",
                "affected",
                "atStart",
                "wrongID",
                "padded",
                "fullyPadded",
                "active",
                "affectedEpisodes",
                "onlyLaterEpisodes",
            )
        }
    )
    for e in np.flatnonzero(mask):
        a, b = low[e], high[e]
        n = int(b - a) - D
        if n <= 0:
            continue
        results["starts"] += n
        results["active"] += 1
        if direct:
            continue
        who = owner[a:b]
        hit = (who >= 0) & mask[who]
        first = np.flatnonzero(hit[:n])
        prefix = np.r_[0, hit.cumsum()]
        touched = int(np.count_nonzero(prefix[D:-1] != prefix[:n]))
        if not touched:
            continue
        results["affected"] += touched
        results["affectedEpisodes"] += 1
        results["atStart"] += len(first)
        if not len(first):
            results["onlyLaterEpisodes"] += 1
            continue
        k = who[first]
        g = a + first
        results["wrongID"] += int(np.count_nonzero((k != e) | (frame[g] != first)))
        results["padded"] += int(np.count_nonzero((g < low[k]) | (g + D > high[k])))
        results["fullyPadded"] += int(
            np.count_nonzero((g >= high[k]) | (g + D <= low[k]))
        )
    return dict(results)


def main(source):
    low, high, kept, owner, frame = objects(source)
    tiny = kept.copy()
    tiny[np.flatnonzero(kept)[256:]] = False
    all_ids = np.ones_like(kept)
    groups = dict(recipe=kept, tiny=tiny, all=all_ids, implicit=all_ids)
    report = {
        k: sweep(low, high, mask, owner, frame, k == "implicit")
        for k, mask in groups.items()
    }
    print(json.dumps(report, indent=2, sort_keys=True))


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    main(parser.parse_args().source)
