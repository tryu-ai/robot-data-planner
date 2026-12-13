"""Pin public curation journals. Read only five named members in memory."""

import hashlib
import json
import tarfile
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent
REV = "a9f652f4df65eb096ba9f96d325e27a3a089cb06"
URL = (
    "https://huggingface.co/datasets/mcobzarenco/community_curated_v0/resolve/"
    + REV
    + "/provenance/curation_archive.tar.gz"
)
SIZE = 28582139
HASH = "2521a1f6fe90f980450e3a1422f53a513186c75d221e9ff765781d3e42ad4dff"
FILES = {
    "pilot_opus": (
        7459422,
        "801e3739865257abe4f333c2af236dec1c319fbca4f39ccfc79cdf2aa5a2c98d",
    ),
    "pilot_opus5": (
        8470289,
        "b72cbd30d5826179b4b94709e446b97dd79006c42be9116a3c1a449e327d877f",
    ),
    "pilot_haiku": (
        8236170,
        "c806d2d323ed5244689f165789fefd1f4936ebb4c4e09aa1cda4202803284b39",
    ),
    "full_opus5": (
        214758809,
        "9db72bfb2470e41f9e46721f57a22f001d6e23a517e9c258bf2999c8769e422e",
    ),
    "review_worksheet": (
        66929,
        "d29be8254679440ef351e7b83f13f87bdd4062e2fa6242fc374b2ae32703a8b8",
    ),
}


def check(x, msg="Unexpected source structure"):
    if not x:
        raise ValueError(msg)


def validate(path):
    check(path.is_file() and path.stat().st_size == SIZE, "Wrong archive length")
    with path.open("rb") as r:
        check(
            hashlib.file_digest(r, "sha256").hexdigest() == HASH, "Wrong archive hash"
        )


def cache(path, fetch):
    if fetch and not path.exists():
        check(
            not path.resolve().is_relative_to(ROOT.parent),
            "Keep the archive outside the repo",
        )
        path.parent.mkdir(exist_ok=True, parents=True)
        with TemporaryDirectory(dir=path.parent) as tmp:
            dest = Path(tmp) / "source"
            with urlopen(URL, timeout=120) as stream:
                check(stream.geturl().startswith("https://"))
                dest.write_bytes(stream.read(SIZE + 1))
            validate(dest)
            check(not path.exists())
            dest.replace(path)
    validate(path)


def journals(path, fetch=False):
    cache(path, fetch)
    seen = set()
    with tarfile.open(path, "r|gz") as archive:
        for member in archive:
            key = member.name.rsplit("/", 1)[-1].removesuffix(".jsonl")
            if key not in FILES or member.name != "durable/judge/" + key + ".jsonl":
                continue
            size, digest = FILES[key]
            check(member.isfile() and member.size == size and key not in seen)
            seen.add(key)
            reader = archive.extractfile(member)
            checksum = hashlib.sha256()

            def read_lines():
                for raw in reader:
                    checksum.update(raw)
                    yield json.loads(raw)

            yield key, read_lines()
            check(
                checksum.hexdigest() == digest, "Wrong member hash or incomplete read"
            )
    check(seen == set(FILES))
