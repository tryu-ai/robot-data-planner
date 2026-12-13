"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  T = require("../core.js"),
  fs = require("fs"),
  path = require("path");
const read = (s) => fs.readFileSync(path.resolve(__dirname, "..", s), "utf8");
const defaults = { price: "40", labor: "20", extra: "4", setup: "600", buffer: "5000", lag: "14" };
const terms = (changes) => T.settings({ ...defaults, ...changes });
const rows = T.parse(read("example.csv"));
test("a viable project can run out of cash on day four", () => {
  let z = T.analyze(rows, terms());
  assert.equal(T.csv(rows), read("example.csv"));
  assert.deepEqual([z.lost, z.gained, z.all.both, z.neither], [4860, 1620, 10260, 2700]);
  assert.deepEqual([z.a.maximumLag, z.b.maximumLag, z.a.requiredUnits], [2, 2, 13860]);
  assert.deepEqual([z.a.ledger.miss, z.a.ledger.peakDay, z.a.ledger.gap], [4, 6, 4240 * 6000]);
  assert.deepEqual([z.a.minimumPrice, z.b.minimumPrice], [3667, 4667]);
  assert.deepEqual([z.a.contribution, z.b.contribution, z.change].map(T.format), [
    "840.00",
    "-1320.00",
    "-2160.00",
  ]);
  assert.equal(T.exportCSV(z, terms()), read("timeline.csv"));
  assert.equal(T.analyze(rows, terms({ lag: "2" })).a.ledger.gap, 0);
  assert.ok(T.analyze(rows, terms({ lag: "3" })).a.ledger.gap > 0);
  assert.deepEqual(T.analyze(rows.slice().reverse(), terms()), z);
});
test("strict fields, no negative or impossible overlap", () => {
  for (const row of [
    "0,5,4,3,3,2",
    "1,5,4,3,3,1",
    "1,5,5,6,0,0",
    "1,5,6,0,0,0",
    "1,5,4,4,4,5",
    "1,0,0,0,0,0",
    "1,2,3,4,5,6,7",
    "1,2,2,=1,0,0",
    "3651,1,1,1,1,1",
    "1,10000001,1,0,0,0",
  ]) {
    assert.throws(() => T.parse(T.HEADER + "\n" + row), T.Invalid);
  }
  for (const price of [".01", "1.", "-123", "40%", "nan", "1e2", "0", "100000.01", "01"])
    assert.throws(() => terms({ price }), T.Invalid);
  for (const lag of ["-1", "366", "01", "1.0"]) assert.throws(() => terms({ lag }), T.Invalid);
  assert.throws(() => T.parse(read("example.csv") + "\n"), T.Invalid);
  assert.throws(() => T.parse(T.HEADER + "\n" + "1,1,1,1,1,1\n".repeat(5001)), T.Invalid);
  assert.throws(() => T.parse("x".repeat(T.MAX + 1)), T.Invalid);
  assert.deepEqual(T.parse("\ufeff" + read("example.csv").replaceAll("\n", "\r\n")), rows);
});
test("different rows on the same day debit before any receipt", () => {
  let d = T.parse(T.HEADER + "\n2,60,60,60,60,60\n2,60,60,60,60,60");
  let z = T.analyze(d, terms({ lag: "0", setup: "0", buffer: "40" }));
  assert.equal(z.a.ledger.miss, 2);
  assert.equal(z.a.maximumLag, -1);
  assert.equal(z.a.ledger.peak, 48 * 6000);
  z = T.analyze(d, terms({ lag: "0", setup: "0", buffer: "48" }));
  assert.equal(z.a.maximumLag, 365);
  assert.equal(z.a.ledger.miss, null);
});
test("no revenue, no costs, setup, very large inventory and sub-cent accounting", () => {
  const d = T.parse(T.HEADER + "\n1,60,0,0,0,0");
  let z = T.analyze(d, terms({ buffer: "2" }));
  assert.equal(z.a.minimumPrice, null);
  assert.equal(z.b.ledger.miss, 0);
  z = T.analyze(d, terms({ labor: "0", extra: "0", setup: "0", buffer: "0" }));
  assert.equal(z.a.minimumPrice, 0);
  assert.equal(z.a.ledger.miss, null);
  z = T.analyze(
    T.parse(T.HEADER + "\n3650,10000000,10000000,9999999,1,1"),
    terms({
      price: "100000",
      labor: "100000",
      extra: "100000",
      setup: "100000000",
      buffer: "100000000",
      lag: "365",
    }),
  );
  assert.equal(BigInt(z.b.contribution), 10000000n - 20000000n * 10000000n - 600000000000n);
  assert.equal(z.b.ledger.events.at(-1).day, 4015);
  assert.equal(T.format(-30), "-0.01");
  assert.equal(T.format(-29), "0.00");
  assert.equal(T.format(30), "0.01");
});
test("500 random books vs chronological brute force for every delay 0..365", () => {
  let val = 107;
  const random = (k) => {
    val = (Math.imul(val, 48271) + 97) | 0;
    return (val >>> 0) % k;
  };
  for (let rep = 0; rep < 500; rep++) {
    const d = Array.from({ length: 1 + random(10) }, () => {
      const paid = random(200) + 1,
        recorded = random(paid + 1),
        both = random(recorded + 1),
        a = both + random(recorded - both + 1),
        b = both + random(recorded - a + 1);
      return { day: 1 + random(48), a, b, both, paid, recorded };
    });
    const o = terms({
      price: String(random(200) + 1),
      labor: String(random(36)),
      extra: String(random(25)),
      setup: String(random(110)),
      lag: String(random(366)),
      buffer: String(random(700)),
    });
    const z = T.analyze(d, o);
    for (const k of ["a", "b"]) {
      let max = -1;
      for (let lag = 0; lag <= 365; lag++) {
        let peak = o.setup,
          first = peak > o.buffer ? 0 : null;
        for (const point of [...new Set(d.map((v) => v.day))].sort((a, b) => a - b)) {
          let expense = o.setup;
          for (const row of d) {
            if (row.day <= point) expense += row.paid * (o.labor + o.extra);
            if (row.day + lag < point) expense -= row[k] * o.price;
          }
          peak = Math.max(peak, expense);
          if (first === null && expense > o.buffer) first = point;
        }
        if (peak <= o.buffer) max = lag;
        if (lag === o.lag) {
          assert.equal(z[k].ledger.peak, peak);
          assert.equal(z[k].ledger.miss, first);
        }
      }
      assert.equal(z[k].maximumLag, max);
    }
  }
});

const S = require("../cuts.js");
test("seconds, cuts, repeat coverage, touching intervals and unaccepted recordings", () => {
  const d = S.load(read("cuts.csv"));
  assert.equal(T.csv(d), read("seconds.csv"));
  assert.ok(d.seconds);
  assert.deepEqual(T.parse(T.csv(d)), d);
  const o = T.settings(defaults, true);
  const z = T.analyze(d, o);
  assert.deepEqual([z.all.paid, z.a.accepted, z.b.accepted, z.all.both], [1800, 607, 551, 317]);
  assert.deepEqual(
    [z.a.contribution, z.b.contribution].map((x) => T.format(x, true)),
    ["-605.26", "-605.88"],
  );
  assert.equal(S.load(T.HEADER + "\n1,60,60,50,40,30").length, 1);
  for (const x of [
    "1,AA,60,60,A,10,55",
    "1,B1,60,61,A,1,50",
    "1,B1,60,60,C,1,50",
    "1,B1,60,60,B,90,1",
    "1,B1,60,60,A,24,61",
    "1,B1,60,60,none,0,1",
    "1,B1,60,60,none,0,0\n1,B1,60,60,B,3,4",
    "1,B1,60,60,A,0,5\n2,B1,60,60,A,1,4",
  ]) {
    assert.throws(() => S.load(S.HEADER + "\n" + x), T.Invalid);
  }
  const scaled = T.parse(
    read("seconds.csv").split("\n")[0] +
      "\n" +
      rows
        .map((x) => [x.day, ...[x.paid, x.recorded, x.a, x.b, x.both].map((v) => v * 60)].join(","))
        .join("\n"),
  );
  assert.equal(T.exportCSV(T.analyze(scaled, o), o), read("timeline.csv"));
  assert.throws(() => T.analyze(scaled, terms()), T.Invalid);
});
test("1,000 interval sets against independent one-second bitsets", () => {
  let s = 710;
  const rnd = (k) => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return s % k;
  };
  for (let i = 0; i < 1000; i++) {
    const a = new Set(),
      b = new Set(),
      items = [];
    for (let j = 0, m = rnd(25); j < m; j++) {
      const start = rnd(99),
        end = start + 1 + rnd(100 - start),
        k = rnd(5) > 1 ? "A" : "B";
      for (let u = start; u < end; u++) (k === "A" ? a : b).add(u);
      items.push([k, start, end]);
    }
    const r = { a: a.size, b: b.size, both: [...a].filter((t) => b.has(t)).length };
    assert.deepEqual(S.reduce(items), r);
    assert.deepEqual(S.reduce(items.reverse()), r);
  }
});

test("single final receipt, fixed advance, day conversion and refund", () => {
  const final = (advance, lag = "0") => T.analyze(rows, terms({ mode: "final", lag, advance }));
  const now = final("0"),
    later = final("0", "2");
  assert.equal(now.a.ledger.gap, 4240 * 6000);
  assert.equal(now.a.maximumLag, -1);
  assert.equal(now.a.minimumAdvance, 424000);
  assert.deepEqual([now.a.minimumBlockPrice, now.b.minimumBlockPrice], [16500, 21000]);
  assert.equal(now.a.ledger.events.length, 7);
  assert.equal(now.a.ledger.events.at(-1).income, 10080 * 6000);
  assert.equal(later.a.ledger.events.at(-1).day, 8);
  assert.equal(later.a.ledger.peak, now.a.ledger.peak);
  assert.equal(final("4239.99").a.ledger.gap, 60);
  const exact = final("4240", "365");
  assert.deepEqual(
    [exact.a.maximumLag, exact.b.maximumLag, exact.b.ledger.peak],
    [365, 365, 5000 * 6000],
  );
  assert.equal(exact.b.contribution, -1320 * 6000);
  assert.equal(
    T.exportCSV(final("4240", "2"), terms({ mode: "final", advance: "4240", lag: "2" })),
    read("final.csv"),
  );
  const excess = final("8800", "2");
  assert.equal(excess.b.refund, 880 * 6000);
  assert.equal(excess.a.refund, 0);
  assert.equal(excess.b.ledger.events.at(-1).out, excess.b.refund);
  assert.equal(excess.b.ledger.events[0].before, 0);
  assert.equal(excess.b.ledger.events[0].after, 8200 * 6000);
  assert.equal(excess.b.ledger.peak, 1320 * 6000);
  assert.equal(excess.b.ledger.final, now.b.ledger.final);
  assert.throws(() => terms({ mode: "typo" }), T.Invalid);
  assert.throws(() => terms({ mode: "daily", advance: "1" }), T.Invalid);
  assert.throws(() => terms({ mode: "final", advance: "-1" }), T.Invalid);
  const noIncome = T.analyze(
    T.parse(T.SECOND + "\n3650,90000000,1,1,0,0"),
    T.settings(
      {
        ...defaults,
        mode: "final",
        advance: "100000000",
        setup: "100000000",
        labor: "100000",
        extra: "100000",
      },
      true,
    ),
  );
  assert.equal(noIncome.b.minimumBlockPrice, null);
  assert.equal(
    BigInt(noIncome.a.minimumBlockPrice),
    ((10000000000n * 3600n + 20000000n * 90000000n) * 9n) / 2n,
  );
  assert.equal(noIncome.b.ledger.peak, noIncome.all.cost);
  assert.equal(noIncome.b.ledger.events.at(-1).day, 3664);
});
test("1,500 final settlements vs an independent cash walk, with and without seconds", () => {
  let x = 387;
  const r = (n) => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) % n;
  for (let i = 0; i < 1500; i++) {
    const d = Array.from({ length: r(17) + 1 }, () => {
      const paid = r(567) + 1,
        recorded = r(paid + 1),
        a = r(recorded + 1);
      return { paid, recorded, a, b: recorded - a, both: 0, day: r(26) + 1 };
    });
    if (i % 2 === 0) d.seconds = true;
    const o = T.settings(
      {
        ...defaults,
        mode: "final",
        advance: (r(250000) / 100).toFixed(2),
        buffer: (r(105000) / 100).toFixed(2),
        lag: String(r(6)),
      },
      !!d.seconds,
    );
    const z = T.analyze(d, o);
    for (const k of ["a", "b"]) {
      let v = o.advance - o.setup,
        low = Math.min(0, v),
        first = v < -o.buffer ? 0 : null;
      const end = Math.max(...d.map((v) => v.day)) + o.lag;
      const earned = d.reduce((t, q) => t + q[k] * o.price, 0);
      const debit = d.reduce((t, q) => t + (o.labor + o.extra) * q.paid, o.setup);
      for (let point = 1; point <= end; point++) {
        for (const w of d) if (w.day === point) v -= (o.labor + o.extra) * w.paid;
        low = Math.min(v, low);
        if (point === end) v += earned - o.advance;
        low = Math.min(v, low);
        if (first === null && low < -o.buffer) first = point;
      }
      assert.equal(z[k].ledger.peak, low === 0 ? 0 : -low);
      assert.equal(z[k].ledger.final, earned - debit);
      assert.equal(z[k].ledger.final, v);
      assert.equal(z[k].ledger.miss, first);
      assert.equal(z[k].maximumLag, first === null ? 365 : -1);
      assert.equal(
        z[k].ledger.events.reduce((v, q) => v + q.income - q.out, 0),
        v,
      );
    }
  }
});
