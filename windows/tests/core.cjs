// SPDX-License-Identifier: Apache-2.0
"use strict";
const { strict: assert } = require("node:assert"),
  fs = require("node:fs"),
  path = require("node:path");
const C = require("../src/core.js"),
  cli = require("../plan.cjs");
const sample = require("../study/steps.json");
const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8").trimEnd();
const nums = (n) => Array.from({ length: n }, (_, i) => i);
function allPlans(seqs, w, pins) {
  // Exponential oracle. Try every subset of qualifying starts and reject overlaps.
  let grid = 0;
  const blocks = seqs.map((seq, id) => {
    const candidates = [],
      baseline = [];
    for (let i = 0; i <= seq.length - w; i++)
      if (!seq.slice(i, i + w).includes("0")) {
        candidates.push(i);
        if (i % w === 0) baseline.push(i);
      }
    grid += baseline.length;
    const options = new Map();
    function visit(index, end, chosen, kept) {
      if (index === candidates.length) {
        const cost = baseline.length - kept;
        if (!cost || !pins.includes(id)) options.set(cost, Math.max(options.get(cost) ?? -1, chosen));
        return;
      }
      visit(index + 1, end, chosen, kept);
      if (candidates[index] >= end)
        visit(
          index + 1,
          candidates[index] + w,
          chosen + 1,
          kept + Number(baseline.includes(candidates[index])),
        );
    }
    visit(0, 0, 0, 0);
    return { options, baseline, candidates };
  });
  const best = Array(grid + 1).fill(-1);
  function join(i, spent, picked) {
    if (i === blocks.length) {
      best[spent] = Math.max(best[spent], picked);
      return;
    }
    for (const [c, n] of blocks[i].options) join(i + 1, spent + c, picked + n);
  }
  join(0, 0, 0);
  return { blocks, best, grid };
}
let nMasks = 0,
  choices = 0,
  arrays = 0;
function check(seqs, w, pins = []) {
  const rows = C.example(seqs.map((mask, id) => ({ id, mask }))),
    plan = C.analyze(rows, w, pins);
  const { best, blocks, grid } = allPlans(seqs, w, pins);
  assert.equal(
    plan.summary.eligible,
    blocks.reduce((a, b) => a + b.candidates.length, 0),
  );
  assert.equal(plan.summary.baseline, grid);
  let score = -1,
    spent = 0;
  for (let budget = 0; budget <= grid; budget++) {
    if (best[budget] > score) {
      score = best[budget];
      spent = budget;
    }
    const pick = C.pick(plan, budget);
    assert.equal(pick.total, score);
    assert.equal(pick.retired, spent);
    const kept = [...C.clips(plan, pick)],
      changes = [...C.clips(plan, pick, true)];
    assert.equal(kept.length, score);
    assert.equal(changes.length, pick.fresh + spent);
    assert.equal(kept.filter((x) => x.action === "keep").length, grid - spent);
    assert.equal(changes.filter((x) => x.action === "retire").length, spent);
    const last = new Map();
    for (const x of kept) {
      const t = blocks[x.episode];
      assert(t.candidates.includes(x.from));
      assert.equal(x.until - x.from, w);
      assert((last.get(x.episode) ?? 0) <= x.from);
      assert.equal(t.baseline.includes(x.from), x.action === "keep");
      last.set(x.episode, x.until);
    }
    for (const x of changes.filter((k) => k.action === "retire")) {
      assert(!pins.includes(x.episode) && blocks[x.episode].baseline.includes(x.from));
      assert(!kept.some((k) => k.episode === x.episode && k.from === x.from));
    }
    choices++;
  }
}
for (let n = 1; n <= 11; n++)
  for (let k = 0; k < 2 ** n; k++) {
    const seq = k.toString(2).padStart(n, "0");
    for (let w = 1; w <= n + 1; w++) {
      check([seq], w);
      nMasks++;
    }
  }
let seed = 11337;
function random(n) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed % n;
}
for (let r = 0; r < 2000; r++) {
  const group = nums(1 + random(4)).map(() =>
    nums(1 + random(11))
      .map(() => (random(20) < 4 ? "0" : "1"))
      .join(""),
  );
  const pins = nums(group.length).filter(() => random(5) < 2);
  check(group, 1 + random(5), pins);
  arrays++;
}
console.log({ nMasks, arrays, choices });
function records(file) {
  const [h, ...lines] = read(file).split("\n");
  const keys = h.split(",");
  return lines.map((s) => Object.fromEntries(s.split(",").map((value, j) => [keys[j], value])));
}
const map = {
  frames: "frames",
  flagged_good: "good",
  starts: "starts",
  eligible: "eligible",
  too_short: "tooShort",
  lost_step: "noFit",
  mixed: "mixed",
  grid_slots: "slots",
  grid_pass: "baseline",
  max_clips: "max",
};
let compared = 0,
  ties = 0;
for (const x of records("study/counts.csv")) {
  if (x.rule === "same") continue;
  const p = C.analyze(C.example(sample, x.rule, x.column), +x.width);
  for (const [k, v] of Object.entries(map)) assert.equal(p.summary[v], +x[k]);
  assert.equal(p.limit, +x.min_retired);
  assert.equal(C.pick(p, 0).total, +x.keep_grid);
  compared++;
  const filtered = records("study/frontier.csv").filter(
    (t) => t.column === x.column && t.rule === x.rule && t.width === x.width,
  );
  assert.deepEqual(
    filtered.map((t) => +t.retired),
    p.costs,
  );
  for (const a of filtered) {
    const pick = C.pick(p, +a.retired);
    assert.equal(pick.total, +a.clips);
    assert.equal(pick.retired, +a.retired);
    ties++;
  }
}
const any = C.example(sample),
  a = C.analyze(any, 30);
assert.equal(C.toCSV(any).trimEnd(), read("examples/hands.csv"));
assert.deepEqual(C.csv(C.toCSV(any)).rows, any);
const b = C.pick(a, 5);
assert.deepEqual([b.total, b.retired, b.kept, b.fresh, b.next], [273, 4, 261, 12, 6]);
assert.equal(C.pick(a, 23).total, 279);
const one = C.analyze(any, 30, [72]);
assert.equal(C.pick(one, 23).total, 278);
assert.equal(one.limit, 18);
assert.deepEqual(
  [...C.clips(a, C.pick(a, 0), true)].map((t) => [t.episode, t.from]),
  [
    [26, 1],
    [54, 94],
    [79, 35],
    [99, 72],
  ],
);
for (const x of records("study/primary.csv")) {
  const r = a.steps[+x.step];
  for (const [k, v] of Object.entries(map)) assert.equal(r[v], +x[k]);
  assert.equal(r.longest, +x.longest);
}
console.log({ compared, ties, steps: a.steps.length });
const h = C.spanHead + "\n",
  g = C.frameHead + "\n";
const bad = (fn, why) => assert.throws(fn, (e) => e.reason === why);
for (const [v, r] of [
  ["wrong,headers", "header"],
  [h, "empty"],
  ["", "empty"],
  [h + "0,10,,5", "missing"],
  [h + "a,3,,", "integer"],
  [h + "0,0,,", "range"],
  [h + "00,1,,", "integer"],
  [h + "0,2,0,3", "bounds"],
  [h + "0,2,0,2\n0,3,0,1", "length"],
  [h + "1,4,,\n1,4,1,3", "contradiction"],
  [h + "1,4,1,3\n1,4,,", "contradiction"],
  [h + "1,4,,\n1,4,,", "contradiction"],
  [h + "1,4,2,2", "bounds"],
  [h + "1,4,2,1", "bounds"],
  [h + "3,5,1", "fields"],
  [h + "=1,5,2,3", "integer"],
  [g + "0,0,2", "range"],
  [g + "0,1,1", "sequence"],
  [g + "0,0,1\n0,0,1", "sequence"],
  [g + "0,0,1\n0,2,0", "sequence"],
  [h + "0,10000001,,", "range"],
  [h + "0,60,0,1\n1,-1,,", "integer"],
])
  bad(() => C.csv(v), r);
const spans = C.csv("\uFEFF" + h + "0,15,5,7\r\n0,15,0,2\r\n0,15,1,6\n0,15,7,8\n1,1,,");
assert.deepEqual(spans.rows, [
  { id: 0, n: 15, miss: [[0, 8]] },
  { id: 1, n: 1, miss: [] },
]);
const flags = C.csv(g + "3,0,0\n5,0,1\n3,1,1\n3,2,0");
assert.deepEqual(flags.rows, [
  {
    id: 3,
    n: 3,
    miss: [
      [0, 1],
      [2, 3],
    ],
  },
  { id: 5, n: 1, miss: [] },
]);
assert.deepEqual(C.csv((h + "1,6,5,6").replaceAll(",", "\t")).rows, [{ id: 1, n: 6, miss: [[5, 6]] }]);
bad(() => C.pick(a, Infinity), "range");
bad(() => C.analyze(any, 0), "range");
bad(() => C.analyze(any, 2, [800]), "unknown");
bad(
  () =>
    C.analyze(
      [
        {
          id: 1,
          n: 6,
          miss: [
            [0, 6],
            [4, 5],
          ],
        },
      ],
      2,
    ),
  "bounds",
);
bad(
  () =>
    C.analyze(
      [
        { id: 1, n: 6, miss: [] },
        { id: 1, n: 6, miss: [] },
      ],
      2,
    ),
  "duplicate",
);
const big = C.analyze(C.csv(h + "2,10000000,,").rows, 1);
bad(() => C.emit(big, C.pick(big)), "largeExport");
for (const argv of [
  ["--sample", "--sample"],
  ["x.csv"],
  ["--sample", "--width", "1.0"],
  ["x.csv", "--width", "60", "--rule", "left"],
  ["x.parquet", "--width", "60"],
  ["--sample", "--width", "5", "--width", "5"],
  ["--sample", "--budget", "-1"],
  ["x.csv", "--width", "30", "--format", "foo"],
  ["--sample", "--pin", "1,1"],
]) {
  assert.throws(() => cli.parse(argv));
}
console.log("Input and output guardrails pass");
