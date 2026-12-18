"""Exercise the small, fixed-revision table with Python's standard library."""

import unittest
import json
from contextlib import redirect_stdout, redirect_stderr
from pathlib import Path
from tempfile import TemporaryDirectory
from io import StringIO
import droid_split as d


class TestTable(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.links = d.decode(Path(__file__).resolve().with_name("matches.json"))

    def test_counts(self):
        self.assertEqual([len(i) for i in self.links[False]], [192, 42644])
        self.assertEqual([len(i) for i in self.links[True]], [182, 20021])
        self.assertEqual(len(set(self.links[True][1].values())), 20021)

    def test_known(self):
        r = d.check(d.SAMPLE, links=self.links)
        for field, n in [("motion", 3), ("motion_and_task", 2)]:
            group = r[field]
            self.assertEqual(
                (
                    group["already_in_train"],
                    group["additional_if_globbed"],
                    group["combined"],
                ),
                (0, n, n),
            )
            self.assertEqual(len(group["examples_additional"]), n)
        self.assertEqual(
            r["motion_and_task"]["examples_additional"][0]["validation_id"], 74335
        )

    def test_indexed_priority(self):
        a, b = 482, 74482
        v = d.check({"train": [a, b - 41], "val": [b]}, links=self.links)["motion"]
        self.assertEqual((v["already_in_train"], v["additional_if_globbed"]), (1, 0))
        self.assertEqual(v["examples_indexed"][0]["training_id"], a)
        self.assertEqual(v["examples_additional"], [])

    def test_duplicate_can_have_a_shifted_match(self):
        v = d.check({"train": [74482 - 41], "test": [482, 74482]}, links=self.links)
        self.assertEqual(v["motion"]["additional_if_globbed"], 2)
        self.assertEqual(v["motion"]["examples_additional"][0]["training_id"], 74441)

    def test_omitted(self):
        v = d.check({"train": [1], "validation": [53014]}, examples=0, links=self.links)
        self.assertEqual(v["motion"]["combined"], 0)
        self.assertEqual(v["motion"]["examples_additional"], [])

    def test_errors(self):
        for a, b in [
            ([], [3]),
            ([0], [0]),
            ([0, 0], [1]),
            ([-1], [4]),
            ([95658], [0]),
            ([True], [3]),
            ([3.2], [7]),
            (["8"], [1]),
        ]:
            with self.assertRaises(d.Invalid):
                d.read({"train": a, "val": b})
        for obj in [None, {}, [], {"train": [1], "val": [2], "test": [3]}]:
            with self.assertRaises(d.Invalid):
                d.read(obj)

    def test_tamper(self):
        with TemporaryDirectory() as root:
            p = Path(root) / "x"
            p.write_bytes(b"{}\n")
            with self.assertRaises(d.Invalid):
                d.decode(p)

    def test_cli(self):
        for opts, expected in [
            (["--last", "19132"], (32, 41, 30, 18)),
            (["--every", "5"], (34, 8520, 32, 4028)),
        ]:
            with redirect_stdout(StringIO()) as out:
                self.assertEqual(d.main([*opts, "--json", "--examples", "0"]), 0)
            r = json.loads(out.getvalue())
            self.assertEqual(
                tuple(
                    r[k][j]
                    for k in ("motion", "motion_and_task")
                    for j in ("already_in_train", "additional_if_globbed")
                ),
                expected,
            )
            self.assertFalse(r["motion"]["examples_additional"])

    def test_input(self):
        with TemporaryDirectory() as root:
            p = Path(root) / "private.json"
            for payload, code in [
                (json.dumps(d.SAMPLE), 1),
                ('{"train":[0],"val":[1]}', 0),
                ('{"train":[0],"train":[5],"val":[1]}', 2),
            ]:
                p.write_text(payload)
                stream = StringIO()
                with redirect_stdout(stream), redirect_stderr(stream):
                    self.assertEqual(d.main(["--split", str(p), "--lang", "zh"]), code)
                self.assertNotIn(str(p), stream.getvalue())


if __name__ == "__main__":
    unittest.main()
