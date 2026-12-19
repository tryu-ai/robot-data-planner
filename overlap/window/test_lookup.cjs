"use strict";
// Run with Node 20+. No packages or remote requests.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createHash } = require("node:crypto");
const api = require("./lookup.js");
const manifest = require("./packed.json");
const db = api.open(manifest);
const ints = Buffer.from(manifest.packed, "base64");
const n = manifest.episodes,
  rows = manifest.rows_per_file;
const widths = [],
  from = [0],
  mainFile = [],
  extras = new Map();
let file = 0,
  cursor = 0,
  boundary = rows[0];
// Reconstruct the two physical runs by lengths and their file breaks.
// Deliberately avoid the binary searches and interval unions of lookup.js.
for (let i = 0; i < n; i++) {
  const size = ints.readUInt16LE(2 * i) & 32767;
  widths.push(size);
  if (cursor === boundary) {
    file++;
    boundary += rows[file];
  }
  mainFile.push(file);
  cursor += size;
  from.push(cursor);
}
assert.equal(file, 85);
assert.equal(cursor, 27630375);
file++;
cursor = 15253563;
boundary = cursor + rows[file];
for (let j = 52973; j <= 95616; j++) {
  if (cursor === boundary) {
    file++;
    boundary += rows[file];
  }
  extras.set(j, [cursor, widths[j + 41], file]);
  cursor += widths[j + 41];
}
assert.equal(cursor, 27618651);
assert.equal(file, 155);

test("pinned row map", () => {
  assert.equal(
    createHash("sha256").update(ints).digest("hex"),
    manifest.packed_sha256,
  );
  assert.equal(api.width, 93);
  assert.equal(db.episodes("recipe").length, 71506);
  assert.deepEqual(db.episodes("tiny"), db.episodes("recipe").slice(0, 256));
  assert.throws(() => api.open({ ...manifest, revision: "main" }));
  assert.throws(() => api.open({ ...manifest, packed: "" }));
  assert.throws(() => api.open({ ...manifest, extra_first: 52900 }));
  assert.throws(() => db.compare("bad", "", "full"));
  assert.throws(() => db.compare("all", "", "bad"));
});
test("refuse damaged lists and duplicate IDs", () => {
  for (const input of [
    "",
    " ",
    ",",
    ",3",
    "3,,4",
    "[11,]",
    "4, ,5",
    "[1 2",
    "1,2]",
    "[[3]]",
    "[ ]",
    "-1",
    "+5",
    "1e2",
    "3.0",
    "12n",
    "999999",
    "95658",
    "3 03",
    "08，8",
    "1-5",
    "<script>",
    "0x02",
    "1;2",
    "1_000",
    "1 ".repeat(760000),
    null,
  ])
    assert.throws(() => api.parse(input));
  for (const input of ["div", "085", "156", "0", "86,086", "86 to 155"])
    assert.throws(() => api.parse(input, true));
  assert.deepEqual(
    api.parse(" [0, 95657， 04 \n5\t333 ] "),
    [0, 4, 5, 333, 95657],
  );
  assert.deepEqual(api.parse("155 086,122", true), [86, 122, 155]);
  assert.deepEqual(
    api.parse(JSON.stringify(db.episodes("all"))),
    db.episodes("all"),
  );
});
test("four complete reference counts from the independent row scan", () => {
  const targets = {
    recipe: [
      12895113, 4736605, 4415119, 4414005, 3941381, 3941381, 71506, 28371, 1226,
    ],
    tiny: [47700, 0, 0, 0, 0, 0, 256, 0, 0],
    all: [
      18894774, 8471857, 8471797, 8470100, 7787075, 7787075, 90078, 40101, 1,
    ],
    implicit: [18894774, 0, 0, 0, 0, 0, 90078, 0, 0],
  };
  for (const [mode, t] of Object.entries(targets)) {
    const result = db.compare(mode);
    assert.deepEqual(result.totals, require("./counts.json")[mode]);
    const {
      starts,
      affected,
      atStart,
      wrongID,
      padded,
      fullyPadded,
      active,
      affectedEpisodes,
      onlyLaterEpisodes,
    } = result.totals;
    assert.deepEqual(
      [
        starts,
        affected,
        atStart,
        wrongID,
        padded,
        fullyPadded,
        active,
        affectedEpisodes,
        onlyLaterEpisodes,
      ],
      t,
    );
    for (const r of result.rows) {
      assert.ok(
        r.starts >= r.affected &&
          r.affected >= r.atStart &&
          r.atStart >= r.padded,
      );
      assert.ok(r.first < r.starts);
      assert.equal(r.first >= 0, !!r.affected);
    }
  }
});
test("step 74 and its control", () => {
  const a = db.compare("ids", "53067"),
    u = a.trace(0, 0);
  assert.equal(a.totals.affected, 33);
  assert.equal(a.totals.atStart, 0);
  assert.equal(a.totals.padded, 0);
  assert.equal(u.points.filter((p) => p.matchedExtra).length, 20);
  assert.equal(a.trace(0, 32).points.filter((p) => p.matchedExtra).length, 52);
  assert.deepEqual(u.points[73], {
    step: 74,
    requested: 15282586,
    expectedFile: 47,
    expectedEpisode: 53067,
    expectedFrame: 73,
    lookup: 15282586,
    actualFile: 86,
    actualEpisode: 53067,
    actualFrame: 0,
    padded: false,
    matchedExtra: true,
  });
  assert.equal(db.compare("ids", "53067", "mixed", "86").totals.affected, 33);
  assert.equal(db.compare("ids", "53067", "mixed", "87,89").totals.affected, 0);
  assert.equal(db.compare("ids", "53067", "index").totals.affected, 0);
  const b = db.compare("ids", "53069");
  assert.equal(b.rows[0].first, 11);
  assert.equal(b.rows[0].affected, 17);
  assert.ok(b.trace(0, 10).points.every((x) => !x.matchedExtra));
  assert.equal(b.trace(0, 11).points.filter((x) => x.matchedExtra).length, 1);
  assert.equal(db.compare("ids", "52984").totals.affected, 0);
  assert.equal(db.compare("ids", "52978").totals.affected, 0);
  assert.equal(db.compare("ids", "41").totals.active, 0);
  assert.equal(db.compare("ids", "95657").rows[0].starts, 162);
  for (const [n, i] of [
    [0, -1],
    [0, 33],
    [0, NaN],
    [1, 1],
    ["0", 0],
    [0, 0.5],
    [-1, 0],
  ])
    assert.throws(() => a.trace(n, i));
});
test("when an anchor moves, clamp to its own indexed episode first", () => {
  const a = db.compare("ids", "52984,52978");
  assert.equal(a.totals.starts, 174);
  assert.equal(a.totals.padded, 55);
  const t = a.trace(a.hint, 0);
  assert.deepEqual(t.anchor, { file: 86, id: 52978, frame: 61 });
  assert.ok(
    t.points.every(
      (p) =>
        p.lookup === 15252023 &&
        p.actualFrame === 211 &&
        p.actualFile === 47 &&
        p.padded,
    ),
  );
});

// Literal inserts into a small last-write-wins dictionary.
function check(ids, files, counters) {
  const selected = [...new Set(ids)].sort((a, b) => a - b);
  const set = db.compare(
    "ids",
    selected.join(" "),
    files.length ? "mixed" : "index",
    files.join(" "),
  );
  const byID = new Map();
  for (const id of selected) {
    for (let i = 0; i < widths[id]; i++)
      byID.set(from[id] + i, [mainFile[id], id, i]);
  }
  for (const id of selected) {
    const x = extras.get(id);
    if (x && files.includes(x[2]))
      for (let j = 0; j < x[1]; j++) byID.set(x[0] + j, [x[2], id, j]);
  }
  const aggregate = {
    starts: 0,
    affected: 0,
    atStart: 0,
    wrongID: 0,
    padded: 0,
    fullyPadded: 0,
  };
  const units = selected.filter((e) => widths[e] > 93);
  assert.deepEqual(
    set.rows.map((x) => x.id),
    units,
  );
  for (let k = 0; k < units.length; k++) {
    const e = units[k],
      s = from[e],
      len = widths[e],
      r = set.rows[k];
    let first = -1,
      hits = 0,
      heads = 0,
      pad = 0,
      full = 0,
      wrong = 0;
    for (let i = 0; i < len - 93; i++) {
      const [f, actual, af] = byID.get(s + i);
      const start = from[actual],
        end = from[actual + 1];
      heads += +(f >= 86);
      wrong += +(actual !== e || af !== i);
      pad += +(s + i < start || s + i + 92 >= end);
      full += +(s + i >= end || s + i + 92 < start);
      let any = false;
      for (let x = 0; x < 93 && !any; x++) any = byID.get(s + i + x)[0] >= 86;
      if (any) {
        hits++;
        if (first === -1) first = i;
      }
      if (i !== 0 && i !== len - 94 && i !== first && i % 97 !== 46) continue;
      const tr = set.trace(k, i);
      assert.deepEqual(tr.anchor, { file: f, id: actual, frame: af });
      for (let x = 0; x < 93; x++) {
        const p = s + i + x,
          lookup = Math.max(start, Math.min(p, end - 1));
        const [file, id, frame] = byID.get(lookup);
        assert.deepEqual(tr.points[x], {
          step: x + 1,
          requested: p,
          expectedFile: mainFile[e],
          expectedEpisode: e,
          expectedFrame: i + x,
          lookup,
          actualFile: file,
          actualEpisode: id,
          actualFrame: frame,
          padded: lookup !== p,
          matchedExtra: byID.get(p)[0] >= 86,
        });
        counters.steps++;
      }
    }
    const totals = {
      starts: len - 93,
      affected: hits,
      atStart: heads,
      wrongID: wrong,
      padded: pad,
      fullyPadded: full,
    };
    assert.deepEqual(r, {
      id: e,
      length: len,
      file: mainFile[e],
      ...totals,
      first,
    });
    for (const [name, v] of Object.entries(totals)) aggregate[name] += v;
  }
  for (const [name, v] of Object.entries(aggregate))
    assert.equal(set.totals[name], v);
  counters.starts += set.totals.starts;
  counters.hits += set.totals.affected;
  counters.cases++;
}
test("literal row map for sparse, dense, boundary and partial caches", (t) => {
  let v = 193307;
  const pick = (n) => {
    v = (Math.imul(v, 1664525) + 1013904223) >>> 0;
    return Math.floor((v * n) / 4294967296);
  };
  const every = Array.from({ length: 70 }, (_, i) => 86 + i);
  const counts = { steps: 0, starts: 0, hits: 0, cases: 0 };
  // At least one test at every extra file boundary.
  let prev = 0;
  for (const [first, x] of extras) {
    if (prev === x[2]) continue;
    prev = x[2];
    const ids = [first, first - 1, first + 1];
    let j = first;
    while (j > 0 && from[j] > x[0]) j--;
    while (j < n - 1 && from[j + 1] <= x[0]) j++;
    ids.push(j, j - 1, j + 1);
    check(ids, [prev], counts);
    check(ids, every, counts);
  }
  for (let i = 0; i < 160; i++) {
    const pivot = 52971 + pick(42647);
    let ids = Array.from({ length: 3 + pick(15) }, () =>
      Math.min(n - 1, pivot + pick(21) - 10),
    );
    if (i === 0) ids = [0, 52972, 52973, 53014, 53067, 95616, 95617, 95657];
    if (i === 1) ids = [41, 54, 61, 137];
    check(
      ids,
      i % 4 === 0 ? [] : i % 3 === 0 ? every.filter(() => pick(2)) : every,
      counts,
    );
  }
  t.diagnostic(JSON.stringify(counts));
  assert.equal(counts.cases, 300);
  assert.ok(counts.steps > 400000 && counts.hits > 5000);
});
