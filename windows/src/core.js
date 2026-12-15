// SPDX-License-Identifier: Apache-2.0
"use strict";

// All input/output intervals are [from, until) in local frame slots.
// No frame allocation for a table of spans. The grid restarts at zero in each step.
const ClipYield = (() => {
  const LIMIT = {
    step: 10000000,
    total: 100000000,
    steps: 10000,
    id: 2147483647,
    rows: 200000,
    text: 8388608,
    clips: 200000,
    width: 1000000,
  };
  const spanHead = "episode,frames,bad_from,bad_until";
  const frameHead = "episode_index,frame_index,usable";
  function fail(code, line = 0) {
    const e = new Error(code);
    e.reason = code;
    e.line = line;
    throw e;
  }
  function natural(x, max, line = 0, min = 0) {
    if (!Number.isSafeInteger(x) || x < min || x > max) fail("range", line);
    return x;
  }
  function readNum(s, cap, line, min = 0) {
    if (typeof s !== "string" || !/^(0|[1-9]\d{0,9})$/.test(s)) fail("integer", line);
    return natural(Number(s), cap, line, min);
  }
  function merge(spans) {
    const out = [];
    for (const [a, b] of spans.sort((p, q) => p[0] - q[0] || p[1] - q[1])) {
      const prev = out.at(-1);
      if (!prev || prev[1] < a) out.push([a, b]);
      else prev[1] = Math.max(prev[1], b);
    }
    return out;
  }
  function validate(rows) {
    if (!Array.isArray(rows) || !rows.length) fail("empty");
    if (rows.length > LIMIT.steps) fail("many");
    let total = 0,
      ranges = 0;
    const ids = new Set();
    for (const x of rows) {
      natural(x.id, LIMIT.id);
      if (ids.has(x.id)) fail("duplicate");
      ids.add(x.id);
      total += natural(x.n, LIMIT.step, 0, 1);
      if (total > LIMIT.total) fail("many");
      let last = -1;
      if (!Array.isArray(x.miss)) fail("bounds");
      for (const [a, b] of x.miss) {
        natural(a, x.n);
        natural(b, x.n);
        if (a <= last || a >= b) fail("bounds");
        last = b;
      }
      ranges += x.miss.length;
      if (ranges > LIMIT.rows) fail("many");
    }
    return rows;
  }
  function normalize(items) {
    return validate(
      items
        .map((x) => ({ id: x.id, n: x.n, miss: merge(x.miss.map((q) => q.slice())) }))
        .sort((p, q) => p.id - q.id),
    );
  }
  function mark(x, usable) {
    const f = x.n++;
    if (!usable) {
      const prev = x.miss.at(-1);
      if (prev && prev[1] === f) prev[1]++;
      else x.miss.push([f, f + 1]);
    }
  }
  function csv(text) {
    if (typeof text !== "string" || text.length > LIMIT.text) fail("size");
    const lines = text.replace(/^\uFEFF/, "").split(/\r\n?|\n/);
    if (lines.length > LIMIT.rows + 3) fail("many");
    let header = null,
      sep = "";
    const entries = new Map(),
      vectors = new Set();
    let records = 0;
    for (const [i, raw] of lines.entries()) {
      const line = i + 1;
      if (!raw.trim()) continue;
      if (!sep) sep = raw.includes("\t") ? "\t" : ",";
      const cells = raw.split(sep).map((c) => c.trim());
      if (!header) {
        const h = cells.join(",");
        if (h !== spanHead && h !== frameHead) fail("header", line);
        header = h;
        continue;
      }
      if (++records > LIMIT.rows) fail("many", line);
      if (cells.length !== (header === spanHead ? 4 : 3)) fail("fields", line);
      const id = readNum(cells[0], LIMIT.id, line);
      if (!entries.has(id)) {
        if (entries.size >= LIMIT.steps) fail("many", line);
        entries.set(id, { id, n: 0, miss: [] });
      }
      const x = entries.get(id);
      if (header === frameHead) {
        const f = readNum(cells[1], LIMIT.step, line);
        if (f !== x.n) fail("sequence", line);
        mark(x, readNum(cells[2], 1, line) === 1);
      } else {
        const n = readNum(cells[1], LIMIT.step, line, 1);
        if (x.n && x.n !== n) fail("length", line);
        x.n = n;
        const blank = cells[2] === "" && cells[3] === "";
        if (vectors.has(id) || (blank && x.miss.length)) fail("contradiction", line);
        if (blank) vectors.add(id);
        else {
          if (!cells[2] || !cells[3]) fail("missing", line);
          const a = readNum(cells[2], LIMIT.step, line),
            b = readNum(cells[3], LIMIT.step, line);
          if (a >= b || b > n) fail("bounds", line);
          x.miss.push([a, b]);
        }
      }
    }
    return { rows: normalize(Array.from(entries.values())), header, records };
  }
  function pass(mask, mode = "any") {
    if (!Number.isInteger(mask) || mask < 0 || mask > 3) fail("flag");
    if (mode === "any") return mask > 0;
    if (mode === "both") return mask === 3;
    if (mode === "left") return (mask & 1) === 1;
    if (mode === "right") return (mask & 2) === 2;
    fail("mode");
  }
  function example(data, mode = "any", key = "mask") {
    return validate(
      data.map((item) => {
        const x = { id: item.id, n: 0, miss: [] };
        const seq = item[key];
        if (!/^[0-3]+$/.test(seq)) fail("flag");
        for (const c of seq) mark(x, pass(Number(c), mode));
        return x;
      }),
    );
  }
  function toCSV(rows) {
    validate(rows);
    const out = [spanHead];
    for (const x of rows) {
      const p = x.id + "," + x.n + ",";
      if (!x.miss.length) out.push(p + ",");
      for (const [a, b] of x.miss) out.push(p + a + "," + b);
    }
    if (out.length > LIMIT.rows + 1) fail("many");
    return out.join("\n") + "\n";
  }
  function analyze(rows, width, pinned = []) {
    validate(rows);
    const w = natural(width, LIMIT.width, 0, 1);
    const locked = new Set(pinned);
    const summary = {
      frames: 0,
      good: 0,
      starts: 0,
      eligible: 0,
      tooShort: 0,
      noFit: 0,
      mixed: 0,
      slots: 0,
      baseline: 0,
      max: 0,
      free: 0,
      blocked: 0,
    };
    const tasks = [],
      steps = [];
    let maxRun = 0;
    for (const x of rows) {
      const pin = locked.delete(x.id);
      const row = {
        id: x.id,
        n: x.n,
        miss: x.miss,
        pin,
        runs: [],
        longest: 0,
        frames: x.n,
        good: 0,
        starts: Math.max(0, x.n - w + 1),
        eligible: 0,
        tooShort: Number(x.n < w),
        noFit: 0,
        mixed: 0,
        slots: Math.floor(x.n / w),
        baseline: 0,
        max: 0,
        free: 0,
        blocked: 0,
      };
      function keep(a, b) {
        if (b <= a) return;
        const n = b - a,
          capacity = Math.floor(n / w),
          grid = Math.ceil(a / w) * w;
        const old = Math.max(0, Math.floor((b - grid) / w));
        const plus = capacity > old;
        const run = {
          id: x.id,
          a,
          b,
          grid,
          old,
          capacity,
          plus,
          blocked: pin && plus && old > 0,
          rank: -1,
        };
        row.runs.push(run);
        row.longest = Math.max(n, row.longest);
        row.good += n;
        row.eligible += Math.max(0, n - w + 1);
        row.max += capacity;
        row.baseline += old;
        if (plus) {
          if (!old) row.free++;
          else if (pin) row.blocked++;
          else tasks.push(run);
        }
      }
      let a = 0;
      for (const [badFrom, badUntil] of x.miss) {
        keep(a, badFrom);
        a = badUntil;
      }
      keep(a, x.n);
      maxRun = Math.max(row.longest, maxRun);
      row.noFit = Number(!!row.starts && !row.eligible);
      row.mixed = Number(!!row.eligible && row.eligible < row.starts);
      for (const k of Object.keys(summary)) summary[k] += row[k];
      steps.push(row);
    }
    if (locked.size) fail("unknown");
    // One gain at most per clean run. Winning an extra clip requires
    // replacing every aligned clip in that run. See the proof and DP check.
    tasks.sort((a, b) => a.old - b.old || a.id - b.id || a.a - b.a);
    const costs = [0];
    tasks.forEach((r, i) => {
      r.rank = i;
      costs.push(costs[i] + r.old);
    });
    return { w, steps, tasks, costs, summary, maxRun, limit: costs.at(-1) };
  }
  function pick(plan, budget = 0) {
    natural(budget, LIMIT.total);
    let a = 0,
      b = plan.costs.length;
    while (a + 1 < b) {
      const mid = (a + b) >> 1;
      if (plan.costs[mid] <= budget) a = mid;
      else b = mid;
    }
    const { free, baseline } = plan.summary;
    const retired = plan.costs[a];
    return {
      budget,
      chosen: a,
      retired,
      kept: baseline - retired,
      free,
      extra: free + a,
      fresh: free + a + retired,
      total: baseline + free + a,
      next: plan.costs[a + 1] ?? null,
    };
  }
  function shifted(run, pick) {
    return run.plus && (!run.old || (run.rank !== -1 && run.rank < pick.chosen));
  }
  function selection(run, pick) {
    const move = shifted(run, pick);
    return {
      from: move ? run.a : run.grid,
      count: move ? run.capacity : run.old,
      kind: move ? (run.old ? "recut" : "add") : "keep",
    };
  }
  function stepStats(step, pick) {
    let retired = 0,
      extra = 0;
    for (const r of step.runs)
      if (shifted(r, pick)) {
        retired += r.old;
        extra++;
      }
    return {
      retired,
      extra,
      total: step.baseline + extra,
      kept: step.baseline - retired,
      fresh: retired + extra,
    };
  }
  function* clips(plan, choice, changes = false) {
    const w = plan.w;
    for (const step of plan.steps)
      for (const run of step.runs) {
        const { kind, count, from } = selection(run, choice);
        if (changes && kind === "keep") continue;
        if (changes && kind === "recut")
          for (let j = 0; j < run.old; j++) {
            const a = run.grid + j * w;
            yield { episode: step.id, from: a, until: a + w, action: "retire" };
          }
        for (let j = 0; j < count; j++) {
          const a = from + j * w;
          yield { episode: step.id, from: a, until: a + w, action: kind };
        }
      }
  }
  function emit(plan, choice, changes = false) {
    if ((changes ? choice.fresh + choice.retired : choice.total) > LIMIT.clips) fail("largeExport");
    const rows = ["episode,from,until,action"];
    for (const c of clips(plan, choice, changes))
      rows.push([c.episode, c.from, c.until, c.action].join(","));
    return rows.join("\n") + "\n";
  }
  function tradeoffs(plan) {
    const lines = ["width,retired,kept,review,total,extra"];
    const initial = plan.summary.baseline;
    if (plan.summary.free) lines.push([plan.w, 0, initial, 0, initial, 0].join(","));
    for (const budget of plan.costs) {
      const p = pick(plan, budget);
      lines.push([plan.w, p.retired, p.kept, p.fresh, p.total, p.extra].join(","));
    }
    if (lines.length > LIMIT.clips + 1) fail("largeExport");
    return lines.join("\n") + "\n";
  }
  return Object.freeze({
    tradeoffs,
    limits: Object.freeze(LIMIT),
    spanHead,
    frameHead,
    csv,
    toCSV,
    validate,
    example,
    normalize,
    mark,
    pass,
    analyze,
    pick,
    shifted,
    selection,
    stepStats,
    clips,
    emit,
    natural,
    fail,
  });
})();
if (typeof module !== "undefined" && module.exports) module.exports = ClipYield;
