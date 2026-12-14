// SPDX-License-Identifier: Apache-2.0
"use strict";
// A strict, local subset of LeRobot v3.0. Read only integral index columns.
const EpisodeReader = (() => {
  const node = typeof module !== "undefined" && module.exports;
  const H = node ? require("../../merge/src/header.js") : HeaderCheck;
  const P = node ? require("../vendor/columns.js") : ReceiptParquet;
  const MAXROWS = 120000,
    MAXFILES = 2048,
    MB = 1048576,
    MAXFILE = 32 * MB,
    MAXSIZE = 256 * MB;
  const required = [
    "episode_index",
    "length",
    "dataset_from_index",
    "dataset_to_index",
    "data/chunk_index",
    "data/file_index",
  ];
  const side = ["meta/episodes/chunk_index", "meta/episodes/file_index"];
  const pattern = /^episodes\/chunk-([0-9]{3,6})\/file-([0-9]{3,6})\.parquet$/;
  function refuse(reason) {
    const e = new Error(reason);
    e.reason = reason;
    throw e;
  }
  function uint(x, limit = 1e12) {
    if (typeof x === "bigint") x = Number(x);
    if (!Number.isSafeInteger(x) || x < 0 || x > limit) refuse("value");
    return x;
  }
  function header(bytes) {
    if (!bytes.byteLength || bytes.byteLength > H.MAX) refuse("header");
    try {
      const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
      const h = H.candidate(text);
      if (!h.supported) refuse("version");
      if (!h.episodes || !h.frames) refuse("totals");
      return { episodes: uint(h.episodes, MAXROWS), frames: uint(h.frames) };
    } catch (e) {
      if (e.reason) throw e;
      refuse("header");
    }
  }
  function plan(entries) {
    let info = null,
      total = 0;
    const shards = [],
      seen = new Set();
    for (const r of entries) {
      if (r.name === "info.json") {
        if (info || r.size > H.MAX || !r.size) refuse("header");
        info = r;
      } else if (r.name.startsWith("episodes/") && r.name.toLowerCase().endsWith(".parquet")) {
        const m = pattern.exec(r.name);
        if (!m || m.slice(1).some((v) => v.length > 3 && v[0] === "0")) refuse("path");
        const c = Number(m[1]),
          f = Number(m[2]),
          token = c + "/" + f;
        if (seen.has(token)) refuse("path");
        if (r.size < 12 || r.size > MAXFILE) refuse("size");
        seen.add(token);
        shards.push({ ...r, c, f });
        total += r.size;
        if (total > MAXSIZE || shards.length > MAXFILES) refuse("size");
      }
    }
    if (!info || !shards.length) refuse("folder");
    shards.sort((a, b) => a.c - b.c || a.f - b.f);
    return { info, shards };
  }
  function pageSize(n) {
    if (!Number.isSafeInteger(n) || n < 0 || n > 4 * MB) refuse("size");
  }
  const codecs = {
    SNAPPY(data, n) {
      pageSize(n);
      const out = new Uint8Array(n);
      P.snappyUncompress(data, out);
      return out;
    },
    ZSTD(data, n) {
      pageSize(n);
      // Only single frames with a declared content size, no dictionary.
      if (data.length < 6 || data[0] !== 40 || data[1] !== 181 || data[2] !== 47 || data[3] !== 253)
        refuse("codec");
      const flags = data[4],
        one = (flags >> 5) & 1,
        s = flags >> 6;
      if (flags & 11 || (!s && !one) || s === 3) refuse("codec");
      const len = s ? 2 ** s : 1,
        start = 6 - one;
      if (!one && data[5] >> 3 > 12) refuse("size");
      let declared = s === 1 ? 256 : 0;
      for (let i = 0; i < len; i++) declared += data[start + i] * 256 ** i;
      if (declared !== n) refuse("codec");
      let pos = start + len;
      for (let count = 0; count <= 8192; count++) {
        if (pos + 3 > data.length) refuse("codec");
        const block = data[pos] + 256 * data[pos + 1] + 65536 * data[pos + 2];
        const type = (block >> 1) & 3;
        if (type === 3) refuse("codec");
        pos += 3 + (type === 1 ? 1 : block >> 3);
        if (block & 1) {
          if (pos + (flags & 4 ? 4 : 0) !== data.length) refuse("codec");
          const out = P.decompress(data);
          if (out.byteLength !== n) refuse("codec");
          return out;
        }
      }
      refuse("codec");
    },
  };
  async function decode(file, available = MAXROWS) {
    if (!(file instanceof ArrayBuffer) || file.byteLength > MAXFILE || file.byteLength < 12)
      refuse("size");
    const v = new DataView(file);
    if (v.getUint32(0) !== 0x50415231 || v.getUint32(file.byteLength - 4) !== 0x50415231)
      refuse("format");
    const length = v.getUint32(file.byteLength - 8, true);
    if (!length || length > 8 * MB || length > file.byteLength - 12) refuse("format");
    const metadata = P.parquetMetadata(file, { geoparquet: false });
    const rows = uint(metadata.num_rows, available);
    if (
      !rows ||
      !metadata.row_groups.length ||
      metadata.row_groups.length > 2048 ||
      metadata.schema.length > 8192
    )
      refuse("layout");
    let columns = null,
      seen = 0,
      budget = 0;
    for (const group of metadata.row_groups) {
      const count = uint(group.num_rows, rows);
      if (!count || group.columns.length > 1600) refuse("layout");
      seen += count;
      const fields = new Set();
      for (const col of group.columns) {
        if (col.file_path) refuse("external");
        const m = col.meta_data;
        if (!m || !Array.isArray(m.path_in_schema)) refuse("layout");
        const k = m.path_in_schema[0];
        if (!required.includes(k) && !side.includes(k)) continue;
        if (fields.has(k) || m.path_in_schema.length !== 1 || !["INT32", "INT64"].includes(m.type))
          refuse("layout");
        if (!["UNCOMPRESSED", "SNAPPY", "ZSTD"].includes(m.codec)) refuse("codec");
        if (uint(m.num_values) !== count) refuse("layout");
        const start = uint(m.dictionary_page_offset ?? m.data_page_offset);
        const span = uint(m.total_compressed_size);
        if (start < 4 || !span || start + span > file.byteLength - length - 8) refuse("layout");
        budget += uint(m.total_uncompressed_size, 8 * MB);
        if (budget > 32 * MB) refuse("size");
        fields.add(k);
      }
      if (!required.every((k) => fields.has(k))) refuse("columns");
      if (side.some((k) => fields.has(k)) && !side.every((k) => fields.has(k))) refuse("columns");
      if (columns && columns.length !== fields.size) refuse("layout");
      columns = side.every((k) => fields.has(k)) ? [...required, ...side] : [...required];
    }
    if (seen !== rows || !columns) refuse("layout");
    const objects = await P.parquetReadObjects({ file, metadata, columns, compressors: codecs });
    if (objects.length !== rows) refuse("layout");
    return objects.map((o) => {
      const nums = columns.map((k) => uint(o[k]));
      if (nums[1] < 1 || nums[3] <= nums[2]) refuse("value");
      return nums;
    });
  }
  async function read(entries, load, onProgress = () => {}) {
    const { info, shards } = plan(entries);
    const declared = header(await load(info));
    let rowCount = 0;
    const groups = [];
    for (const [index, s] of shards.entries()) {
      onProgress(index + 1, shards.length);
      const file = await load(s);
      if (file.byteLength !== s.size) refuse("size");
      const rows = await decode(file, MAXROWS - rowCount);
      rowCount += rows.length;
      groups.push({ part: [s.c, s.f], rows });
    }
    return { declared, groups };
  }
  return Object.freeze({
    uint,
    header,
    decode,
    read,
    plan,
    required,
    side,
    MAXROWS,
    MAXFILES,
    MAXFILE,
    MAXSIZE,
    compressors: Object.freeze(codecs),
  });
})();
if (typeof module !== "undefined" && module.exports) module.exports = EpisodeReader;
