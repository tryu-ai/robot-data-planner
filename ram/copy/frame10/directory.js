// Read the directory of a *trusted, ordinary* torch.save ZIP.
// Nothing is extracted. No Python objects, model code or tensor values are read.
// Apparent byte counts can still be wrong in an incomplete or altered file.
const PTDirectory = (() => {
  "use strict";
  const fixed = new Set([
    "data.pkl",
    "version",
    "byteorder",
    ".format_version",
    ".storage_alignment",
    ".data/serialization_id",
  ]);
  const ceiling = 256 * 1024;
  const valid = (n) => Number.isSafeInteger(n) && n >= 0;
  const check = (ok, code = "layout") => {
    if (!ok) throw new Error(code);
  };
  const u16 = (v, p) => v.getUint16(p, true);
  const u32 = (v, p) => v.getUint32(p, true);
  function u64(v, p) {
    const value = u32(v, p) + 2 ** 32 * u32(v, p + 4);
    check(valid(value), "bound");
    return value;
  }
  async function read(file, start, len) {
    check(valid(start) && valid(len) && len <= ceiling && start + len <= file.size);
    const part = await file.slice(start, start + len).arrayBuffer();
    check(part.byteLength === len, "read");
    return new DataView(part);
  }
  async function directory(file) {
    check(valid(file.size), "bound");
    check(file.size >= 42, "format");
    // Ordinary torch.save output has no ZIP comment. Start at a fixed
    // distance from EOF, even if there is just one very small tensor.
    const end = await read(file, file.size - 42, 42);
    check(u32(end, 20) === 0x06054b50 && !u16(end, 40), "format");
    check(!u32(end, 24) && u16(end, 28) === u16(end, 30));
    let count = u16(end, 30),
      length = u32(end, 32),
      start = u32(end, 36),
      stop = file.size - 22;
    if (u32(end, 0) === 0x07064b50) {
      check(!u32(end, 4) && u32(end, 16) === 1);
      stop = u64(end, 8);
      check(stop === file.size - 98);
      const z = await read(file, stop, 56);
      check(u32(z, 0) === 0x06064b50 && u64(z, 4) === 44 && u64(z, 16) === 0);
      const same = (short, long, limit) => {
        check(short === long || short === limit);
        return long;
      };
      check(u64(z, 24) === u64(z, 32));
      count = same(count, u64(z, 32), 65535);
      length = same(length, u64(z, 40), 0xffffffff);
      start = same(start, u64(z, 48), 0xffffffff);
    }
    check(length <= ceiling && count <= 1024, "limit");
    check(count >= 3 && start + length === stop && length >= count * 46);
    return { count, start, length };
  }
  // The ZIP64 extra field includes only values that did not fit in the
  // regular record. The order is original size, stored size, header offset.
  function sizes(v, p, e, length, raw, stored, offset) {
    let seen = false;
    while (p < e) {
      check(e - p >= 4);
      const tag = u16(v, p),
        n = u16(v, p + 2);
      p += 4;
      check(p + n <= e);
      if (tag === 1) {
        check(!seen);
        seen = true;
        let cursor = p;
        const get = (val) => {
          if (val !== 0xffffffff) return val;
          check(cursor + 8 <= p + n);
          const value = u64(v, cursor);
          cursor += 8;
          return value;
        };
        raw = get(raw);
        stored = get(stored);
        offset = get(offset);
      }
      p += n;
    }
    check(seen || ![raw, stored, offset].includes(0xffffffff));
    check(raw === stored && offset + 30 + raw <= length);
    return { bytes: raw, offset };
  }
  async function inspect(file) {
    const { count, start, length } = await directory(file);
    const d = await read(file, start, length);
    const decode = new TextDecoder("utf-8", { fatal: true });
    let root = null,
      p = 0,
      total = 0,
      entries = 0,
      last = 0;
    const labels = new Set();
    const units = [];
    for (let i = 0; i < count; i++) {
      check(p + 46 <= length && u32(d, p) === 0x02014b50);
      check((u16(d, p + 8) & ~0x808) === 0 && u16(d, p + 10) === 0 && u16(d, p + 34) === 0);
      const n = u16(d, p + 28),
        x = u16(d, p + 30),
        comment = u16(d, p + 32);
      const name = p + 46,
        extra = name + n,
        next = extra + x + comment;
      check(n > 0 && next <= length);
      const key = decode.decode(new Uint8Array(d.buffer, name, n));
      const iSlash = key.indexOf("/");
      check(iSlash > 0 && !key.includes("\u0000"));
      if (root === null) root = key.slice(0, iSlash);
      check(key.slice(0, iSlash) === root);
      const path = key.slice(iSlash + 1);
      check(!labels.has(path));
      labels.add(path);
      const { bytes, offset } = sizes(
        d,
        extra,
        extra + x,
        start,
        u32(d, p + 24),
        u32(d, p + 20),
        u32(d, p + 42),
      );
      check(offset >= last && (!i ? offset === 0 : true));
      last = offset + 30 + n + bytes;
      check(last <= start);
      if (/^data\/[0-9]+$/.test(path)) {
        entries += 1;
        total += bytes;
        units.push(bytes);
      } else check(fixed.has(path));
      p = next;
    }
    check(
      p === length && total <= start && labels.has("data.pkl") && labels.has("version") && entries,
    );
    return { file: file.size, storage: total, entries, units: units.sort((a, b) => a - b) };
  }
  function expected(shape, unit) {
    if (!shape.trim()) return null;
    const input = shape.trim().replace(/[×*X,，]/g, "x");
    if (
      ![1, 2, 4, 8, 16].includes(unit) ||
      input.length > 120 ||
      !/^\d+(?:\s*x\s*\d+){0,15}$/.test(input)
    )
      return -1;
    let s = unit;
    for (const t of input.split("x")) {
      const n = Number(t);
      if (!valid(n) || !n || !valid(s * n)) return -1;
      s *= n;
    }
    return s;
  }
  return { inspect, expected };
})();
if (typeof module !== "undefined" && module.exports) module.exports = PTDirectory;
