// SPDX-License-Identifier: Apache-2.0
"use strict";
const FrameHold = (() => {
  const columns =
    "step,a_count,b_count,a_skipped,b_skipped,a_logical,b_logical,a_held,b_held,shared".split(",");
  const maxSize = 4 * 1024 * 1024,
    maxRows = 25000;
  const fail = (kind, line = 0) => {
    throw Object.assign(new Error(kind), { kind, line });
  };
  function derive(item) {
    const { a_held: a, b_held: b, shared, a_skipped, b_skipped, a_logical: l } = item;
    const only = a - shared,
      combined = only + b;
    const delta = a_skipped || b_skipped ? null : l - only;
    return { ...item, only, combined, delta };
  }
  function parse(csv) {
    if (typeof csv !== "string") fail("bad");
    if (csv.length > maxSize) fail("size");
    const lines = csv
      .replace(/^\uFEFF/, "")
      .replace(/\r\n/g, "\n")
      .split("\n");
    if (lines[lines.length - 1] === "") lines.pop();
    if (lines[0] !== columns.join(",")) fail("header", 1);
    if (lines.length < 2) fail("empty");
    if (lines.length - 1 > maxRows) fail("size");
    const rows = [];
    let prev = -1;
    for (let i = 1; i < lines.length; i++) {
      const fields = lines[i].split(",");
      if (
        fields.length !== columns.length ||
        fields.some((v) => !/^(?:0|[1-9][0-9]{0,15})$/.test(v) || !Number.isSafeInteger(Number(v)))
      )
        fail("bad", i + 1);
      const x = Object.fromEntries(columns.map((col, j) => [col, Number(fields[j])]));
      if (x.step <= prev) fail("order", i + 1);
      prev = x.step;
      if (
        x.a_count < x.a_skipped ||
        x.b_count < x.b_skipped ||
        (x.a_skipped === x.a_count && (x.a_logical || x.a_held)) ||
        (x.b_skipped === x.b_count && (x.b_logical || x.b_held)) ||
        x.shared > Math.min(x.a_held, x.b_held) ||
        (!x.a_held && x.a_logical) ||
        (!x.b_held && x.b_logical) ||
        !Number.isSafeInteger(x.a_held - x.shared + x.b_held) ||
        !Number.isSafeInteger(x.a_logical + x.b_held)
      )
        fail("counts", i + 1);
      rows.push(derive(x));
    }
    return rows;
  }
  function replay(fixture, copies = false) {
    const { size: n, bytes: f } = fixture;
    let start = 0,
      slots = [];
    return fixture.steps.map(([admit, pos], i) => {
      for (; start < admit; start++) slots.push(start);
      const out = slots[pos];
      slots[pos] = slots[slots.length - 1];
      slots.pop();
      const group = (id) => Math.floor(id / n);
      const latest = group(admit - 1);
      const batch = new Map();
      const touch = (id) => {
        const g = group(id);
        if (!batch.has(g))
          batch.set(g, { id: g, live: [], latest: g === latest, out: group(out) === g ? out % n : -1 });
        return batch.get(g);
      };
      for (const id of slots) touch(id).live.push(id % n);
      touch(admit - 1);
      touch(out);
      const bands = [...batch.values()].sort((a, b) => a.id - b.id);
      let a = 0,
        b = 0,
        mixed = 0;
      for (const k of bands) {
        const len = k.live.length;
        k.a = copies ? len : len ? n : 0;
        k.b = k.latest ? n : k.out === -1 ? 0 : copies ? 1 : n;
        k.both = copies ? (k.latest ? len : 0) : k.a && k.b ? n : 0;
        a += k.a;
        b += k.b;
        mixed += k.both;
      }
      return derive({
        step: i + 1,
        a_count: slots.length,
        b_count: n + 1,
        a_skipped: 0,
        b_skipped: 0,
        a_logical: slots.length * f,
        b_logical: (n + 1) * f,
        a_held: a * f,
        b_held: b * f,
        shared: mixed * f,
        bands,
        out,
      });
    });
  }
  function summary(rows) {
    let peak = 0,
      best = -1,
      complete = 0,
      saving = 0,
      expensive = 0;
    for (const [i, r] of rows.entries()) {
      if (r.a_held > rows[peak].a_held) peak = i;
      if (r.delta !== null) {
        if (best === -1 || rows[best].delta > r.delta) best = i;
        complete++;
        saving += Number(r.delta < 0);
        expensive += Number(r.delta > 0);
      }
    }
    return { peak, best, complete, saving, expensive };
  }
  function toCSV(rows) {
    return [columns.join(","), ...rows.map((x) => columns.map((k) => x[k]).join(","))].join("\n") + "\n";
  }
  return Object.freeze({ replay, parse, summary, toCSV, columns, maxSize, maxRows });
})();
if (typeof module !== "undefined" && module.exports) module.exports = FrameHold;
