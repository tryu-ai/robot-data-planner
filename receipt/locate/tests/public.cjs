// SPDX-License-Identifier: Apache-2.0
// Node.js 20+. No network.
"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const crypto = require("node:crypto"),
  path = require("node:path"),
  child = require("node:child_process");
const P = require("../src/public.js"),
  L = require("../src/locations.js");
const primary = require("../study/map.json"),
  other = require("../study/versions.json");
const before = "89a533dffd07eed2920e6a4fdac7902f063c54376dcbdfb75d85f998cc68ed52";
const after = "4c883c979e83b82eac2ed4d334548c2e5e8141a78b5085218ee768e11be9dc6d";
const digest = (b) => crypto.createHash("sha256").update(b).digest("hex");
for (const [version, flag] of [
  ["inline", "--example"],
  ["before", "--before"],
  ["after", "--after"],
]) {
  const m = P.variant(primary, other, version);
  const v = P.expand(m),
    items = new Map(v.rows.map((r) => [r.id, r])),
    parts = new Map(v.files.map((f) => [L.key(f.c, f.f), f]));
  const fixed = version === "after";
  test(version + " reproduces every row of the independent position table", () => {
    assert.equal(v.frames, 273465);
    assert.equal(v.found, 1693);
    assert.equal(v.files.length, 377);
    assert.equal(v.counts.same, fixed ? 1693 : 3);
    assert.equal(v.counts.different || 0, fixed ? 0 : 1690);
    assert.equal(digest(L.csv(v.rows)), fixed ? after : before);
    const cli = child.execFileSync(process.execPath, [
      path.join(__dirname, "../find.cjs"),
      flag,
      "--csv",
    ]);
    assert.equal(digest(cli), fixed ? after : before);
    assert.equal(!!v.rows.find((r) => r.runs.length !== 1), false);
    assert.equal(v.rows[3].expected.f, fixed ? 1 : 0);
    assert.deepEqual([v.rows[3].runs[0].start, v.rows[3].runs[0].n], [0, 285]);
    assert.deepEqual([v.rows.at(-1).runs[0].f, v.rows.at(-1).runs[0].start], [376, 273]);
  });
  test(version + " distinguishes isolated, grouped and observed reads", () => {
    const c = L.choose("0-1692", items);
    const a = P.comparePaths(c, items, parts);
    assert.deepEqual([a.single, a.union, a.observed], fixed ? [1693, 1693, 1693] : [3, 175, 1693]);
    assert.deepEqual([a.listed, a.actual], [fixed ? 377 : 69, 377]);
    assert.equal(a.actualBytes, version === "inline" ? 34925150020 : 20264464);
    const ten = P.comparePaths(c.slice(0, 10), items, parts);
    assert.deepEqual([ten.single, ten.union, ten.actual], fixed ? [10, 10, 4] : [3, 3, 4]);
    assert.equal(P.comparePaths([3, 5], items, parts).actual, 1);
  });
  test(version + " batches files once and never inserts user text into code", () => {
    const s = P.snippet(m, L.choose("5,4,3-4", items));
    assert.equal(s.split("data/chunk-000/file-001.parquet").length, 2);
    assert.ok(s.includes(m.sha) && s.includes("token=False"));
    assert.ok(s.includes(m.files[1][2]));
    assert.equal(s.includes("huggingface_hub import"), true);
    assert.throws(() => P.snippet(m, ["3"]));
    assert.throws(() => P.snippet(m, [1693]));
    assert.throws(() => P.snippet(m, L.choose("0-45", items)));
  });
}
test("a modified revision or position cannot be a pinned example", () => {
  assert.throws(() => P.expand({ ...primary, sha: "main" }));
  const moved = structuredClone(primary);
  moved.locations[3][3] = 1;
  assert.throws(() => P.expand(moved));
});
