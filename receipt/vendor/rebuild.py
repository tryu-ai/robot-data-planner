# SPDX-License-Identifier: Apache-2.0
"""Rebuild columns.js from reviewed npm archives using Node and Python 3.12+."""

from pathlib import Path
import argparse
import base64
import hashlib
import json
import shutil
import subprocess
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parent
SUFFIX = (
    b'\nif(typeof module!=="undefined"&&module.exports)module.exports=ReceiptParquet;\n'
)


def rebuild(folder, tmp):
    specs = json.loads((ROOT / "dependencies.json").read_bytes())
    for name, spec in specs.items():
        filename = name + "-" + spec["version"] + ".tgz"
        source = folder / filename
        actual = (
            "sha512-"
            + base64.b64encode(hashlib.sha512(source.read_bytes()).digest()).decode()
        )
        if actual != spec["integrity"]:
            raise SystemExit(f"Digest mismatch for {filename}")
        target = tmp / "node_modules" / name
        target.mkdir(parents=True)
        with tarfile.open(source, "r:gz") as archive:
            for z in archive.getmembers():
                if (
                    not z.name.startswith("package/")
                    or not z.isfile()
                    or ".." in Path(z.name).parts
                ):
                    raise SystemExit(f"Unexpected archive layout in {filename}")
                z.name = z.name[len("package/") :]
                archive.extract(z, target, filter="data")
    for package in ("hyparquet", "fzstd"):
        license_file = tmp / "node_modules" / package / "LICENSE"
        if (
            license_file.read_bytes()
            != (ROOT / (package.upper() + "-MIT.txt")).read_bytes()
        ):
            raise SystemExit(f"Check upstream license for {package}")
    shutil.copy(ROOT / "entry.mjs", tmp)
    subprocess.run(
        [
            "node",
            "node_modules/esbuild-wasm/bin/esbuild",
            "entry.mjs",
            "--bundle",
            "--tree-shaking=true",
            "--minify-whitespace",
            "--minify-syntax",
            "--format=iife",
            "--global-name=ReceiptParquet",
            "--platform=browser",
            "--target=es2022",
            "--legal-comments=none",
            "--outfile=columns.js",
        ],
        cwd=tmp,
        check=True,
    )
    # The full licenses are included with both the source and the offline HTML.
    return (tmp / "columns.js").read_bytes() + SUFFIX


def main():
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument(
        "folder", type=Path, help="Directory containing the three pinned archives."
    )
    args = a.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        data = rebuild(args.folder, Path(tmp))
    if data != (ROOT / "columns.js").read_bytes():
        raise SystemExit("Rebuilt file differs from the checked-in reader")
    print("Verified columns.js", hashlib.sha256(data).hexdigest())


if __name__ == "__main__":
    main()
