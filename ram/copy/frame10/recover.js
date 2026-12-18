// Decode the *bundled* examples only. The reader never sees visitor files.
const FrameArchive = (() => {
  "use strict";
  const N = 16,
    T = 10,
    L = 90 * 160,
    total = 9407556;
  function check(ok) {
    if (!ok) throw new Error("data");
  }
  const binary = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
  function preview(input) {
    const packed = binary(input);
    let i = 0;
    const out = new Uint8Array(N * L);
    check(packed.length % 2 === 0);
    for (let p = 0; p < packed.length; p += 2) {
      const count = packed[p];
      check(count && packed[p + 1] && i + count <= N * L);
      out.fill(packed[p + 1], i, i + count);
      i += count;
    }
    check(i === out.length);
    return out;
  }
  async function hash(raw) {
    const bytes = await crypto.subtle.digest("SHA-256", raw);
    return Array.from(new Uint8Array(bytes), (v) => v.toString(16).padStart(2, "0")).join("");
  }
  async function expand(b64) {
    const src = new Blob([binary(b64)]).stream();
    const reader = src.pipeThrough(new DecompressionStream("deflate")).getReader();
    const out = new Uint8Array(total);
    let i = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        check(value.length > 0 && i + value.length <= total);
        out.set(value, i);
        i += value.length;
      }
    } finally {
      await reader.cancel();
    }
    check(i === total);
    return out;
  }
  // All source values are integers from 1 to 255. The replacement is zero.
  // The restricted decoder is only for these known little-endian FP16 bytes.
  function decode(bytes, obj, src, change, full) {
    const block = new DataView(bytes.buffer, bytes.byteOffset + obj.start, obj.length);
    const pixels = new Uint8Array(obj.length / 2);
    for (let p = 0; p < pixels.length; p++) {
      const bits = block.getUint16(p * 2, true);
      const x = !bits ? 0 : (1024 + (bits & 1023)) * 2 ** ((bits >> 10) - 25);
      const index = full ? p : p + (T - 1) * L;
      const target = 1 + Math.floor(index / L);
      check(x === (target === change ? 0 : src[index]));
      pixels[p] = x;
    }
    return pixels;
  }
  async function restore(study, src, stream) {
    if (
      !globalThis.crypto?.subtle ||
      typeof DecompressionStream !== "function" ||
      !Blob.prototype.stream
    )
      throw Error("browser");
    check((await hash(src)) === study.frames);
    check(study.outputs.length === 3);
    let p = 0;
    const raw = await expand(stream);
    const answer = [];
    for (const [k, obj] of study.outputs.entries()) {
      const full = k === 0;
      check(obj.mode === ["view", "copy", "cast"][k] && obj.results.length === 18);
      check(obj.start === 640 && obj.length === (full ? N : 1) * L * 2);
      check(obj.offset === (full ? (T - 1) * L * 2 : 0));
      check(obj.file === obj.length + 1414);
      const results = [];
      let base, original;
      for (const [j, record] of obj.results.entries()) {
        const name =
          j === 0 ? "original" : j === 1 ? "repeat" : "change-" + String(j - 1).padStart(2, "0");
        check(record.name === name);
        const b = raw.subarray(p, p + obj.file);
        p += obj.file;
        if (!j) base = b;
        else for (let i = 0; i < b.length; i++) b[i] ^= base[i];
        const digest = await hash(b);
        check(record.sha256 === digest);
        const shape = await PTDirectory.inspect(new Blob([b]));
        check(shape.file === obj.file && shape.entries === 1 && shape.storage === obj.length);
        const images = decode(b, obj, src, j - 1, full);
        const target = images.subarray(obj.offset / 2, obj.offset / 2 + L);
        if (!j) original = target;
        // Offsets in these known fixtures. where.py verifies each using ZIP records.
        const past = obj.start + obj.length;
        let bytes = 0,
          payload = 0,
          values = 0,
          serial = 0,
          crc = 0;
        for (let i = 0; i < b.length; i++) {
          if (b[i] === base[i]) continue;
          bytes++;
          if (i >= obj.start && i < past) payload++;
          else if (i >= past + 192 && i < past + 232) serial++;
          else if ([4, 236, 510, 621].some((k) => i >= past + k && i < past + k + 4)) crc++;
          else check(false);
        }
        for (let i = 0; i < L; i++) if (target[i] !== original[i]) values++;
        check(
          [bytes, payload, values].every(
            (v, i) => v === [record.bytes, record.payload, record.values][i],
          ),
        );
        check(values === (j === T + 1 ? L : 0));
        results.push({ images, bytes, payload, values, serial, crc, shape, sha256: digest });
      }
      answer.push({ mode: obj.mode, file: obj.file, length: obj.length, results });
    }
    check(p === total);
    return answer;
  }
  return { preview, restore };
})();
