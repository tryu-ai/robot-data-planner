// SPDX-License-Identifier: Apache-2.0
"use strict";
// The parent checker reads metadata. Here, read three scalar columns too.
// Never issue a read that bridges an unrelated column, even if a parser
// would coalesce two disjoint column ranges into one larger request.
const LocatorReader = (() => {
  const node = typeof module !== "undefined" && module.exports;
  const L = node ? require("./locations.js") : Locations;
  const R = node ? require("../../src/reader.js") : EpisodeReader;
  const F = node ? require("../../src/footer.js") : FrameFooters;
  const A = node ? require("../../src/audit.js") : Receipt;
  const P = node ? require("../../vendor/columns.js") : ReceiptParquet;
  const { uint, fail } = L,
    MB = 1048576;
  const DATA_PATH = "data/chunk-{chunk_index:03d}/file-{file_index:03d}.parquet";
  const COLS = ["index", "episode_index", "frame_index"];
  const MAX_FILE_ROWS = 1500000,
    MAX_ROWS = 25000000,
    MAX_REQUESTS = 66000,
    MAX_DATA = 512 * MB;
  function layout(tail, end, limit) {
    const x = new Uint8Array(4 + tail.byteLength);
    x.set([80, 65, 82, 49]);
    x.set(tail, 4);
    const metadata = P.parquetMetadata(x.buffer, { geoparquet: false });
    const rows = uint(metadata.num_rows);
    if (rows > Math.min(MAX_FILE_ROWS, limit)) fail("size");
    if (!rows) fail("empty");
    if (
      !metadata.row_groups.length ||
      metadata.row_groups.length > 2048 ||
      metadata.schema.length > 8192
    )
      fail("layout");
    const spans = [];
    let n = 0,
      budget = 0;
    for (const group of metadata.row_groups) {
      const number = uint(group.num_rows, rows);
      n += number;
      if (!number || group.columns.length > 2048) fail("layout");
      const seen = new Set();
      for (const column of group.columns) {
        if (column.file_path) fail("external");
        const m = column.meta_data;
        if (!m || !m.path_in_schema?.length) fail("layout");
        const k = m.path_in_schema[0];
        const start = uint(m.dictionary_page_offset ?? m.data_page_offset, end);
        const span = uint(m.total_compressed_size, end),
          stop = start + span;
        const data = uint(m.data_page_offset, end);
        if (start < 4 || !span || stop > end || data < start || data >= stop) fail("layout");
        const take = COLS.includes(k);
        spans.push({ start, stop, take });
        if (spans.length > 64000) fail("size");
        if (!take) continue;
        if (
          m.path_in_schema.length !== 1 ||
          !["INT32", "INT64"].includes(m.type) ||
          seen.has(k) ||
          uint(m.num_values) !== number
        )
          fail("columns");
        if (!["UNCOMPRESSED", "SNAPPY", "ZSTD"].includes(m.codec)) fail("codec");
        seen.add(k);
        budget += uint(m.total_uncompressed_size, 16 * MB);
        if (span > 8 * MB || budget > 32 * MB) fail("size");
      }
      if (seen.size !== 3) fail("columns");
    }
    if (n !== rows) fail("layout");
    spans.sort((a, b) => a.start - b.start);
    const ranges = [];
    let last = 4;
    for (const s of spans) {
      if (s.start < last) fail("layout");
      last = s.stop;
      if (!s.take) continue;
      const prev = ranges.at(-1);
      if (prev && prev.stop === s.start && s.stop - prev.start <= 8 * MB) prev.stop = s.stop;
      else ranges.push({ start: s.start, stop: s.stop });
    }
    const selected = ranges.reduce((a, r) => a + r.stop - r.start, 0);
    if (selected > 24 * MB) fail("size");
    return { metadata, rows, ranges };
  }
  function sparse(size, ranges) {
    let requested = 0;
    return {
      byteLength: size,
      slice(start, stop) {
        uint(start, size);
        uint(stop, size);
        if (stop <= start || stop - start > 32 * MB || (requested += stop - start) > 64 * MB)
          fail("layout");
        // Only the selected chunks exist in memory. Gaps used by the decoder
        // when grouping reads are padding. No gap is ever requested from disk.
        const out = new Uint8Array(stop - start);
        let first = false,
          last = false;
        for (const s of ranges) {
          const a = Math.max(s.start, start),
            b = Math.min(s.stop, stop);
          if (a >= b) continue;
          first ||= a === start;
          last ||= b === stop;
          out.set(new Uint8Array(s.bytes, a - s.start, b - a), a - start);
        }
        if (!first || !last) fail("layout");
        return out.buffer;
      },
    };
  }
  async function columns(f, read, budget = MAX_ROWS) {
    const head = new DataView(await read(f, 0, 4));
    const last = new DataView(await read(f, f.size - 8, 8));
    if (head.getUint32(0) !== 0x50415231 || last.getUint32(4) !== 0x50415231) fail("format");
    const len = last.getUint32(0, true),
      end = f.size - 8 - len;
    if (!len || len > F.MAXTAIL || end < 4) fail("format");
    const tail = new Uint8Array(len + 8);
    tail.set(new Uint8Array(await read(f, end, len)));
    tail.set(new Uint8Array(last.buffer), len);
    const { metadata, rows, ranges } = layout(tail, end, budget);
    for (const s of ranges) s.bytes = await read(f, s.start, s.stop - s.start);
    const file = sparse(f.size, ranges);
    // Avoid allocating an object per frame. Keep only three compact
    // non-negative integer buffers and decode one scalar column at a time.
    const values = { length: rows };
    for (const name of COLS) {
      const dst = new Float64Array(rows).fill(-1);
      let seen = 0,
        invalid = null;
      await P.parquetRead({
        file,
        metadata,
        columns: [name],
        compressors: R.compressors,
        onChunk({ columnName, columnData, rowStart, rowEnd }) {
          // The decoder invokes callbacks asynchronously. Report any
          // validation failure after its read promise settles.
          if (invalid) return;
          try {
            if (columnName !== name || uint(rowStart, rows) + columnData.length !== uint(rowEnd, rows))
              fail("layout");
            for (let j = 0; j < columnData.length; j++) {
              if (dst[rowStart + j] !== -1) fail("layout");
              dst[rowStart + j] = uint(columnData[j]);
              seen++;
            }
          } catch (e) {
            invalid = e;
          }
        },
      });
      if (invalid) throw invalid;
      if (seen !== rows) fail("layout");
      values[name] = dst;
    }
    return values;
  }
  async function scan(entries, load, progress = () => {}) {
    const { meta, parts } = entries;
    const plan = F.plan(parts),
      files = [],
      runs = [];
    let index = null,
      metaBytes = 0,
      bytes = 0,
      totalBytes = 0,
      requests = 0,
      total = 0;
    if (meta !== null) {
      if (!Array.isArray(meta) || !meta.length) fail("folder");
      const input = await R.read(
        meta,
        async (f) => {
          const raw = await load(f, 0, f.size);
          if (!(raw instanceof ArrayBuffer) || raw.byteLength !== f.size) fail("read");
          metaBytes += raw.byteLength;
          if (f.name === "info.json") {
            const h = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
            if (h.data_path !== DATA_PATH) fail("template");
          }
          return raw;
        },
        (a, b) => progress("meta", a, b),
      );
      index = A.audit(input);
      if (index.status !== "aligned") fail("conflict");
    }
    async function read(f, start, len) {
      uint(start, f.size);
      uint(len, F.MAXTAIL);
      if (!len || start + len > f.size || bytes + len > MAX_DATA || ++requests > MAX_REQUESTS)
        fail("size");
      const a = await load(f, start, len);
      if (!(a instanceof ArrayBuffer) || a.byteLength !== len) fail("read");
      bytes += len;
      return a;
    }
    for (const [i, f] of plan.entries()) {
      progress("data", i + 1, plan.length);
      const rows = await columns(f, read, MAX_ROWS - total);
      total += rows.length;
      for (const s of L.segment(f, rows, L.MAX_RUNS - runs.length)) runs.push(s);
      files.push({ c: f.c, f: f.f, rows: rows.length, size: f.size });
      totalBytes += f.size;
      if (!Number.isSafeInteger(totalBytes)) fail("size");
    }
    return { ...L.compare(index, files, runs), metaBytes, bytes, totalBytes, requests };
  }
  return Object.freeze({ columns, layout, scan, MAX_ROWS, MAX_DATA, MAX_FILE_ROWS, MAX_REQUESTS });
})();
if (typeof module !== "undefined" && module.exports) module.exports = LocatorReader;
