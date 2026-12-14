// SPDX-License-Identifier: Apache-2.0
"use strict";
// Ask the page for each selected buffer separately. In particular, do not
// try to open File objects cloned across opaque offline origins.
let started = false,
  waiting = null;
const load = (part, start, length) =>
  new Promise((resolve, reject) => {
    if (waiting) {
      reject(new Error("read"));
      return;
    }
    waiting = { slot: part.slot, resolve, reject };
    self.postMessage({ type: "buffer", slot: part.slot, start, length });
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
    "version",
    "path",
    "limits",
    "size",
    "totals",
    "folder",
    "format",
    "layout",
    "value",
    "codec",
    "external",
  ];
  try {
    if (data?.type === "footers") {
      const counts = await FrameFooters.read(data.parts, load, (done, total) => {
        active = done;
        if (done === 1 || done === total || done % 16 === 0)
          self.postMessage({ type: "progress", done, total });
      });
      self.postMessage({ type: "files", counts });
      return;
    }
    if (!Array.isArray(data) || data.length > 2049) throw Error();
    const sample = await EpisodeReader.read(data, load, (done, total) => {
      active = done;
      if (done === 1 || done === total || done % 16 === 0)
        self.postMessage({ type: "progress", done, total });
    });
    const result = Receipt.audit(sample);
    self.postMessage({ type: "result", result, groups: sample.groups.map((g) => g.part) });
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
