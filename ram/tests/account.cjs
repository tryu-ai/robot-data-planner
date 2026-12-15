// SPDX-License-Identifier: Apache-2.0
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const H = require("../src/core.js");
const moves = require("../study/moves.json");
const text = (name) => fs.readFileSync(path.join(__dirname, "../study", name + ".csv"), "utf8");
const table = (row) => H.columns.join(",") + "\n" + row;
for (const mode of ["views", "copied"]) {
  test(mode + " · match the Python probe on every byte and step", () => {
    const output = H.replay(moves, mode === "copied");
    assert.equal(H.toCSV(output), text(mode));
    const parsed = H.parse(text(mode));
    assert.equal(H.toCSV(parsed), text(mode));
    assert.equal(H.toCSV(H.parse("\uFEFF" + text(mode).trimEnd().replaceAll("\n", "\r\n"))), text(mode));
    assert.equal(parsed.length, 1152);
    for (const [index, entry] of output.entries()) {
      const { out, bands, ...rest } = entry;
      assert.deepEqual(parsed[index], rest);
      assert.equal(
        bands.reduce((n, g) => n + g.live.length, 0),
        entry.a_count,
      );
      assert.ok(
        bands.every(
          (g) =>
            !g.live.includes(g.out) &&
            g.live.every((k) => k >= 0 && k < moves.size) &&
            new Set(g.live).size === g.live.length,
        ),
      );
      assert.equal(bands.filter((k) => k.latest).length, 1);
      assert.equal(bands.filter((k) => k.out !== -1).length, 1);
      assert.equal(bands.reduce((n, g) => n + g.a + g.b - g.both, 0) * moves.bytes, entry.combined);
    }
  });
}
test("last frame moves to the output before leaving both groups", () => {
  const rows = H.replay(moves),
    before = rows[678],
    move = rows[692],
    after = rows[693];
  assert.deepEqual(
    before.bands.map((g) => g.live.length),
    [1, 2, 14, 73, 5],
  );
  assert.deepEqual(before.bands[0].live, [32]);
  assert.equal(move.out, 32);
  assert.equal(move.bands[0].a, 0);
  assert.equal(move.bands[0].b, 192);
  assert.equal(after.bands[0].id, 1);
  assert.equal(before.a_held, 70778880);
  assert.equal(before.only, 56623104);
  assert.equal(before.delta, -49618944);
  assert.equal(before.combined, move.combined);
  assert.equal(after.combined, move.combined - 14155776);
  assert.deepEqual(H.summary(rows), {
    peak: 673,
    best: 678,
    complete: 1152,
    saving: 975,
    expensive: 177,
  });
  const own = H.replay(moves, true);
  assert.equal(own[678].combined, 20791296);
  assert.equal(own[678].delta, 368640);
  assert.deepEqual(H.summary(own), { peak: 72, best: 97, complete: 1152, saving: 0, expensive: 1152 });
});
test("do not infer copying benefits from skipped entries", () => {
  const rows = H.parse(table("0,1,2,1,0,0,20,0,20,0\n4,1,1,0,1,30,0,100,0,0"));
  assert.deepEqual(
    rows.map((x) => x.delta),
    [null, null],
  );
  assert.equal(H.summary(rows).best, -1);
  assert.equal(H.summary(rows).complete, 0);
  assert.deepEqual(
    H.parse(table("0,0,0,0,0,0,0,0,0,0\n1,1,1,0,0,1,1,10,10,10\n3,1,0,0,0,0,0,10,0,0")).map(
      (r) => r.delta,
    ),
    [0, 1, -10],
  );
});
test("bound untrusted numeric logs, reject order and accounting errors", () => {
  const line = "0,3,1,0,0,2,1,200,1,0";
  for (const bad of [
    line,
    "",
    "step",
    table(""),
    table(line + "\n" + line),
    table(line + "\n\n"),
    table("0,3,1,0,0,2,1,2,1,2"),
    table("0,3,1,3,0,1,1,10,1,0"),
    table("0,3,1,0,0,1,1,0,1,0"),
    table("0,3,1,4,0,0,1,0,1,0"),
    table("0,3,1,0,0,1,1,9007199254740991,2,0"),
    table("0,3,1,0,0,9007199254740991,1,1,2,0"),
    ...["x", "=1", "-1", "1.1", "001", "1e3", "1+1", "<svg>", "9007199254740992", "\0", "Infinity"].map(
      (v) => table(v + line.slice(1)),
    ),
    "0".repeat(H.maxSize + 1),
    table((line + "\n").repeat(H.maxRows + 1)),
  ]) {
    assert.throws(
      () => H.parse(bad),
      (e) => Boolean(e.kind),
    );
  }
});
