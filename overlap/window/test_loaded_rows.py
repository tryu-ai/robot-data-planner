"""Offline checks. Run with python -m unittest -q test_loaded_rows."""

from types import SimpleNamespace
import unittest
import numpy as np
import pyarrow as pa
from loaded_rows import Unsupported, RowMismatch, check_loaded, inspect_loaded, COLUMNS

OK = [(0, 0, 0), (0, 1, 1), (1, 0, 2), (1, 1, 3), (1, 2, 4)]
META = dict(
    episode_index=[0, 1],
    length=[2, 3],
    dataset_from_index=[0, 2],
    dataset_to_index=[2, 5],
)


class Fake:
    def __init__(self, data=None, sel=None, exposed=None, **changes):
        columns = OK if data is None else data
        if isinstance(columns, list):
            columns = pa.table(
                {
                    k: pa.array([z[j] for z in columns], type=pa.int64())
                    for j, k in enumerate(COLUMNS)
                }
            )
        self.exposed = len(columns) if exposed is None else exposed
        self.reader = SimpleNamespace(hf_dataset=columns)
        self.episodes = sel
        self.meta = SimpleNamespace(
            episodes=pa.table({**META, **changes}),
            total_episodes=2,
            total_frames=5,
            info={"codebase_version": "v3.0"},
        )

    def __getitem__(self, n):
        raise AssertionError("must not request an item or decode media")

    def __len__(self):
        return self.exposed

    @property
    def hf_dataset(self):
        raise AssertionError("do not activate a new reader")


class Check(unittest.TestCase):
    def test_full(self):
        r = check_loaded(Fake())
        self.assertTrue(r.ok)
        self.assertEqual((r.episodes, r.expected, r.loaded, r.exposed), (2, 5, 5, 5))
        self.assertEqual(len(r.identity_sha256), 64)

    def test_one(self):
        r = check_loaded(Fake(OK[2:], [1]))
        self.assertEqual((r.episodes, r.expected), (1, 3))

    def test_unordered_selection(self):
        self.assertTrue(check_loaded(Fake(OK, [1, 0])).ok)

    def test_digest_depends_on_order(self):
        self.assertNotEqual(
            check_loaded(Fake()).identity_sha256,
            check_loaded(Fake(OK[2:] + OK[:2])).identity_sha256,
        )

    def test_batched(self):
        for src in (OK, OK + [OK[0]], OK[:3], OK + [OK[-1]]):
            for s in (1, 2, 3, 4, 5, 6, 7, 512):
                self.assertEqual(
                    inspect_loaded(Fake(src), batch_size=s), inspect_loaded(Fake(src))
                )

    def test_restart(self):
        v = inspect_loaded(Fake(OK + OK[:2]))
        self.assertIn("starts again at row 5", v.problem)

    def test_hidden_tail(self):
        r = inspect_loaded(Fake(OK + OK[:2], exposed=5))
        self.assertEqual(r.exposed, 5)
        self.assertEqual(r.loaded, 7)
        self.assertFalse(r.ok)

    def test_repeat_single(self):
        self.assertIn("extra row 2", inspect_loaded(Fake(OK[:2] + OK[:2], [0])).problem)

    def test_length(self):
        self.assertIn("differs", inspect_loaded(Fake(OK, exposed=4)).problem)

    def test_same_count_wrong_id(self):
        src = [*OK[:2], (0, 2, 2), *OK[3:]]
        self.assertFalse(inspect_loaded(Fake(src)).ok)

    def test_same_count_wrong_frame(self):
        r = inspect_loaded(Fake([*OK[:3], (1, 0, 3), OK[-1]]))
        self.assertIn("expected frame 1", r.problem)

    def test_same_count_wrong_global(self):
        r = inspect_loaded(Fake([*OK[:3], (1, 1, 4), OK[-1]]))
        self.assertIn("index 4", r.problem)

    def test_absent(self):
        self.assertIn("missing episode 0", inspect_loaded(Fake(OK[2:])).problem)

    def test_ignored_selection(self):
        self.assertIn("unexpected episode 0", inspect_loaded(Fake(OK, [1])).problem)

    def test_short_frame(self):
        self.assertIn("ends early", inspect_loaded(Fake(OK[:1] + OK[2:])).problem)
        self.assertIn("ends early", inspect_loaded(Fake(OK[:-1])).problem)

    def test_end_empty(self):
        self.assertIn("missing episode", inspect_loaded(Fake([])).problem)

    def test_fail_fast(self):
        with self.assertRaises(RowMismatch) as error:
            check_loaded(Fake(OK[:-1]))
        self.assertIn("expected", str(error.exception))
        self.assertEqual(error.exception.receipt, inspect_loaded(Fake(OK[:-1])))

    def test_roundtrip_failure(self):
        import pickle

        with self.assertRaises(RowMismatch) as err:
            check_loaded(Fake(OK[:1]))
        rebuilt = pickle.loads(pickle.dumps(err.exception))
        self.assertEqual(err.exception.receipt, rebuilt.receipt)
        self.assertEqual(str(err.exception), str(rebuilt))
        self.assertIn("1 episode |", str(check_loaded(Fake(OK[:2], [0]))))

    def test_bad_meta(self):
        for k, v in [
            ("dataset_from_index", [0, 1]),
            ("episode_index", [1, 0]),
            ("length", [2, 4]),
            ("dataset_to_index", [2, 6]),
        ]:
            with self.assertRaises(Unsupported):
                check_loaded(Fake(**{k: v}))
        d = Fake()
        d.meta.total_frames = 6
        with self.assertRaises(Unsupported):
            check_loaded(d)

    def test_ids(self):
        for ids in ([], [2], [True], [1.0], ["0"], [1, 1], [-1]):
            with self.assertRaises(Unsupported):
                check_loaded(Fake(OK, ids))

    def test_chunks(self):
        for n in (0, False, -1, 1.5, 2**40):
            with self.assertRaises(Unsupported):
                inspect_loaded(Fake(), batch_size=n)

    def test_no_other_reader(self):
        d = Fake()
        d.reader = None
        with self.assertRaises(Unsupported):
            inspect_loaded(d)

    def test_unsigned_too_big(self):
        x = Fake().reader.hf_dataset.set_column(
            0, "episode_index", pa.array([0, 0, 1, 1, 2**63], type=pa.uint64())
        )
        with self.assertRaises(Unsupported):
            inspect_loaded(Fake(x))

    def test_null_and_type(self):
        for values in (
            [0, 0, None, 1, 1],
            [0.0, 0.0, 1.0, 1.0, 1.0],
            [0, 0, -1, 1, 1],
            [False, False, True, True, True],
        ):
            x = Fake().reader.hf_dataset.set_column(
                0, "episode_index", pa.array(values)
            )
            with self.assertRaises(Unsupported):
                inspect_loaded(Fake(x))

    def test_missing_and_repeat_names(self):
        x = Fake().reader.hf_dataset
        for d in (x.select([0, 1]), x.append_column("index", x.column("index"))):
            with self.assertRaises(Unsupported):
                inspect_loaded(Fake(d))

    def test_v2(self):
        d = Fake()
        d.meta.info["codebase_version"] = "v2.1"
        with self.assertRaises(Unsupported):
            inspect_loaded(d)

    def test_not_a_payload_hash(self):
        x = Fake().reader.hf_dataset
        u = x.append_column("action", pa.array(np.arange(len(x))))
        v = x.append_column("action", pa.array(np.arange(len(x)) + 1))
        self.assertEqual(check_loaded(Fake(u)), check_loaded(Fake(v)))

    def test_true_hf_view(self):
        try:
            from datasets import Dataset
        except ImportError:
            self.skipTest("requires datasets")
        full = Dataset(Fake().reader.hf_dataset)
        r = check_loaded(Fake(full.select([2, 3, 4]), [1]))
        self.assertEqual(r, check_loaded(Fake(OK[2:], [1])))
        self.assertFalse(inspect_loaded(Fake(full.select([0, 1, 2, 4, 3]))).ok)

    def test_no_decoding(self):
        try:
            from datasets import Dataset
        except ImportError:
            self.skipTest("requires datasets")

        def fail(_):
            raise AssertionError("custom transform should stay idle")

        full = Dataset(Fake().reader.hf_dataset)
        full.set_transform(fail)
        self.assertEqual(check_loaded(Fake(full)), check_loaded(Fake()))
        self.assertEqual(full.format["type"], "custom")


if __name__ == "__main__":
    unittest.main()
