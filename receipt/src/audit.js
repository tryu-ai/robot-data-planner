// SPDX-License-Identifier: Apache-2.0
"use strict";
// No I/O. All frame spans are half open [begin, end). Amounts are counts,
// not evidence of correct actions, unique imagery, payment or ownership.
const Receipt = (() => {
  const LIMIT = 120000,
    MAX = 1e12;
  const num = (v, cap = MAX) => {
    if (!Number.isSafeInteger(v) || v < 0 || v > cap) throw Error("index");
    return v;
  };
  const add = (n, v) => num(n + v, Number.MAX_SAFE_INTEGER);
  const sum = (xs) => xs.reduce(add, 0);
  const cmp = (a, b) => a - b;
  function intervals(rows, limit) {
    const cuts = new Map([
      [0, 0],
      [limit, 0],
    ]);
    for (const r of rows) {
      cuts.set(r.from, (cuts.get(r.from) || 0) + 1);
      cuts.set(r.to, (cuts.get(r.to) || 0) - 1);
    }
    let at = 0,
      depth = 0,
      unique = 0,
      shared = 0,
      extra = 0,
      holes = 0,
      outside = 0,
      peak = 0;
    const spans = [];
    for (const [point, delta] of [...cuts].sort((a, b) => cmp(a[0], b[0]))) {
      const w = point - at;
      if (w > 0) {
        if (depth > 0) unique = add(unique, w);
        if (depth > 1) {
          shared = add(shared, w);
          extra = add(extra, w * (depth - 1));
        }
        if (!depth && at < limit) holes = add(holes, w);
        if (depth && at >= limit) outside = add(outside, w);
        peak = Math.max(peak, depth);
        const prev = spans.at(-1);
        if (prev && prev.depth === depth && at !== limit) prev.to = point;
        else spans.push({ from: at, to: point, depth, inside: at < limit });
      }
      depth += delta;
      at = point;
    }
    if (depth || unique - outside + holes !== limit) throw Error("union");
    return { spans, unique, shared, extra, holes, outside, peak };
  }
  // Check one specific hypothesis. A strict prefix of whole files, in
  // numeric order, may already account for all declared IDs and positions.
  // This cannot tell which version to use. Never remove or rewrite records.
  function boundary(rows, expected, frames, parts, total) {
    if (rows.length <= expected || parts <= 1) return null;
    let end = 0;
    for (let i = 0; i < expected; i++) {
      const row = rows[i];
      if (row.id !== i || row.from !== end || row.mismatch || row.pointer === false) return null;
      end = row.to;
    }
    if (end !== frames || rows[expected - 1].source === rows[expected].source) return null;
    const before = rows[expected].source;
    return {
      partsBefore: before,
      partsAfter: parts - before,
      rowsAfter: rows.length - expected,
      lengthAfter: total - frames,
    };
  }
  function audit(input) {
    const { declared, groups } = input;
    const expected = num(declared.episodes, LIMIT),
      frames = num(declared.frames);
    if (!expected || !frames || !groups.length || groups.length > 2048) throw Error("declaration");
    const rows = [],
      byId = new Map();
    let first = 0,
      last = 0,
      unordered = 0,
      badLengths = 0,
      missingPointer = 0,
      badPointers = 0;
    const sorted = [...groups].sort((a, b) => a.part[0] - b.part[0] || a.part[1] - b.part[1]);
    const seen = new Set();
    for (const [i, group] of sorted.entries()) {
      const [c, f] = group.part.map((v) => num(v, 999999));
      if (f === undefined || seen.has(c + "/" + f) || !group.rows.length) throw Error("shard");
      seen.add(c + "/" + f);
      for (const [j, v] of group.rows.entries()) {
        if (rows.length >= LIMIT || ![6, 8].includes(v.length)) throw Error("limits");
        const [id, n, from, to, chunk, file, mc, mf] = v.map((x) => num(x));
        if (!n || from >= to) throw Error("span");
        const mismatch = n !== to - from,
          pointer = mc === undefined ? null : c === mc && f === mf;
        badLengths += Number(mismatch);
        missingPointer += Number(pointer === null);
        badPointers += Number(pointer === false);
        if (rows.length && id < rows.at(-1).id) unordered++;
        const row = {
          pos: rows.length,
          source: i,
          line: j,
          id,
          n,
          from,
          to,
          chunk,
          file,
          mismatch,
          pointer,
        };
        rows.push(row);
        if (!byId.has(id)) {
          byId.set(id, []);
          first = add(first, n);
        }
        byId.get(id).push(row);
      }
    }
    const repeated = [];
    let conflict = 0,
      outOfBounds = 0,
      seenWithin = 0,
      unexpected = 0;
    for (const [id, list] of [...byId].sort((a, b) => a[0] - b[0])) {
      last = add(last, list.at(-1).n);
      if (id >= expected) outOfBounds++;
      else seenWithin++;
      if (list.length > 1) {
        const r = list[0];
        const different = list.some((v) =>
          ["n", "from", "to", "chunk", "file"].some((key) => v[key] !== r[key]),
        );
        conflict += Number(different);
        repeated.push({ id, different, rows: list });
      }
    }
    for (const r of rows) {
      if (byId.get(r.id).length !== 1) continue;
      if (r.id === 0) {
        if (r.from !== 0) unexpected++;
      } else {
        const prev = byId.get(r.id - 1);
        if (prev?.length === 1 && r.from !== prev[0].to) unexpected++;
      }
    }
    const literal = sum(rows.map((r) => r.n));
    const range = intervals(rows, frames);
    if (add(range.unique, range.extra) !== sum(rows.map((r) => r.to - r.from))) throw Error("coverage");
    const s = {
      declaredEpisodes: expected,
      declaredFrames: frames,
      parts: groups.length,
      rows: rows.length,
      distinct: byId.size,
      repeatedIDs: repeated.length,
      conflictingIDs: conflict,
      extraRows: rows.length - byId.size,
      missingIDs: expected - seenWithin,
      outsideIDs: outOfBounds,
      lengthSum: literal,
      firstByID: first,
      lastByID: last,
      coveredPositions: range.unique,
      reusedPositions: range.shared,
      extraReferences: range.extra,
      missingPositions: range.holes,
      outsidePositions: range.outside,
      maxDepth: range.peak,
      lengthErrors: badLengths,
      wrongPartPointers: badPointers,
      absentPartPointers: missingPointer,
      idDescents: unordered,
      discontinuities: unexpected,
    };
    const reasons = [];
    if (s.rows !== expected || s.distinct !== expected) reasons.push("total");
    if (s.repeatedIDs) reasons.push("ids");
    if (s.missingIDs || s.outsideIDs) reasons.push("domain");
    if (s.lengthSum !== frames) reasons.push("frames");
    if (s.lengthErrors) reasons.push("length");
    if (s.reusedPositions) reasons.push("overlap");
    if (s.missingPositions || s.outsidePositions) reasons.push("gaps");
    if (s.wrongPartPointers) reasons.push("pointer");
    if (s.idDescents || s.discontinuities) reasons.push("order");
    const status = reasons.length ? "review" : "aligned";
    return {
      status,
      s,
      reasons,
      rows,
      repeated,
      spans: range.spans,
      boundary: boundary(rows, expected, frames, groups.length, literal),
    };
  }
  function summary(result, example = false) {
    return {
      format: "lerobot-index-counts/1",
      source: example ? "invented" : "input",
      version: "v3.0",
      result: result.status,
      counts: { ...result.s },
      review: result.reasons.slice(),
      orderedBoundary: result.boundary ? { ...result.boundary } : null,
      scope:
        "Supplied episode index metadata only. Counts and ranges do not verify data, video, rights, unique recordings, training or payment.",
    };
  }
  function table(group) {
    const { declared, groups } = group;
    const titles = [
      "episode_index",
      "length",
      "dataset_from_index",
      "dataset_to_index",
      "data/chunk_index",
      "data/file_index",
      "meta/episodes/chunk_index",
      "meta/episodes/file_index",
    ];
    return {
      declared,
      files: groups.map((g) => ({
        part: g.part,
        rows: g.rows.map((row) => Object.fromEntries(row.map((n, i) => [titles[i], n]))),
      })),
    };
  }
  // Invented teaching cases. The first row in each array is position zero.
  function example(kind = "mixed") {
    const declared = { episodes: 4, frames: 400 };
    const a = {
      part: [0, 0],
      rows: [
        [0, 100, 0, 100, 0, 0, 0, 0],
        [1, 100, 100, 200, 0, 0, 0, 0],
        [2, 100, 200, 300, 0, 0, 0, 0],
        [3, 100, 300, 400, 0, 0, 0, 0],
      ],
    };
    const b = {
      part: [0, 1],
      rows: [
        [2, 110, 80, 190, 0, 1, 0, 1],
        [3, 120, 190, 310, 0, 1, 0, 1],
      ],
    };
    if (kind === "mixed") return { declared, groups: [a, b] };
    if (kind === "balanced") {
      a.rows[2][2] = 170;
      a.rows[2][3] = 270;
    } else if (kind === "files") {
      a.rows[2][5] = a.rows[3][5] = 1;
    } else if (kind !== "clean") throw Error("example");
    return { declared, groups: [a] };
  }
  return { audit, summary, example, table };
})();
if (typeof module !== "undefined" && module.exports) module.exports = Receipt;
