// SPDX-License-Identifier: Apache-2.0
"use strict";
const { test } = require("node:test");
const a = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path"),
  { tmpdir } = require("node:os"),
  { spawnSync } = require("node:child_process");
const H = require("../src/header.js"),
  F = require("../src/finder.js"),
  examples = require("../src/sample.js");
const db = require("../study/find/catalog.json"),
  sources = require("../study/sources.json");
const pin = "d".repeat(40);
function probe(x) {
  const s = JSON.stringify(x);
  return F.identify(H.candidate(s), Buffer.from(s));
}
test("deterministic public links, IDs and empty results", () => {
  a.equal(
    F.link({ repo: "team/example", rev: pin }),
    "https://huggingface.co/datasets/team/example/tree/" + pin,
  );
  for (const repo of [
    "a/b/c",
    "a/..",
    "a/b?x",
    "a/b\\c",
    "a/b%0a",
    "https://huggingface.co/datasets/team/example",
    "a/b\n",
    "/b",
    null,
  ])
    a.throws(() => F.link({ repo, rev: pin }));
  for (const rev of ["main", pin + "a", pin.replace("d", "D"), ""])
    a.throws(() => F.link({ repo: "a/b", rev }));
  a.equal(F.shortlist(null), "");
  a.equal(F.shortlist({ exact: [] }), "");
  a.equal(F.lookup(db, null), null);
});
test("shortlist only includes matching normalized headers with different bytes", async () => {
  const [a0, b, c, d] = await Promise.all(examples().map(probe));
  const sample = [a0, b, c, d].map((x, i) => ({ ...x, id: String(i), repo: "team/set" + i, rev: pin }));
  const v = F.lookup(sample, a0);
  a.equal(v.robot, 4);
  a.equal(v.action, 3);
  a.equal(v.exact[0].id, "1");
  a.equal(v.possible[0].id, "3");
  a.equal(v.sameBytes[0].id, "0");
  a.equal(F.shortlist(v), "team/set1@" + pin + "\n");
  a.equal(F.lookup(sample, sample[0]).base, 3);
  a.equal(F.lookup(sample, c).exact.length, 0);
});
test("camera diagnostic preserves multiplicity, depth, encoding, state, named action order and frame rate", async () => {
  const [x, , , z] = examples();
  const row = await probe(x);
  for (const mutate of [
    (f) => delete f.features["observation.images.hand"],
    (f) => (f.features["observation.images.hand"].info.is_depth_map = true),
    (f) => (f.features["observation.images.hand"].info["video.codec"] = "h264"),
    (f) => f.features["observation.state"].names.reverse(),
    (f) => f.features.action.names.reverse(),
    (f) => {
      f.fps = 25;
    },
    (f) => {
      f.robot_type = "other";
    },
    (f) => {
      f.features["other.id"] = f.features.index;
    },
  ]) {
    const copy = structuredClone(z);
    mutate(copy);
    const v = F.lookup([row], await probe(copy));
    a.equal(v.possible.length + v.exact.length + v.sameBytes.length, 0);
  }
  const swap = structuredClone(x);
  swap.features["observation.images.front"].info.is_depth_map = true;
  const flipped = structuredClone(x);
  flipped.features["observation.images.wrist"].info.is_depth_map = true;
  const v = F.lookup([await probe(swap)], await probe(flipped));
  a.equal(v.exact.length, 0);
  a.equal(v.possible.length, 1);
  a.equal(F.shortlist(v), "");
});
test("inputs with warnings never get a public shortlist", async () => {
  const [x] = examples();
  for (const ext of [
    { codebase_version: "v2.1" },
    { robot_type: "unknown" },
    { storage_format: "other" },
    { total_episodes: 0 },
  ])
    a.equal(await probe({ ...x, ...ext }), null);
  x.features.action.names = null;
  a.equal(await probe(x), null);
});
test("all frozen examples link to digest-pinned public sources, never including themselves", () => {
  a.equal(db.length, 128);
  a.equal(new Set(db.map((r) => r.id)).size, 128);
  a.equal(db.filter((r) => r.robot === "so_follower").length, 68);
  for (const r of db) {
    const line = sources.find((v) => v[0] === r.id);
    a.deepEqual(line.slice(1, 4), [r.repo, r.rev, r.original]);
    for (const s of [r.original, r.action, r.signature, ...(r.blind ? [r.blind] : [])])
      a.match(s, /^[0-9a-f]{64}$/);
    F.link(r);
    const v = F.lookup(db, r);
    a.equal(v.base, 127);
    const seen = [...v.exact, ...v.sameBytes, ...v.possible];
    a.ok(!seen.includes(r));
    a.equal(new Set(seen).size, seen.length);
    a.ok(seen.length <= v.action && v.action <= v.robot);
    const text = F.shortlist(v);
    for (const denied of [r, ...v.possible, ...v.sameBytes]) a.ok(!text.includes(F.pinned(denied)));
    if (r.id === "M016")
      a.deepEqual(
        [v.robot, v.action, v.exact.length, v.sameBytes.length, v.possible.length],
        [67, 59, 13, 0, 25],
      );
    if (r.id === "M001") a.equal(text, "");
    if (r.id === "M007") a.deepEqual([v.exact.length, v.sameBytes.length], [2, 1]);
  }
});
test("the independent reference outcome matrix covers two cohorts without imputing missing rows", () => {
  const log = require("../study/find/outcomes.json"),
    queries = require("../study/find/queries.json"),
    counts = require("../study/find/counts.json");
  a.equal(counts.rule, H.REV);
  a.equal(log.references.length, 152);
  a.equal(queries.length, 120);
  a.equal(Object.keys(log.outcomes).length, 84);
  for (const [label, v] of Object.entries(counts.stats)) {
    const rows = queries.filter((q) => q[0].startsWith(label));
    a.equal(rows.length, 60);
    a.equal(rows.filter((q) => !q[3]).length, v.unavailable);
    const bits = rows.map((q) => log.outcomes[q[0]]).filter(Boolean);
    a.equal(bits.length, v.readable);
    for (const b of bits) a.match(b, /^[01]{152}$/);
    a.equal(bits.join("").split("1").length - 1, v.matchingPairs);
    a.equal(bits.filter((b) => b.includes("1")).length, v.matches);
    a.equal(bits.join("").length, v.pairs);
  }
});
test("the CLI avoids reflecting filenames, parse errors, private labels and paths", () => {
  const work = fs.mkdtempSync(path.join(tmpdir(), "check-find-"));
  try {
    const secret = "invented-trace-902104",
      filename = path.join(work, secret + ".json"),
      arg = path.resolve(__dirname, "../find.cjs");
    const run = (files, status) => {
      const r = spawnSync(process.execPath, [arg, ...files], { encoding: "utf8" });
      a.equal(r.status, status);
      a.equal(r.stdout, "");
      for (const v of [secret, work, "demo_arm"]) a.ok(!r.stderr.includes(v));
    };
    const [x] = examples();
    x.features.action.names[0] = secret;
    fs.writeFileSync(filename, JSON.stringify(x));
    run([filename], 1);
    run([filename, filename], 2);
    run([], 2);
    run([work], 2);
    for (const s of [
      "{" + secret,
      "{}",
      JSON.stringify({ codebase_version: "v2.1" }),
      " ".repeat(H.MAX + 1),
    ]) {
      fs.writeFileSync(filename, s);
      run([filename], 2);
    }
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});
