"""Locate changed byte positions in this experiment's freshly generated 10.pt files.

Supply the new output folder of experiment.py --write. Only these 54 known
archives are accepted. No PyTorch import, no loading of Python objects.
"""

from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import struct
import sys
from zipfile import ZipFile

BASE = Path(__file__).resolve().parent


def locate(data):
    with ZipFile(BytesIO(data)) as z:
        directory = z.start_dir
        spans = {"pixels": [], "id": [], "crc": []}
        names = {"10/data/0": "pixels", "10/.data/serialization_id": "id"}
        for entry in z.infolist():
            assert data[directory : directory + 4] == b"PK\x01\x02"
            central = directory
            directory += 46 + sum(struct.unpack_from("<HHH", data, central + 28))
            if entry.filename not in names:
                continue
            local = entry.header_offset
            assert entry.flag_bits & 8 and entry.compress_type == 0
            start = local + 30 + sum(struct.unpack_from("<HH", data, local + 26))
            end = start + entry.file_size
            assert data[start:end] == z.read(entry)
            assert data[end : end + 4] == b"PK\x07\x08"
            spans[names[entry.filename]].append((start, end))
            for i in (end + 4, central + 16):
                assert struct.unpack_from("<I", data, i)[0] == entry.CRC
                spans["crc"].append((i, i + 4))
    assert tuple(map(len, spans.values())) == (1, 1, 4)
    return spans


def run(folder):
    study = json.loads((BASE / "measured.json").read_text(encoding="utf-8"))
    found = {}
    for mode, obj in zip(("view", "copy", "cast"), study["outputs"], strict=True):
        assert obj["mode"] == mode and len(obj["results"]) == 18
        end = obj["start"] + obj["length"]
        for j, trial in enumerate(obj["results"]):
            name = (
                "original" if j == 0 else "repeat" if j == 1 else f"change-{j - 1:02}"
            )
            assert trial["name"] == name
            p = folder / mode / name / "10.pt"
            assert p.stat().st_size == obj["file"]
            b = p.read_bytes()
            assert sha256(b).hexdigest() == trial["sha256"]
            spans = locate(b)
            assert spans["pixels"] == [(640, end)]
            assert spans["id"] == [(end + 192, end + 232)]
            assert sorted(spans["crc"]) == [
                (end + k, end + k + 4) for k in (4, 236, 510, 621)
            ]
            if not j:
                first = b
            stats = {
                key: sum(first[i] != b[i] for a, z in parts for i in range(a, z))
                for key, parts in spans.items()
            }
            stats["total"] = sum(u != v for u, v in zip(first, b, strict=True))
            assert sum(stats[k] for k in spans) == stats["total"] == trial["bytes"]
            assert stats["pixels"] == trial["payload"]
            found[mode + "/" + name] = stats
    return found


if __name__ == "__main__":
    if not __debug__ or len(sys.argv) != 2:
        raise SystemExit("python where.py samples")
    print(json.dumps(run(Path(sys.argv[1])), indent=1))
