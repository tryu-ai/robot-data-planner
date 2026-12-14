// SPDX-License-Identifier: Apache-2.0
"use strict";
const FrameCheck = (() => {
  const node = typeof module !== "undefined" && module.exports;
  const H = node ? require("../../merge/src/header.js") : HeaderCheck;
  const P = node ? require("../../receipt/vendor/columns.js") : ReceiptParquet;
  const R = node ? require("../../receipt/src/reader.js") : EpisodeReader;
  const Z = node ? require("./zero.js") : ZeroRuns;
  const fail = Z.error,
    M = 1048576;
  const LIMIT = 2048,
    MAXPART = 32 * M,
    MAXTOTAL = 256 * M;
  const names = ["episode_index", "frame_index", "index", "action", "observation.state"];
  const integer = (v, maximum = 5e6) => {
    if (typeof v === "bigint") v = Number(v);
    if (!Number.isSafeInteger(v) || v < 0 || v > maximum) fail("size");
    return v;
  };
  function header(b) {
    if (!b.byteLength || b.byteLength > H.MAX) fail("header");
    let obj;
    try {
      obj = H.candidate(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(b));
    } catch {
      fail("header");
    }
    if (
      !obj?.supported ||
      obj.issues.includes("backend") ||
      !obj.episodes ||
      !obj.frames ||
      !Number.isSafeInteger(obj.fps) ||
      obj.fps > 1000
    )
      fail("header");
    const a = obj.raw.action,
      s = obj.raw["observation.state"];
    if (Object.values(obj.raw).some((v) => v.dtype === "image")) fail("images");
    for (const spec of [a, s]) {
      if (
        !spec ||
        spec.shape.length !== 1 ||
        !["float32", "float64"].includes(spec.dtype) ||
        !Array.isArray(spec.names) ||
        spec.names.length !== spec.shape[0] ||
        spec.names.some((z) => typeof z !== "string" || !z.trim()) ||
        new Set(spec.names).size !== spec.names.length
      )
        fail("axes");
    }
    if (a.names.length !== s.names.length || a.names.some((v, i) => v !== s.names[i])) fail("axes");
    return { fps: obj.fps, episodes: obj.episodes, frames: obj.frames, axes: a.names.length };
  }
  function plan(files) {
    let n = 0;
    if (!files.length || files.length > LIMIT) fail("folder");
    const rows = [],
      seen = new Set();
    for (const f of files) {
      const m = /^data\/chunk-([0-9]{3,6})\/file-([0-9]{3,6})\.parquet$/.exec(f.name);
      if (!m || m.slice(1).some((v) => v.length > 3 && v[0] === "0")) fail("folder");
      const c = +m[1],
        i = +m[2];
      if (seen.has(c + "/" + i)) fail("folder");
      seen.add(c + "/" + i);
      n += integer(f.size, MAXPART);
      if (f.size < 12 || n > MAXTOTAL) fail("size");
      rows.push({ ...f, c, i });
    }
    return rows.sort((a, b) => a.c - b.c || a.i - b.i);
  }
  function metadata(file, d) {
    if (!(file instanceof ArrayBuffer) || file.byteLength < 12 || file.byteLength > MAXPART)
      fail("size");
    const view = new DataView(file);
    const len = view.getUint32(file.byteLength - 8, true);
    if (
      view.getUint32(0) !== 0x50415231 ||
      view.getUint32(file.byteLength - 4) !== 0x50415231 ||
      !len ||
      len > 8 * M ||
      len > file.byteLength - 12
    )
      fail("format");
    const md = P.parquetMetadata(file, { geoparquet: false });
    const count = integer(md.num_rows, 300000);
    if (
      !count ||
      count * d > 2000000 ||
      !md.row_groups.length ||
      md.row_groups.length > 2048 ||
      md.schema.length > 4096
    )
      fail("size");
    let sum = 0,
      budget = 0;
    for (const g of md.row_groups) {
      const t = integer(g.num_rows, count);
      if (!t || g.columns.length > 1024) fail("columns");
      sum += t;
      const found = new Set();
      for (const col of g.columns) {
        if (col.file_path) fail("external");
        const ref = col.meta_data;
        if (!ref || !Array.isArray(ref.path_in_schema)) fail("columns");
        const [key, ...trail] = ref.path_in_schema;
        if (!names.includes(key)) continue;
        if (found.has(key)) fail("columns");
        if (names.indexOf(key) < 3) {
          if (trail.length || !["INT32", "INT64"].includes(ref.type) || integer(ref.num_values) !== t)
            fail("columns");
        } else {
          const [layer, element] = trail;
          if (
            !["FLOAT", "DOUBLE"].includes(ref.type) ||
            trail.length !== 2 ||
            layer !== "list" ||
            !["element", "item"].includes(element) ||
            integer(ref.num_values) !== t * d
          )
            fail("columns");
        }
        if (!["SNAPPY", "UNCOMPRESSED", "ZSTD"].includes(ref.codec)) fail("codec");
        const begin = integer(ref.dictionary_page_offset ?? ref.data_page_offset, MAXPART);
        const length = integer(ref.total_compressed_size, MAXPART);
        if (begin < 4 || !length || begin + length > file.byteLength - 8 - len) fail("format");
        budget += integer(ref.total_uncompressed_size, 36 * M);
        if (budget > 80 * M) fail("size");
        found.add(key);
      }
      if (found.size !== names.length) fail("columns");
    }
    if (sum !== count) fail("columns");
    return md;
  }
  async function part(file, state, d, expected) {
    const md = metadata(file, d);
    const n = Number(md.num_rows);
    if (n > expected) fail("excess");
    const rows = await P.parquetReadObjects({
      file,
      metadata: md,
      columns: names,
      compressors: R.compressors,
    });
    if (rows.length !== n) fail("short");
    for (const r of rows) {
      state.add(
        integer(r.episode_index),
        integer(r.frame_index),
        integer(r.index),
        r.action,
        r["observation.state"],
      );
    }
    return n;
  }
  async function check(info, list, read, onProgress = () => {}) {
    if (!info || info.name !== "meta/info.json" || integer(info.size, H.MAX) < 2) fail("header");
    const tasks = plan(list);
    const head = await read(info);
    if (head.byteLength !== info.size) fail("header");
    const limits = header(head);
    const scan = Z.scan(limits);
    let count = 0;
    for (const [i, x] of tasks.entries()) {
      onProgress(i + 1, tasks.length);
      const file = await read(x);
      if (file.byteLength !== x.size) fail("size");
      count += await part(file, scan, limits.axes, limits.frames - count);
    }
    return scan.finish();
  }
  return Object.freeze({ header, plan, check, metadata, MAXPART, MAXTOTAL, LIMIT });
})();
if (typeof module !== "undefined" && module.exports) module.exports = FrameCheck;
