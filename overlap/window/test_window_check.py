"""Offline byte-map tests, with a slow dictionary implementation as an oracle."""

from __future__ import annotations

from dataclasses import asdict
import random
from types import SimpleNamespace
import unittest
import pyarrow as pa

from window_check import inspect_windows, Unsupported
from loaded_rows import COLUMNS


class Example:
    def __init__(self, sizes, rows, ids):
        offsets = [0]
        for k in sizes:
            offsets.append(k + offsets[-1])
        a = pa.table(
            {
                "episode_index": range(len(sizes)),
                "length": sizes,
                "dataset_from_index": offsets[:-1],
                "dataset_to_index": offsets[1:],
            }
        )
        self.meta = SimpleNamespace(
            episodes=a,
            total_episodes=len(sizes),
            total_frames=sum(sizes),
            info={"codebase_version": "v3.0"},
        )
        self.episodes = ids
        m = None if ids is None else {r[2]: i for i, r in enumerate(rows)}
        f = pa.table(
            {
                k: pa.array([v[j] for v in rows], type=pa.int64())
                for j, k in enumerate(COLUMNS)
            }
        )
        self.reader = SimpleNamespace(hf_dataset=f, absolute_to_relative_idx=m)

    def __len__(self):
        return len(self.reader.hf_dataset)

    def __getitem__(self, item):
        raise AssertionError("do not decode a row")


def source(sizes):
    return [
        (e, f, sum(sizes[:e]) + f)
        for e, length in enumerate(sizes)
        for f in range(length)
    ]


def slow(sizes, rows, ids, look):
    possible = 0
    review = 0
    after = 0
    first = None
    for i in range(len(sizes)) if ids is None else sorted(ids):
        left = sum(sizes[:i])
        for j in range(sizes[i] - look):
            marks = []
            possible += 1
            for h in range(look):
                p = left + j + h
                wanted = (i, j + h, p)
                candidates = (
                    rows[p : p + 1] if ids is None else [t for t in rows if t[-1] == p]
                )
                ok = candidates == [wanted]
                marks.append(not ok)
                if not ok and first is None:
                    first = (i, j, h + 1, p)
            review += any(marks)
            after += any(marks) and not marks[0]
    return possible, review, after, first


class TestWindow(unittest.TestCase):
    def test_byte_counts_with_tail(self):
        from window_check import flag_counts
        import numpy as np

        flags = np.tile(np.array([0, 1, 1, 3, 4, 5, 7], dtype="u1"), 40001)
        copy = flags.copy()
        for k in (257, 65536):
            np.testing.assert_array_equal(
                flag_counts(flags, k), [40001, 80002, 0, 40001, 40001, 40001, 0, 40001]
            )
        np.testing.assert_array_equal(flags, copy)
        self.assertEqual(flag_counts(flags[:0]).sum(), 0)

    def test_original(self):
        d = Example([8, 3], source([8, 3]), [0, 1])
        w = inspect_windows(d, width=3)
        self.assertTrue(w.ok)
        self.assertEqual((w.possible, w.review, w.first), (5, 0, None))
        self.assertIsInstance(str(w), str)

    def test_prefix(self):
        d = Example([126], source([126]) + [(0, i, 73 + i) for i in range(255)], [0])
        for batch in (1, 37, 126, 2000):
            w = inspect_windows(d, batch_size=batch)
            self.assertFalse(w.rows.ok)
            self.assertEqual((w.review, w.after_start_only, w.first.step), (33, 33, 74))
            self.assertEqual(
                (w.duplicate_keys, w.different_labels, w.missing_keys), (53, 53, 0)
            )

    def test_last_step(self):
        d = Example([121], source([121]) + [(0, i, 103 + i) for i in range(389)], [0])
        w = inspect_windows(d)
        self.assertEqual(
            (
                w.possible,
                w.review,
                w.after_start_only,
                w.first.start_frame,
                w.first.step,
            ),
            (28, 17, 17, 11, 93),
        )

    def test_extra_unreachable(self):
        d = Example([7], source([7]) + [(0, 0, 9)], [0])
        w = inspect_windows(d, width=3)
        self.assertFalse(w.ok)
        self.assertEqual((w.review, w.duplicate_keys), (0, 0))

    def test_duplicate_labels(self):
        d = Example([7], source([7]) + [(0, 2, 2)], [0])
        w = inspect_windows(d, width=2)
        self.assertFalse(w.ok)
        self.assertEqual((w.review, w.after_start_only), (2, 1))
        self.assertTrue(w.first.duplicate_key)
        self.assertFalse(w.first.different_label)

    def test_missing(self):
        d = Example([7], source([7])[1:], [0])
        w = inspect_windows(d, width=2)
        self.assertTrue(w.first.missing)
        self.assertEqual((w.review, w.missing_keys), (1, 1))

    def test_broken_mapping(self):
        d = Example([7], source([7]), [0])
        d.reader.absolute_to_relative_idx[0] = 1
        w = inspect_windows(d, width=2)
        self.assertTrue(w.rows.ok)
        self.assertFalse(w.ok)
        self.assertEqual((w.review, w.missing_keys), (1, 1))

    def test_last_frame_unused(self):
        d = Example([7], source([7])[:-1], [0])
        w = inspect_windows(d, width=2)
        self.assertEqual((w.review, w.missing_keys), (0, 1))
        self.assertFalse(w.ok)

    def test_direct(self):
        d = Example([7], source([7]) + [(0, 0, 0)], None)
        self.assertEqual(inspect_windows(d, width=2).review, 0)
        d = Example([7], source([7])[::-1], None)
        self.assertEqual(inspect_windows(d, width=2).review, 5)

    def test_limits(self):
        d = Example([7], source([7]), [0])
        self.assertFalse(inspect_windows(d, width=7).ok)
        self.assertFalse(inspect_windows(d, width=8).ok)
        for options in (
            dict(width=0),
            dict(max_frames=5),
            dict(width=True),
            dict(batch_size=0),
            dict(width=0.4),
        ):
            with self.assertRaises(Unsupported):
                inspect_windows(d, **options)
        d.reader.absolute_to_relative_idx[1] = False
        with self.assertRaises(Unsupported):
            inspect_windows(d)
        d.reader.absolute_to_relative_idx = None
        with self.assertRaises(Unsupported):
            inspect_windows(d)
        d.episodes = None
        d.reader.absolute_to_relative_idx = {}
        with self.assertRaises(Unsupported):
            inspect_windows(d)

    def test_arbitrary_changes(self):
        rnd = random.Random(19307)
        for case in range(300):
            sizes = [rnd.randint(1, 18) for _ in range(rnd.randint(1, 6))]
            ids = (
                None
                if case % 4 == 0
                else rnd.sample(range(len(sizes)), rnd.randint(1, len(sizes)))
            )
            rows = [t for t in source(sizes) if ids is None or t[0] in ids]
            for _ in range(rnd.randint(0, 6)):
                k = rnd.randrange(len(rows)) if rows else 0
                what = rnd.randrange(6)
                if what == 0 and rows:
                    del rows[k]
                elif what == 1 and rows:
                    rows.append(rows[k])
                elif what == 2 and rows:
                    rows[k] = (rows[k][0], 8, rows[k][2])
                elif what == 3:
                    rnd.shuffle(rows)
                else:
                    rows.insert(
                        k,
                        (
                            rnd.randrange(len(sizes)),
                            rnd.randrange(9),
                            rnd.randrange(sum(sizes)),
                        ),
                    )
            width = rnd.randrange(1, 8)
            a = inspect_windows(
                Example(sizes, rows, ids), width=width, batch_size=rnd.randrange(1, 32)
            )
            b = slow(sizes, rows, ids, width)
            self.assertEqual((a.possible, a.review, a.after_start_only), b[:3])
            first = a.first
            self.assertEqual(
                None
                if first is None
                else (
                    first.episode,
                    first.start_frame,
                    first.step,
                    first.requested_index,
                ),
                b[3],
            )
            self.assertNotIn("path", asdict(a))


if __name__ == "__main__":
    unittest.main()
