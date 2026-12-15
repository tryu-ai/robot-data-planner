// SPDX-License-Identifier: Apache-2.0
"use strict";
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const P = require("../src/parquet.js"),
  C = require("../src/core.js");
const expected = C.csv(C.spanHead + "\n2,4,0,1\n7,5,2,3").rows;
const sample = require("../study/steps.json");
async function check() {
  const fixture = (key) => fs.openAsBlob(path.join(process.argv[2], key + ".parquet"));
  const formats = ["snappy", "plain", "zstd"],
    variants = ["", "_vector", "_bool", "_hands"];
  let count = 0;
  for (const codec of formats)
    for (const type of variants) {
      const f = await fixture(codec + type);
      const taps = [];
      const fake = {
        size: f.size,
        slice(a, b) {
          taps.push([a, b]);
          return f.slice(a, b);
        },
      };
      const obj =
        type === "_hands"
          ? await P.read(fake)
          : await P.read(fake, "usable", type === "_vector" ? "zero" : "one");
      assert.deepEqual(obj.rows, expected);
      assert.equal(obj.records, 9);
      assert.equal(
        obj.bytes,
        taps.reduce((n, [a, b]) => n + b - a, 0),
      );
      assert(obj.bytes < f.size);
      count++;
    }
  for (const k of [
    "missing_episode",
    "missing",
    "short",
    "repeat",
    "empty",
    "unknown",
    "nonbinary",
    "noheader",
    "ragged",
    "plain_hands",
  ]) {
    const f = await fixture(k);
    await assert.rejects(k === "ragged" ? P.read(f) : P.read(f, "usable", "one"));
    count++;
  }
  for (const name of [
    "index",
    "episode_index",
    "frame_index",
    "timestamp",
    "constructor",
    "x.__proto__",
    "",
    "x..q",
    "=one",
    "a/../../b",
  ]) {
    assert.throws(() => P.columns(name, "one"));
    count++;
  }
  if (process.argv[3]) {
    const blob = await fs.openAsBlob(process.argv[3]);
    for (const name of ["any", "both", "left", "right"]) {
      const result = await P.read(blob, P.hands, name);
      assert.deepEqual(result.rows, C.example(sample, name));
      const direct = await P.read(blob, P.hands, name, true);
      assert.deepEqual(direct.rows, C.example(sample, name, "direct"));
      count++;
      console.log(name, result.records, result.bytes);
      count++;
    }
  }
  console.log(count, "local reads and argument checks passed");
}
check().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
