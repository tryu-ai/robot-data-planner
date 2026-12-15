"""Run with python -m unittest discover -v in this directory."""

from __future__ import annotations
import csv
import gc
import io
from pathlib import Path
import random
import unittest
import weakref

import numpy as np

try:
    import torch
except ImportError:
    torch = None

from framehold import _union, measure

FRAME = 128 * 192 * 3


class Bounds(unittest.TestCase):
    def test_lone_view_and_sibling(self):
        batch = np.zeros((192, 128, 192, 3), np.uint8)
        lone = measure([batch[7]])
        together = measure([batch[7]], [batch[8]])
        self.assertEqual(lone.a_logical, FRAME)
        self.assertEqual(lone.a_held, FRAME * 192)
        self.assertEqual(lone.copy_delta, -191 * FRAME)
        self.assertEqual(together.shared, FRAME * 192)
        self.assertEqual(together.a_only, 0)
        self.assertEqual(together.copy_delta, FRAME)
        self.assertEqual(measure([batch[7].copy()]).a_held, FRAME)
        # A contiguous slice can still refer to all 192 frames.
        self.assertEqual(measure([np.ascontiguousarray(batch[7])]), lone)

    def test_logical_can_exceed_storage(self):
        a = np.ones((1, 1), np.uint8)
        q = measure([np.broadcast_to(a, (11, 10)), a, a])
        self.assertEqual(
            (q.a_count, q.a_logical, q.a_held, q.copy_delta), (3, 112, 1, 111)
        )

    def test_strided_and_empty(self):
        base = np.asfortranarray(np.ones((5, 10), np.int16))
        arr = base.T[::2, ::-1]
        self.assertEqual(measure([arr]).a_held, 100)
        self.assertEqual(measure([arr]).a_logical, 50)
        self.assertEqual(measure([base[:0]]).a_held, 100)
        self.assertEqual(measure([np.empty(0)]).a_held, 0)
        self.assertEqual(measure([]).copy_delta, 0)
        self.assertEqual(measure([], [base]).combined, 100)

    def test_memory_map_buffer_and_nondense(self):
        x = np.memmap(Path(__file__), mode="r", dtype=np.uint8)
        unsupported = [
            x,
            x[2:],
            x.view(np.ndarray),
            np.frombuffer(b"abc", dtype=np.uint8),
            np.array([1], object),
            None,
        ]
        q = measure(unsupported, [None])
        self.assertEqual((q.a_skipped, q.b_skipped), (6, 1))
        self.assertIsNone(q.copy_delta)
        self.assertEqual(q.combined, 0)
        self.assertIn("unknown", str(q))

    def test_lifetime(self):
        a = np.ones((32, 4, 4), np.int64)
        ref = weakref.ref(a)
        held = measure(iter(a), [a[3]])
        del a
        gc.collect()
        self.assertIsNone(ref())
        self.assertEqual(held.a_only, 0)
        self.assertEqual(
            measure((np.zeros((4, 3), np.uint8) for _ in range(200))).a_held, 2400
        )

    def test_range_union(self):
        rng = random.Random(711)
        for _ in range(1000):
            seq = [
                tuple(sorted((rng.randrange(120), rng.randrange(120))))
                for _ in range(rng.randrange(18))
            ]
            covered = {i for a, b in seq for i in range(a, b)}
            self.assertEqual(_union(seq), len(covered))

    def test_numeric_csv(self):
        out = io.StringIO()
        for step in (0, 5, 12):
            measure([np.array(["PRIVATE_SENTINEL"]), None]).write(out, step)
        rows = list(csv.DictReader(io.StringIO(out.getvalue())))
        self.assertEqual(len(rows), 3)
        self.assertTrue(all(v.isdecimal() for row in rows for v in row.values()))
        self.assertNotIn("PRIVATE_SENTINEL", out.getvalue())
        for step in (-1, True, 1.5, 2**53, "=1"):
            with self.assertRaises(ValueError):
                measure([]).write(out, step)

    def test_unrepresentable_logs_are_rejected_before_write(self):
        import dataclasses

        out = io.StringIO()
        for report in [
            dataclasses.replace(measure([]), a_logical=2**53),
            dataclasses.replace(measure([]), b_held=2**53 - 1, a_logical=20),
            dataclasses.replace(measure([]), a_count="=1"),
        ]:
            with self.assertRaises(ValueError):
                report.write(out, step=2)
        self.assertEqual(out.getvalue(), "")

    def test_shape_guard(self):
        for data in (np.empty((2, 2)), b"ab", "item", {"x": 1}):
            with self.assertRaises(TypeError):
                measure(data)
        with self.assertRaises(ValueError):
            measure([None], [None], limit=1)
        with self.assertRaises(ValueError):
            measure([], limit=False)

    @unittest.skipIf(torch is None, "optional PyTorch")
    def test_cpu_torch_array_bridge(self):
        t = torch.empty((192, 128, 192, 3), dtype=torch.uint8)
        sibling = t.numpy()[3]
        frame = t[7]
        self.assertEqual(measure([sibling], [frame]).shared, 192 * FRAME)
        self.assertEqual(measure([frame.clone()]).a_held, FRAME)
        self.assertEqual(measure([sibling, frame, t]).a_logical, 194 * FRAME)
        self.assertEqual(measure([t.transpose(0, 1)[4]]).a_held, 192 * FRAME)
        with self.assertRaises(TypeError):
            measure(t)

    @unittest.skipIf(torch is None, "optional PyTorch")
    def test_partial_overlap_and_external_owner_limit(self):
        base = np.ones(100, np.uint8)
        u = torch.from_numpy(base[10:40])
        v = torch.from_numpy(base[30:90])
        q = measure([u], [v])
        self.assertEqual(
            (q.a_held, q.b_held, q.shared, q.combined, q.a_only), (30, 60, 10, 80, 20)
        )
        self.assertEqual(measure([u, v], [base]).combined, 100)
        # Holding u alone also holds an invisible NumPy parent. Count only
        # the accessible storage range, not the original allocation.
        self.assertEqual(measure([u]).a_held, 30)
        self.assertEqual(measure([u.numpy()]).a_held, 30)

    @unittest.skipIf(torch is None, "optional PyTorch")
    def test_meta_sparse_and_parameters(self):
        q = measure(
            [
                torch.empty(1, device="meta"),
                torch.tensor([1]).to_sparse(),
                torch.nn.Parameter(torch.rand(1)),
            ]
        )
        self.assertEqual(q.a_skipped, 3)


if __name__ == "__main__":
    unittest.main()
