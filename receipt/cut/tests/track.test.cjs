// SPDX-License-Identifier: Apache-2.0
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const T = require("../src/track.js"),
  card = require("../src/card.js");
const load = (name) => fs.readFileSync(path.join(__dirname, "../examples", name));
const answers = JSON.parse(load("ids.json"));
const bytes = (tag) => load(tag + ".mp4");
const parse = (b) => T.parse(new Blob([b]));
async function inspect(tag) {
  const a = await parse(bytes(tag + "-source")),
    b = await parse(bytes(tag + "-clip"));
  return T.locate(a, b);
}
test("different sides to the same overrun", async () => {
  for (const tag of ["A", "B"]) {
    const item = await inspect(tag),
      want = answers[tag].ids;
    assert.equal(item.kind, "unique");
    assert.deepEqual(Array.from(item.position), want);
    assert.equal(item.source.frames, 120);
    assert.equal(item.clip.frames, 32);
    const a = T.assess(item, 30, 30);
    assert.equal(a.extra, 2);
    assert.equal(a.delta, tag === "A" ? -2 : 0);
    assert.equal(a.time, tag === "A");
    assert.equal(a.prefix, tag === "B");
    assert.equal(a.complete, false);
    assert.equal(a.ix, tag === "A" ? 0 : 30);
    assert.equal(a.kind, tag === "A" ? "early" : "tail");
    assert.equal(T.assess(item, null, null).kind, "found");
    assert.equal(T.assess(item, 29, 32).kind, tag === "A" ? "early" : "late");
  }
});
test("clock, count and sequence have separate meanings", async () => {
  const a = await inspect("A"),
    b = await inspect("B");
  assert.equal(T.assess(a, 28, 32).kind, "identical");
  assert.equal(T.assess(a, 28, null).kind, "starts");
  assert.equal(T.assess(a, 28, 33).kind, "short");
  assert.equal(T.assess(a, 28, 33).prefix, false);
  assert.equal(T.assess(a, 28, 31).kind, "tail");
  assert.equal(T.assess(b, 30, 32).kind, "sequence");
  assert.equal(T.assess(b, 30, 32).ix, 31);
  assert.equal(T.assess({ ...a, clip: { ...a.clip, t0: 1 } }, 28, 32).kind, "clock");
  assert.equal(T.assess({ ...a, source: { ...a.source, timebase: 3 } }, 28, 32).kind, "clock");
  for (const args of [
    [-1, 1],
    [true, 3],
    [28, 0],
    [118, 3],
    [120, null],
    [29.1, null],
    [null, 150],
    [0, "32"],
    [NaN, 1],
  ])
    assert.throws(
      () => T.assess(a, ...args),
      (e) => e.reason === "request",
    );
});
test("encoded bytes, not just matching packet sizes", async () => {
  const s = await parse(bytes("A-source")),
    raw = bytes("A-clip"),
    a = await parse(raw);
  const pos = a.positions[a.n - 1] + a.sizes[a.n - 1] - 1;
  raw[pos] ^= 1;
  assert.equal((await T.locate(s, await parse(raw))).kind, "none");
  const version = { ...a, config: a.config.slice() };
  version.config[0] ^= 1;
  assert.equal((await T.locate(s, version)).kind, "config");
  assert.equal((await T.locate(s, { ...a, width: a.width + 1 })).kind, "config");
  assert.equal(
    (await T.locate(s, { ...a, n: s.n + 1, sizes: new Uint32Array(s.n + 1).fill(1) })).kind,
    "none",
  );
});
test("all repeated candidates must be tested", async () => {
  function sample(xs) {
    const n = xs.length,
      order = Uint32Array.from(xs, (_, i) => i);
    return {
      n,
      file: new Blob([Uint8Array.from(xs)]),
      config: new Uint8Array([1]),
      sizes: new Uint32Array(n).fill(1),
      positions: order,
      order,
      rank: order,
      key: null,
    };
  }
  let a = await T.locate(sample([1, 2, 1, 2, 3]), sample([1, 2]));
  assert.equal(a.kind, "ambiguous");
  assert.equal(a.count, 2);
  let b = await T.locate(sample([1, 2, 1, 2, 3]), sample([2, 3]));
  assert.equal(b.kind, "unique");
  assert.deepEqual(Array.from(b.position), [3, 4]);
  assert.equal((await T.locate(sample(new Array(44).fill(1)), sample([1]))).kind, "many");
  assert.equal((await T.locate(sample([1, 2]), sample([0]))).kind, "none");
});
test("size filter agrees with brute force on short series", () => {
  let x = 87;
  const next = () => {
    x = (Math.imul(1664525, x) + 1013904223) >>> 0;
    return x;
  };
  for (let i = 0; i < 3000; i++) {
    const f = () => 1 + Math.floor((next() / 4294967296) * 3),
      a = Array.from({ length: 1 + (next() % 29) }, f),
      b = Array.from({ length: 1 + (next() % 7) }, f);
    let valid = [];
    for (let j = 0; j <= a.length - b.length; j++) if (b.every((z, u) => z === a[j + u])) valid.push(j);
    assert.deepEqual(T.candidates(a, b), valid);
  }
});
test("unsupported media returns a bounded error without a match", async () => {
  const x = bytes("A-source");
  for (const k of [0, 26, 255, 1780, 4700, x.length - 10, x.length - 1])
    await assert.rejects(parse(x.subarray(0, k)), (v) => !!v.reason);
  for (const [name, replace] of [
    ["moov", "moof"],
    ["mdat", "xxxx"],
    ["stsz", "stz2"],
    ["avcC", "aaaa"],
    ["avc1", "encv"],
    ["vide", "zzzz"],
    ["stco", "uuid"],
  ]) {
    const z = Buffer.from(x);
    const pos = z.lastIndexOf(Buffer.from(name));
    assert.ok(pos > 0);
    z.write(replace, pos, "ascii");
    await assert.rejects(parse(z), (err) => !!err.reason);
  }
  for (const [box, offset] of [
    ["stco", 12],
    ["stsc", 16],
    ["stss", 12],
    ["stts", 12],
    ["stsz", 12],
    ["stsd", 8],
    ["stts", 8],
    ["url ", 4],
    ["mdhd", 16],
  ]) {
    const z = Buffer.from(x);
    const pos = z.lastIndexOf(Buffer.from(box));
    assert.ok(pos > 0);
    z.writeUInt32BE(0, pos + offset);
    await assert.rejects(parse(z), (err) => !!err.reason);
  }
  const z = Buffer.from(x);
  z.writeUInt32BE(4294967295, z.lastIndexOf("stsz") + 12);
  await assert.rejects(parse(z), (v) => v.reason === "limit");
  await assert.rejects(T.parse({ size: 2 ** 38 }), (v) => v.reason === "limit");
});
test("generated cards have an exact machine-readable ID", () => {
  for (let n = 0; n < 120; n++) {
    const data = card.frame(n);
    let read = 0;
    for (let i = 0; i < 8; i++) if (data[4 * (card.width * 28 + 34 + 26 * i)] > 160) read += 1 << i;
    assert.equal(read, n);
  }
  for (let v of [120, -1, 1.2, Infinity]) assert.throws(() => card.frame(v));
});
