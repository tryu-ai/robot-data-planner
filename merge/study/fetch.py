# SPDX-License-Identifier: Apache-2.0
"""Opt in to direct, anonymous downloads of one set of pinned public JSON files."""

import argparse
import hashlib
import json
import re
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import build_opener, HTTPRedirectHandler, Request

HERE = Path(__file__).resolve().parent
MAX = 256 * 1024


class Direct(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def identity(data):
    return hashlib.sha256(data).hexdigest()


def get_bytes(opener, url):
    # A fresh public request. No Hub client, tokens or cookies.
    req = Request(
        url,
        headers={
            "User-Agent": "robot-data-planner-study/1",
            "Accept": "application/json",
            "Accept-Encoding": "identity",
        },
    )
    for attempt in range(3):
        try:
            with opener.open(req, timeout=25) as r:
                if r.status != 200 or r.url != url:
                    raise ValueError("Not a direct public response")
                return r.read(MAX + 1)
        except HTTPError as exc:
            if exc.code not in {429, 500, 502, 503, 504} or attempt == 2:
                raise
            delay = exc.headers.get("Retry-After", "")
            if delay and (not delay.isdigit() or int(delay) > 60):
                raise
            time.sleep(max(int(delay or 0), 5 * (2**attempt)))
        except OSError:
            if attempt == 2:
                raise
            time.sleep(5 * (2**attempt))


def main():
    arg = argparse.ArgumentParser(description=__doc__)
    arg.add_argument(
        "directory",
        type=Path,
        help="Dedicated cache directory. Existing files must have the pinned digest.",
    )
    arg.add_argument(
        "--public",
        action="store_true",
        required=True,
        help="Contact huggingface.co for each missing public metadata file. The service can see these requests and your IP.",
    )
    arg.add_argument(
        "--challenge",
        action="store_true",
        help="Read the 105 held-out headers in find/queries.json instead of the 221 original headers.",
    )
    args = arg.parse_args()
    dest = args.directory
    if dest.is_symlink():
        raise SystemExit("Choose a regular directory.")
    dest.mkdir(parents=True, exist_ok=True)
    manifest = "find/queries.json" if args.challenge else "sources.json"
    listing = json.loads((HERE / manifest).read_bytes())
    pattern = r"[SG][0-9]{3}" if args.challenge else r"[MXY][0-9]{3}"
    totals = (105, 15) if args.challenge else (221, 3)
    if len(listing) != sum(totals) or len({row[0] for row in listing}) != len(listing):
        raise SystemExit("Incomplete or duplicate identifiers.")
    opener = build_opener(Direct())
    count = 0
    misses = []
    skipped = 0
    for tag, repo, sha, digest, _ in listing:
        if not re.fullmatch(pattern, tag):
            raise SystemExit("Invalid tag.")
        if args.challenge and not any([repo, sha, digest]):
            skipped += 1
            continue
        if (
            not re.fullmatch(r"[A-Za-z0-9_][\w.-]*/[A-Za-z0-9_][\w.-]*", repo, re.ASCII)
            or ".." in repo
            or not re.fullmatch("[0-9a-f]{40}", sha)
        ):
            raise SystemExit("Invalid identifier.")
        if not digest:
            skipped += 1
            continue
        if not re.fullmatch("[0-9a-f]{64}", digest):
            raise SystemExit("Invalid digest.")
        out = dest / (tag + ".json")
        if out.is_symlink() or (
            out.exists() and (not out.is_file() or out.stat().st_size > MAX)
        ):
            raise SystemExit(f"Refusing {tag}. Use a new directory.")
        if out.exists():
            if identity(out.read_bytes()) != digest:
                raise SystemExit(f"Would overwrite {tag}. Use a new directory.")
            count += 1
            continue
        url = f"https://huggingface.co/datasets/{repo}/raw/{sha}/meta/info.json"
        try:
            raw = get_bytes(opener, url)
        except (HTTPError, OSError, ValueError) as exc:
            status = exc.code if isinstance(exc, HTTPError) else type(exc).__name__
            print(tag, "unavailable", status, flush=True)
            misses.append(tag)
            if len(misses) >= 5 or status == 429:
                break
        else:
            if len(raw) > MAX or identity(raw) != digest:
                raise SystemExit(
                    f"{tag} failed digest or size check. No replacement downloaded."
                )
            with out.open("xb") as f:
                f.write(raw)
            count += 1
            if count % 25 == 0:
                print("Verified", count, flush=True)
        time.sleep(0.45)
    print("Verified", count, "files. Skipped", skipped, "historical misses.")
    if misses or (count, skipped) != totals:
        raise SystemExit(f"Incomplete. See {manifest} and the availability notes.")


if __name__ == "__main__":
    main()
