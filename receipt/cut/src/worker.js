// SPDX-License-Identifier: Apache-2.0
"use strict";
self.onmessage = async ({ data: inputs }) => {
  try {
    const a = await CutTrack.parse(inputs[0]);
    self.postMessage({ state: "first" });
    const b = await CutTrack.parse(inputs[1]);
    self.postMessage({ state: "second" });
    const result = await CutTrack.locate(a, b, (at, total) =>
      self.postMessage({ state: "bytes", at, total }),
    );
    self.postMessage({ state: "done", result });
  } catch (e) {
    self.postMessage({ state: "error", reason: e?.reason || "read" });
  } finally {
    self.close();
  }
};
