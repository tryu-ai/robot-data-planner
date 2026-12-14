// SPDX-License-Identifier: Apache-2.0
// Node.js 20+. Runs without files, the network or dependencies.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { example, audit, summary, table } = require("../src/audit.js");
const R = require("../src/reader.js");
const toy = (rows, episodes = 3, frames = 12) => ({
  declared: { episodes, frames },
  groups: [{ part: [0, 0], rows }],
});
const m = (id, x, y) => [id, y - x, x, y, 0, 0];
const bytes = (s) => new TextEncoder().encode(s).buffer;
const names = [
  "lengthSum",
  "firstByID",
  "lastByID",
  "coveredPositions",
  "reusedPositions",
  "extraReferences",
  "missingPositions",
  "outsidePositions",
];
const quantities = (x) => names.map((id) => x.s[id]);
test("invented teaching cases", () => {
  const a = audit(example());
  assert.deepEqual(quantities(a), [630, 400, 430, 400, 230, 230, 0, 0]);
  assert.equal(a.s.distinct, 4);
  assert.equal(a.s.conflictingIDs, 2);
  assert.deepEqual(a.reasons, ["total", "ids", "frames", "overlap", "order"]);
  const b = audit(example("balanced"));
  assert.deepEqual(quantities(b), [400, 400, 400, 370, 30, 30, 30, 0]);
  assert.deepEqual(b.reasons, ["overlap", "gaps", "order"]);
  const c = audit(example("clean"));
  assert.equal(c.status, "aligned");
  assert.equal(c.spans.length, 1);
  assert.equal(table(example()).files[0].rows[3].episode_index, 3);
  assert.throws(() => example("other"));
});
test("part numbers, not folder order or ID, break ties", () => {
  const d = example();
  d.groups.reverse();
  assert.deepEqual(audit(d), audit(example()));
  d.groups[0].rows[0][6] = 2;
  assert.equal(audit(d).s.wrongPartPointers, 1);
  d.groups[0].part = [0, 0];
  assert.throws(() => audit(d));
});
test("triple occupancy, out of range, optional fields and extra rows", () => {
  const d = toy([m(0, 2, 9), m(0, 2, 9), m(0, 2, 9), m(10, 20, 25)]);
  const v = audit(d);
  assert.deepEqual(quantities(v), [26, 12, 12, 12, 7, 14, 5, 5]);
  assert.equal(v.s.absentPartPointers, 4);
  assert.equal(v.s.conflictingIDs, 0);
  assert.equal(v.s.repeatedIDs, 1);
  assert.equal(v.s.outsideIDs, 1);
  assert.equal(v.s.missingIDs, 2);
  assert.equal(v.s.maxDepth, 3);
  d.groups[0].rows[0][4] = 3;
  assert.equal(audit(d).s.conflictingIDs, 1);
});
test("a length mismatch is separate from the span union", () => {
  const r = audit(toy([[0, 1, 0, 12, 3, 2]], 1));
  assert.deepEqual(r.reasons, ["frames", "length"]);
  assert.deepEqual(quantities(r), [1, 1, 1, 12, 0, 0, 0, 0]);
});
test("large sparse spans and unsafe totals", () => {
  const z = 1e12;
  const d = toy([m(0, z - 1, z)], 1, z);
  assert.equal(audit(d).s.missingPositions, z - 1);
  assert.throws(() => audit(toy(Array(9100).fill(m(0, 0, z)), 1, z)));
  for (const v of [
    [0, 0, 0, 0, 0, 0],
    [0, 1, -1, 0, 0, 0],
    [1],
    [3, 2, NaN, 1, 0, 0],
    [1, 2, 0, 1, 3.5, 1],
  ])
    assert.throws(() => audit(toy([v])));
});
test("a counts report has no index values, names, input fields or source rows", () => {
  const input = toy([[7777654321, 1, 0, 1, 12573197, 3244135]], 1, 1);
  input.groups[0].path = "example-sensitive-alias";
  const a = audit(input);
  const report = summary(a);
  const doc = JSON.stringify(report);
  assert.equal(report.source, "input");
  assert.equal(summary(a, true).source, "invented");
  assert.ok(!/7777654321|12573197|3244135|sensitive-alias|episode_index|chunk-/.test(doc));
  assert.ok(Object.values(report.counts).every(Number.isSafeInteger));
  assert.deepEqual(Object.keys(report), [
    "format",
    "source",
    "version",
    "result",
    "counts",
    "review",
    "orderedBoundary",
    "scope",
  ]);
  report.counts.rows = 22;
  assert.equal(a.s.rows, 1);
});
test("2,000 intervals trials against direct integer enumeration", () => {
  let seed = 20261214;
  const uniform = (n) => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;
  for (let trial = 0; trial < 2000; trial++) {
    const n = 1 + uniform(30),
      end = 1 + uniform(120),
      source = [];
    const bins = Array(190).fill(0);
    for (let j = 0; j < n; j++) {
      const start = uniform(140),
        until = start + 1 + uniform(50),
        id = uniform(15);
      for (let p = start; p < until; p++) bins[p]++;
      source.push(m(id, start, until));
    }
    const got = audit(toy(source, 12, end));
    const add = (xs) => xs.reduce((n, r) => n + r[1], 0);
    const first = source.filter((r, i) => source.findIndex((v) => v[0] === r[0]) === i);
    const last = source.filter((r, i) => source.findLastIndex((v) => v[0] === r[0]) === i);
    const expected = [
      add(source),
      add(first),
      add(last),
      bins.filter(Boolean).length,
      bins.filter((x) => x >= 2).length,
      bins.reduce((a, x) => a + Math.max(x - 1, 0), 0),
      bins.slice(0, end).filter((x) => !x).length,
      bins.slice(end).filter(Boolean).length,
    ];
    assert.deepEqual(quantities(got), expected);
    assert.equal(got.s.maxDepth, Math.max(...bins));
    assert.ok(
      got.spans.every(
        ({ from, to, depth, inside }) =>
          bins.slice(from, to).every((x) => x === depth) && inside === to <= end,
      ),
    );
  }
});
test("folder plan includes only a full header and supported parts", () => {
  const info = { name: "info.json", size: 46 },
    file = { name: "episodes/chunk-000/file-019.parquet", size: 128 };
  const other = { name: "tasks.parquet", size: 1345 };
  const plan = R.plan([info, other, file]);
  assert.equal(plan.shards.length, 1);
  assert.equal(plan.shards[0].f, 19);
  for (const d of [
    [info],
    [file],
    [info, info, file],
    [info, file, file],
    [info, { ...file, size: R.MAXFILE + 1 }],
    [info, { ...file, name: "episodes/elsewhere.parquet" }],
    [info, { ...file, name: "episodes/chunk-000/file-0019.parquet" }],
    [info, file, { name: "episodes/file-001.PARQUET", size: 12 }],
  ])
    assert.throws(() => R.plan(d));
  for (const x of [NaN, Infinity, false, -1, 2n ** 53n, 1.5, null, 1e13]) assert.throws(() => R.uint(x));
  for (const x of ["{}", "invalid", "\uFEFF{}", '{"fps":10,"fps":12}'])
    assert.throws(() => R.header(bytes(x)));
});
test("bad Parquet bytes stop the whole run", async () => {
  for (const file of [new ArrayBuffer(3), bytes("PAR1test0000PAR1"), bytes("fake metadata only")]) {
    await assert.rejects(() => R.decode(file));
  }
});

test("a whole-part boundary is a review lead, never a repair", () => {
  const a = example();
  assert.deepEqual(audit(a).boundary, { partsBefore: 1, partsAfter: 1, rowsAfter: 2, lengthAfter: 230 });
  assert.equal(audit(example("balanced")).boundary, null);
  assert.equal(audit(example("clean")).boundary, null);
  for (const col of [0, 1, 2, 3, 6]) {
    const b = example();
    b.groups[0].rows[0][col]++;
    assert.equal(audit(b).boundary, null);
  }
  const c = example();
  c.groups[0].rows.push(c.groups[1].rows.shift());
  assert.equal(audit(c).boundary, null);
  const d = example();
  d.groups[0].rows.reverse();
  assert.equal(audit(d).boundary, null);
  assert.equal(a.groups[1].rows.length, 2);
});
