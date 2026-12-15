// SPDX-License-Identifier: Apache-2.0
"use strict";
// Read only the numbered calibration signal. This is not an image-matching heuristic.
const ExportCard = (() => {
  const digits = [
    [14, 17, 17, 17, 17, 17, 14],
    [4, 12, 4, 4, 4, 4, 14],
    [30, 1, 1, 14, 16, 16, 31],
    [30, 1, 1, 14, 1, 1, 30],
    [18, 18, 18, 31, 2, 2, 2],
    [31, 16, 16, 30, 1, 1, 30],
    [14, 16, 16, 30, 17, 17, 14],
    [31, 1, 2, 4, 8, 8, 8],
    [14, 17, 17, 14, 17, 17, 14],
    [14, 17, 17, 15, 1, 1, 14],
  ];
  const MAX = 240;
  function requireOK(ok, key = "invalid") {
    if (!ok) throw Object.assign(new Error(key), { key });
  }
  function read(pixels) {
    if (pixels.length !== 512 * 288 * 4) return null;
    const gray = (p) => (77 * pixels[p] + 150 * pixels[p + 1] + 29 * pixels[p + 2]) / 256;
    const cell = (x, y) => {
      const p = 4 * (512 * y + x);
      return (gray(p) + gray(p - 8) + gray(p + 8) + gray(p - 4096) + gray(p + 4096)) / 5;
    };
    const dark = cell(15, 45),
      light = cell(503, 128);
    if (dark > 83 || light - dark < 86 || Math.abs(cell(20, 128) - light) > 38) return null;
    let n = 0;
    for (let k = 0; k < 8; k++) {
      const level = cell(34 + 26 * k, 28);
      if (level > 127 && level < 176) return null;
      if (level >= 176) n |= 1 << k;
    }
    if (n >= 120) return null;
    const expected = String(n).padStart(3, "0");
    for (let d = 0; d < 3; d++) {
      const rows = digits[+expected[d]];
      for (let j = 0; j < 7; j++)
        for (let i = 0; i < 5; i++) {
          const value = cell(132 + d * 132 + 22 * i, 75 + 22 * j),
            ref = rows[j] & (16 >> i) ? dark : light;
          if (Math.abs(value - ref) > 0.36 * (light - dark)) return null;
        }
    }
    return n;
  }
  function assess(ids, start, n, clock) {
    requireOK(
      Number.isInteger(start) && Number.isInteger(n) && start >= 0 && n > 0 && start + n <= 120,
      "range",
    );
    requireOK(ids.length > 0 && ids.length <= MAX);
    const freq = new Uint16Array(120),
      unreadable = [],
      repeated = [],
      outside = [],
      missing = [];
    let first = null;
    for (let k = 0; k < ids.length; k++) {
      const x = ids[k];
      if (x === null) unreadable.push(k);
      else {
        requireOK(Number.isInteger(x) && x >= 0 && x < 120);
        freq[x]++;
      }
      if (first === null && (k >= n || x !== start + k)) first = k;
    }
    if (first === null && ids.length !== n) first = ids.length;
    for (let i = 0; i < 120; i++) {
      if (freq[i] > 1) repeated.push(i);
      if (i < start || i >= start + n) {
        if (freq[i]) outside.push(i);
      } else if (!freq[i]) missing.push(i);
    }
    const status = unreadable.length
      ? "unreadable"
      : first !== null
        ? "different"
        : !clock
          ? "timing"
          : "match";
    return {
      schema: 1,
      status,
      requested_start: start,
      requested_frames: n,
      actual_frames: ids.length,
      frame_ids: ids,
      clock_30fps: clock,
      first_difference: unreadable.length ? null : first,
      unreadable,
      missing: unreadable.length ? null : missing,
      repeated,
      outside,
    };
  }
  async function decode(file, signal) {
    requireOK(typeof VideoDecoder === "function" && typeof EncodedVideoChunk === "function", "support");
    requireOK(file.size > 24 && file.size <= 32 * 1024 ** 2, "size");
    const track = await CutTrack.parse(file);
    const t = track;
    requireOK(!signal.aborted, "cancel");
    requireOK(
      t.n <= MAX && t.n > 0 && t.width >= 256 && t.width <= 1920 && t.width * 9 === 16 * t.height,
      "shape",
    );
    requireOK(
      t.code === "avc1" && t.config.length >= 7 && t.config[0] === 1 && (!t.key || t.key[0]),
      "codec",
    );
    const codec =
      t.code +
      "." +
      Array.from(t.config.subarray(1, 4), (x) => x.toString(16).padStart(2, "0")).join("");
    const cfg = { codec, description: t.config, codedWidth: t.width, codedHeight: t.height };
    const can = await VideoDecoder.isConfigSupported(cfg);
    requireOK(can.supported, "support");
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 288;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    requireOK(ctx, "support");
    // The target time grid is checked from the file. Decoder timestamps are
    // position tokens only, so a player cannot hide a duplicated picture.
    const ids = [],
      stride = 33333;
    let issue = null;
    const decoder = new VideoDecoder({
      output(frame) {
        try {
          if (issue || signal.aborted) return;
          requireOK(
            frame.displayWidth * 9 === 16 * frame.displayHeight && frame.displayWidth <= 1920,
            "shape",
          );
          requireOK(frame.timestamp === ids.length * stride && ids.length < t.n, "order");
          ctx.drawImage(frame, 0, 0, 512, 288);
          ids.push(read(ctx.getImageData(0, 0, 512, 288).data));
        } catch (e) {
          issue = e;
        } finally {
          frame.close();
        }
      },
      error(e) {
        issue = e;
      },
    });
    const close = () => {
      if (decoder.state !== "closed") decoder.close();
    };
    signal.addEventListener("abort", close, { once: true });
    try {
      requireOK(!signal.aborted, "cancel");
      decoder.configure(cfg);
      for (let i = 0; i < t.n; i++) {
        if (issue) throw issue;
        requireOK(!signal.aborted, "cancel");
        const pos = t.positions[i],
          data = await file.slice(pos, pos + t.sizes[i]).arrayBuffer();
        requireOK(!signal.aborted && data.byteLength === t.sizes[i], "cancel");
        decoder.decode(
          new EncodedVideoChunk({
            type: !t.key || t.key[i] ? "key" : "delta",
            timestamp: t.rank[i] * stride,
            duration: stride,
            data,
          }),
        );
      }
      await decoder.flush();
      if (issue) throw issue;
      requireOK(ids.length === t.n, "order");
      return { ids, clock: t.n > 1 && t.uniform && t.t0 === 0 && t.step * 30 === t.timebase };
    } finally {
      close();
      signal.removeEventListener("abort", close);
      ctx.clearRect(0, 0, 512, 288);
    }
  }
  return Object.freeze({ read, assess, decode });
})();
if (typeof module !== "undefined" && module.exports) module.exports = ExportCard;
