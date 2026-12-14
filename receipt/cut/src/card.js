// SPDX-License-Identifier: Apache-2.0
"use strict";
// Original synthetic frame. A physical frame counter, a moving scale and an 8-bit strip.
// One renderer serves both the uncompressed input signal and the web's ID diagrams.
const FrameCard = (() => {
  const W = 512,
    H = 288;
  const font = {
    0: [14, 17, 17, 17, 17, 17, 14],
    1: [4, 12, 4, 4, 4, 4, 14],
    2: [30, 1, 1, 14, 16, 16, 31],
    3: [30, 1, 1, 14, 1, 1, 30],
    4: [18, 18, 18, 31, 2, 2, 2],
    5: [31, 16, 16, 30, 1, 1, 30],
    6: [14, 16, 16, 30, 17, 17, 14],
    7: [31, 1, 2, 4, 8, 8, 8],
    8: [14, 17, 17, 14, 17, 17, 14],
    9: [14, 17, 17, 15, 1, 1, 14],
    "#": [10, 10, 31, 10, 31, 10, 10],
    S: [15, 16, 16, 14, 1, 1, 30],
    B: [30, 17, 17, 30, 17, 17, 30],
    C: [15, 16, 16, 16, 16, 16, 15],
    T: [31, 4, 4, 4, 4, 4, 4],
    K: [17, 18, 20, 24, 20, 18, 17],
    E: [31, 16, 16, 30, 16, 16, 31],
    D: [30, 17, 17, 17, 17, 17, 30],
    " ": [0, 0, 0, 0, 0, 0, 0],
  };
  function frame(n) {
    if (!Number.isInteger(n) || n < 0 || n >= 120) throw new RangeError("frame");
    const buffer = new Uint8ClampedArray(W * H * 4);
    const shade = [15, 36, 45],
      cloud = [250, 247, 228],
      hair = [70, 87, 90],
      white = [255, 255, 255];
    const take = Math.floor(n / 30);
    const color = [
      [255, 132, 98],
      [136, 242, 193],
      [255, 208, 79],
      [153, 206, 255],
    ][take];
    function rect(x, y, w, h, c) {
      if (x < 0 || x + w > W || y < 0 || y + h > H) throw new RangeError("edge");
      for (let j = y; j < y + h; j++) {
        let p = (j * W + x) * 4;
        for (let i = 0; i < w; i++) {
          buffer[p++] = c[0];
          buffer[p++] = c[1];
          buffer[p++] = c[2];
          buffer[p++] = 255;
        }
      }
    }
    function digits(value, x, y, d, c) {
      for (const ch of value) {
        const rows = font[ch];
        for (let j = 0; j < 7; j++)
          for (let i = 0; i < 5; i++) if (rows[j] & (16 >> i)) rect(x + i * d, y + j * d, d, d, c);
        x += d * 6;
      }
    }
    rect(0, 0, W, H, shade);
    // Low bit first. Read centers at x=34+26*k and y=28.
    for (let k = 0; k < 8; k++) rect(24 + k * 26, 18, 20, 20, n & (1 << k) ? white : hair);
    digits("SEC 0" + take, W - 166, 15, 4, color);
    rect(0, 55, 512, 171, color);
    digits("#", 38, 101, 11, shade);
    digits(String(n).padStart(3, "0"), 121, 64, 22, shade);
    for (let k = 0; k < 30; k++) {
      const end = k % 5 === 0 ? 34 : 18;
      rect(21 + 16 * k, 244, 5, end, k <= n % 30 ? cloud : hair);
    }
    rect(18 + 16 * (n % 30), 238, 11, 43, color);
    return buffer;
  }
  return Object.freeze({ frame, width: W, height: H });
})();
if (typeof module !== "undefined" && module.exports) module.exports = FrameCard;
