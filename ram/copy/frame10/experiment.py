"""If only frame i changes, does 10.pt change?

python experiment.py                 # measure 54 writes in a temp directory
python experiment.py --write samples # also keep the 54 synthetic archives

Only loads archives it has just created in a temporary directory.
Requires a CPU build of PyTorch with the default ZIP serializer.
SPDX-License-Identifier: Apache-2.0
"""

import argparse
from hashlib import sha256
import json
from pathlib import Path
import struct
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import torch

HERE = Path(__file__).resolve().parent
DIGEST = "a69703d43349c1c5fbf7c7416c8af12579f70c4b40ae737de275a69c5cb9c927"
TARGET = 9
N = 16
H, W = 90, 160
SIZE = 2 * H * W
MODES = ("view", "copy", "cast")


def replace(batch, index):
    x = batch.clone()
    if index:
        row = x[index - 1]
        row.copy_(torch.where(row == 0, 255.0, 0.0))
    return x


def save_and_measure(batch, mode, path):
    # Always use the same basename. PyTorch embeds the archive name in its ZIP.
    row = batch[TARGET].to(torch.float16, copy=(mode == "copy"))
    torch.save(row, path)
    out = torch.load(path, weights_only=True, map_location="cpu")
    assert out.dtype == torch.float16 and out.shape == (H, W)
    assert torch.equal(row, out) and torch.equal(out.float(), batch[TARGET].float())
    data = path.read_bytes()
    with ZipFile(path) as f:
        assert f.testzip() is None
        item = f.getinfo("10/data/0")
        storage = f.read(item)
        assert (
            len(storage)
            == row.untyped_storage().nbytes()
            == (N * SIZE if mode == "view" else SIZE)
        )
        assert f.read("10/byteorder") == b"little"
        # The ZIP local header has two lengths for the name and extra fields.
        skip = sum(struct.unpack_from("<HH", data, item.header_offset + 26))
        start = item.header_offset + 30 + skip
        assert data[start : start + len(storage)] == storage
        contents = torch.frombuffer(bytearray(storage), dtype=torch.float16).reshape(
            -1, H, W
        )
        assert torch.equal(
            contents.float(), (batch if mode == "view" else row.unsqueeze(0)).float()
        )
        off = row.storage_offset() * 2
        assert off == (TARGET * SIZE if mode == "view" else 0)
    return data, out, start, len(storage), off


def changes(a, b):
    assert len(a) == len(b)
    return sum(x != y for x, y in zip(a, b, strict=True))


def measure(mode, pixels, path, folder):
    source = pixels.float() if mode == "cast" else pixels.half()
    runs = []
    for n in [-1, 0, *range(1, N + 1)]:
        batch = replace(source, max(n, 0))
        assert (batch != source).sum().item() == (H * W if n > 0 else 0)
        data, decoded, start, length, off = save_and_measure(batch, mode, path)
        if n < 0:
            original = data
            answer = decoded
            initial = (start, length, off)
        assert initial == (start, length, off)
        byte_delta = changes(data, original)
        stored_delta = changes(
            data[start : start + length], original[start : start + length]
        )
        value_delta = int((answer != decoded).sum().item())
        assert value_delta == (H * W if n == TARGET + 1 else 0)
        assert (
            (byte_delta > 0)
            == (stored_delta > 0)
            == (n == TARGET + 1 or (n > 0 and mode == "view"))
        )
        assert byte_delta >= stored_delta
        key = "original" if n < 0 else "repeat" if n == 0 else f"change-{n:02}"
        runs.append(
            dict(
                name=key,
                sha256=sha256(data).hexdigest(),
                bytes=byte_delta,
                payload=stored_delta,
                values=value_delta,
            )
        )
        if folder:
            dest = folder / mode / key / "10.pt"
            dest.parent.mkdir(parents=True)
            with dest.open("xb") as fh:
                fh.write(data)
    return dict(
        mode=mode,
        file=len(original),
        start=start,
        length=length,
        offset=off,
        results=runs,
    )


def run(folder):
    torch.set_num_threads(1)
    data = (HERE / "frames.gray").read_bytes()
    assert sha256(data).hexdigest() == DIGEST and len(data) == N * H * W
    pixels = torch.frombuffer(bytearray(data), dtype=torch.uint8).reshape(N, H, W)
    if folder:
        folder.mkdir(parents=True, exist_ok=False)
    with TemporaryDirectory() as d:
        path = Path(d) / "10.pt"
        outputs = [measure(m, pixels, path, folder) for m in MODES]
    return dict(version=torch.__version__, frames=DIGEST, outputs=outputs)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Use Python with assertions enabled.")
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--write", type=Path, help="a new folder for all the example files")
    print(json.dumps(run(p.parse_args().write), indent=1))
