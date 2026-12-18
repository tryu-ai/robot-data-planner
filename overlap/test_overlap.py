"""All fixtures are made here. No network or pre-existing files."""

import io
import json
import tempfile
import unittest
from pathlib import Path
from contextlib import redirect_stdout, redirect_stderr
import shutil
import hashlib
import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq

import episode_overlap as eo


class TestOffline(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.split = eo.demo(self.root)
        self.one = self.root / "data/chunk-000/file-000.parquet"
        self.other = self.one.with_name("file-001.parquet")
        self.info = self.root / "meta/info.json"
        self.meta = self.root / "meta/episodes/chunk-000/file-000.parquet"

    def alter(self, p, key, fn):
        t = pq.read_table(p)
        c = t[key].to_pylist()
        v = fn(c)
        pq.write_table(
            t.set_column(
                t.schema.get_field_index(key), key, pa.array(c if v is None else v)
            ),
            p,
            row_group_size=1,
        )

    def test_demo_forward(self):
        v = eo.check(self.root, self.split)
        self.assertEqual(
            (
                v["validation_ids"],
                v["already_in_train"],
                v["additional_if_globbed"],
                v["combined"],
            ),
            (1, 0, 1, 1),
        )
        self.assertEqual(v["examples_additional"][0]["frames"], 3)
        self.assertEqual(v["indexed_paths"], ["data/chunk-000/file-000.parquet"])
        self.assertEqual(v["extra_rows"], 3)

    def test_reverse(self):
        r = eo.check(self.root, {"train": [1], "val": [0]})
        self.assertEqual(r["combined"], 0)
        self.assertEqual(r["extra_validation_ids_matching_train"], 1)
        self.assertEqual(r["validation_ids_matching_either_way"], 1)

    def test_batch_boundaries(self):
        r = eo.check(self.root, self.split)
        for b in (1, 2, 3, 4, 5, 6, 128):
            self.assertEqual(eo.check(self.root, self.split, batch_size=b), r)

    def test_partitions(self):
        r = eo.check(self.root, every=2)
        self.assertEqual(r["mode"], "simulation")
        self.assertEqual(r["extra_validation_ids_matching_train"], 1)

    def test_clean(self):
        self.other.unlink()
        v = eo.check(self.root, self.split)
        self.assertFalse(v["review"])
        self.assertEqual(v["combined"], 0)
        self.assertEqual(eo.main([str(self.root), "--every", "2"]), 0)

    def test_files_alone_do_not_prove_copy(self):
        self.alter(self.other, "action", lambda c: c.reverse())
        r = eo.check(self.root, self.split)
        self.assertTrue(r["review"])
        self.assertEqual(r["combined"], 0)

    def test_near(self):
        def slight(v):
            v[0][0] += 1e-12

        self.alter(self.other, "action", slight)
        self.assertEqual(eo.check(self.root, self.split)["combined"], 0)

    def test_nonfinite(self):
        def nan(c):
            c[1][0] = np.nan

        self.alter(self.other, "action", nan)
        with self.assertRaises(eo.Invalid):
            eo.check(self.root, self.split)

    def test_empty(self):
        self.alter(self.other, "action", lambda c: [[]] * len(c))
        with self.assertRaises(eo.Invalid):
            eo.check(self.root, self.split)

    def test_invalid_frame(self):
        self.alter(self.other, "frame_index", lambda c: [0, 2, 1])
        with self.assertRaises(eo.Invalid):
            eo.check(self.root, self.split)

    def test_lengths(self):
        self.alter(self.meta, "length", lambda c: [3, 2])
        with self.assertRaises(eo.Invalid):
            eo.check(self.root, self.split)

    def test_missing_file(self):
        self.one.unlink()
        with self.assertRaises(eo.Invalid):
            eo.check(self.root)

    def test_inconsistent_headers(self):
        for k, v in [
            ("total_episodes", 5),
            ("total_frames", True),
            ("data_path", ".."),
            ("codebase_version", "v2.1"),
        ]:
            d = json.loads(self.info.read_text())
            original = self.info.read_bytes()
            d[k] = v
            self.info.write_text(json.dumps(d))
            with self.assertRaises(eo.Invalid):
                eo.check(self.root)
            self.info.write_bytes(original)

    def test_moved_episode(self):
        self.alter(self.one, "episode_index", lambda c: [0, 0, 0, 0, 0])
        with self.assertRaises(eo.Invalid):
            eo.check(self.root, self.split)

    def test_unexpected_name(self):
        self.other.rename(self.other.with_name("leftover.parquet"))
        with self.assertRaises(eo.Invalid):
            eo.check(self.root, self.split)

    def test_bad_split(self):
        for train, test in [
            ([0], [0]),
            ([1, 1], [0]),
            ([None], [1]),
            ([True], [0]),
            ([2], [1]),
            ([1], []),
            ([0.0], [1]),
            ([-1], [1]),
        ]:
            with self.subTest(train=train, test=test):
                with self.assertRaises(eo.Invalid):
                    eo.read_split({"train": train, "test": test}, 2)
        with self.assertRaises(eo.Invalid):
            eo.read_split({**self.split, "test": [0]}, 2)
        for x in (0, 1, 5):
            with self.assertRaises(eo.Invalid):
                eo.check(self.root, every=x)

    def test_ambiguous_json(self):
        bad = self.root / "private.json"
        bad.write_text('{"train":[0],"train":[1],"validation":[0]}')
        with self.assertRaises(eo.Invalid):
            eo.obj(bad)

    def test_duplicate_match_only_counted_once(self):
        shutil.copyfile(self.other, self.other.with_name("file-002.parquet"))
        self.assertEqual(eo.check(self.root, self.split)["additional_if_globbed"], 1)
        self.assertEqual(
            eo.check(self.root, every=2)["extra_validation_ids_matching_train"], 1
        )

    def test_duplicate_in_index(self):
        # Two 3-step episodes in one indexed file, plus an extra training copy.
        src = pq.read_table(self.other)
        table = pa.concat_tables([src, src])
        pq.write_table(
            table.set_column(0, "episode_index", pa.array([0] * 3 + [1] * 3)), self.one
        )
        self.alter(self.meta, "length", lambda c: [3, 3])
        self.alter(self.meta, "dataset_from_index", lambda c: [0, 3])
        self.alter(self.meta, "dataset_to_index", lambda c: [3, 6])
        self.info.write_text(
            json.dumps({**json.loads(self.info.read_text()), "total_frames": 6})
        )
        r = eo.check(self.root, self.split, examples=0)
        self.assertEqual(
            [r[k] for k in ("already_in_train", "additional_if_globbed", "combined")],
            [1, 0, 1],
        )
        self.assertFalse(r["examples_indexed"])

    def test_dim(self):
        self.alter(self.other, "action", lambda c: [x[:1] for x in c])
        with self.assertRaises(eo.Invalid):
            eo.check(self.root, self.split)

    def test_stable_and_private(self):
        def digest():
            return {
                p: hashlib.sha256(p.read_bytes()).hexdigest()
                for p in self.root.rglob("*")
                if p.is_file()
            }

        split = self.root / "PRIVATE-do-not-print.json"
        split.write_text(json.dumps(self.split))
        before = digest()
        for opt in ([], ["--json"], ["--lang", "zh"]):
            sio = io.StringIO()
            with redirect_stdout(sio), redirect_stderr(sio):
                code = eo.main(
                    [str(self.root), "--split", str(split), "--examples", "0", *opt]
                )
            self.assertEqual(code, 1)
            self.assertNotIn("PRIVATE", sio.getvalue())
            self.assertNotIn(str(self.root), sio.getvalue())
            if "--json" in opt:
                self.assertEqual(json.loads(sio.getvalue())["examples_additional"], [])
        self.assertEqual(before, digest())

    def test_dangling_extra(self):
        path = self.other.with_name("file-042.parquet")
        try:
            path.symlink_to(self.root / "absent")
        except OSError:
            self.skipTest("Symlinks unavailable")
        with self.assertRaises(eo.Invalid):
            eo.check(self.root)

    def test_linked_cache(self):
        path = self.root / "cached"
        self.other.rename(path)
        try:
            self.other.symlink_to(path)
        except OSError:
            self.skipTest("Symlinks unavailable")
        self.assertEqual(eo.check(self.root, self.split)["combined"], 1)

    def test_subset(self):
        self.alter(self.other, "episode_index", lambda x: [35] * 3)
        r = eo.check(self.root, self.split)
        self.assertEqual(r["extra_runs_outside_split"], 1)
        self.assertEqual(r["combined"], 0)
        self.assertTrue(r["review"])

    def test_custom_columns(self):
        for p in (self.one, self.other):
            tbl = pq.read_table(p)
            pq.write_table(tbl.rename_columns(eo.SEQ + list(eo.DROID)), p)
        with self.assertRaises(eo.Invalid):
            eo.check(self.root, self.split)
        r = eo.check(self.root, self.split, columns=eo.DROID)
        self.assertEqual(r["columns"], list(eo.DROID))
        self.assertEqual(r["combined"], 1)

    def test_unreadable(self):
        self.other.write_bytes(b"bad file")
        with redirect_stderr(io.StringIO()) as buf:
            self.assertEqual(eo.main([str(self.root)]), 2)
            self.assertNotIn(str(self.root), buf.getvalue())


if __name__ == "__main__":
    unittest.main()
