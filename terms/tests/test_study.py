"""Small synthetic cases for the study code."""

import unittest
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from compute import pairs, Row, select, crossings, summary, group, decide


def record(label="keep", score=7, n=30, samples=10):
    return Row(n, label, score, "task", ("cam",), samples)


class Cases(unittest.TestCase):
    def test_compare_on_conditions(self):
        a = {(1, 0): record(), (1, 1): record()}
        b = {(1, 0): record("discard"), (1, 1): record(samples=20)}
        z = pairs(a, b)
        self.assertEqual(z["overlap"], 2)
        self.assertEqual(z["n"], 1)
        self.assertEqual(z["matrix"]["keep"]["discard"], [1, 30])
        self.assertEqual(pairs(a, b, strict=False)["n"], 2)
        with self.assertRaises(ValueError):
            pairs(a, {(1, 0): record(n=60)})

    def test_counts(self):
        x = {
            (1, 1): record(n=30),
            (1, 0): record("review", 8, 80),
            (1, 2): record("keep", 5, 20),
        }
        t = group(x)[0]
        self.assertEqual(t[0].label, "review")
        self.assertEqual(select(t, "keep"), (50, 130))
        self.assertEqual(select(t, "seven"), (110, 130))
        s = summary(x, 7)
        self.assertEqual(
            [s["inInFrames"], s["inOutEpisodes"], s["outInFrames"]], [30, 1, 80]
        )

    def test_zero(self):
        m = crossings(
            [((6, 10), (7, 10)), ((3, 5), (9, 15)), ((1, 10), (3, 5))], "test", 60
        )
        self.assertEqual([m["ZPGroups"], m["ZZFrames"], m["NZGroups"]], [1, 15, 1])

    def test_shared_holdout(self):
        d = [record()] * 5 + [record("discard")] * 15
        r = decide([d, d[:19]], "keep", 60)
        self.assertEqual(r["YNNGroups"], 1)
        self.assertEqual(r["YNNFrames"], 300)
