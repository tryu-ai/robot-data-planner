// SPDX-License-Identifier: Apache-2.0
"use strict";
// Pure functions. Keep every contiguous run in each supplied file.
// A span in a file is zero-based and excludes the stop row.
const Locations = (() => {
  const LIMIT = 120000,
    MAX_RUNS = 240000,
    MAX_CHOICES = 5000;
  function fail(reason) {
    const e = new Error(reason);
    e.reason = reason;
    throw e;
  }
  function uint(x, limit = 1e12) {
    if (typeof x === "bigint") x = Number(x);
    if (!Number.isSafeInteger(x) || x < 0 || x > limit) fail("value");
    return x;
  }
  const key = (c, f) => uint(c, 999999) + "/" + uint(f, 999999);
  const part = (n) => String(uint(n, 999999)).padStart(3, "0");
  function path(c, f) {
    return "data/chunk-" + part(c) + "/file-" + part(f) + ".parquet";
  }
  // Only numbers selected from this inventory reach generated commands.
  // Range endpoints in a user's selection are inclusive.
  function choose(input, items, limit = MAX_CHOICES) {
    if (typeof input !== "string" || input.length > 8192 || !input.trim()) fail("selection");
    const out = new Set();
    for (const raw of input.replaceAll("，", ",").replace(/[–—]/g, "-").split(",")) {
      const m = /^([0-9]{1,13})(?:\s*-\s*([0-9]{1,13}))?$/.exec(raw.trim());
      if (!m) fail("selection");
      const a = Number(m[1]),
        b = m[2] === undefined ? a : Number(m[2]);
      if (b < a || b > 1e12 || b - a >= limit) fail("selection");
      for (let x = a; x <= b; x++) {
        if (!items.has(x)) fail("unknown");
        out.add(x);
        if (out.size > limit) fail("selection");
      }
    }
    return [...out].sort((a, b) => a - b);
  }
  function segment(file, rows, budget = MAX_RUNS) {
    const runs = [];
    let old = null;
    for (let i = 0; i < rows.length; i++) {
      const id = uint(rows.episode_index[i]),
        g = uint(rows.index[i]),
        f = uint(rows.frame_index[i]);
      if (!old || old.id !== id) {
        if (runs.length >= budget) fail("runs");
        old = { id, c: file.c, f: file.f, start: i, n: 0, global: g, frame: f, ordered: true };
        runs.push(old);
      }
      if (g !== old.global + old.n || f !== old.frame + old.n) old.ordered = false;
      old.n++;
    }
    return runs;
  }
  function match(r, known, found) {
    if (!known)
      return !r.runs.length
        ? "unseen"
        : r.runs.length > 1
          ? "several"
          : r.runs[0].ordered
            ? "observed"
            : "order";
    const e = r.expected;
    if (!e) return "extra";
    const got = found.has(key(e.c, e.f));
    if (!r.runs.length) return got ? "notInFile" : "unseen";
    if (r.runs.length > 1) return "several";
    const x = r.runs[0];
    if (!x.ordered || x.frame !== 0 || x.global !== e.from || x.n !== e.n) return "order";
    if (e.c === x.c && e.f === x.f) return "same";
    return got ? "different" : "elsewhere";
  }
  function compare(index, files, runs) {
    const parts = new Map(),
      items = new Map();
    for (const q of files) {
      const k = key(q.c, q.f);
      if (parts.has(k)) fail("folder");
      parts.set(k, q);
    }
    function find(id) {
      if (!items.has(id)) {
        if (items.size >= LIMIT) fail("runs");
        items.set(id, { id, expected: null, runs: [] });
      }
      return items.get(id);
    }
    if (index) {
      if (index.status !== "aligned") fail("conflict");
      for (const row of index.rows) {
        const q = find(uint(row.id));
        if (q.expected) fail("conflict");
        key(row.chunk, row.file);
        q.expected = { c: row.chunk, f: row.file, n: row.n, from: row.from };
      }
    }
    if (runs.length > MAX_RUNS) fail("runs");
    for (const x of runs) {
      const file = parts.get(key(x.c, x.f));
      if (!file || uint(x.start) + uint(x.n) > file.rows || !x.n) fail("layout");
      find(uint(x.id)).runs.push(x);
    }
    if (!items.size) fail("empty");
    const rows = [...items.values()].sort((a, b) => a.id - b.id);
    const counts = {};
    for (const r of rows) {
      r.status = match(r, Boolean(index), parts);
      counts[r.status] = (counts[r.status] || 0) + 1;
    }
    const frames = files.reduce((s, f) => s + f.rows, 0);
    const found = rows.filter((r) => r.runs.length).length;
    return {
      rows,
      files,
      counts,
      frames,
      found,
      declared: index?.s?.declaredEpisodes ?? null,
      expectedFrames: index?.s?.declaredFrames ?? null,
    };
  }
  function selection(ids, items, parts) {
    const files = new Map();
    let rows = 0,
      cases = 0;
    for (const id of ids) {
      const r = items.get(id);
      if (!r) fail("unknown");
      cases += Number(r.status === "different");
      for (const t of r.runs) {
        rows += t.n;
        const k = key(t.c, t.f);
        if (!parts.has(k)) fail("folder");
        files.set(k, parts.get(k));
      }
    }
    const list = [...files.values()].sort((a, b) => a.c - b.c || a.f - b.f);
    const bytes = list.reduce((a, b) => a + b.size, 0);
    if (!Number.isSafeInteger(bytes)) fail("size");
    return { files: list, rows, bytes, cases };
  }
  function csv(rows) {
    const heading =
      "episode_index,status,listed_file,listed_from,listed_stop,observed_file,row_start,row_stop,first_index,first_frame_index,consecutive";
    const body = [heading];
    for (const r of rows) {
      const e = r.expected;
      const fixed = [r.id, r.status, e ? path(e.c, e.f) : "", e ? e.from : "", e ? e.from + e.n : ""];
      for (const x of r.runs.length ? r.runs : [null]) {
        const v = x
          ? [path(x.c, x.f), x.start, x.start + x.n, x.global, x.frame, Number(x.ordered)]
          : ["", "", "", "", "", ""];
        body.push(fixed.concat(v).join(","));
      }
    }
    return body.join("\r\n") + "\r\n";
  }
  return Object.freeze({
    choose,
    selection,
    path,
    key,
    part,
    segment,
    compare,
    csv,
    uint,
    fail,
    LIMIT,
    MAX_RUNS,
    MAX_CHOICES,
  });
})();
if (typeof module !== "undefined" && module.exports) module.exports = Locations;
