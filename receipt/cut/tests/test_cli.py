# SPDX-License-Identifier: Apache-2.0
"""Run with python3 -BI tests/test_cli.py. Test files never leave a temporary folder."""

from __future__ import annotations
import contextlib
import csv
from fractions import Fraction
import io
import json
from pathlib import Path
import random
import shutil
import sys
import tempfile
import unittest

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))
import check_cut as c  # noqa: E402
import check_card as card  # noqa: E402
import make_manifest as m  # noqa: E402
import rebuild_cut as rb  # noqa: E402

try:
    import pyarrow as pa
    import pyarrow.parquet as pq
except ImportError:
    pa = None


def fake(seq, *, step=1, origin=0, tags=()):
    return c.Video(
        tuple(seq), Fraction(1, 30), origin, step, (640, 360, "yuv420p"), tags
    )


class Sequences(unittest.TestCase):
    def test_overlap(self):
        rng = random.Random(701)
        for _ in range(3000):
            data = "".join(rng.choices("ABC", k=rng.randrange(30)))
            need = "".join(rng.choices("ABC", k=rng.randrange(1, 12)))
            found = [k for k in range(len(data)) if data.startswith(need, k)]
            self.assertEqual(
                c.occurrence(data, need),
                (len(found), found[0] if len(found) == 1 else None),
            )

    def test_classify(self):
        base = fake("ABCDEFGHI")
        pairs = {
            "CDE": "exact",
            "ABCD": "early",
            "DEFG": "late",
            "CDEF": "extra_tail",
            "ABCDE": "extra_head",
            "BCDEF": "extra_both",
            "CD": "short",
            "CXE": "review_pixels",
            "CDECDE": "multiple_locations",
        }
        for word, answer in pairs.items():
            item = c.compare(base, fake(word), 2, 3)
            self.assertEqual(item["status"], answer)
        self.assertEqual(c.compare(base, fake("BCDEF"), 2, 3)["expected_at"], 1)
        self.assertEqual(
            c.compare(base, fake("CXE"), 2, 3)["first_source_basis"], "first_frame_only"
        )
        for bad in ((-1, 2), (8, 2), (0, 0), (True, 1)):
            with self.assertRaises(c.Refuse):
                c.compare(base, fake("AB"), *bad)

    def test_still(self):
        frozen = fake("AAAAA")
        item = c.compare(frozen, fake("AA"), 1, 2)
        self.assertEqual(item["status"], "multiple_locations")
        self.assertEqual(item["full_clip_matches"], 4)
        self.assertIsNone(item["offset_frames"])
        a = c.compare(fake("ABACAB"), fake("ACA"), 2, 3)
        self.assertEqual(a["first_frame_matches"], 3)
        self.assertEqual(a["full_clip_matches"], 1)
        self.assertEqual(a["first_source_frame"], 2)
        self.assertEqual(a["status"], "exact")

    def test_time_color(self):
        base = fake("ABC")
        for changes in (dict(step=2), dict(origin=1), dict(step=None)):
            self.assertEqual(
                c.compare(base, fake("AB", **changes), 0, 2)["status"], "check_timing"
            )
        self.assertEqual(
            c.compare(base, fake("AB", tags=("bt709",)), 0, 2)["status"],
            "check_color_metadata",
        )
        self.assertEqual(
            c.compare(base, fake("AB"), 0, 2, c.rate("10"))["status"],
            "check_source_fps",
        )
        self.assertEqual(
            c.compare(base, fake("AB"), 0, 2, c.rate("30.0"))["status"], "exact"
        )

    def test_numbers(self):
        for bad in [
            "1,5",
            "1/2",
            "+3",
            "1e2",
            "0",
            "3000",
            ".4",
            "/30",
            "NaN",
            "3\n",
            "-0",
            "",
            None,
        ]:
            with self.assertRaises(c.Refuse):
                c.rate(bad)
        self.assertEqual(m.selection("2-3,9"), {2, 3, 9})
        for t in ["", ",", "2-0", "9,9", "2,1-3", "0-1001", "X"]:
            with self.assertRaises(m.Stop):
                m.selection(t)
        self.assertEqual(m.on_grid(0.03333333334, Fraction(30)), 1)
        for v in [0.04, -1, True, float("nan"), float("inf")]:
            with self.assertRaises(m.Stop):
                m.on_grid(v, Fraction(30))


class Folder(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.root = Path(t.name).resolve()

    def write(self, name, data="x"):
        p = self.root / name
        p.parent.mkdir(exist_ok=True, parents=True)
        p.write_text(data, encoding="utf-8")
        return p


class LocalInputs(Folder):
    def test_manifest(self):
        self.write("secret-file.mp4")
        for ref in [
            "../q",
            "./q",
            "/root",
            "q//s",
            "C:/x.mp4",
            "http://x",
            r"Q:\x",
            "q\tq",
        ]:
            with self.assertRaises(c.Refuse):
                c.batch_file(self.root, ref)
        f = self.write(
            "a.csv", "source,clip,start,frames\nsecret-file.mp4,secret-file.mp4,0,2\n"
        )
        self.assertIsNone(c.batches(f)[0][-1])
        for header, row in [
            ("src,clip,start,frames", "secret-file.mp4,a.mp4,0,2"),
            ("source,clip,start,frames", "secret-file.mp4,secret-file.mp4,2,3,2"),
            ("source,clip,start,frames,fps", "secret-file.mp4,secret-file.mp4,2,3,"),
        ]:
            f = self.write("a.csv", header + "\n" + row + "\n")
            with self.assertRaises(c.Refuse):
                c.batches(f)

    def test_link(self):
        a = self.write("target.mp4")
        try:
            (self.root / "s.mp4").symlink_to(a)
        except OSError:
            self.skipTest("Symlinks unavailable")
        with self.assertRaises(c.Refuse):
            c.batch_file(self.root, "s.mp4")
        with self.assertRaises(m.Stop):
            m.inside(self.root, "s.mp4")

    def test_no_path_in_errors(self):
        f = self.write("secret-file.mp4")
        result = io.StringIO()
        with contextlib.redirect_stdout(result):
            self.assertEqual(
                c.main([str(f), str(f), "--start", "0", "--frames", "2", "--json"]), 2
            )
        self.assertNotIn("secret", result.getvalue())
        self.assertEqual(
            json.loads(result.getvalue())["results"][0]["status"], "unavailable"
        )

    @unittest.skipUnless(
        shutil.which("ffmpeg") and shutil.which("ffprobe"), "Requires FFmpeg"
    )
    def test_decode(self):
        d = HERE / "examples"
        result = io.StringIO()
        with contextlib.redirect_stdout(result):
            self.assertEqual(c.main(["--manifest", str(d / "pairs.csv"), "--json"]), 1)
        a, b = json.loads(result.getvalue())["results"]
        self.assertEqual(
            (a["first_source_frame"], a["expected_at"], a["status"]),
            (28, 2, "extra_head"),
        )
        self.assertEqual(
            (b["first_source_frame"], b["expected_at"], b["status"]),
            (30, 0, "extra_tail"),
        )
        self.assertFalse(b["clock_equal"])
        self.assertNotIn(".mp4", result.getvalue())


class References(Folder):
    def test_refuse(self):
        base = fake("ABCABCD")
        for clip, start, n in [
            (fake("AB"), 0, 2),
            (fake("ABC"), 0, 2),
            (fake("XABYAB"), 0, 2),
            (fake("XY"), 2, 2),
        ]:
            with self.assertRaises(c.Refuse):
                rb.candidate(base, clip, start, n, None)
        with self.assertRaises(c.Refuse):
            rb.candidate(base, fake("ABCD"), 3, 3, c.rate("10"))
        self.assertIsNone(rb.candidate(fake("ABCD"), fake("ABC"), 0, 3, None))

    @unittest.skipUnless(
        shutil.which("ffmpeg") and shutil.which("ffprobe"), "Requires libx264 in FFmpeg"
    )
    def test_wrong_anchor(self):
        d = HERE / "examples"
        src = d / "A-source.mp4"
        clip = self.root / "short-window.mp4"
        c.tool(
            [
                "ffmpeg",
                "-v",
                "error",
                "-nostdin",
                "-ss",
                "0.933333",
                "-i",
                str(src),
                "-t",
                "1.000000",
                "-c",
                "copy",
                "-avoid_negative_ts",
                "1",
                "-n",
                str(clip),
            ]
        )
        ref = c.read_video(src)
        out = c.read_video(clip)
        verdict = c.compare(ref, out, 30, 30)
        self.assertEqual(verdict["status"], "early")
        self.assertTrue(verdict["clock_equal"])
        self.assertEqual(verdict["delta_frames"], 0)
        self.assertEqual(verdict["first_source_frame"], 28)
        self.assertIsNone(verdict["expected_at"])
        with self.assertRaises(c.Refuse):
            rb.candidate(ref, out, 30, 30, None)

    @unittest.skipUnless(
        shutil.which("ffmpeg") and shutil.which("ffprobe"), "Requires libx264 in FFmpeg"
    )
    def test_write(self):
        d = HERE / "examples"
        dest = self.root / "copies"
        args = ["--manifest", str(d / "pairs.csv")]
        result = io.StringIO()
        originals = {k: k.read_bytes() for k in d.glob("*.mp4")}
        with contextlib.redirect_stdout(result):
            self.assertEqual(rb.main(args), 0)
            self.assertFalse(dest.exists())
            self.assertEqual(rb.main([*args, "--write-to", str(dest)]), 0)
            self.assertEqual(rb.main([*args, "--write-to", str(dest)]), 2)
        self.assertEqual(
            [json.loads(r)["status"] for r in result.getvalue().splitlines()],
            ["candidate"] * 2 + ["verified_copy"] * 2 + ["no_copy"],
        )
        self.assertNotIn(str(self.root), result.getvalue())
        written = sorted(dest.iterdir())
        self.assertEqual(len(written), 2)
        for src, clip in zip(["A", "B"], written, strict=True):
            a = c.read_video(d / (src + "-source.mp4"))
            b = c.read_video(clip)
            self.assertEqual(c.compare(a, b, 30, 30, c.rate("30"))["status"], "exact")
        for p, value in originals.items():
            self.assertEqual(p.read_bytes(), value)


@unittest.skipIf(pa is None, "Optional PyArrow is unavailable")
class Metadata(Folder):
    def setUp(self):
        super().setUp()
        self.info = dict(
            features={
                "A": {"dtype": "video", "fps": 10},
                "B": {"dtype": "video", "fps": 10},
            },
            fps=10,
            total_episodes=3,
            chunks_size=2,
        )
        for d, version, layout in (
            ("unpacked", "v3.0", m.V3),
            ("export", "v2.1", m.V21),
        ):
            self.write(
                d + "/meta/info.json",
                json.dumps(
                    dict(self.info, video_path=layout, codebase_version=version)
                ),
            )
        self.row = {"episode_index": 2, "length": 3, "data/file_index": 999}
        for key, n, start in [("A", 17, 1), ("B", 80, 7)]:
            for f, value in {
                "file_index": n,
                "chunk_index": 1,
                "from_timestamp": start / 10,
                "to_timestamp": (start + 3) / 10,
            }.items():
                self.row[f"videos/{key}/{f}"] = value
            self.write(f"unpacked/videos/{key}/chunk-001/file-{n:03}.mp4")
            self.write(f"export/videos/chunk-001/{key}/episode_000002.mp4")
        self.parts = self.root / "unpacked/meta/episodes/chunk-000"
        self.parts.mkdir(parents=True)
        self.shard([self.row])
        self.args = [
            "--root",
            str(self.root),
            "--source",
            "unpacked",
            "--converted",
            "export",
            "--episodes",
            "2",
        ]

    def shard(self, rows):
        pq.write_table(pa.Table.from_pylist(rows), self.parts / "file-000.parquet")

    def test_export(self):
        with (
            contextlib.redirect_stdout(io.StringIO()),
            contextlib.redirect_stderr(io.StringIO()),
        ):
            self.assertEqual(m.main(self.args), 0)
            self.assertEqual(m.main(self.args), 2)
        pairs = c.batches(self.root / "pairs.csv")
        self.assertEqual([p[0].name for p in pairs], ["file-017.mp4", "file-080.mp4"])
        self.assertEqual([p[2:] for p in pairs], [(1, 3, 10), (7, 3, 10)])
        raw, n = m.plan(self.root, "unpacked", "export", {2}, "B")
        self.assertEqual(n, 1)
        self.assertIn(
            "file-080.mp4", list(csv.DictReader(io.StringIO(raw.decode())))[0]["source"]
        )

    def test_reject(self):
        for rows in (
            [self.row, self.row],
            [dict(self.row, length=4)],
            [dict(self.row, **{"videos/A/from_timestamp": 0.105})],
            [dict(self.row, episode_index=1)],
        ):
            self.shard(rows)
            with contextlib.redirect_stderr(io.StringIO()):
                self.assertEqual(m.main(self.args), 2)
            self.assertFalse((self.root / "pairs.csv").exists())
        self.shard([self.row])
        (self.root / "export/videos/chunk-001/A/episode_000002.mp4").unlink()
        with self.assertRaises(m.Stop):
            m.plan(self.root, "unpacked", "export", {2})
        with self.assertRaises(m.Stop):
            m.plan(self.root, "../unpacked", "export", {2})


class TestCard(unittest.TestCase):
    def test_unknown_is_not_missing(self):
        out = card.assess([0, None, 2], 0, 3, True)
        self.assertEqual(out["status"], "unreadable")
        self.assertIsNone(out["first_difference"])
        self.assertIsNone(out["missing"])
        self.assertEqual(out["unreadable"], [1])
        self.assertIsNone(card.read_card(bytes(288 * 512)))

    def test_timing_and_bounds(self):
        self.assertEqual(card.assess([0, 1], 0, 2, False)["status"], "timing")
        self.assertEqual(card.assess([29, 31, 30], 29, 3, True)["first_difference"], 1)
        self.assertEqual(card.assess([29], 29, 2, True)["missing"], [30])
        for start, n in ((0, 0), (120, 1), (119, 2), (-1, 1), (True, 1)):
            with self.assertRaises(card.Invalid):
                card.assess([0], start, n, True)
        for ids in ([], [120], [False], [-1], [0] * 241):
            with self.assertRaises(card.Invalid):
                card.assess(ids, 0, 1, True)

    def test_invalid_path_is_not_reported(self):
        sink = io.StringIO()
        with contextlib.redirect_stdout(sink):
            self.assertEqual(card.main(["secret-folder/never.txt", "--json"]), 2)
        self.assertNotIn("secret", sink.getvalue())
        self.assertEqual(json.loads(sink.getvalue())["status"], "unavailable")

    @unittest.skipUnless(
        shutil.which("ffmpeg") and shutil.which("ffprobe"), "Needs FFmpeg"
    )
    def test_six_mp4s(self):
        root = HERE / "examples"
        for k in "AB":
            ids, clock = card.read_export(root / f"{k}-source.mp4")
            self.assertEqual(ids, list(range(120)))
            self.assertTrue(clock)
            ids, clock = card.read_export(root / f"{k}-clip.mp4")
            self.assertEqual(ids, json.loads((root / "ids.json").read_text())[k]["ids"])
            self.assertEqual(clock, k == "A")
        for i in (1, 2):
            name = f"export-{i}.mp4"
            sink = io.StringIO()
            with contextlib.redirect_stdout(sink):
                self.assertEqual(card.main([str(root / name), "--json"]), i - 1)
            value = json.loads(sink.getvalue())
            self.assertEqual(
                value["frame_ids"],
                json.loads((root / "exports.json").read_text())[name]["ids"],
            )
            self.assertEqual(value["actual_frames"], 30)
            self.assertTrue(value["clock_30fps"])
            self.assertNotIn(name, sink.getvalue())
            self.assertEqual(value["first_difference"], 3 if i == 2 else None)
            self.assertEqual(value["missing"], [33, 39, 45, 51, 57] if i == 2 else [])


if __name__ == "__main__":
    unittest.main()
