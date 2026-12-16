# SPDX-License-Identifier: Apache-2.0
import gc
import io
import json
from pathlib import Path
import random
import sys
import unittest
import weakref
import zipfile
import torch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from saveplan import plan


def actual(items):
    buf = io.BytesIO()
    torch.save(tuple(items), buf)
    with zipfile.ZipFile(buf) as z:
        return sum(r.file_size for r in z.infolist() if "/data/" in r.filename)


class TestPlan(unittest.TestCase):
    def test_cross_file(self):
        x = torch.arange(512).reshape(16, 32)
        r = plan([[row] for row in x])
        self.assertEqual(r.together, 4096)
        self.assertEqual(r.total("original"), 65536)
        self.assertEqual(r.total("dense"), 4096)
        self.assertEqual(r.unique_stores, 1)
        self.assertEqual(r.files[3].selective, 256)
        self.assertIn("#1 (3,840 B)", str(r))
        self.assertEqual(set(json.loads(r.to_json())), {"format", "stores", "together", "rows"})
        self.assertNotIn("tensor(", r.to_json())
        with self.assertRaises(ValueError):
            r.total("unknown")

    def test_selective_requires_a_decision_per_storage(self):
        a = torch.arange(1024)
        b = torch.arange(2)
        xs = [a[:2], b[:], b[:], b[:]]
        r = plan([xs]).files[0]
        self.assertEqual((r.original, r.dense, r.selective), (8208, 64, 32))
        self.assertEqual(r.selective, actual([xs[0].clone(), *xs[1:]]))
        self.assertEqual(r.review_indices, (0,))
        self.assertEqual(plan([[b[:], a[:2], a[2:4], b[:]]]).files[0].review_indices, (1, 2))
        self.assertEqual(plan([[b[:], b[:]]]).files[0].review_indices, ())
        self.assertNotIn("review_indices", plan([xs]).to_json())

    def test_non_contiguous_and_padded(self):
        a = torch.arange(32)
        choices = [a[::3], a.expand(7, -1), a.unfold(0, 4, 1), a[7:7], a[:1].view(()),
                   a.detach().reshape(8, 4).t(), torch.empty(0), torch.randn(4, requires_grad=True)]
        for x in choices:
            seen = plan([[x]]).files[0]
            self.assertEqual(seen.original, actual([x]))
            self.assertEqual(seen.dense, actual([x.clone(memory_format=torch.contiguous_format)]))

    def test_no_implicit_copy_or_retention(self):
        a = torch.zeros((64, 16))
        b = a[-1]
        ref = weakref.ref(a)
        box = weakref.ref(a.untyped_storage())
        report = plan([[b], [a[0]]])
        self.assertEqual(report.together, a.numel() * 4)
        del a, b
        gc.collect()
        self.assertIsNone(ref())
        self.assertIsNone(box())

    def test_same_address_can_encode_twice(self):
        import numpy as np
        data = np.zeros(64, dtype=np.float32)
        a, b = torch.from_numpy(data), torch.from_numpy(data)
        self.assertEqual(a.data_ptr(), b.data_ptr())
        self.assertEqual(plan([[a,b]]).together, actual([a,b]))
        self.assertEqual(plan([[a,b]]).unique_stores, 2)

    def test_reject_unmodelled(self):
        a = torch.zeros(4)
        attr = a.clone()
        attr.title = "skip"
        for obj in (a, [], [a], [[]], [[None]], [[torch.nn.Parameter(a)]],
                    [[attr]], [[a.to_sparse()]], [[torch.empty(1, device="meta")]],
                    [[torch.randn(4, dtype=torch.complex64).conj()]], [[a, a.view(torch.uint8)]],
                    [[a]] * 10001, [[a] * 100001], [[a[:1].expand(2**52)]]):
            with self.assertRaises(ValueError):
                plan(obj)

    def test_known_examples_match_real_storage(self):
        fixture = json.loads((ROOT / "study/reports.json").read_text())
        self.assertEqual(len(fixture), 9)
        self.assertEqual(fixture["windows-all"]["rows"][0], [57, 1, 262144, 1867776, 262144])

    def test_random_plans(self):
        rng = random.Random(116)
        for _ in range(120):
            parents = [torch.arange(rng.randrange(5, 50), dtype=rng.choice([
                torch.int8, torch.float16, torch.int32, torch.float64]))
                       for _ in range(rng.randrange(1, 9))]
            jobs = [[rng.choice(parents)[rng.randrange(12)::rng.randrange(1, 7)]
                     for _ in range(rng.randrange(1, 10))] for _ in range(rng.randrange(1, 6))]
            report = plan(jobs)
            self.assertEqual(report.together, actual([x for job in jobs for x in job]))
            for stat, xs in zip(report.files, jobs):
                self.assertEqual(actual(xs), stat.original)
                chosen = [x.clone(memory_format=torch.contiguous_format)
                          if j in stat.review_indices else x for j, x in enumerate(xs)]
                self.assertEqual(actual(chosen), stat.selective)
                self.assertEqual(actual([x.clone(memory_format=torch.contiguous_format) for x in xs]), stat.dense)
                groups = {}
                for x in xs:
                    groups.setdefault(x.untyped_storage(), []).append(x)
                hybrid = []
                for storage, members in groups.items():
                    dense = sum(x.element_size() * x.numel() for x in members)
                    if dense < storage.nbytes():
                        members = [x.clone(memory_format=torch.contiguous_format) for x in members]
                    hybrid.extend(members)
                self.assertEqual(actual(hybrid), stat.selective)


if __name__ == "__main__":
    unittest.main()
