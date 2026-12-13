/* Cheapest fixed-size order from bounded supplies. Integer price ticks. */
(function (root) {
  "use strict";
  const C = typeof module !== "undefined" && module.exports ? require("./flow.js") : root.Coverage;
  const { PlanError } = C;
  function guard(x) {
    if (!x) throw new Error("cost-flow certificate mismatch");
  }
  function header(v) {
    return (v.place ? "site,collector" : "origin,day") + ",limit,ticks";
  }
  function read(v, s) {
    if (typeof s !== "string" || s.length > 64000 || new TextEncoder().encode(s).length > 64000)
      throw new PlanError("offers");
    const [h, ...lines] = s
      .replace(/^\uFEFF/, "")
      .replace(/\r\n/g, "\n")
      .replace(/\n$/, "")
      .split("\n");
    if (h !== header(v) || !lines.length || lines.length > 1000) throw new PlanError("offers", 1);
    const re = v.place
      ? /^S\d{1,6},C\d{1,6},[1-9]\d{0,9},[1-9]\d{0,5}$/
      : /^S\d{1,6},N\d{1,6},[1-9]\d{0,9},[1-9]\d{0,5}$/;
    return lines.map((s, i) => {
      if (!re.test(s)) throw new PlanError("offers", i + 2);
      const [a, b, limit, ticks] = s.split(",");
      if (+limit > C.LIMIT) throw new PlanError("offers", i + 2);
      return { a, b, limit: +limit, ticks: +ticks };
    });
  }
  function graph(n, s, t) {
    const adj = Array.from({ length: n }, () => []);
    const pot = Array(n).fill(0);
    const add = (a, b, cap, price) => {
      const x = { from: a, to: b, left: cap, cost: price },
        y = { from: b, to: a, left: 0, cost: -price };
      x.rev = y;
      y.rev = x;
      adj[a].push(x);
      adj[b].push(y);
      return x;
    };
    function reduced(e) {
      return e.cost + pot[e.from] - pot[e.to];
    }
    // Min-heap handles zero-cost ties. Updating unreachable vertices by d(t)
    // preserves nonnegative reduced costs even in disconnected components.
    function shortest() {
      const d = Array(n).fill(Infinity),
        heap = [];
      function push(a, c) {
        let i = heap.length;
        while (i) {
          const j = (i - 1) >> 1;
          if (heap[j][0] <= c) break;
          heap[i] = heap[j];
          i = j;
        }
        heap[i] = [c, a];
      }
      function pop() {
        const root = heap[0],
          last = heap.pop();
        if (heap.length) {
          let i = 0;
          while (2 * i + 1 < heap.length) {
            let j = 2 * i + 1;
            if (j + 1 < heap.length && heap[j + 1][0] < heap[j][0]) j++;
            if (heap[j][0] >= last[0]) break;
            heap[i] = heap[j];
            i = j;
          }
          heap[i] = last;
        }
        return root;
      }
      d[s] = 0;
      push(s, 0);
      while (heap.length) {
        const [du, u] = pop();
        if (d[u] !== du) continue;
        if (u === t) break;
        for (const e of adj[u])
          if (e.left > 0) {
            const w = reduced(e);
            guard(w >= 0);
            if (du + w < d[e.to]) {
              d[e.to] = du + w;
              push(e.to, d[e.to]);
            }
          }
      }
      if (!Number.isFinite(d[t])) return false;
      for (let i = 0; i < n; i++) pot[i] += Math.min(d[i], d[t]);
      return true;
    }
    const level = new Int32Array(n),
      next = new Int32Array(n);
    function layer() {
      level.fill(-1);
      next.fill(0);
      level[s] = 0;
      const q = [s];
      for (let i = 0; i < q.length; i++) {
        const u = q[i];
        for (const e of adj[u])
          if (e.left > 0 && level[e.to] < 0 && reduced(e) === 0) {
            level[e.to] = level[u] + 1;
            q.push(e.to);
          }
      }
      return level[t] !== -1;
    }
    function send(u, want) {
      if (u === t) return want;
      const a = adj[u];
      for (; next[u] < a.length; next[u]++) {
        const e = a[next[u]];
        if (e.left > 0 && level[e.to] === level[u] + 1 && reduced(e) === 0) {
          const x = send(e.to, Math.min(e.left, want));
          if (x) {
            e.left -= x;
            e.rev.left += x;
            return x;
          }
        }
      }
      return 0;
    }
    function run(k) {
      let take = 0,
        cost = 0,
        round = 0;
      while (take < k && shortest()) {
        if (++round > 5000) throw new PlanError("complex");
        const before = take;
        while (take < k && layer()) {
          let x;
          while (take < k && (x = send(s, k - take)) > 0) take += x;
        }
        guard(take > before);
        cost += (take - before) * (pot[t] - pot[s]);
      }
      for (const list of adj)
        for (const e of list)
          if (e.left > 0) guard(Number.isSafeInteger(reduced(e)) && reduced(e) >= 0);
      return { take, cost };
    }
    return { add, run };
  }
  function solve(v, offers, p, q, k) {
    if (
      !Number.isSafeInteger(k) ||
      k < 1 ||
      k > C.LIMIT ||
      ![p, q].every((x) => Number.isSafeInteger(x) && x > 0 && x <= 10000)
    )
      throw new PlanError("limit");
    const l = new Map(),
      r = new Map();
    const rows = v.rows
      .map((z) => ({ a: v.left[z.left], b: v.right[z.right], limit: z.n, ticks: 0 }))
      .concat(offers);
    for (const { a, b } of rows) {
      if (!l.has(a)) l.set(a, l.size);
      if (!r.has(b)) r.set(b, r.size);
    }
    if (l.size + r.size > 1800) throw new PlanError("groups");
    const R = l.size + 1,
      t = R + r.size;
    const { add, run } = graph(t + 1, 0, t),
      f = C.quota(k, p),
      g = C.quota(k, q);
    for (const i of l.values()) add(0, i + 1, f, 0);
    for (const i of r.values()) add(i + R, t, g, 0);
    const edges = rows.map((z) => add(1 + l.get(z.a), R + r.get(z.b), z.limit, z.ticks));
    const { take, cost } = run(k);
    let sum = 0,
      buy = 0,
      money = 0;
    const x = Array(l.size).fill(0),
      y = Array(r.size).fill(0);
    const counts = edges.map((e, i) => {
      const row = rows[i],
        qty = e.rev.left;
      guard(Number.isSafeInteger(qty) && qty >= 0 && qty <= row.limit);
      sum += qty;
      money += qty * row.ticks;
      if (i >= v.rows.length) buy += qty;
      x[l.get(row.a)] += qty;
      y[r.get(row.b)] += qty;
      return { ...row, qty };
    });
    guard(
      sum === take &&
        take <= k &&
        Number.isSafeInteger(money) &&
        money === cost &&
        Math.max(...x) <= f &&
        Math.max(...y) <= g,
    );
    return { take, buy, cost, counts, fulfilled: take === k, short: k - take };
  }
  function csv(v, z) {
    if (!z.fulfilled) throw new PlanError("incomplete");
    return (
      [
        "status,line," + header(v) + ",selected,total_ticks",
        ...z.counts.map(({ a, b, limit, ticks, qty }, i) =>
          [
            i < v.rows.length ? "existing" : "offer",
            i < v.rows.length ? i + 2 : i - v.rows.length + 2,
            a,
            b,
            limit,
            ticks,
            qty,
            ticks * qty,
          ].join(","),
        ),
      ].join("\n") + "\n"
    );
  }
  const api = Object.freeze({ read, solve, csv, header });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Offers = api;
})(globalThis);
