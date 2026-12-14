// SPDX-License-Identifier: Apache-2.0
"use strict";
// node tests/reader.cjs /path/to/generated-fixtures
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path");
const { spawnSync } = require("node:child_process");
const L = require("../src/locations.js"),
  R = require("../src/read.js"),
  H = require("../../check.cjs");
const root = path.resolve(process.argv[2]),
  dir = (k) => path.join(root, k);
const blocked = JSON.parse(fs.readFileSync(path.join(root, "blocked.json")));
const check = (name, args) =>
  spawnSync(process.execPath, [path.resolve(__dirname, "../" + name), ...args], {
    encoding: "utf8",
    timeout: 20000,
  });
const cli = (...args) => check("find.cjs", args);
const setup = (k, include = true) => ({
  meta: include ? H.entries(path.join(dir(k), "meta")) : null,
  parts: H.frameFiles(path.join(dir(k), "data")),
});
const matchers = {
  swap: { same: 2, different: 2 },
  clean: { same: 4 },
  part: { same: 1, elsewhere: 1, notInFile: 1, unseen: 1 },
  "wrong-order": { same: 3, order: 1 },
  repeat: { same: 3, several: 1 },
  absent: { same: 3, notInFile: 1 },
  extra: { same: 4, extra: 1 },
  single: { same: 2, unseen: 2 },
  "missing-both": { elsewhere: 4 },
  other: { same: 2, several: 2 },
};
for (const [k, counts] of Object.entries(matchers)) {
  test(k + " reads only the requested ranges", async () => {
    let audit = 0;
    const result = await R.scan(setup(k), (f, a, b) => {
      if (f.name.startsWith("data/")) {
        const j = Number(f.name.match(/file-([0-9]+)/)[1]) - (k === "missing-both" ? 3 : 0);
        for (const [x, y] of blocked[k][j])
          assert.ok(a >= y || a + b <= x, "read crossed unrelated data");
        audit += b;
      }
      return H.load(f, a, b);
    });
    assert.deepEqual(result.counts, counts);
    assert.equal(result.bytes, audit);
    assert.ok(result.bytes < result.totalBytes);
  });
}
for (const k of ["template", "bad-part", "bad-column", "null", "negative", "conflict"]) {
  test("reject " + k + " without a partial table", async () => {
    await assert.rejects(() => R.scan(setup(k), H.load));
    const p = cli(dir(k), "--csv");
    assert.equal(p.status, 2);
    assert.equal(p.stdout, "");
    assert.ok(!p.stderr.includes(root));
  });
}
test("the two sets of eight rows agree by file count", () => {
  const first = check(
    "../check.cjs",
    ["meta", "data"].map((x) => path.join(dir("swap"), x)),
  );
  assert.equal(first.status, 0);
  assert.equal(JSON.parse(first.stdout).result, "aligned");
  const second = cli(dir("swap"));
  assert.equal(second.status, 0);
  assert.deepEqual(JSON.parse(second.stdout).counts, { same: 2, different: 2 });
  const chosen = cli(dir("swap"), "2,1,1");
  assert.equal(chosen.status, 0);
  assert.equal(chosen.stdout.trim().split("\n").length, 3);
  assert.ok(
    chosen.stdout.includes(
      "1,different,data/chunk-000/file-001.parquet,5,8,data/chunk-000/file-000.parquet,5,8,5,0,1",
    ),
  );
  assert.ok(!chosen.stdout.includes(root));
  assert.equal(chosen.stderr, "");
});
test("data alone does not infer missing IDs", () => {
  const p = cli("--data", path.join(dir("part"), "data"));
  assert.equal(p.status, 0);
  const r = JSON.parse(p.stdout);
  assert.equal(r.listed_episodes, null);
  assert.deepEqual(r.counts, { observed: 2 });
});
test("invalid CLI and unknown ID fail closed", () => {
  for (const q of [[], ["--bad"], [dir("swap"), "99"], [dir("part"), "1,7"]]) {
    const r = cli(...q);
    assert.equal(r.status, 2);
    assert.equal(r.stdout, "");
  }
});
test("duplicate files, malformed paths and short reads are refused", async () => {
  const e = setup("clean", false);
  await assert.rejects(() => R.scan({ ...e, parts: [e.parts[0], e.parts[0]] }, H.load));
  await assert.rejects(() =>
    R.scan({ ...e, parts: [{ ...e.parts[0], name: "data/../file-000.parquet" }] }, H.load),
  );
  await assert.rejects(() => R.scan(e, () => new ArrayBuffer(1)));
});
test("grouping and CSV keep disjoint runs", async () => {
  const q = await R.scan(setup("other"), H.load);
  assert.equal(q.rows[0].runs.length, 2);
  assert.equal(q.rows[1].runs.length, 2);
  assert.equal(L.csv(q.rows).trim().split("\n").length, 7);
});
test("numeric ranges are explicit and bounded", () => {
  const x = new Set([1, 2, 3, 4, 9]);
  assert.deepEqual(L.choose("3, 1–3, 1，4", x), [1, 2, 3, 4]);
  for (const s of [
    "9-1",
    "-1",
    "1+1",
    "=1",
    "1-5",
    "1,",
    "1,2.0",
    "1e2",
    "0x1",
    "1;2",
    "1 2",
    "1-99999999999",
    "",
  ]) {
    assert.throws(() => L.choose(s, x));
  }
});
test("all permutations of disjoint equal-length episodes", () => {
  let runs = 0;
  function walk(rest, permutation) {
    if (rest.length) {
      for (const id of rest)
        walk(
          rest.filter((q) => q !== id),
          [...permutation, id],
        );
      return;
    }
    const files = permutation.map((f) => ({ c: 0, f, rows: 4, size: 100 }));
    const rows = permutation.map((f, id) => ({ id, chunk: 0, file: f, n: 4, from: id * 4 }));
    const observed = permutation.map((_, id) => ({
      id,
      c: 0,
      f: id,
      start: 0,
      n: 4,
      global: id * 4,
      frame: 0,
      ordered: true,
    }));
    const result = L.compare({ status: "aligned", rows }, files, observed);
    assert.equal(result.counts.different || 0, permutation.filter((a, i) => a !== i).length);
    runs++;
  }
  walk([0, 1, 2, 3, 4, 5], []);
  assert.equal(runs, 720);
});
