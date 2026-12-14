// SPDX-License-Identifier: Apache-2.0
// No network access. Recreate every pair and compare against the frozen reference.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const H = require("../src/header.js");
const listing = require("./sources.json");
const reference = require("./reference.json");
const where = process.argv[2];
if (!where || where.startsWith("-")) throw Error("Pass the directory with the verified input files.");
const asString = (x) =>
  JSON.stringify(x, (_, v) => {
    if (v && typeof v === "object" && !Array.isArray(v))
      return Object.fromEntries(
        Object.keys(v)
          .sort()
          .map((k) => [k, v[k]]),
      );
    return v;
  });
const meta = new Map();
const sizes = new Map();
const publishers = {};
const versions = {};
for (const [id, repo, revision, hash, refs] of listing) {
  assert.ok(/^[MXY][0-9]{3}$/.test(id) && !meta.has(id));
  assert.match(revision, /^[0-9a-f]{40}$/);
  const uid = repo.split("/")[0].toLowerCase();
  for (const group of Object.keys(refs)) {
    if (!publishers[group]) publishers[group] = new Set();
    if (["holdout", "latest"].includes(group))
      assert.ok(Object.values(publishers).every((x) => !x.has(uid)));
    publishers[group].add(uid);
  }
  if (!hash) {
    meta.set(id, null);
    continue;
  }
  const data = fs.readFileSync(path.join(where, id + ".json"));
  assert.equal(createHash("sha256").update(data).digest("hex"), hash, id);
  const m = H.candidate(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(data));
  versions[m.version] = (versions[m.version] || 0) + 1;
  meta.set(id, m);
  sizes.set(id, data.length);
}
function evaluate(ids, group, stratum) {
  const out = {
    files: ids.length,
    all: 0,
    robot: 0,
    fps: 0,
    shape: 0,
    labels: 0,
    keys: 0,
    match: 0,
    labelsMatch: 0,
    rawWouldReject: 0,
    cameraKeys: 0,
  };
  let bits = "";
  for (let i = 0; i < ids.length; i++)
    for (let j = i + 1; j < ids.length; j++) {
      const a = meta.get(ids[i]),
        b = meta.get(ids[j]),
        v = H.changes(a, b);
      bits += v.match ? "1" : "0";
      out.all++;
      if (a.robot !== b.robot) continue;
      out.robot++;
      if (a.fps !== b.fps) continue;
      out.fps++;
      if (asString(a.raw.action.shape) !== asString(b.raw.action.shape)) continue;
      out.shape++;
      const n = a.raw.action.names,
        m = b.raw.action.names;
      const labels = !!(n && Object.keys(n).length && asString(n) === asString(m));
      if (labels) out.labels++;
      const names = (x) => Object.keys(x).sort();
      const images = (x) => names(x).filter((k) => k.startsWith("observation.image"));
      if (asString(names(a.raw)) === asString(names(b.raw))) out.keys++;
      if (asString(images(a.raw)) !== asString(images(b.raw))) out.cameraKeys++;
      if (v.match) {
        out.match++;
        out.labelsMatch += Number(labels);
        if (asString(a.raw) !== asString(b.raw)) out.rawWouldReject++;
      }
    }
  if (stratum === "main") assert.equal(bits, reference[group].outcomes, group);
  return out;
}
const result = {
  version: H.REV,
  unique: listing.length,
  retrieved: sizes.size,
  bytes: [...sizes.values()].reduce((a, b) => a + b, 0),
  versions,
  groups: {},
};
for (const group of ["official", "community", "holdout", "latest"]) {
  const scope = listing.filter((x) => group in x[4]).map((x) => x[0]);
  const valid = scope.filter((id) => meta.get(id));
  const eligible = valid.filter((id) => {
    const v = meta.get(id);
    return (
      v.supported &&
      !!v.robot &&
      !!v.raw.action &&
      (!["holdout", "latest"].includes(group) || !v.issues.includes("robot"))
    );
  });
  assert.deepEqual(eligible, reference[group].ids);
  const known = eligible.filter((id) => !meta.get(id).issues.includes("robot"));
  const byType = {};
  for (const r of [...new Set(eligible.map((id) => meta.get(id).robot))].sort()) {
    const all = eligible.filter((id) => meta.get(id).robot === r);
    if (all.length > 1) byType[r] = evaluate(all, group, "part");
  }
  result.groups[group] = {
    selected: scope.length,
    read: valid.length,
    publishers: publishers[group].size,
    v3: valid.filter((id) => meta.get(id).supported).length,
    main: evaluate(eligible, group, "main"),
    known: evaluate(known, group, "known"),
    byType,
  };
}
assert.equal(
  Object.values(result.groups).reduce((a, g) => a + g.main.all, 0),
  3936,
);
if (process.argv[3] === "--print") process.stdout.write(JSON.stringify(result, null, 2) + "\n");
else {
  assert.deepEqual(result, require("./summary.json"));
  console.log("224 sources, 221 digests, four sample counts and 3,936 group-pair outcomes verified.");
}
