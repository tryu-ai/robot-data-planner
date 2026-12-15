// SPDX-License-Identifier: Apache-2.0
"use strict";
// Keep the File on the window side. Only transfer requested ranges.
let waiting = null,
  seq = 0;
function request(a, b) {
  if (waiting) ClipYield.fail("layout");
  const k = seq++;
  return new Promise((resolve) => {
    waiting = { resolve, k };
    self.postMessage({ type: "slice", a, b, k });
  });
}
self.onmessage = async ({ data }) => {
  if (waiting) {
    if (data.k !== waiting.k) return;
    const current = waiting;
    waiting = null;
    current.resolve(data.bytes);
    return;
  }
  try {
    const { size, field, rule } = data;
    const file =
      size === undefined
        ? null
        : {
            size,
            slice: (a, b) => ({ arrayBuffer: () => request(a, b) }),
            arrayBuffer: () => request(0, size),
          };
    if (file && size === 0) ClipYield.fail("empty");
    let result;
    if (field) result = await ClipTable.read(file, field, rule, data.direct);
    else {
      let text = data.text;
      if (file) {
        if (file.size > ClipYield.limits.text) ClipYield.fail("size");
        text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      }
      result = ClipYield.csv(text);
    }
    self.postMessage({ ok: true, result });
  } catch (e) {
    self.postMessage({
      ok: false,
      reason: /^[a-zA-Z]+$/.test(e.reason ?? "") ? e.reason : "read",
      line: e.line ?? 0,
    });
  }
};
