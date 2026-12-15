// SPDX-License-Identifier: Apache-2.0
"use strict";
// One trusted, local LeRobot-style table. Request the footer, episode_index,
// frame_index and one declared flag. Never request an intervening data column.
const ClipTable = (() => {
  const node = typeof module !== "undefined" && module.exports;
  const C = node ? require("./core.js") : ClipYield;
  const P = node ? require("../../receipt/vendor/columns.js") : ReceiptParquet;
  const R = node ? require("../../receipt/src/reader.js") : EpisodeReader;
  const { fail } = C;
  const MB = 1048576;
  const hands = "observation.hands.valid",
    joints = "observation.hands.kp3d_status";
  const types = new Set(["INT32", "INT64", "FLOAT", "DOUBLE", "BOOLEAN"]);
  const two = ["INT32", "INT64"];
  function value(v, max) {
    if (typeof v !== "number" && typeof v !== "bigint") fail("layout");
    const n = Number(v);
    if (!Number.isSafeInteger(n) || n < 0 || n > max) fail("layout");
    return n;
  }
  function flag(x) {
    if (x === false || x === 0 || x === 0n) return 0;
    if (x === true || x === 1 || x === 1n) return 1;
    fail("flag");
  }
  function fromJoints(x) {
    if (!Array.isArray(x) || x.length !== 42) fail("shape");
    let mask = 3;
    for (let j = 0; j < 42; j++) {
      const v = x[j];
      if (![0, 1, 2, 0n, 1n, 2n].includes(v)) fail("flag");
      if (Number(v) !== 1) mask &= j < 21 ? 2 : 1;
    }
    return mask;
  }
  function decode(x, h) {
    if (h) {
      if (!Array.isArray(x) || x.length !== 2) fail("shape");
      return flag(x[0]) + 2 * flag(x[1]);
    }
    if (Array.isArray(x)) {
      if (x.length !== 1) fail("shape");
      x = x[0];
    }
    return flag(x);
  }
  function columns(field, rule, direct = false) {
    if (
      typeof field !== "string" ||
      !/^[A-Za-z_][A-Za-z0-9_.]{0,126}$/.test(field) ||
      field.split(".").some((p) => !p || ["__proto__", "prototype", "constructor"].includes(p)) ||
      ["frame_index", "episode_index", "index", "timestamp", "task_index"].includes(field)
    )
      fail("field");
    if (!(field === hands ? ["any", "left", "right", "both"] : ["one", "zero"]).includes(rule))
      fail("mode");
    if ((direct && field !== hands) || field === joints) fail("field");
    return ["episode_index", "frame_index", field, ...(direct ? [joints] : [])];
  }
  function checkMeta(metadata, keys, end) {
    const count = value(metadata.num_rows, C.limits.rows);
    if (keys.length === 4 && count > 50000) fail("size");
    if (!count || !metadata.row_groups?.length) fail("empty");
    if (metadata.row_groups.length > 1024 || metadata.schema.length > 4096) fail("size");
    let rows = 0,
      compressed = 0,
      decoded = 0;
    const spans = [];
    for (const group of metadata.row_groups) {
      const n = value(group.num_rows, count);
      if (!n || group.columns.length > 1024) fail("layout");
      rows += n;
      const seen = new Set();
      for (const col of group.columns) {
        if (col.file_path) fail("external");
        const m = col.meta_data;
        if (!m || !m.path_in_schema?.length) fail("layout");
        const from = value(m.dictionary_page_offset ?? m.data_page_offset, end);
        const length = value(m.total_compressed_size, end);
        const until = from + length;
        const data = value(m.data_page_offset, end);
        if (from < 4 || until > end || data < from || data >= until) fail("layout");
        const key = m.path_in_schema[0];
        const k = keys.indexOf(key);
        spans.push({ from, until, take: k >= 0 });
        if (spans.length > 32000) fail("size");
        if (k < 0) continue;
        if (seen.has(key)) fail("columns");
        seen.add(key);
        const flat = m.path_in_schema.length === 1;
        const list =
          m.path_in_schema.length === 3 &&
          m.path_in_schema[1] === "list" &&
          ["element", "item"].includes(m.path_in_schema[2]);
        if (k < 2 && (!flat || !two.includes(m.type))) fail("columns");
        if (k === 2 && (!(flat || list) || !types.has(m.type))) fail("columns");
        if (key === hands && !list) fail("shape");
        if (k === 3 && (!list || !types.has(m.type))) fail("shape");
        const width = key === hands ? 2 : key === joints ? 42 : 1;
        if (value(m.num_values, 42 * n) !== width * n) fail("shape");
        if (!["UNCOMPRESSED", "SNAPPY", "ZSTD"].includes(m.codec)) fail("codec");
        compressed += length;
        decoded += value(m.total_uncompressed_size, 12 * MB);
        if (compressed > 24 * MB || decoded > 36 * MB) fail("size");
      }
      if (seen.size !== keys.length) fail("columns");
    }
    if (rows !== count) fail("layout");
    spans.sort((a, b) => a.from - b.from);
    let pos = 4;
    const takes = [];
    for (const s of spans) {
      if (s.from < pos) fail("layout");
      pos = s.until;
      if (!s.take) continue;
      const p = takes.at(-1);
      if (p && p.until === s.from && s.until - p.from < 8 * MB) p.until = s.until;
      else takes.push({ from: s.from, until: s.until });
    }
    return { count, takes };
  }
  // Any gap coalesced by the decoder is empty in memory. Never load it from disk.
  function sparse(size, takes) {
    let sum = 0;
    return {
      byteLength: size,
      slice(a, b) {
        value(a, size);
        value(b, size);
        if (b <= a || b - a > 32 * MB || (sum += b - a) > 64 * MB) fail("layout");
        const result = new Uint8Array(b - a);
        let first = false,
          last = false;
        for (const s of takes) {
          if (s.from >= b) break;
          const i = Math.max(a, s.from),
            j = Math.min(b, s.until);
          if (i >= j) continue;
          first ||= i === a;
          last ||= j === b;
          result.set(new Uint8Array(s.bytes, i - s.from, j - i), i - a);
        }
        if (!first || !last) fail("layout");
        return result.buffer;
      },
    };
  }
  async function read(file, field = hands, rule = "any", direct = false) {
    const keys = columns(field, rule, direct);
    const size = value(file.size, 4 * 1024 * MB);
    if (size < 12) fail("format");
    let bytes = 0;
    async function get(a, b) {
      if (!(a >= 0 && b > a && b <= size)) fail("layout");
      const buf = await file.slice(a, b).arrayBuffer();
      if (buf.byteLength !== b - a) fail("read");
      bytes += b - a;
      return buf;
    }
    const start = new DataView(await get(0, 4)),
      footer = new DataView(await get(size - 8, size));
    if (start.getUint32(0) !== 0x50415231 || footer.getUint32(4) !== 0x50415231) fail("format");
    const len = footer.getUint32(0, true),
      end = size - 8 - len;
    if (!len || len > 4 * MB || end < 4) fail("format");
    const tail = new Uint8Array(len + 12);
    tail.set(new Uint8Array(start.buffer));
    tail.set(new Uint8Array(await get(end, size - 8)), 4);
    tail.set(new Uint8Array(footer.buffer), 4 + len);
    const metadata = P.parquetMetadata(tail.buffer, { geoparquet: false });
    const { count, takes } = checkMeta(metadata, keys, end);
    for (const t of takes) t.bytes = await get(t.from, t.until);
    const local = sparse(size, takes);
    const buffers = [];
    for (const [i, key] of keys.entries()) {
      let seen = 0,
        error = null;
      const dst = new Float64Array(count).fill(-1);
      await P.parquetRead({
        file: local,
        metadata,
        columns: [key],
        compressors: R.compressors,
        onChunk({ columnName, columnData, rowStart, rowEnd }) {
          if (error) return;
          try {
            if (
              columnName !== key ||
              !Number.isInteger(rowStart) ||
              !Number.isInteger(rowEnd) ||
              rowEnd > count ||
              rowStart < 0 ||
              rowEnd <= rowStart ||
              rowEnd - rowStart !== columnData.length
            )
              fail("layout");
            for (let j = 0; j < columnData.length; j++) {
              if (dst[rowStart + j] !== -1) fail("layout");
              dst[rowStart + j] =
                i === 3
                  ? fromJoints(columnData[j])
                  : i === 2
                    ? decode(columnData[j], field === hands)
                    : value(columnData[j], C.limits.id);
              seen++;
            }
          } catch (e) {
            error = e;
          }
        },
      });
      if (error) throw error;
      if (seen !== count) fail("layout");
      buffers.push(dst);
    }
    const [ep, index, valid] = buffers;
    const byId = new Map();
    for (let i = 0; i < count; i++) {
      const id = ep[i];
      if (!byId.has(id)) {
        if (byId.size >= C.limits.steps) fail("many");
        byId.set(id, { id, n: 0, miss: [] });
      }
      const x = byId.get(id);
      if (x.n !== index[i]) fail("sequence");
      C.mark(
        x,
        field === hands
          ? C.pass(valid[i] & (direct ? buffers[3][i] : 3), rule)
          : valid[i] === Number(rule === "one"),
      );
    }
    return {
      rows: C.validate(Array.from(byId.values()).sort((a, b) => a.id - b.id)),
      records: count,
      bytes,
    };
  }
  return Object.freeze({ read, columns, hands });
})();
if (typeof module !== "undefined" && module.exports) module.exports = ClipTable;
