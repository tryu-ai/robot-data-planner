// SPDX-License-Identifier: Apache-2.0
"use strict";
const test = require("node:test"),
  a = require("node:assert/strict");
const Z = require("../src/zero.js"),
  F = require("../src/frame.js");
const d = require("../study/rows.json"),
  study = require("../study/case.json");
function run(rows, fps = 2) {
  const s = Z.scan({ fps, episodes: rows.length, frames: rows.flat().length, axes: 1 });
  let i = 0;
  for (const [ep, seq] of rows.entries())
    for (const [j, v] of seq.entries()) s.add(ep, j, i++, [j + 1], [v]);
  return s.finish();
}
test("39 on the left axis and 41 across all axes at 300 consecutive frames", () => {
  for (const [q, k] of [
    ["frame", 52],
    ["second", 43],
    ["ten", 39],
    ["whole", 21],
  ])
    a.equal(Z.select(d, q, 13).counts.matches, k);
  const c = Z.select(d, "ten").counts;
  a.equal(c.matches, 41);
  a.equal(c.fullEpisode, 23);
  a.deepEqual(Z.select(d, "ten", 13).list[0], [669, 13, 1960, 1684, 1679, 281, 1, 1, 1, 1]);
  const s = Z.summary(d, "example");
  a.equal(s.levels.second.endpointHits, study.all["exclusive-1s"]);
  a.equal(s.levels.second.endpointMissed, 20);
  a.equal(s.levels.second.matches, 70);
  a.equal(s.levels.second.episodesWithMatch, 46);
  a.equal(s.levels.second.intervalIncludesZero, 13553);
  a.equal(s.levels.second.actionVariesInLongest, 69);
  a.equal(s.levels.second.constantState, 23);
  a.ok(!JSON.stringify(s).includes("left_joint_"));
});
test("do not join episodes, lose earlier ties or turn near zeros into zeros", () => {
  const z = run([[1, 0], [0, 1], [0, -0, 1, 0, 0], [0, 1e-13, 0], [0, 0], [0], [7, 7]]);
  a.equal(z.rows.length, 6);
  a.deepEqual(z.rows[2], [2, 0, 5, 4, 2, 0, 1, 1, 1, 1]);
  a.equal(Z.select(z, "second").counts.matches, 2);
  a.equal(Z.select(z, "whole").counts.matches, 2);
  a.equal(Z.select(z, "whole").counts.actionVaries, 1);
  a.equal(Z.select(z, "whole").counts.constantState, 3);
  a.equal(Z.select(z, "ten").counts.matches, 0);
  const c = run(
    [
      [0, 0, -1, 2],
      [0, 1, 0, 1],
      [-1, 1, 1, 1],
    ],
    2,
  );
  const s = Z.select(c).counts;
  a.equal(s.intervalIncludesZero, 3);
  a.equal(s.endpointHits, 0);
  a.equal(s.endpointMissed, 1);
  a.equal(s.endpointHints, 1);
});
test("compare to brute force for all 4,094 binary sequences up to 11 samples", () => {
  for (let n = 1; n <= 11; n++) {
    for (let j = 0; j < 2 ** n; j++) {
      const bit = j.toString(2).padStart(n, "0"),
        seq = [...bit].map(Number),
        data = run([seq]);
      const list = Array.from(bit.matchAll(/0+/g)).sort((p, q) => q[0].length - p[0].length);
      const sums = list.reduce((total, x) => total + x[0].length, 0);
      if (!list.length) {
        a.equal(data.rows.length, 0);
        continue;
      }
      const [u] = list,
        len = u[0].length;
      a.deepEqual(data.rows[0], [
        0,
        0,
        n,
        sums,
        len,
        u.index,
        Number(n > 1),
        1,
        Number(len > 1),
        Number(sums > 1),
      ]);
    }
  }
});
test("ordering, shape and finite values are required", () => {
  const state = () => Z.scan({ fps: 1, episodes: 2, frames: 2, axes: 1 });
  const fail = (fn, code) => a.throws(fn, (e) => e.reason === code);
  fail(() => state().finish(), "short");
  fail(() => state().add(1, 0, 0, [1], [0]), "order");
  fail(() => state().add(0, 1, 0, [1], [0]), "order");
  fail(() => state().add(0, 0, 1, [1], [0]), "order");
  fail(() => state().add(0, 0, 0, [], [0]), "axes");
  fail(() => state().add(0, 0, 0, [null], [0]), "values");
  fail(() => state().add(0, 0, 0, [Infinity], [0]), "values");
  fail(() => state().add(0, 0, 0, [1], [NaN]), "values");
  fail(
    () =>
      F.plan([
        { name: "data/chunk-000/file-000.parquet", size: 12 },
        { name: "data/chunk-000/file-000.parquet", size: 12 },
      ]),
    "folder",
  );
  fail(() => F.plan([{ name: "data/chunk-000/file-001.parquet", size: 33 * 1048576 }]), "size");
  fail(() => F.plan([{ name: "data/chunk-0000/file-001.parquet", size: 12 }]), "folder");
});
