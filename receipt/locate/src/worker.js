// SPDX-License-Identifier: Apache-2.0
"use strict";
// Keep File references on the page. Only selected bytes cross the worker boundary.
let active = false,
  request = null,
  sequence = 0;
function load(file, start, length) {
  return new Promise((resolve, reject) => {
    if (request) {
      reject(Error("busy"));
      return;
    }
    const seq = ++sequence;
    request = { resolve, reject, seq };
    self.postMessage({ type: "read", slot: file.slot, start, length, seq });
  });
}
self.onmessage = async ({ data }) => {
  if (active) {
    const q = request;
    request = null;
    if (!q) return;
    if (data.seq === q.seq && data.bytes instanceof ArrayBuffer) q.resolve(data.bytes);
    else q.reject(Error("read"));
    return;
  }
  active = true;
  try {
    const result = await LocatorReader.scan(data, load, (stage, done, total) => {
      if (done === 1 || done === total || done % 8 === 0)
        self.postMessage({ type: "step", stage, done, total });
    });
    self.postMessage({ type: "done", result });
  } catch (e) {
    const reasons = [
      "header",
      "version",
      "template",
      "conflict",
      "folder",
      "value",
      "columns",
      "path",
      "format",
      "runs",
      "codec",
      "external",
      "empty",
      "layout",
      "limits",
      "size",
    ];
    self.postMessage({ type: "failure", reason: reasons.includes(e.reason) ? e.reason : "read" });
  }
};
