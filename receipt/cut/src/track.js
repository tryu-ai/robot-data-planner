// SPDX-License-Identifier: Apache-2.0
"use strict";
// Restricted non-fragmented MP4 reader for stream-copy verification.
// No network, decoder, player, path strings, magic offsets into media, or third-party code.
// A sample is a *coded* unit. Comparing sample bytes alone is not a pixel or timestamp test.
const CutTrack = (() => {
  const M = 1024 ** 2,
    MAX = 400000,
    MAX_MOVIE = 24 * M,
    MAX_SIZE = 64 * 1024 * M,
    MAX_COMPARE = 512 * M;
  function check(x, reason = "invalid") {
    if (x) return;
    const err = new Error(reason);
    err.reason = reason;
    throw err;
  }
  function same(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }
  function safe(n) {
    check(Number.isSafeInteger(n));
    return n;
  }
  // Every field read must stay inside its own box, even for an unknown sibling box.
  class View {
    constructor(bytes, at = 0, end = bytes.length) {
      check(
        Number.isSafeInteger(at) &&
          Number.isSafeInteger(end) &&
          0 <= at &&
          at <= end &&
          end <= bytes.length,
      );
      this.raw = bytes.subarray(at, end);
      this.b = new DataView(bytes.buffer, bytes.byteOffset + at, end - at);
      this.n = end - at;
    }
    bound(i, n) {
      check(Number.isSafeInteger(i) && i >= 0 && i + n <= this.n);
    }
    u8(i) {
      this.bound(i, 1);
      return this.b.getUint8(i);
    }
    u16(i) {
      this.bound(i, 2);
      return this.b.getUint16(i);
    }
    u(i) {
      this.bound(i, 4);
      return this.b.getUint32(i);
    }
    signed(i) {
      this.bound(i, 4);
      return this.b.getInt32(i);
    }
    big(i, signed = false) {
      return safe((signed ? this.signed(i) : this.u(i)) * 4294967296 + this.u(i + 4));
    }
    ascii(i) {
      this.bound(i, 4);
      return String.fromCharCode(...this.raw.subarray(i, i + 4));
    }
    box(i, end) {
      const key = this.ascii(i + 4),
        v = this.u(i);
      const n = v === 0 ? end - i : v === 1 ? this.big(i + 8) : v,
        head = v === 1 ? 16 : 8;
      check(n >= head && safe(i + n) <= end);
      return { key, head, n };
    }
    children(at = 0) {
      let a = new Map(),
        count = 0;
      check(at <= this.n);
      while (at < this.n) {
        check(++count <= 4096, "limit");
        const { key, head, n } = this.box(at, this.n);
        if (!a.has(key)) a.set(key, []);
        a.get(key).push(new View(this.raw, at + head, at + n));
        at += n;
      }
      return a;
    }
    scale() {
      const v = this.u8(0);
      check(v <= 1);
      const n = this.u(v === 1 ? 20 : 12);
      check(n > 0 && n <= 1e9, "time");
      return n;
    }
    entries(span, offset = 8) {
      const count = this.u(offset - 4);
      check(count <= MAX, "limit");
      check(this.n === offset + count * span);
      return count;
    }
  }
  function one(map, key, optional = false) {
    const items = map.get(key) || [];
    if (optional && !items.length) return null;
    check(items.length === 1, "structure");
    return items[0];
  }
  async function read(file, start, end) {
    check(
      Number.isSafeInteger(start) &&
        Number.isSafeInteger(end) &&
        start >= 0 &&
        start < end &&
        end <= file.size,
    );
    const bytes = new Uint8Array(await file.slice(start, end).arrayBuffer());
    check(bytes.length === end - start, "read");
    return bytes;
  }
  async function movie(file) {
    const size = file.size;
    check(Number.isSafeInteger(size) && size > 24 && size <= MAX_SIZE, "limit");
    const payloads = [];
    let moov = null,
      at = 0,
      count = 0,
      format = false;
    while (at < size) {
      check(++count <= 1024, "limit");
      const h = new View(await read(file, at, Math.min(size, at + 16)));
      const { key, head, n } = h.box(0, size - at);
      check(key !== "moof", "fragment");
      if (key === "ftyp") format = true;
      if (key === "moov") {
        check(!moov, "structure");
        check(n <= MAX_MOVIE, "limit");
        moov = new View(await read(file, at + head, at + n));
      }
      if (key === "mdat" && n > head) payloads.push([at + head, at + n]);
      at += n;
    }
    check(moov && format && payloads.length > 0, "format");
    return { boxes: moov.children(), payloads };
  }
  function track(boxes) {
    check(!boxes.has("mvex"), "fragment");
    const scale = one(boxes, "mvhd").scale();
    const tracks = boxes.get("trak") || [];
    check(tracks.length <= 64, "limit");
    const hits = [];
    for (const track of tracks) {
      const t = track.children(),
        media = one(t, "mdia").children();
      if (one(media, "hdlr").ascii(8) !== "vide") continue;
      const timebase = one(media, "mdhd").scale(),
        minf = one(media, "minf").children();
      const dref = one(one(minf, "dinf").children(), "dref");
      check(dref.u(4) === 1, "references");
      const ref = one(dref.children(8), "url ");
      check(ref.n === 4 && ref.u(0) === 1, "references");
      const edit = one(t, "edts", true);
      const table = one(minf, "stbl").children();
      hits.push({ scale, timebase, edit: edit ? one(edit.children(), "elst") : null, table });
    }
    check(hits.length === 1, "tracks");
    return hits[0];
  }
  function description(table) {
    const box = one(table, "stsd");
    check(box.u(4) === 1, "codec");
    const desc = box.children(8),
      code = desc.keys().next().value;
    const configTag = new Map([
      ["avc1", "avcC"],
      ["avc3", "avcC"],
      ["hvc1", "hvcC"],
      ["hev1", "hvcC"],
      ["av01", "av1C"],
    ]).get(code);
    check(desc.size === 1 && configTag, "codec");
    const sample = one(desc, code);
    check(sample.u16(6) === 1, "references");
    const width = sample.u16(24),
      height = sample.u16(26);
    check(width >= 1 && height >= 1, "codec");
    const config = one(sample.children(78), configTag).raw;
    check(config.length > 0 && config.length <= M, "codec");
    return { code, width, height, config };
  }
  function layout(table, payloads) {
    const size = one(table, "stsz");
    const fixed = size.u(4),
      n = size.u(8);
    check(n >= 1 && n <= MAX, "limit");
    check(size.n === 12 + (fixed ? 0 : n * 4));
    const sizes = new Uint32Array(n),
      positions = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      sizes[i] = fixed || size.u(12 + i * 4);
      check(sizes[i] && sizes[i] <= 32 * M, "limit");
    }
    const chunks = one(table, "stsc");
    const entries = chunks.entries(12);
    check(entries && chunks.u(8) === 1);
    const large = table.has("co64");
    check(large !== table.has("stco"), "structure");
    const addresses = one(table, large ? "co64" : "stco"),
      count = addresses.entries(large ? 8 : 4);
    check(count > 0 && count <= n && entries <= count);
    let sample = 0,
      prev = 0,
      payload = 0;
    for (let k = 0; k < entries; k++) {
      const first = chunks.u(k * 12 + 8),
        next = k + 1 < entries ? chunks.u((k + 1) * 12 + 8) : count + 1;
      const length = chunks.u(k * 12 + 12);
      check(
        next > first && next <= count + 1 && length > 0 && length <= n && chunks.u(k * 12 + 16) === 1,
      );
      for (let j = first - 1; j < next - 1; j++) {
        let pos = large ? addresses.big(j * 8 + 8) : addresses.u(j * 4 + 8);
        check(pos >= prev, "layout");
        while (payload < payloads.length && pos >= payloads[payload][1]) payload++;
        check(payload < payloads.length && pos >= payloads[payload][0], "layout");
        check(sample + length <= n);
        for (let i = 0; i < length; i++) {
          positions[sample] = pos;
          pos = safe(pos + sizes[sample++]);
        }
        check(pos <= payloads[payload][1], "layout");
        prev = pos;
      }
    }
    check(sample === n);
    const sync = one(table, "stss", true);
    let key = null;
    if (sync) {
      const count = sync.entries(4);
      key = new Uint8Array(n);
      let before = 0;
      for (let k = 0; k < count; k++) {
        const v = sync.u(8 + k * 4);
        check(v > before && v <= n);
        key[v - 1] = 1;
        before = v;
      }
    }
    return { n, sizes, positions, key };
  }

  function edits(edit, scale, timebase, clock, order, delta) {
    if (!edit) return { lead: 0, origin: 0 };
    const v = edit.u8(0);
    check(v <= 1, "edit");
    const row = v ? 20 : 12,
      count = edit.entries(row);
    check(count === 1 || count === 2, "edit");
    let lead = 0,
      origin = 0,
      length = 0;
    for (let j = 0; j < count; j++) {
      const start = 8 + j * row;
      check(edit.u(start + row - 4) === 65536, "edit");
      const span = v ? edit.big(start) : edit.u(start);
      const offset = v ? edit.big(start + 8, true) : edit.signed(start + 4);
      check(span > 0, "edit");
      if (j === 0 && count === 2) {
        check(offset === -1, "edit");
        lead = span;
      } else {
        check(offset >= 0, "edit");
        origin = offset;
        length = span;
      }
    }
    const first = clock[order[0]],
      last = clock[order[order.length - 1]];
    // Reject a partial leading/trailing edit, gap or looping timeline.
    check(first === origin, "edit");
    const shown = length / scale,
      block = (last - origin + delta) / timebase;
    check(shown > (last - origin) / timebase && Math.abs(shown - block) <= 1.0000001 / scale, "edit");
    return { lead, origin };
  }
  function schedule({ table, edit, scale, timebase }, n) {
    const times = one(table, "stts"),
      entries = times.entries(8);
    check(entries > 0, "time");
    const step = times.u(12);
    check(step > 0, "time");
    let total = 0;
    for (let j = 0; j < entries; j++) {
      const m = times.u(8 + 8 * j);
      check(m > 0 && times.u(12 + j * 8) === step, "variable");
      total += m;
    }
    check(total === n, "time");
    const clock = new Float64Array(n);
    for (let j = 0; j < n; j++) clock[j] = safe(j * step);
    const map = one(table, "ctts", true);
    if (map) {
      const v = map.u8(0);
      check(v <= 1, "time");
      let index = 0;
      const rows = map.entries(8);
      for (let k = 0; k < rows; k++) {
        let m = map.u(8 + k * 8),
          offset = v === 0 ? map.u(12 + k * 8) : map.signed(12 + k * 8);
        check(m > 0 && m <= n - index, "time");
        while (m--) {
          clock[index] = safe(clock[index] + offset);
          index++;
        }
      }
      check(index === n, "time");
    }
    const order = Uint32Array.from(clock, (_, i) => i),
      rank = new Uint32Array(n);
    if (map) order.sort((i, j) => clock[i] - clock[j]);
    let uniform = true;
    for (let j = 0; j < n; j++) {
      rank[order[j]] = j;
      if (j === 0) continue;
      const delta = clock[order[j]] - clock[order[j - 1]];
      check(delta > 0, "time");
      if (delta !== step) uniform = false;
    }
    const { lead, origin } = edits(edit, scale, timebase, clock, order, step);
    const t0 = lead / scale + (clock[order[0]] - origin) / timebase;
    return { order, rank, timebase, step, t0, uniform };
  }
  async function parse(file) {
    const { boxes, payloads } = await movie(file);
    const info = track(boxes),
      codec = description(info.table),
      layoutData = layout(info.table, payloads);
    return { file, ...codec, ...layoutData, ...schedule(info, layoutData.n) };
  }
  function overview(t) {
    return {
      codec: t.code,
      width: t.width,
      height: t.height,
      frames: t.n,
      t0: t.t0,
      step: t.step,
      timebase: t.timebase,
      uniform: t.uniform,
    };
  }
  // Packet sizes are a cheap, linear-time candidate filter. They are never a match on their own.
  function candidates(x, y) {
    const pi = new Uint32Array(y.length),
      matches = [];
    for (let i = 1, j = 0; i < y.length; i++) {
      while (j > 0 && y[j] !== y[i]) j = pi[j - 1];
      if (y[j] === y[i]) j++;
      pi[i] = j;
    }
    for (let i = 0, j = 0; i < x.length; i++) {
      while (j > 0 && x[i] !== y[j]) j = pi[j - 1];
      if (x[i] === y[j]) j++;
      if (j === y.length) {
        matches.push(i + 1 - y.length);
        if (matches.length > 32) return null;
        j = pi[j - 1];
      }
    }
    return matches;
  }
  // Cache a small contiguous window per file. Audio and other track bytes in gaps are ignored.
  function cache(t, budget) {
    let start = 0,
      end = 0,
      data = null;
    return async (idx) => {
      const where = t.positions[idx],
        after = where + t.sizes[idx];
      if (where < start || after > end) {
        start = where;
        end = Math.min(t.file.size, Math.max(start + 2 * M, after));
        budget.left -= end - start;
        check(budget.left >= 0, "readLimit");
        data = await read(t.file, start, end);
      }
      return data.subarray(where - start, after - start);
    };
  }
  async function locate(a, b, progress = () => {}, cooperative = false) {
    let summary = { source: overview(a), clip: overview(b) };
    if (a.code !== b.code || a.width !== b.width || a.height !== b.height || !same(a.config, b.config))
      return { ...summary, kind: "config" };
    const starts = candidates(a.sizes, b.sizes);
    if (!starts) return { ...summary, kind: "many" };
    if (!starts.length) return { ...summary, kind: "none" };
    const total = b.sizes.reduce((s, t) => s + t, 0);
    check(total <= MAX_COMPARE, "readLimit");
    const paths = [],
      budget = { left: MAX_COMPARE * 3 };
    const readA = cache(a, budget),
      readB = cache(b, budget);
    let compared = 0,
      units = 0;
    for (const start of starts) {
      let hit = true;
      for (let i = 0; i < b.n; i++) {
        compared += b.sizes[i];
        check(compared <= 2 * MAX_COMPARE, "readLimit");
        const [u, v] = await Promise.all([readA(start + i), readB(i)]);
        if (!same(u, v)) {
          hit = false;
          break;
        }
        if (++units % 1024 === 0 || i === b.n - 1) {
          if (cooperative) await new Promise((resolve) => setTimeout(resolve, 0));
          progress(i + 1, b.n);
        }
      }
      if (hit) paths.push(start);
    }
    if (paths.length === 0) return { ...summary, kind: "none" };
    if (paths.length > 1) return { ...summary, kind: "ambiguous", count: paths.length };
    const packet = paths[0],
      position = Uint32Array.from(b.order, (q) => a.rank[packet + q]);
    return {
      ...summary,
      kind: "unique",
      position,
      bytes: total,
      sync: a.key ? Boolean(a.key[packet]) : null,
    };
  }
  function assess(result, want, n) {
    if (result.kind !== "unique") return { kind: result.kind };
    const { source: a, clip: b, position } = result;
    check(want == null || (Number.isSafeInteger(want) && want >= 0 && want < a.frames), "request");
    check(
      n == null ||
        (Number.isSafeInteger(n) && n >= 1 && n <= a.frames && (want == null || want + n <= a.frames)),
      "request",
    );
    const durationMatch = BigInt(a.step) * BigInt(b.timebase) === BigInt(b.step) * BigInt(a.timebase);
    const time = a.uniform && b.uniform && a.t0 === 0 && b.t0 === 0 && durationMatch;
    const first = position[0],
      last = position[position.length - 1];
    const delta = want == null ? null : first - want;
    const extra = n == null ? null : b.frames - n;
    let consecutive = true,
      ix = null;
    for (let j = 0; j < position.length; j++) {
      if (first + j !== position[j]) consecutive = false;
      if (want != null && ix === null && (position[j] !== want + j || (n != null && j >= n))) ix = j;
    }
    if (want != null && ix === null && n != null && b.frames < n) ix = b.frames;
    const prefix = want == null || n == null ? null : ix === null || ix >= n;
    const complete = prefix === true && extra === 0;
    // A cut may include pre-roll AND trailing samples when coded frames are reordered.
    let head = null,
      tail = null;
    if (want != null && n != null && n <= b.frames) {
      const at = position.indexOf(want);
      if (at >= 0 && at + n <= b.frames) {
        let same = true;
        for (let j = 0; j < n; j++)
          if (position[at + j] !== want + j) {
            same = false;
            break;
          }
        if (same) {
          head = at;
          tail = b.frames - at - n;
        }
      }
    }
    const kind =
      delta != null && delta < 0
        ? "early"
        : delta > 0
          ? "late"
          : want == null
            ? "found"
            : n == null
              ? consecutive
                ? "starts"
                : "sequence"
              : complete
                ? time
                  ? "identical"
                  : "clock"
                : prefix
                  ? "tail"
                  : extra < 0 && consecutive
                    ? "short"
                    : "sequence";
    return {
      kind,
      first,
      last,
      consecutive,
      ix,
      delta,
      extra,
      prefix,
      complete,
      time,
      durationMatch,
      head,
      tail,
    };
  }
  return Object.freeze({ parse, locate, assess, same, candidates });
})();
if (typeof module !== "undefined" && module.exports) module.exports = CutTrack;
