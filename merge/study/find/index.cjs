// SPDX-License-Identifier: Apache-2.0
// No network. Check every digest against reviewed public source bytes.
"use strict";
const H = require("../../src/header.js");
const F = require("../../src/finder.js");
const fs = require("node:fs"),
  path = require("node:path");
const { createHash } = require("node:crypto");
const a = require("node:assert/strict");
const source = require("../sources.json");
const queries = require("./queries.json");
const digest = (b) => createHash("sha256").update(b).digest("hex");
const at = (p) => path.join(__dirname, p);
const load = (storage, id, hash) => {
  a.match(id, /^[MXYSG]\d{3}$/);
  const b = fs.readFileSync(path.join(storage, id + ".json"));
  a.equal(digest(b), hash, id);
  return { b, m: H.candidate(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(b)) };
};
const args = process.argv.slice(2);
const regenerate = args[0] === "--write";
if (regenerate) args.shift();
function frozen(name, v) {
  const content = typeof v === "string" ? v : JSON.stringify(v, null, 2) + "\n";
  if (regenerate) fs.writeFileSync(at(name), content, { flag: "w" });
  else a.equal(digest(content), digest(fs.readFileSync(at(name))), name);
}
async function build(root) {
  const db = [],
    all = [],
    warnings = {};
  for (const [id, repo, rev, sha] of source) {
    if (!sha) continue;
    const { b, m } = load(root, id, sha);
    if (!m.supported) continue;
    all.push({ id, m });
    const probe = await F.identify(m, b);
    if (!probe) {
      for (const x of m.issues) warnings[x] = (warnings[x] || 0) + 1;
      continue;
    }
    const row = { id, repo, rev, episodes: m.episodes, ...probe };
    a.equal(row.original, sha);
    a.match(row.robot, /^[-A-Za-z0-9_. ]+$/);
    for (const k of row.cameras) a.match(k, /^[-a-zA-Z0-9_. ]{1,90}$/);
    F.link(row);
    db.push(row);
  }
  a.equal(all.length, 152);
  a.equal(db.length, 128);
  for (const row of db) {
    a.equal(F.lookup(db, row).base, 127);
    a.equal(
      F.lookup(db, row).exact.some((v) => v.id === row.id),
      false,
    );
  }
  frozen("catalog.json", "[\n" + db.map((v) => "  " + JSON.stringify(v)).join(",\n") + "\n]\n");
  return { db, all, warnings };
}
function newStats() {
  return {
    selected: 0,
    unavailable: 0,
    otherVersion: 0,
    readable: 0,
    clean: 0,
    sameRobot: 0,
    sameRate: 0,
    namedAction: 0,
    matches: 0,
    atLeastTwoPublishers: 0,
    otherLabels: 0,
    hitsOtherLabels: 0,
    pairs: 0,
    matchingPairs: 0,
    actionPairs: 0,
    matchingActionPairs: 0,
    visible: 0,
    visibleTwo: 0,
    sameBytesQueries: 0,
    cameraOnlyIfNoMatch: 0,
  };
}
const stable = (v) =>
  JSON.stringify(v, (k, w) =>
    w && typeof w === "object" && !Array.isArray(w)
      ? Object.fromEntries(
          Object.keys(w)
            .sort()
            .map((n) => [n, w[n]]),
        )
      : w,
  );
async function audit(root, test) {
  a.equal(
    digest(fs.readFileSync(at("plan.md"))),
    fs.readFileSync(at("plan.sha256"), "utf8").split(" ")[0],
  );
  const { db, all, warnings } = await build(root);
  const publisher = (v) => v.split("/")[0].toLowerCase();
  const old = new Set(source.map((s) => publisher(s[1])));
  const pub = Object.fromEntries(source.map((s) => [s[0], publisher(s[1])]));
  const stats = { S: newStats(), G: newStats() };
  const outcomes = {};
  let priorTag = null,
    priorRank = 0;
  for (const [id, repo, rev, sha, rank] of queries) {
    const testId = id[0],
      t = stats[testId];
    a.ok(priorTag !== testId || rank > priorRank);
    priorTag = testId;
    priorRank = rank;
    t.selected++;
    a.equal(id, testId + String(t.selected).padStart(3, "0"));
    if (!sha) {
      a.ok(!repo && !rev);
      t.unavailable++;
      continue;
    }
    F.link({ repo, rev });
    a.ok(!old.has(publisher(repo)));
    old.add(publisher(repo));
    const { b, m } = load(test, id, sha);
    if (!m.supported) {
      t.otherVersion++;
      continue;
    }
    t.readable++;
    let same = false,
      rate = false,
      named = false,
      bits = "";
    const baseline = [];
    for (const candidate of all) {
      const ref = candidate.m;
      const robot = m.robot === ref.robot;
      const fps = robot && m.fps === ref.fps;
      const n = m.raw.action?.names;
      const actions =
        fps &&
        n &&
        Object.keys(n).length > 0 &&
        stable(m.raw.action.shape) === stable(ref.raw.action?.shape) &&
        stable(n) === stable(ref.raw.action?.names);
      const hit = H.changes(m, ref).match;
      a.equal(hit, m.signature === ref.signature);
      bits += hit ? "1" : "0";
      if (hit) baseline.push(candidate.id);
      same ||= robot;
      rate ||= fps;
      named ||= !!actions;
      t.pairs++;
      t.actionPairs += actions ? 1 : 0;
      t.matchingActionPairs += actions && hit ? 1 : 0;
      t.matchingPairs += +hit;
    }
    outcomes[id] = bits;
    t.sameRobot += +same;
    t.sameRate += +rate;
    t.namedAction += +named;
    const found = baseline.length > 0;
    t.matches += +found;
    t.atLeastTwoPublishers += +(new Set(baseline.map((k) => pub[k])).size >= 2);
    t.otherLabels += +(m.robot !== "so_follower");
    t.hitsOtherLabels += +(m.robot !== "so_follower" && found);
    const probe = await F.identify(m, b);
    if (!probe) {
      a.equal(baseline.length, 0);
      continue;
    }
    t.clean++;
    const v = F.lookup(db, probe);
    a.deepEqual([...v.exact, ...v.sameBytes].map((x) => x.id).sort(), baseline.sort());
    t.sameBytesQueries += +(v.sameBytes.length > 0);
    t.visible += +(v.exact.length > 0);
    t.visibleTwo += +(new Set(v.exact.map((x) => pub[x.id])).size >= 2);
    t.cameraOnlyIfNoMatch += +(!found && v.possible.length > 0);
  }
  const { S, G } = stats;
  a.equal(S.selected, 60);
  a.equal(G.selected, 60);
  a.equal(S.matches, 15);
  a.equal(G.matches, 4);
  a.equal(S.pairs + G.pairs, 12768);
  const totals = {
    reference: all.length,
    visiblePool: db.length,
    excluded: warnings,
    rule: H.REV,
    stats,
  };
  frozen("counts.json", totals);
  frozen("outcomes.json", { references: all.map((a) => a.id), outcomes });
  console.log(JSON.stringify(totals, null, 2));
}
if (args.length !== 2) throw Error("Usage: node index.cjs [--write] reference-cache test-cache");
audit(...args).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
