"""Measure the serialized sizes of new tensors created by this script only."""
# SPDX-License-Identifier: Apache-2.0
from __future__ import annotations
import csv
import hashlib
import io
import json
import platform
from pathlib import Path
import sys
from zipfile import ZipFile
import numpy as np
import torch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from saveplan import plan

WAYS = ("view", "contiguous", "copy")


def cases():
    x = torch.arange(128 * 1024, dtype=torch.float32).reshape(128, 1024)
    y = torch.arange(64 * 1024, dtype=torch.float32).reshape(64, 1024)
    return dict(single=[x[31]], rows=list(x),
                windows=[y[i:i + 8] for i in range(57)])


def archive(items):
    """Measure the same format for each case. Never takes a file from another source."""
    stream = io.BytesIO()
    torch.save(tuple(items), stream)
    size = stream.tell()
    with ZipFile(stream) as z:
        parts = [r for r in z.infolist() if "/data/" in r.filename]
        payload = sum(v.file_size for v in parts)
        assert all(v.file_size == v.compress_size for v in parts)
    stream.seek(0)
    saved = torch.load(stream, map_location="cpu", weights_only=True)
    assert len(items) == len(saved)
    for a, b in zip(items, saved):
        assert a.dtype == b.dtype and a.shape == b.shape
        assert a.contiguous().numpy().tobytes() == b.contiguous().numpy().tobytes()
    return size, payload, len(parts)


def run(folder):
    folder.mkdir(parents=True, exist_ok=True)
    rows, examples = [], {}
    for case, items in cases().items():
        assert all(x.is_contiguous() for x in items)
        h = hashlib.sha256()
        for x in items:
            h.update(x.numpy().tobytes())
        for style, group in [("one", 1), ("eight", 8), ("all", len(items))]:
            for way in WAYS:
                if way == "view":
                    values = list(items)
                elif way == "contiguous":
                    values = [x.contiguous() for x in items]
                else:
                    values = [x.clone(memory_format=torch.contiguous_format) for x in items]
                assert all(torch.equal(x, y) for x, y in zip(items, values))
                jobs = [values[k:k+group] for k in range(0, len(values), group)]
                out = plan(jobs)
                sizes = [archive(xs) for xs in jobs]
                assert all(r.original == p and r.stores == count for r, (_, p, count)
                           in zip(out.files, sizes))
                if way == "view":
                    examples[case + "-" + style] = json.loads(out.to_json())
                payload = sum(o[1] for o in sizes)
                rows.append(dict(case=case, grouping=style, method=way,
                                 shape="x".join(map(str, items[0].shape)),
                                 tensors=len(values), calls=len(jobs), payload=payload,
                                 total=sum(o[0] for o in sizes), storages=sum(o[2] for o in sizes),
                                 digest=h.hexdigest(), torch=str(torch.__version__),
                                 python=platform.python_version(), numpy=np.__version__))
    x = cases()["single"][0].numpy()
    stream = io.BytesIO()
    np.save(stream, x, allow_pickle=False)
    stream.seek(0)
    y = np.load(stream, allow_pickle=False)
    assert y.dtype == x.dtype and np.array_equal(x, y)
    meta = dict(logical=x.nbytes, npy=len(stream.getvalue()))
    version = str(torch.__version__).split("+")[0]
    with (folder / ("export-" + version + ".csv")).open("w", newline="") as f:
        w = csv.DictWriter(f, list(rows[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
    (folder / "reports.json").write_text(json.dumps(examples, separators=(",", ":")) + "\n")
    (folder / "numpy.json").write_text(json.dumps(meta, indent=2) + "\n")
    print(version, len(rows), "conditions", sum(r['calls'] for r in rows), "round trips", meta)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("python export.py OUTPUT_DIRECTORY")
    run(Path(sys.argv[1]))
