"use strict";
const C = require("./flow.js"),
  O = require("./order.js");
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const filename = (s) => path.join(__dirname, s);
const grid = O.gridRows(fs.readFileSync(filename("inventory.csv"), "utf8"));
const origins = [1000, 1500, 2000, 2500, 3000, 4000, 5000, 10000],
  dates = [50, 100, 200, 500, 10000];
const rows = [];
for (const unit of ["episodes", "frames"])
  for (const side of ["all", "success", "failure"]) {
    const v = O.fromGrid(grid, unit, side);
    for (const a of origins)
      for (const b of dates) {
        const s = C.solve(v, a, b);
        const { best, leftOnly, rightOnly, separate, hidden } = s;
        const initial = s.initial.value;
        const lMax = Math.max(...s.initial.leftUse),
          rMax = Math.max(...s.initial.rightUse);
        const initialPass = lMax <= C.quota(initial, a) && rMax <= C.quota(initial, b);
        if (initialPass) assert.equal(initial, best);
        const counts = {
          unit,
          side,
          a,
          b,
          total: v.total,
          best,
          leftOnly,
          rightOnly,
          separate,
          hidden,
          initial,
          initialPass,
        };
        rows.push(counts);
      }
  }
const base = O.fromGrid(grid);
const primary = C.solve(base, 2000, 100);
const order = O.order(base, 2000, 100, 65000);
const additions = order.extra;
assert.deepEqual(additions, [
  { alias: "S08", day: 1, n: 586 },
  { alias: "S08", day: 2, n: 586 },
]);
function testPlan(extra) {
  const stock = base.rows.map((x) => [base.left[x.left], base.right[x.right], x.n]);
  const v = C.prepare(stock.concat(extra.map((x) => [x.alias, "NEXT" + x.day, x.n])));
  const r = C.max(v, 2000, 100);
  const o = O.order(v, 2000, 100, 65000);
  return { available: v.total, canCountAtTarget: o.take, deliverNow: r.best };
}
const scenarios = {
  asIs: testPlan([]),
  oneDay: testPlan([{ alias: "S08", day: 1, n: 1172 }]),
  fullOrigin: testPlan(additions.map((r) => ({ ...r, alias: "S12" }))),
  twoDays: testPlan(additions),
};
const picked = O.allocation(base, primary.last.selected),
  topup = O.allocation(base, order.used, additions);
const proof = {
  limit: primary.best,
  trail: primary.trail,
  target: order.target,
  old: order.take,
  new: order.need,
  days: order.days,
  a: order.net.f,
  b: order.net.g,
  between: order.net.between,
  originSide: order.net.leftCut.map((i) => base.left[i]),
  dateSide: order.net.rightCut.map((i) => base.right[i]),
  additions,
  scenarios,
};
const F = require("./offers.js");
const quotes = F.read(base, fs.readFileSync(filename("quotes.csv"), "utf8"));
const priced = F.solve(base, quotes, 2000, 100, 65000);
assert.deepEqual([priced.buy, priced.cost, priced.fulfilled], [1172, 4300, true]);
const csv =
  [Object.keys(rows[0]).join(","), ...rows.map((r) => Object.values(r).join(","))].join("\n") +
  "\n";
const exportData = {
  "example.csv": O.csv(base),
  "purchase.csv": F.csv(base, priced),
  "study.json": JSON.stringify({ origins, dates, rows, proof }, null, 2) + "\n",
  "sweep.csv": csv,
  "stock-only.csv": picked,
  "with-top-up.csv": topup,
};
for (const [k, data] of Object.entries(exportData)) {
  if (process.argv.includes("--write")) fs.writeFileSync(filename(k), data);
  else assert.equal(fs.readFileSync(filename(k), "utf8"), data, k);
}
for (const unit of ["episodes", "frames"])
  for (const side of ["all", "success", "failure"]) {
    const g = rows.filter((v) => v.side === side && v.unit === unit);
    const p = g.find((v) => v.a === 2000 && v.b === 100);
    console.log(
      unit,
      side,
      "primary",
      p.best,
      p.hidden,
      "joint effect",
      g.filter((v) => v.hidden > 0).length,
      ">=1%",
      g.filter((v) => v.hidden * 100 >= v.total).length,
      "overstated by a single pass",
      g.filter((v) => !v.initialPass).length,
    );
  }
console.table(scenarios);
console.log(rows.length, "cells", grid.length, "inventory entries");
