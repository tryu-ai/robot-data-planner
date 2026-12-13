/* All monetary products remain in cent-minutes or cent-seconds.
   Display rounds once. Cash flows are net of the listed direct inputs only. */
(function (root) {
  "use strict";
  const HEADER = "day,paid_min,recorded_min,old_min,new_min,both_min",
    SECOND = HEADER.replaceAll("_min", "_sec"),
    MAX = 500000;
  class Invalid extends Error {
    constructor(code, line = 0) {
      super(code);
      this.code = code;
      this.line = line;
    }
  }
  function check(ok, code, line = 0) {
    if (!ok) throw new Invalid(code, line);
  }
  function parse(s) {
    check(
      typeof s === "string" && s.length <= MAX && new TextEncoder().encode(s).length <= MAX,
      "size",
    );
    s = s
      .replace(/^\uFEFF/, "")
      .replace(/\r\n/g, "\n")
      .replace(/\n$/, "");
    const [header, ...list] = s.split("\n", 5002);
    const seconds = header === SECOND;
    check(header === HEADER || seconds, "header");
    check(list.length >= 1 && list.length <= 5000, "size");
    let total = 0;
    const out = list.map((line, i) => {
      const k = i + 2;
      check(/^[1-9]\d{0,3}(?:,(?:0|[1-9]\d{0,7})){5}$/.test(line), "row", k);
      const [day, paid, recorded, a, b, both] = line.split(",").map(Number);
      check(day <= 3650 && paid > 0 && recorded <= paid, "paid", k);
      check(both <= Math.min(a, b) && a + b - both <= recorded, "overlap", k);
      total += paid;
      check(total <= (seconds ? 90000000 : 10000000), "volume", k);
      return { day, paid, recorded, a, b, both };
    });
    if (seconds) out.seconds = true;
    return out;
  }
  function csv(rows) {
    return (
      [
        rows.seconds ? SECOND : HEADER,
        ...rows.map((r) => [r.day, r.paid, r.recorded, r.a, r.b, r.both].join(",")),
      ].join("\n") + "\n"
    );
  }
  function cents(s, max, positive = false) {
    check(typeof s === "string" && /^(0|[1-9]\d{0,8})(?:\.\d{1,2})?$/.test(s), "money");
    const [a, b = ""] = s.split(".");
    const amount = +a * 100 + Number(b.padEnd(2, "0"));
    check(amount <= max * 100 && (!positive || amount > 0), "money");
    return amount;
  }
  function settings(o, seconds = false) {
    const unit = seconds ? 3600 : 60;
    check(/^(?:0|[1-9]\d{0,2})$/.test(o.lag) && Number(o.lag) <= 365, "lag");
    const mode = o.mode === undefined ? "daily" : o.mode;
    check(mode === "daily" || mode === "final", "cashMode");
    const advance = cents(o.advance === undefined ? "0" : o.advance, 100000000) * unit;
    check(!advance || mode === "final", "cashMode");
    return {
      unit,
      mode,
      advance,
      price: cents(o.price, 100000, true),
      labor: cents(o.labor, 100000),
      extra: cents(o.extra, 100000),
      setup: cents(o.setup, 100000000) * unit,
      buffer: cents(o.buffer, 100000000) * unit,
      lag: +o.lag,
    };
  }
  function integer(x) {
    check(Number.isSafeInteger(x), "math");
    return x;
  }
  function format(amount, seconds = false) {
    const unit = seconds === true ? 3600 : 60;
    let v = integer(amount);
    const m = Math.floor((Math.abs(v) + unit / 2) / unit);
    return (v < 0 && m ? "-" : "") + Math.floor(m / 100) + "." + String(m % 100).padStart(2, "0");
  }
  function observations(rows, o) {
    const by = new Map();
    let all = { paid: 0, recorded: 0, a: 0, b: 0, both: 0, cost: o.setup };
    for (const x of rows) {
      if (!by.has(x.day)) by.set(x.day, { day: x.day, out: 0, a: 0, b: 0 });
      const line = by.get(x.day),
        cost = (o.labor + o.extra) * x.paid;
      line.out += cost;
      line.a += x.a * o.price;
      line.b += x.b * o.price;
      for (const k of ["paid", "recorded", "a", "b", "both"]) all[k] += x[k];
      all.cost += cost;
    }
    return { daily: [...by.values()].sort((a, b) => a.day - b.day), all };
  }
  // Group by work day. Pay setup up front, then outflows before receipts on each day.
  function cash(daily, which, o, lag, keep = false) {
    const receipts =
      o.mode === "final"
        ? [{ day: daily.at(-1).day, amount: daily.reduce((s, v) => s + v[which], 0) - o.advance }]
        : daily.map((v) => ({ day: v.day, amount: v[which] }));
    // Only at setup can money arrive before the cost. Refund any excess at final settlement.
    let balance = o.advance - o.setup,
      peak = Math.max(0, -balance),
      peakDay = 0,
      miss = peak > o.buffer ? 0 : null;
    const events = keep
      ? [
          {
            day: 0,
            out: o.setup,
            income: o.advance,
            before: o.advance ? 0 : balance,
            after: balance,
          },
        ]
      : [];
    let i = 0,
      j = 0;
    while (i < daily.length || j < receipts.length) {
      const w = i < daily.length ? daily[i].day : Infinity,
        t = j < receipts.length ? receipts[j].day + lag : Infinity;
      const day = Math.min(w, t),
        settlement = t === day ? receipts[j++].amount : 0,
        out = (w === day ? daily[i++].out : 0) + Math.max(-settlement, 0),
        income = Math.max(settlement, 0);
      balance -= out;
      if (-balance > peak) {
        peak = -balance;
        peakDay = day;
      }
      if (miss === null && -balance > o.buffer) miss = day;
      if (keep) events.push({ day, out, income, before: balance, after: balance + income });
      balance += income;
    }
    return {
      peak: integer(peak),
      peakDay,
      miss,
      events,
      final: integer(balance),
      gap: Math.max(0, peak - o.buffer),
    };
  }
  function maximumLag(daily, which, o) {
    if (o.mode === "final") return cash(daily, which, o, 0).gap > 0 ? -1 : 365;
    let lo = -1,
      hi = 366;
    while (hi > lo + 1) {
      const mid = (lo + hi) >> 1;
      if (cash(daily, which, o, mid).gap > 0) hi = mid;
      else lo = mid;
    }
    return lo;
  }
  function analyze(rows, o) {
    check((rows.seconds ? 3600 : 60) === o.unit, "header");
    const { daily, all } = observations(rows, o);
    const requiredUnits = Math.ceil(all.cost / o.price);
    function evaluate(which) {
      const accepted = all[which],
        revenue = integer(accepted * o.price),
        contribution = revenue - all.cost;
      const ledger = cash(daily, which, o, o.lag, true);
      check(ledger.final === contribution, "math");
      return {
        accepted,
        revenue,
        refund: o.mode === "final" ? Math.max(0, o.advance - revenue) : 0,
        // Linear amount per 4.5 accepted hours. Avoid rounding the hourly
        // break-even point before conversion, even for sub-cent results.
        minimumBlockPrice: accepted
          ? Number((BigInt(all.cost) * 9n + BigInt(accepted) * 2n - 1n) / (BigInt(accepted) * 2n))
          : all.cost
            ? null
            : 0,
        minimumAdvance: Math.max(0, Math.ceil((all.cost - o.buffer) / o.unit)),
        contribution,
        minimumPrice: accepted ? Math.ceil(all.cost / accepted) : all.cost ? null : 0,
        requiredUnits,
        ledger,
        maximumLag: maximumLag(daily, which, o),
      };
    }
    return {
      all,
      days: daily.length,
      a: evaluate("a"),
      b: evaluate("b"),
      lost: all.a - all.both,
      gained: all.b - all.both,
      neither: all.recorded - all.a - all.b + all.both,
      change: integer((all.b - all.a) * o.price),
    };
  }
  function exportCSV(r, o) {
    const head =
      "rule,day,paid_out,received,net_before_receipt,net_after_receipt,available_before_receipt,available_after_receipt";
    const lines = [head];
    for (const key of ["a", "b"]) {
      for (const e of r[key].ledger.events) {
        lines.push(
          [
            key === "a" ? "A" : "B",
            e.day,
            ...[e.out, e.income, e.before, e.after, e.before + o.buffer, e.after + o.buffer].map(
              (v) => format(v, o.unit === 3600),
            ),
          ].join(","),
        );
      }
    }
    return lines.join("\n") + "\n";
  }
  const api = Object.freeze({
    HEADER,
    SECOND,
    MAX,
    parse,
    csv,
    settings,
    analyze,
    format,
    exportCSV,
    Invalid,
  });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Trial = api;
})(globalThis);
