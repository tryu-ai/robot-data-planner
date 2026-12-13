"use strict";
const C = require("../flow.js"),
  O = require("../order.js");
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path"),
  { spawnSync } = require("node:child_process");
const file = (name) => path.resolve(__dirname, "..", name),
  read = (name) => fs.readFileSync(file(name), "utf8");
const tiny = O.read(read("tiny.csv")),
  v = O.fromGrid(O.gridRows(read("inventory.csv")));
test("a whole order fails even when each maximum is generous", () => {
  const x = C.solve(tiny, 4000, 4000),
    y = O.order(tiny, 4000, 4000, 50);
  assert.deepEqual([x.leftOnly, x.rightOnly, x.best, y.take, y.need], [66, 66, 0, 40, 10]);
  assert.deepEqual(y.extra, [{ alias: "S2", collector: "C3", n: 10 }]);
  assert.equal(C.solve(O.read(read("tiny.csv") + "S2,C3,10\n"), 4000, 4000).best, 50);
  assert.equal(O.order(tiny, 3000, 4000, 50).blocker, "few");
  assert.equal(O.order(tiny, 4000, 3000, 50).blocker, "fewRight");
  assert.equal(O.order(tiny, 4000, 4000, 1).blocker, "zero");
});
test("maximum and exact order use different denominators", () => {
  const x = C.solve(v, 2000, 100);
  assert.deepEqual(
    [x.leftOnly, x.rightOnly, x.initial.value, x.best],
    [65102, 70402, 65554, 63422],
  );
  const z = O.order(v, 2000, 100, 65000);
  assert.deepEqual([z.take, z.need, z.days], [63828, 1172, 2]);
  assert.deepEqual(
    z.extra.map((k) => k.n),
    [586, 586],
  );
  const malformed = structuredClone(z);
  malformed.extra[1].day = 1;
  assert.throws(() => O.validate(v, 2000, 100, malformed));
  assert.equal(O.csv(O.read(O.csv(v))), O.csv(v));
  assert.equal(O.csv(O.read(O.csv(tiny))), O.csv(tiny));
});
test("integer feasibility can have holes", () => {
  const x = O.read("origin,day,units\nS1,D1,4\nS2,D2,4\n");
  assert.equal(C.solve(x, 5000, 5000).best, 8);
  assert.equal(O.order(x, 5000, 5000, 7).blocker, "few");
  assert.equal(O.order(x, 5000, 5000, 6).need, 0);
  assert.equal(C.max(x, 1, 1).best, 0);
});
test("reject non aggregate, mixed IDs, ambiguous or overlarge files", () => {
  const s = read("tiny.csv");
  for (const x of [
    "site,collector,units",
    s.replace("S1", "owner"),
    s.replace("20", "0"),
    s.replace("S1", "=1"),
    s.replace("C1", "D2"),
    s + "S3,C3,10",
    s.replace("20", "1.0"),
    s + "\n",
    s.replace("20", "1000000001"),
    s.replace("20", "NaN"),
    s.replace("20", "-2"),
    "x".repeat(O.MAX + 1),
    s + "S9,C4,10,hello",
    s.replace("site", "site,name"),
  ]) {
    assert.throws(() => O.read(x), C.PlanError);
  }
  for (const txt of ["", "100.01", "2e3", "5.", "0", "0.001", "-10", "5%", " 5"])
    assert.throws(() => O.percent(txt), C.PlanError);
  assert.equal(O.percent("40.15"), 4015);
  assert.equal(O.units("1000000000"), 1e9);
  for (const n of ["3.0", "-1", "1000000001", "0", ""]) assert.throws(() => O.units(n));
  assert.equal(O.read("\ufeff" + s.replaceAll("\n", "\r\n")).total, 80);
  assert.throws(() => C.prepare(Array.from({ length: 1800 }, (_, i) => [i, 0, 1])), C.PlanError);
});
test("all subset sizes for 1,200 inventories, including disconnected groups", () => {
  let seed = 821;
  function next(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * n);
  }
  const ratios = [
    1, 1000, 2000, 2500, 3300, 3333, 3334, 4000, 4999, 5000, 5050, 6000, 6667, 8000, 9999, 10000,
  ];
  for (let j = 0; j < 1200; j++) {
    const p = ratios[next(ratios.length)],
      q = ratios[next(ratios.length)];
    const n = 1 + next(10),
      table = new Map(),
      units = [];
    for (let i = 0; i < n; i++) {
      const x = next(4),
        y = next(4),
        key = 4 * x + y;
      units.push([x, y]);
      table.set(key, (table.get(key) || 0) + 1);
    }
    const stock = [...table].map(([k, n]) => [Math.floor(k / 4), k % 4, n]);
    const input = C.prepare(stock);
    const target = 1 + next(14);
    let best = 0,
      old = 0;
    for (let subset = 0; subset < 1 << n; subset++) {
      let a = [0, 0, 0, 0],
        b = [0, 0, 0, 0],
        s = 0;
      units.forEach(([x, y], i) => {
        if (subset & (1 << i)) {
          a[x]++;
          b[y]++;
          s++;
        }
      });
      const ok = (t) => Math.max(...a) * 10000 <= t * p && Math.max(...b) * 10000 <= t * q;
      if (ok(s)) best = Math.max(best, s);
      if (s <= target && ok(target)) old = Math.max(old, s);
    }
    const r = C.max(input, p, q);
    C.check(input, p, q, r);
    assert.equal(r.best, best);
    assert.equal(C.max(C.prepare(stock.slice().reverse()), p, q).best, best);
    for (const place of [true, false]) {
      const plan = O.order({ ...input, place }, p, q, target);
      assert.equal(plan.take, old);
      assert.equal(plan.need, target - old);
      assert.equal(
        !plan.blocker,
        input.left.length * Math.floor((target * p) / 10000) >= target &&
          Math.floor((target * q) / 10000) > 0 &&
          (!place || input.right.length * Math.floor((target * q) / 10000) >= target),
      );
    }
  }
});
test("capacities near numerical and percentage limits", () => {
  const inv = O.read("site,collector,units\nS1,C1,999999999\nS2,C2,1\n");
  assert.equal(C.solve(inv, 9999, 10000).best, 10000);
  assert.equal(C.solve(inv, 5000, 5000).best, 2);
  assert.equal(C.solve(inv, 10000, 10000).best, 1000000000);
  const many = C.prepare(Array.from({ length: 1700 }, (_, j) => ["S", "D" + j, 1]));
  const y = O.order(many, 10000, 1, 19999);
  assert.equal(y.days, 18299);
  assert.equal(y.extra.length, 18299);
});
test("command summary, plans and status contract", () => {
  const run = (...args) =>
    spawnSync(process.execPath, [file("plan.cjs"), ...args], { encoding: "utf8" });
  assert.equal(run(file("tiny.csv"), "40", "40", "50").status, 1);
  assert.match(run(file("tiny.csv"), "40", "40", "50", "--plan").stdout, /new,S2,C3,0,10/);
  assert.equal(run(file("tiny.csv"), "100", "100", "40").status, 0);
  assert.equal(run(file("tiny.csv"), "20", "20", "6", "--plan").status, 2);
  assert.equal(run(file("inventory.csv"), "40", "40", "50").status, 2);
  assert.equal(
    run("should-not-be-printed", "40", "40", "50").stderr.includes("should-not-be-printed"),
    false,
  );
});

const F = require("../offers.js");
test("offers respect price, row capacity, additivity and the target denominator", () => {
  const x = F.read(v, read("quotes.csv")),
    z = F.solve(v, x, 2000, 100, 65000);
  assert.deepEqual([z.take, z.buy, z.cost, z.fulfilled], [65000, 1172, 4300, true]);
  assert.deepEqual(
    z.counts.slice(-4).map((r) => r.qty),
    [0, 650, 262, 260],
  );
  assert.equal(F.csv(v, z).split("\n").length, 581);
  const short = F.solve(v, x.slice(0, 2), 2000, 100, 65000);
  assert.deepEqual([short.fulfilled, short.short], [false, 522]);
  assert.throws(() => F.csv(v, short));
  const toy = F.read(tiny, read("tiny-quotes.csv"));
  assert.equal(F.solve(tiny, toy, 4000, 4000, 50).cost, 38);
  assert.equal(F.solve(tiny, [toy[1], toy[1]], 4000, 4000, 50).cost, 30);
  assert.equal(F.solve(tiny, toy, 10000, 10000, 50).cost, 0);
  const extra = F.read(tiny, "site,collector,limit,ticks\nS4,C4,25,1");
  assert.equal(F.solve(tiny, extra, 2500, 2500, 80).fulfilled, false);
  assert.equal(F.solve(tiny, extra, 4000, 4000, 50).cost, 10);
  for (const row of [
    "S1,D1,4,2",
    "=1,C2,4,2",
    "S1,C2,0,2",
    "S1,C2,1000000001,2",
    "S1,C2,2,0",
    "S1,C2,2,1000000",
    "S1,C2,1,1.0",
    "S1,C2,4,1,extra",
  ])
    assert.throws(() => F.read(tiny, F.header(tiny) + "\n" + row), C.PlanError);
  assert.throws(() => F.read(v, read("quotes.csv").replaceAll("N1", "D1")), C.PlanError);
  assert.throws(() => F.read(tiny, read("quotes.csv")), C.PlanError);
  const huge = O.read("site,collector,units\nS1,C1,1");
  const offer = F.read(huge, "site,collector,limit,ticks\nS1,C1,1000000000,999999");
  const total = F.solve(huge, offer, 10000, 10000, 1000000000);
  assert.equal(BigInt(total.cost), 999999999n * 999999n);
});
test("cheapest target may buy additional units to avoid one costly unit", () => {
  const t = O.read("site,collector,units\nS1,C1,1");
  const o = F.read(t, "site,collector,limit,ticks\nS2,C2,1,10\nS1,C2,1,1\nS2,C1,1,1");
  const z = F.solve(t, o, 5000, 5000, 2);
  assert.deepEqual([z.buy, z.cost, z.fulfilled], [2, 2, true]);
  assert.equal(O.order(t, 5000, 5000, 2).need, 1);
});
test("compare 1,000 price plans with every subset of small order books", () => {
  let seed = 57;
  function rand(k) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * k);
  }
  for (let j = 0; j < 1000; j++) {
    const ratios = [1, 2000, 2500, 3334, 4000, 5000, 6000, 6667, 9999, 10000];
    const p = ratios[rand(ratios.length)],
      q = ratios[rand(ratios.length)],
      target = 1 + rand(9);
    const stockLen = 1 + rand(4),
      m = stockLen + 1 + rand(6),
      raw = [],
      stock = new Map(),
      offers = [];
    const key = (x, y) => [x, y].join(",");
    for (let i = 0; i < m; i++) {
      const a = "S" + rand(i < stockLen ? 3 : 4),
        b = "C" + rand(i < stockLen ? 3 : 4),
        c = i < stockLen ? 0 : 1 + rand(20);
      raw.push([a, b, c]);
      if (c) offers.push({ a, b, limit: 1, ticks: c });
      else stock.set(key(a, b), (stock.get(key(a, b)) || 0) + 1);
    }
    const t = { ...C.prepare([...stock].map(([k, x]) => [...k.split(","), x])), place: true };
    let peak = 0,
      price = 0;
    for (let mask = 0; mask < 1 << m; mask++) {
      let n = 0,
        cost = 0,
        left = {},
        right = {},
        ok = true;
      for (let i = 0; i < m; i++)
        if (mask & (1 << i)) {
          const [a, b, c] = raw[i];
          left[a] = (left[a] || 0) + 1;
          right[b] = (right[b] || 0) + 1;
          n++;
          cost += c;
          if (n > target || left[a] * 10000 > target * p || right[b] * 10000 > target * q) {
            ok = false;
            break;
          }
        }
      if (ok && (n > peak || (n === peak && cost < price))) {
        peak = n;
        price = cost;
      }
    }
    for (const supply of [offers, [...offers].reverse()]) {
      const z = F.solve(t, supply, p, q, target);
      assert.deepEqual([z.take, z.cost, z.fulfilled], [peak, price, peak === target]);
    }
  }
});

test("quote CLI returns the exact bundled allocation and declines impossible plans", () => {
  function job(mode, name = "quotes.csv", target = "65000") {
    return spawnSync(
      process.execPath,
      [file("plan.cjs"), file("example.csv"), "20", "1", target, mode, file(name)],
      { encoding: "utf8" },
    );
  }
  const z = job("--buy");
  assert.equal(z.status, 1);
  assert.equal(z.stdout, read("purchase.csv"));
  assert.equal(JSON.parse(job("--quotes").stdout).minimumTicks, 4300);
  assert.equal(job("--buy", "quotes.csv", "66000").status, 2);
  assert.equal(JSON.parse(job("--quotes", "quotes.csv", "66000").stdout).minimumTicks, null);
  assert.equal(job("--quotes", "stock-only.csv").status, 2);
  assert.equal(job("--quotes", "quotes.csv", "60000").status, 0);
});
