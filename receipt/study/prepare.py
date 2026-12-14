# SPDX-License-Identifier: Apache-2.0
"""Optional anonymous replay of pinned public metadata. No model, video or dataset code."""

from argparse import ArgumentParser
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError
from urllib.parse import urlsplit
from collections import Counter
import json
import re
import time

from sample import (
    Path,
    MB,
    digest,
    checked,
    sources,
    read,
    check_entries,
    inventory,
    payload,
)


class Direct(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


class Public:
    def __init__(self):
        self.last = 0
        self.client = build_opener(Direct())

    def read(self, url, limit, blob=False):
        for _ in range(3):
            time.sleep(max(0, 1.12 + self.last - time.monotonic()))
            self.last = time.monotonic()
            u = urlsplit(url)
            checked(
                u.scheme == "https" and not u.port and not u.username and not u.password
            )
            checked(
                u.hostname == "huggingface.co"
                or (blob and u.hostname and u.hostname.endswith(".hf.co"))
            )
            req = Request(
                url,
                headers={
                    "User-Agent": "public-robot-metadata-replay/1",
                    "Accept-Encoding": "identity",
                },
            )
            try:
                answer = self.client.open(req, timeout=35)
            except HTTPError as err:
                if not blob or err.code not in {301, 302, 307, 308}:
                    raise
                url = err.headers["Location"]
                if url.startswith("/") and not url.startswith("//"):
                    url = "https://" + u.hostname + url
                continue
            with answer as f:
                checked(
                    f.status == 200 and f.geturl() == url and not f.headers.get("Link")
                )
                quota = re.search(r";r=(\d+);", f.headers.get("RateLimit", ""))
                if quota and int(quota.group(1)) < 60:
                    raise SystemExit("Stopping before rate limit.")
                value = f.read(limit + 1)
                checked(len(value) <= limit)
                return value
        raise ValueError("Unexpected redirect")


def entries(data):
    checked(type(data) is list and len(data) < 1000)
    result = []
    for row in data:
        if row.get("type") != "file":
            continue
        p = row["path"]
        if p.startswith("meta/episodes/") and p.endswith(".parquet"):
            kind = "m"
        elif p.startswith("data/") and p.endswith(".parquet"):
            kind = "d"
        elif p.startswith("videos/") and p.lower().endswith(
            (".mp4", ".mov", ".mkv", ".webm", ".avi")
        ):
            kind = "v"
        else:
            continue
        n = row["size"]
        lfs = row.get("lfs") or {}
        h = lfs.get("oid") if lfs.get("size") == n else None
        if not re.fullmatch("[a-f0-9]{64}", h or ""):
            h = None
        if kind == "v" or not re.fullmatch(
            r"(?:meta/episodes|data)/chunk-[0-9]{3,6}/file-[0-9]{3,6}\.parquet", p
        ):
            p = ""
        result.append([kind, n, h, p])
    return result


def save(p, b):
    with p.open("xb") as f:
        f.write(b)


def fetch_metadata(client, cache, extra):
    for k, name, v, h, d in sources(extra):
        head = cache / "heads" / (k + ".json")
        if not head.exists():
            buf = client.read(
                f"https://huggingface.co/datasets/{name}/raw/{v}/meta/info.json", 262144
            )
            checked(digest(buf) == h)
            save(head, buf)
        checked(digest(read(head, 262144)) == h)
        file = cache / "trees" / (k + ".json")
        if not file.exists():
            url = f"https://huggingface.co/api/datasets/{name}/tree/{v}?recursive=true&expand=false"
            rows = entries(json.loads(client.read(url, 7000000)))
            check_entries(rows, d)
            save(
                file,
                json.dumps(
                    dict(tag=k, revision=v, complete=True, entries=rows)
                ).encode(),
            )
    return inventory(cache, extra)


def choose(listings, headers, extra, with_data):
    # Only pinned episode metadata. Optionally include the two matched
    # data-file pairs and the two-part illustrative follow-up, never a video.
    repeated = Counter()
    for files in listings.values():
        repeated.update({v[2] for v in files if v[0] == "d" and v[2]})
    jobs = {}
    for k, name, v, h, d in sources(extra):
        case = headers[k]["total_episodes"] == 10 and headers[k]["total_frames"] == 7022
        for e in listings[k]:
            kind, n, oid, p = e
            if kind != "m":
                if not (
                    with_data
                    and kind == "d"
                    and not extra
                    and (case or repeated[oid] > 1)
                ):
                    continue
            checked(p and oid and 12 <= n <= 64 * MB)
            if oid not in jobs:
                jobs[oid] = (name, v, e)
    for kind, limit in [("m", 200 if extra else 384), ("d", 4)]:
        selected = [e for _, _, e in jobs.values() if e[0] == kind]
        checked(len(selected) <= 2048 and sum(v[1] for v in selected) <= limit * MB)
    return jobs


def prepare(args):
    place = args.directory
    place.mkdir(exist_ok=True)
    checked(not place.is_symlink())
    for sub in ("heads", "trees", "blobs"):
        folder = place / sub
        folder.mkdir(exist_ok=True)
        checked(not folder.is_symlink())
    client = Public()
    for extra in (False, True):
        index, headers = fetch_metadata(client, place, extra)
        jobs = choose(index, headers, extra, args.with_data)
        print(
            len(index),
            "complete public snapshots,",
            len(jobs),
            "distinct objects to check.",
            flush=True,
        )
        for h, (name, v, e) in jobs.items():
            target = place / "blobs" / h
            if target.exists():
                payload(place, e)
                continue
            b = client.read(
                f"https://huggingface.co/datasets/{name}/resolve/{v}/{e[3]}", e[1], True
            )
            checked(len(b) == e[1] and b[:4] == b[-4:] == b"PAR1" and digest(b) == h)
            save(target, b)
    print("All selected objects verified.")


def main():
    p = ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument(
        "--public",
        action="store_true",
        required=True,
        help="Allow public Hub and storage requests without credentials.",
    )
    p.add_argument(
        "--with-data",
        action="store_true",
        help="Include up to 4 MiB of pinned action and state Parquet data for the optional numerical check.",
    )
    args = p.parse_args()
    try:
        prepare(args)
    except (ValueError, KeyError, OSError, TimeoutError, TypeError) as error:
        raise SystemExit(
            f"Source or verification unavailable ({type(error).__name__}). Stopped without replacing any input."
        ) from None


if __name__ == "__main__":
    main()
