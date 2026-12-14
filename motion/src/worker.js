// SPDX-License-Identifier: Apache-2.0
"use strict";
// Ask the page for each selected buffer separately. In particular, do not
// try to open File objects cloned across opaque offline origins.
let started = false,
  waiting = null;
const load = (part) =>
  new Promise((resolve, reject) => {
    if (waiting) {
      reject(new Error("read"));
      return;
    }
    waiting = { slot: part.slot, resolve, reject };
    self.postMessage({ type: "buffer", slot: part.slot });
  });
self.onmessage = async ({ data }) => {
  if (started) {
    const q = waiting;
    waiting = null;
    if (!q) return;
    if (q.slot === data.slot && data.bytes instanceof ArrayBuffer) q.resolve(data.bytes);
    else q.reject(new Error("read"));
    return;
  }
  started = true;
  let active = 0;
  const allowed = [
    "columns",
    "header",
    "images",
    "axes",
    "folder",
    "size",
    "excess",
    "short",
    "order",
    "values",
    "format",
    "codec",
    "external",
  ];
  try {
    if (!Array.isArray(data) || data.length > 2049) throw Error();
    const result = await FrameCheck.check(data[0], data.slice(1), load, (done, total) => {
      active = done;
      if (done === 1 || done === total || done % 8 === 0)
        self.postMessage({ type: "progress", done, total });
    });
    self.postMessage({ type: "result", result });
  } catch (e) {
    self.postMessage({
      type: "failure",
      reason: allowed.includes(e?.reason) ? e.reason : "read",
      part: active,
    });
  } finally {
    self.close();
  }
};
