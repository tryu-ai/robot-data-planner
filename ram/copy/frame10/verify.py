"""Repeat the experiment and compare the results. Use Python 3.10+ and PyTorch.

python verify.py                  # byte counts and hashes of all runs
python verify.py --page out.html  # source bundle only, exact match required
"""

import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import experiment
import where

BASE = Path(__file__).resolve().parent


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--page", type=Path, help="build from full source, new name only")
    out = p.parse_args().page
    if out and not (BASE / "package.py").exists():
        p.error("Building the HTML page requires the full source bundle.")
    expected = json.loads((BASE / "measured.json").read_text(encoding="utf-8"))
    with TemporaryDirectory() as d:
        examples = Path(d) / "examples"
        actual = experiment.run(examples)
        print("PyTorch", actual["version"])
        if actual["frames"] != expected["frames"]:
            raise SystemExit("The starting images do not match.")
        if actual["outputs"] != expected["outputs"]:
            print(
                "The files differ from the recorded builds. Compare experiment.py output."
            )
            print(
                "Filenames, archive headers and serialization can vary between builds."
            )
            raise SystemExit(1)
        counts = where.run(examples)
        print(len(counts), "files match. First-frame edit with the view:")
        print(json.dumps(counts["view/change-01"]))
        if out:
            import package

            package.build(examples, out)


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Do not use -O or -OO.")
    main()
