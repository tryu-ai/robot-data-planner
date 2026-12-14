// SPDX-License-Identifier: Apache-2.0
"use strict";
// The optional data check requests the two magic markers, length and footer.
// It never requests the column body. Footer counts are still metadata.
const FrameFooters = (() => {
  const P =
    typeof module !== "undefined" && module.exports
      ? require("../vendor/columns.js")
      : typeof ReceiptParquet !== "undefined"
        ? ReceiptParquet
        : null;
  const MAXFILES = 8192,
    MAXTAIL = 8 * 1048576,
    MAXREAD = 512 * 1048576;
  function fail(reason) {
    const e = new Error(reason);
    e.reason = reason;
    throw e;
  }
  function uint(n, max = 1e12) {
    if (typeof n === "bigint") n = Number(n);
    if (!Number.isSafeInteger(n) || n < 0 || n > max) fail("size");
    return n;
  }
  const add = (a, b) => uint(a + b, Number.MAX_SAFE_INTEGER);
  function plan(items) {
    if (!Array.isArray(items) || !items.length || items.length > MAXFILES) fail("folder");
    const seen = new Set(),
      out = [];
    for (const item of items) {
      const m = /^data\/chunk-([0-9]{3,6})\/file-([0-9]{3,6})\.parquet$/.exec(item.name);
      if (!m || m.slice(1).some((k) => k.length > 3 && k[0] === "0")) fail("folder");
      if (uint(item.size, 2 ** 42) < 13) fail("format");
      const c = +m[1],
        f = +m[2],
        key = c + "/" + f;
      if (seen.has(key)) fail("folder");
      seen.add(key);
      out.push({ ...item, c, f });
    }
    return out.sort((a, b) => a.c - b.c || a.f - b.f);
  }
  function count(tail, bodyEnd) {
    // Hyparquet accepts a buffer with the entire trailing metadata block.
    // Use only that block and a PAR1 prefix. Check offsets against the real size.
    const x = new Uint8Array(4 + tail.byteLength);
    x.set([80, 65, 82, 49]);
    x.set(tail, 4);
    const m = P.parquetMetadata(x.buffer, { geoparquet: false });
    const rows = uint(m.num_rows);
    if (m.row_groups.length > 8192 || m.schema.length > 8192) fail("layout");
    let total = 0;
    for (const group of m.row_groups) {
      const n = uint(group.num_rows, rows);
      total = add(total, n);
      if (group.columns.length > 2048) fail("layout");
      const required = new Set(["index", "episode_index", "frame_index"]);
      for (const col of group.columns) {
        if (col.file_path) fail("external");
        const md = col.meta_data;
        if (!md || !Array.isArray(md.path_in_schema)) fail("layout");
        if (md.path_in_schema.length === 1 && required.has(md.path_in_schema[0])) {
          if (!["INT32", "INT64"].includes(md.type) || uint(md.num_values) !== n) fail("columns");
          const start = uint(md.dictionary_page_offset ?? md.data_page_offset, bodyEnd);
          const length = uint(md.total_compressed_size, bodyEnd);
          if (n && (start < 4 || !length || start + length > bodyEnd)) fail("layout");
          required.delete(md.path_in_schema[0]);
        }
      }
      if (n && required.size) fail("columns");
    }
    if (total !== rows) fail("layout");
    return rows;
  }
  async function read(items, range, progress = () => {}) {
    const work = plan(items),
      files = [];
    let readBytes = 0,
      sourceBytes = 0;
    for (const [i, f] of work.entries()) {
      progress(i + 1, work.length);
      async function span(start, n) {
        if (start < 0 || start + n > f.size || n > MAXTAIL || readBytes + n > MAXREAD) fail("size");
        const a = await range(f, start, n);
        if (!(a instanceof ArrayBuffer) || a.byteLength !== n) fail("read");
        readBytes += n;
        return a;
      }
      const prefix = new DataView(await span(0, 4)),
        last = new DataView(await span(f.size - 8, 8));
      if (prefix.getUint32(0) !== 0x50415231 || last.getUint32(4) !== 0x50415231) fail("format");
      const len = last.getUint32(0, true),
        begin = f.size - len - 8;
      if (!len || len > MAXTAIL || begin < 4) fail("format");
      const combined = new Uint8Array(len + 8);
      combined.set(new Uint8Array(await span(begin, len)));
      combined.set(new Uint8Array(last.buffer), len);
      const n = count(combined, begin);
      sourceBytes = add(sourceBytes, f.size);
      files.push([f.c, f.f, n]);
    }
    return { files, readBytes, sourceBytes };
  }
  function compare(index, received) {
    const expected = new Map(),
      got = new Map();
    for (const r of index.rows) {
      const key = r.chunk + "/" + r.file;
      expected.set(key, add(expected.get(key) || 0, r.n));
    }
    let rows = 0;
    for (const [chunk, file, n] of received.files) {
      const key = uint(chunk) + "/" + uint(file);
      if (got.has(key)) fail("folder");
      got.set(key, uint(n));
      rows = add(rows, n);
    }
    const review = [],
      s = {
        referencedParts: expected.size,
        suppliedParts: got.size,
        frameTableRows: rows,
        declaredFrames: index.s.declaredFrames,
        indexLengthSum: index.s.lengthSum,
        missingParts: 0,
        unreferencedParts: 0,
        differentCounts: 0,
        reportedSurplusRows: 0,
        reportedShortfallRows: 0,
      };
    for (const key of new Set([...expected.keys(), ...got.keys()])) {
      const need = expected.get(key),
        have = got.get(key);
      if (need === have) continue;
      const reason =
        need === undefined
          ? "unreferencedParts"
          : have === undefined
            ? "missingParts"
            : "differentCounts";
      s[reason]++;
      const d = (have ?? 0) - (need ?? 0);
      const field = d > 0 ? "reportedSurplusRows" : "reportedShortfallRows";
      s[field] = add(s[field], Math.abs(d));
      const [c, f] = key.split("/").map(Number);
      review.push({ c, f, need: need ?? null, have: have ?? null, reason });
    }
    review.sort((a, b) => a.c - b.c || a.f - b.f);
    if (s.indexLengthSum + s.reportedSurplusRows - s.reportedShortfallRows !== rows) fail("totals");
    return {
      counts: s,
      review,
      bytes: received.readBytes,
      source: received.sourceBytes,
      status:
        review.length || index.status !== "aligned" || rows !== s.declaredFrames ? "review" : "aligned",
    };
  }
  function summary(index, checked) {
    if (!checked) return index;
    return {
      format: "lerobot-delivery-counts/1",
      source: index.source,
      result: checked.status,
      index,
      parts: { ...checked.counts },
      scope:
        "Selected header, episode indexes and frame table footers. Per-part sums include every index row. No frame decoding or verification of identity, order, unique content, video, training or rights.",
    };
  }
  return { read, plan, count, compare, summary, MAXFILES, MAXTAIL };
})();
if (typeof module !== "undefined" && module.exports) module.exports = FrameFooters;
