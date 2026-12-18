"""End-to-end size rules. Fixtures mimic ZIP directories only. Never load them."""

import io
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
import zipfile

from ptbytes import blocks, collect, storage_units

HERE = Path(__file__).resolve().parent
GOOD = "0+8+8+16"
BAD = (
    "",
    "1,000",
    "1 2",
    "-2",
    "1++1",
    "1e5",
    "2*4",
    "01",
    "０",
    "1\n2",
    "2.0",
    "+8",
    "3+",
    "8192/2",
    "4;3",
    "4=4",
    "9007199254740991+1",
    "8+" * 1024 + "0",
    "1000+" * 820 + "1",
    "1" * 4097,
)


def fixture(parts):
    raw = io.BytesIO()
    with zipfile.ZipFile(raw, "w") as z:
        z.writestr("archive/version", "3\n")
        z.writestr("archive/data.pkl", b"for a directory check only")
        for j, n in enumerate(parts):
            z.writestr(f"archive/data/{j}", bytes(n))
    return raw.getvalue()


class Blocks(unittest.TestCase):
    def setUp(self):
        self.tmp = TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.folder = Path(self.tmp.name)
        self.good = self.folder / "not-for-sharing.pt"
        self.good.write_bytes(fixture((16, 0, 8, 8)))

    def call(self, *args, code=0):
        p = subprocess.run(
            [sys.executable, str(HERE / "ptbytes.py"), *map(str, args)],
            text=True,
            capture_output=True,
            check=False,
        )
        self.assertEqual(p.returncode, code, p.stderr)
        self.assertNotIn("not-for-sharing", p.stdout + p.stderr)
        self.assertNotIn(str(self.folder), p.stdout + p.stderr)
        return p.stdout.strip()

    def test_pass_a_rule_to_another_batch(self):
        counts = self.call(self.good, "--show-blocks")
        self.assertEqual(counts, GOOD)
        self.good.unlink()
        for n, lengths in enumerate([(8, 8, 0, 16), (16, 16), (8, 8, 16), (8,), (64,)]):
            (self.folder / f"{n}.pt").write_bytes(fixture(lengths))
        stats = json.loads(self.call(self.folder, "--blocks", counts, "--json", code=1))
        self.assertEqual(
            (
                stats["above"],
                stats["below"],
                stats["same_total_changed"],
                stats["matching"],
                stats["first_difference"],
            ),
            (1, 1, 2, 1, 2),
        )
        self.assertEqual(stats, collect(self.folder, blocks=blocks("16+8+8+0")))
        self.assertIn("match", self.call(self.folder / "0.pt", "--blocks", counts))
        incomplete = self.folder / "5.pt"
        incomplete.write_bytes(b"incomplete")
        report = self.call(self.folder, "--blocks", counts, "--json", code=2)
        self.assertEqual(json.loads(report)["skipped"], 1)
        self.call(incomplete, "--show-blocks", code=2)

    def test_numeric_rule_keeps_all_files_including_source(self):
        v = json.loads(self.call(self.folder, "--blocks", GOOD, "--json"))
        self.assertIsNone(v["reference_file"])
        self.assertEqual(v["checked"], 1)
        self.call(self.folder, "--like", self.good, code=2)
        other = self.folder / "copy.pt"
        other.write_bytes(fixture((8, 8, 16)))
        self.assertEqual(storage_units(other), (8, 8, 16))
        v = json.loads(self.call(self.folder, "--like", self.good, "--json", code=1))
        self.assertEqual((v["checked"], v["same_total_changed"]), (1, 1))
        self.call(self.folder, "--each", "32")
        self.call(self.folder, "--blocks", "0", "--each", "32", code=2)
        self.call(self.folder, "--show-blocks", code=2)
        other.write_bytes(fixture((0,)))
        self.assertEqual(self.call(other, "--show-blocks"), "0")
        self.call(other, "--blocks", "0")

    def test_folder_covers_browser_extensions(self):
        # A reference exported from the browser must also find a different .pth.
        ref = self.call(self.good, "--show-blocks")
        bad = self.folder / "second.pth"
        bad.write_bytes(fixture((512,)))
        (self.folder / "tmp.pth.partial").write_bytes(fixture((512,)))
        nest = self.folder / "another-batch"
        nest.mkdir()
        (nest / "a.pth").write_bytes(fixture((512,)))
        stats = json.loads(self.call(self.folder, "--blocks", ref, "--json", code=1))
        self.assertEqual((stats["checked"], stats["above"], stats["first_difference"]),
                         (2, 1, 2))
        bad = bad.rename(self.folder / "z.PtH")
        stats = json.loads(self.call(self.folder, "--each", "32", "--json", code=1))
        self.assertEqual((stats["above"], stats["checked"]), (1, 2))
        bad.write_bytes(b"incomplete")
        stats = json.loads(self.call(self.folder, "--blocks", ref, "--json", code=2))
        self.assertEqual((stats["skipped"], stats["first_skipped"]), (1, 2))
        bad.write_bytes(fixture((0, 8, 8, 16)))
        self.call(self.folder, "--like", bad)
        self.good.unlink()
        self.assertIn("Checked 1", self.call(self.folder, "--blocks", ref))

    def test_bounds(self):
        for bad in BAD:
            with self.subTest(value=bad[:20]), self.assertRaises(ValueError):
                blocks(bad)
        self.assertEqual(blocks("0+" * 1023 + "0"), (0,) * 1024)
        self.assertEqual(blocks("9007199254740991"), (2**53 - 1,))
        self.assertEqual(len(blocks("1000+" * 819 + "0")), 820)
        self.call(self.good, "--blocks", "1++2", code=2)
        self.call(self.good, "--show-blocks", "--json", code=2)
        self.good.write_bytes(fixture((0,) * 1025))
        self.call(self.good, "--show-blocks", code=2)
        with self.assertRaises(ValueError):
            collect(self.good, blocks=(1,), like=self.good)


if __name__ == "__main__":
    unittest.main()
