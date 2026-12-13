/* Integer quotas on the final total, enforced simultaneously. No dependencies. */
(function (root) {
  "use strict";
  const DEN = 10000,
    LIMIT = 1_000_000_000;
  class PlanError extends Error {
    constructor(code, line = 0) {
      super(code + " " + line);
      this.code = code;
      this.line = line;
    }
  }
  function guard(ok, msg) {
    if (!ok) throw Error(msg);
  }
  function integer(n, limit = LIMIT) {
    return Number.isSafeInteger(n) && n >= 0 && n <= limit;
  }
  function quota(n, bp) {
    return Math.floor((n * bp) / DEN);
  }

  function prepare(cells) {
    const rows = [],
      lIndex = new Map(),
      rIndex = new Map(),
      keys = new Set();
    let total = 0;
    function position(bank, k) {
      if (!bank.has(k)) bank.set(k, bank.size);
      return bank.get(k);
    }
    for (const [x, y, n] of cells) {
      if (!integer(n) || !integer(total + n)) throw new PlanError("limit");
      if (!n) continue;
      const left = position(lIndex, x),
        right = position(rIndex, y);
      const key = left + "/" + right;
      if (keys.has(key)) throw new PlanError("repeated");
      keys.add(key);
      rows.push({ left, right, n });
      total += n;
    }
    if (!total) throw new PlanError("empty");
    if (lIndex.size + rIndex.size > 1800 || rows.length > 30000) throw new PlanError("groups");
    return { rows, total, left: [...lIndex.keys()], right: [...rIndex.keys()] };
  }

  function network(inventory, f, g) {
    const { rows, left, right } = inventory;
    const s = 0,
      L = 1,
      R = 1 + left.length,
      t = R + right.length;
    const adj = Array.from({ length: t + 1 }, () => []);
    const fromA = [],
      toB = [],
      cross = [];
    function add(u, v, cap) {
      const a = { v, cap, remaining: cap, rev: adj[v].length },
        b = { v: u, cap: 0, remaining: 0, rev: adj[u].length };
      adj[u].push(a);
      adj[v].push(b);
      return a;
    }
    for (let i = 0; i < left.length; i++) fromA.push(add(s, L + i, f));
    for (let j = 0; j < right.length; j++) toB.push(add(R + j, t, g));
    for (const row of rows) cross.push(add(L + row.left, R + row.right, row.n));
    const levels = new Int32Array(t + 1),
      curr = new Uint32Array(t + 1),
      queue = new Uint32Array(t + 1);
    function layers() {
      levels.fill(-1);
      levels[s] = 0;
      queue[0] = s;
      let first = 0,
        last = 1;
      while (first < last) {
        const u = queue[first++];
        for (const edge of adj[u])
          if (edge.remaining > 0 && levels[edge.v] === -1) {
            levels[edge.v] = levels[u] + 1;
            queue[last++] = edge.v;
          }
      }
      return levels[t] !== -1;
    }
    function send(u, want) {
      if (u === t) return want;
      const conn = adj[u];
      for (; curr[u] < conn.length; curr[u]++) {
        const edge = conn[curr[u]];
        if (edge.remaining > 0 && levels[edge.v] === levels[u] + 1) {
          const pushed = send(edge.v, Math.min(want, edge.remaining));
          if (pushed) {
            edge.remaining -= pushed;
            adj[edge.v][edge.rev].remaining += pushed;
            return pushed;
          }
        }
      }
      return 0;
    }
    let value = 0;
    while (layers()) {
      curr.fill(0);
      for (let x = send(s, LIMIT); x; x = send(s, LIMIT)) value += x;
    }
    const leftCut = [],
      rightCut = [];
    for (let i = 0; i < left.length; i++) if (levels[L + i] < 0) leftCut.push(i);
    for (let j = 0; j < right.length; j++) if (levels[R + j] >= 0) rightCut.push(j);
    let between = 0;
    for (const r of rows) if (levels[L + r.left] >= 0 && levels[R + r.right] < 0) between += r.n;
    const a = leftCut.length,
      b = rightCut.length;
    guard(value === a * f + b * g + between, "cut capacity mismatch");
    const selected = cross.map((e) => e.cap - e.remaining);
    const leftUse = fromA.map((e) => e.cap - e.remaining);
    const rightUse = toB.map((e) => e.cap - e.remaining);
    return { value, between, a, b, leftCut, rightCut, selected, leftUse, rightUse };
  }

  /* A cut with a origin gates, b date gates and c fixed units bounds EVERY
   feasible selection of size k by a*floor(k*p/DEN)+b*floor(k*q/DEN)+c.
   The next candidate can skip the entire interval this inequality excludes. */
  function next(k, p, q, x) {
    const { a, b, between: c } = x;
    const slope = DEN - a * p - b * q;
    let bound = Math.min(x.value, k - 1);
    if (slope > 0) bound = Math.min(bound, Math.floor((c * DEN) / slope));
    while (bound > a * quota(bound, p) + b * quota(bound, q) + c) bound--;
    return bound;
  }

  function fixed(inv, p, q, n) {
    if (!integer(p, DEN) || !integer(q, DEN) || !integer(n)) throw new PlanError("limit");
    const f = quota(n, p),
      g = quota(n, q);
    const r = network(inv, f, g);
    return { ...r, threshold: n, f, g };
  }

  function max(inv, p, q) {
    let candidate = inv.total,
      initial,
      trail = [];
    for (;;) {
      const net = fixed(inv, p, q, candidate);
      if (!initial) initial = net;
      const { threshold, f, g, value, a, b, between } = net;
      if (value === candidate) {
        trail.push({ threshold, f, g, value, a, b, between, next: value });
        return { best: value, initial, last: net, trail };
      }
      guard(value < candidate, "invalid capacity chain");
      const u = next(candidate, p, q, net);
      guard(u >= 0 && u < candidate, "invalid cut bound");
      trail.push({ threshold, f, g, value, a, b, between, next: u });
      candidate = u;
    }
  }

  function check(inv, p, q, out) {
    const l = inv.left.map(() => 0),
      r = inv.right.map(() => 0);
    let count = 0;
    for (const [i, v] of out.last.selected.entries()) {
      const row = inv.rows[i];
      guard(integer(v, row.n), "cell supply");
      l[row.left] += v;
      r[row.right] += v;
      count += v;
    }
    guard(
      count === out.best &&
        l.every((v) => v <= quota(count, p)) &&
        r.every((v) => v <= quota(count, q)),
      "invalid allocation",
    );
    guard(
      l.every((v, i) => v === out.last.leftUse[i]) && r.every((v, i) => v === out.last.rightUse[i]),
      "marginal counts",
    );
    return true;
  }

  function solve(inv, p, q) {
    const x = max(inv, p, q);
    check(inv, p, q, x);
    const la = max(inv, p, DEN).best,
      rb = max(inv, DEN, q).best;
    const smaller = Math.min(la, rb);
    guard(x.best <= smaller && x.best <= x.initial.value, "joint caps");
    return { ...x, leftOnly: la, rightOnly: rb, separate: smaller, hidden: smaller - x.best };
  }

  const api = Object.freeze({
    DEN,
    LIMIT,
    quota,
    prepare,
    network,
    fixed,
    max,
    check,
    solve,
    PlanError,
  });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Coverage = api;
})(globalThis);
