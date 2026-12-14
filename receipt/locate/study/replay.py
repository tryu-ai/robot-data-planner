# SPDX-License-Identifier: Apache-2.0
"""Recheck the episode index and integer frame IDs for one pinned revision.

No network unless --hub is explicit. Default scope is the listed and
observed files for ID 3. With --all, read every file in numeric order.
No model, video decoder, dataset script, credentials or cache writes.
"""

import argparse
import csv
import hashlib
import io
import json
import re
import tempfile
import subprocess
import time
from pathlib import Path
from email.parser import BytesHeaderParser
from urllib.parse import urlsplit

import pyarrow as pa
import pyarrow.parquet as pq

HERE = Path(__file__).resolve().parent
INDEX = "meta/episodes/chunk-000/file-000.parquet"
HEADER = "meta/info.json"
COLUMNS = ["index", "episode_index", "frame_index"]
KEYS = [
    "episode_index",
    "length",
    "dataset_from_index",
    "dataset_to_index",
    "data/chunk_index",
    "data/file_index",
]
SPLIT_HEADER = (
    2968,
    "630630a1a4f07fc9fc1f1b2b7987ed3bd034bd8cffaaf8a0e6939ae9c468445d",
)
SOURCES = {
    "inline": (
        "HuggingFaceVLA/libero",
        "86958911c0f959db2bbbdb107eb3e17c5f9c798e",
        (2409, "c4e032902aa4c2a694d35e8a0cc7b592a8816123f46c33ee629dfca29f1e954e"),
        (982569, "708573e3caf9f03aed5f572d73ac6a29c0209ce4579bfc794bc6c4b1c1ff68b5"),
    ),
    "before": (
        "lerobot/libero",
        "1595a93b43aa055e55c127a4f0b4a99bb8035447",
        SPLIT_HEADER,
        (84386, "539237daff5e109e8ddd193ab9c8e54b844444c976fb72cb2f34d975dd82aa3d"),
    ),
    "after": (
        "lerobot/libero",
        "a1aaacb7f6cd6ee5fb43120f673cebb0cfea7dd4",
        SPLIT_HEADER,
        (87332, "324db6d3f8efbfb340177507c11bfa2e78b1753c46802b3700fa8c8b4be461db"),
    ),
}
OPTIONS = dict(
    pre_buffer=False,
    arrow_extensions_enabled=False,
    page_checksum_verification=True,
    thrift_string_size_limit=12_000_000,
    thrift_container_size_limit=200_000,
    schema_depth_limit=36,
)


class Check(Exception):
    pass


def require(value, reason="Verification failed"):
    if not value:
        raise Check(reason)


def sha(data):
    return hashlib.sha256(data).hexdigest()


class Reader:
    def __init__(self, version, path):
        self.version = version
        self.root = path
        self.bytes = 0
        self.count = 0
        self.last = 0

    def remote(self, name, size, start, end):
        repo, pin, _, _ = SOURCES[self.version]
        url = f"https://huggingface.co/datasets/{repo}/resolve/{pin}/{name}"
        partial = end - start != size
        time.sleep(max(0, self.last + 1.12 - time.monotonic()))
        self.last = time.monotonic()
        # Do not echo signed redirects. No shell, user curl config or -L.
        with tempfile.TemporaryDirectory() as td:
            headers = Path(td) / "headers"
            for _ in range(4):
                u = urlsplit(url)
                require(
                    u.scheme == "https"
                    and u.hostname
                    and not u.port
                    and not u.username
                    and not u.password
                )
                require(u.hostname == "huggingface.co" or u.hostname.endswith(".hf.co"))
                require(
                    len(url) < 16384 and not any(ord(s) < 32 or s in '"\\' for s in url)
                )
                cmd = [
                    "curl",
                    "-q",
                    "--silent",
                    "--fail",
                    "--globoff",
                    "--proto",
                    "=https",
                    "--connect-timeout",
                    "10",
                    "--max-time",
                    "35",
                    "--max-filesize",
                    str(max(65536, end - start)),
                    "--dump-header",
                    str(headers),
                    "--header",
                    "Accept-Encoding: identity",
                    "--user-agent",
                    "episode-finder-replay/1",
                    "--config",
                    "-",
                ]
                if partial:
                    cmd += ["--range", f"{start}-{end - 1}"]
                resp = subprocess.run(
                    cmd,
                    input=('url = "' + url + '"\n').encode(),
                    timeout=40,
                    capture_output=True,
                )
                raw = headers.read_bytes().rstrip().split(b"\r\n\r\n")[-1]
                status, _, block = raw.partition(b"\r\n")
                require(
                    re.match(rb"HTTP/\S+ \d{3}", status),
                    "No HTTP response. Check curl and the connection.",
                )
                code = int(status.split()[1])
                require(code not in (401, 403, 429), f"Stopped at HTTP {code}")
                require(
                    resp.returncode == 0, f"HTTP {code}, curl exit {resp.returncode}"
                )
                fields = BytesHeaderParser().parsebytes(block)
                quota = re.search(r";r=(\d+);", fields.get("RateLimit", ""))
                require(
                    not quota or int(quota.group(1)) >= 60,
                    "Near request limit. Use a local copy.",
                )
                if code in (301, 302, 307, 308):
                    require(len(fields.get_all("Location", [])) == 1)
                    url = fields.get("Location", "")
                    if url.startswith("/") and not url.startswith("//"):
                        url = "https://" + u.hostname + url
                    continue
                require(code == (206 if partial else 200), "Range not honored")
                if partial:
                    require(
                        fields.get_all("Content-Range", [])
                        == [f"bytes {start}-{end - 1}/{size}"],
                        "Wrong byte range",
                    )
                return resp.stdout
        raise Check("Unexpected redirect")

    def read(self, name, size, digest, start=0, stop=None):
        end = size if stop is None else stop
        require(
            name in (HEADER, INDEX)
            or re.fullmatch(r"data/chunk-000/file-\d{3}\.parquet", name)
        )
        require(0 <= start < end <= size and end - start <= 2_000_000)
        if self.root is None:
            b = self.remote(name, size, start, end)
        else:
            p = self.root / name
            require(
                p.is_file() and p.stat().st_size == size, "Missing file or size differs"
            )
            with p.open("rb") as f:
                f.seek(start)
                b = f.read(end - start)
        require(
            len(b) == end - start and sha(b) == digest, "Byte count or digest differs"
        )
        self.bytes += len(b)
        self.count += 1
        return b


class Ranges(io.RawIOBase):
    """Expose known byte intervals. Refuse reads across holes."""

    def __init__(self, n, segments):
        super().__init__()
        self.n = n
        self.at = 0
        self.segments = segments

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.at

    def seek(self, pos, whence=0):
        self.at = ({0: 0, 1: self.at, 2: self.n}[whence]) + pos
        require(0 <= self.at <= self.n)
        return self.at

    def read(self, n=-1):
        left = self.at
        right = self.n if n < 0 else min(self.at + n, self.n)
        for a, raw in self.segments:
            if a <= left <= right <= a + len(raw):
                self.at = right
                return raw[left - a : right - a]
        raise Check("Decoder asked for a column outside verified ranges")


def read_inline(reader, i, entry):
    require(i == int(entry["file"]))
    path = f"data/chunk-000/file-{i:03d}.parquet"
    total, footer, a, b = map(
        int,
        [entry["bytes"], entry["footer_start"], entry["ids_start"], entry["ids_stop"]],
    )
    require(4 <= a < b <= footer < total)
    tail = reader.read(path, total, entry["footer_sha256"], footer, total)
    require(
        tail[-4:] == b"PAR1" and int.from_bytes(tail[-8:-4], "little") + 8 == len(tail)
    )
    ids = reader.read(path, total, entry["ids_sha256"], a, b)
    # Supply a validated footer to avoid PyArrow's speculative 64 KiB tail read.
    meta = pq.ParquetFile(pa.BufferReader(b"PAR1" + tail), **OPTIONS).metadata
    require(meta.num_rows == int(entry["rows"]) and meta.num_row_groups == 1)
    chunks = []
    for j in range(meta.num_columns):
        c = meta.row_group(0).column(j)
        if c.path_in_schema in COLUMNS:
            start = (
                c.dictionary_page_offset
                if c.has_dictionary_page
                else c.data_page_offset
            )
            chunks.append((start, start + c.total_compressed_size))
    chunks.sort()
    require(
        len(chunks) == 3
        and chunks[0][0] == a
        and chunks[-1][1] == b
        and all(x[1] == y[0] for x, y in zip(chunks, chunks[1:]))
    )
    view = Ranges(total, [(a, ids), (footer, tail)])
    return pq.ParquetFile(view, metadata=meta, **OPTIONS).read(
        columns=COLUMNS, use_threads=False
    )


def run(reader, episode):
    key = reader.version
    repo, pin, h, m = SOURCES[key]
    info = json.loads(reader.read(HEADER, *h))
    require((info["total_episodes"], info["total_frames"]) == (1693, 273465))
    blob = reader.read(INDEX, *m)
    index = (
        pq.ParquetFile(pa.BufferReader(blob), **OPTIONS)
        .read(columns=KEYS, use_threads=False)
        .to_pylist()
    )
    base = json.loads((HERE / "map.json").read_bytes())
    variants = json.loads((HERE / "versions.json").read_bytes())
    with (HERE / "proof.csv").open(newline="", encoding="utf-8") as f:
        manifest = list(csv.DictReader(f))
    inline = key == "inline"
    files = base["files"] if inline else variants["files"]
    mapping = base["locations"]
    require((base["sha"] if inline else variants[key]) == pin)
    require(len(index) == len(mapping) == 1693 and len(files) == len(manifest) == 377)
    start = 0
    for i, r in enumerate(index):
        n, declared, _, _ = mapping[i]
        if not inline:
            declared = variants["previous" if key == "before" else "fixed"][i]
        require(
            [r[k] for k in KEYS] == [i, n, start, start + n, 0, declared],
            "Index differs",
        )
        start += n
    require(start == 273465)
    full = episode is None
    target = (
        set(range(377))
        if full
        else {index[episode]["data/file_index"], mapping[episode][2]}
    )
    observations = {}
    count = 0
    for f in sorted(target):
        n, total, digest = files[f]
        if inline:
            e = manifest[f]
            require(total == int(e["bytes"]) and digest == e["lfs_sha256"])
            t = read_inline(reader, f, e)
        else:
            b = reader.read(f"data/chunk-000/file-{f:03d}.parquet", total, digest)
            t = pq.ParquetFile(pa.BufferReader(b), **OPTIONS).read(
                columns=COLUMNS, use_threads=False
            )
        require(
            t.num_rows == n
            and t.num_columns == 3
            and all(t[c].null_count == 0 and t[c].type == pa.int64() for c in COLUMNS)
        )
        for j, (g, ep, frame) in enumerate(
            zip(*[t[c].to_pylist() for c in COLUMNS], strict=True)
        ):
            require(0 <= ep < len(index))
            if full:
                require(g == count, "Global row order differs")
            row = index[ep]
            require(
                g == row["dataset_from_index"] + frame and 0 <= frame < row["length"]
            )
            if ep not in observations:
                observations[ep] = [f, j, 0]
            file, begin, seen = observations[ep]
            require(
                (file, j, frame) == (f, begin + seen, seen),
                "More than one run or nonconsecutive IDs",
            )
            observations[ep][2] += 1
            count += 1
    if full:
        require(count == 273465 and len(observations) == 1693)
    else:
        require(episode in observations)
    matches = 0
    for ep, (f, j, n) in sorted(observations.items()):
        require(
            n == index[ep]["length"] and (f, j) == tuple(mapping[ep][2:]),
            "Location differs",
        )
        matches += int(index[ep]["data/file_index"] == f)
    result = dict(
        repository=repo,
        revision=pin,
        files=len(target),
        integer_rows=count,
        runs=len(observations),
        listed_here=matches,
        listed_elsewhere=len(observations) - matches,
        payload_bytes_including_header_and_index=reader.bytes,
        scope="Three ID columns in selected files. No media, action quality or training check.",
    )
    if not full:
        f, j, n = observations[episode]
        result.update(
            selected_id=episode,
            listed_file=index[episode]["data/file_index"],
            observed_file=f,
            row_start=j,
            row_stop=j + n,
        )
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    src = p.add_mutually_exclusive_group(required=True)
    src.add_argument("--root", type=Path, help="Trusted copy of this dataset revision")
    src.add_argument(
        "--hub", action="store_true", help="Allow HTTPS reads from Hugging Face"
    )
    p.add_argument("--version", choices=SOURCES, default="inline")
    scope = p.add_mutually_exclusive_group()
    scope.add_argument("--episode", type=int, default=3)
    scope.add_argument(
        "--all", action="store_true", help="Read all 377 files instead of one check"
    )
    args = p.parse_args()
    if not 0 <= args.episode <= 1692:
        p.error("ID outside the example")
    try:
        report = run(
            Reader(args.version, args.root), None if args.all else args.episode
        )
    except Check as e:
        raise SystemExit(str(e)) from None
    except Exception as e:
        raise SystemExit(
            "Could not complete the check ("
            + type(e).__name__
            + "). No partial result."
        ) from None
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
