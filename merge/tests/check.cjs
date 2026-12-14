// SPDX-License-Identifier: Apache-2.0
// Offline. Only fabricated headers enter the CLI or network stubs.
"use strict";
const { test } = require("node:test");
const a = require("node:assert/strict");
const { mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { spawnSync } = require("node:child_process");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const H = require("../src/header.js"),
  P = require("../src/hub.js"),
  examples = require("../src/sample.js");
const [x, y, z, w] = examples();
const conv = (v) => H.candidate(JSON.stringify(v));
const A = conv(x);
const changed = (f) => {
  const v = structuredClone(x);
  f(v);
  return v;
};
const pair = (f) => H.changes(A, conv(changed(f)));
const wrist = (v) => v.features["observation.images.wrist"];
const reject = (s, code) => a.throws(() => H.candidate(s), { code });

test("normalized groups, unsupported versions and zero-based positions", () => {
  const list = examples().map(conv);
  a.deepEqual(H.groups(list), {
    clusters: [[0, 1], [2], [3]],
    unsupported: [],
    pairs: 1,
    total: 6,
    blocked: 5,
    supported: 4,
  });
  a.deepEqual(H.groups(list.reverse()).clusters, [[2, 3], [0], [1]]);
  const out = H.publicSummary([conv(x), conv({ codebase_version: "v2.1" }), conv(y)]);
  a.equal(out.state, "unchecked");
  a.equal(out.total, 1);
  a.deepEqual(out.unsupported, [1]);
  a.deepEqual(
    out.compared.map((r) => r.match),
    [null, true, null],
  );
  a.throws(() => H.groups(new Array(H.LIMIT + 1).fill(A)), { code: "limit" });
  a.equal(H.groups(new Array(H.LIMIT).fill(A)).pairs, 276);
  a.equal(H.publicSummary([A, A]).state, "match");
});
test("a match says nothing about file paths, rights or task semantics", () => {
  const d = pair((v) => {
    v.total_frames = 133;
    v.total_episodes = 4;
    v.license = "different";
    v.tasks = ["invented"];
    v.data_path = "none";
    v.video_path = "none";
  });
  a.equal(d.match, true);
  for (const [f, code] of [
    [(v) => (v.robot_type = null), "robot"],
    [(v) => (v.robot_type = "unknown"), "robot"],
    [(v) => (v.total_frames = 0), "count"],
    [(v) => delete v.features.task_index, "system"],
    [(v) => delete v.features.action, "action"],
    [(v) => delete v.features.action.names, "labels"],
    [(v) => (v.storage_format = "alternative"), "backend"],
  ]) {
    const k = conv(changed(f));
    a.ok(k.issues.includes(code));
    a.equal(H.publicSummary([k, k]).state, "review");
  }
});
test("blocking changes, including swaps at fixed shape", () => {
  for (const [f, code] of [
    [(v) => (v.fps = 20), "fps"],
    [(v) => (v.robot_type = "Other"), "robot"],
    [(v) => (wrist(v).dtype = "image"), "dtype"],
    [(v) => (wrist(v).shape[1] = 480), "shape"],
    [(v) => (wrist(v).info["video.fps"] = 17), "rate"],
    [(v) => (wrist(v).info["video.codec"] = "h264"), "detail"],
    [(v) => (wrist(v).info["video.pix_fmt"] = "gray"), "detail"],
    [(v) => (wrist(v).info["depth.max"] = 42), "depth"],
    [(v) => wrist(v).names.reverse(), "names"],
    [(v) => v.features["observation.state"].names.reverse(), "axes"],
    [(v) => delete v.features.timestamp, "key"],
    [(v) => delete v.features["observation.images.wrist"], "camera"],
  ]) {
    const d = pair(f);
    a.equal(d.match, false);
    a.equal(d.differences[0].kind, code);
  }
  a.deepEqual(
    H.changes(A, conv(z)).differences.map((r) => r.path),
    [
      ["features", "action", "names", 2],
      ["features", "action", "names", 3],
    ],
  );
  const cam = H.changes(A, conv(w)).differences;
  a.equal(cam.length, 2);
  a.equal(cam[0].right, "present");
  a.equal(cam[1].left, "present");
  a.equal(H.changes(A, conv(y)).exceptions[0].kind, "encoder");
});
test("six encoder settings are ignored under info only", () => {
  for (const key of ["g", "crf", "preset", "fast_decode", "extra_options", "video_backend"]) {
    const d = pair((v) => (wrist(v).info["video." + key] = 123));
    a.equal(d.match, true);
    a.equal(d.ignored, 1);
    a.equal(pair((v) => (wrist(v).video_info = { ["video." + key]: 123 })).match, false);
    a.equal(pair((v) => (wrist(v).info[key] = 123)).match, false);
  }
  a.ok(pair((v) => (v.features = Object.fromEntries(Object.entries(v.features).reverse()))).match);
  a.ok(pair((v) => (wrist(v).info.is_depth_map = 0)).match);
});
test("legacy depth markers, inherited keys and non-mutating comparisons", () => {
  const forms = [
    (v) => (v.info.is_depth_map = true),
    (v) => (v.info["video.is_depth_map"] = true),
    (v) => (v.video_info = { "video.is_depth_map": true }),
  ];
  const ds = forms.map((fn) => conv(changed((v) => fn(wrist(v)))));
  const start = JSON.stringify(ds);
  for (const d of ds) {
    a.equal(H.changes(A, d).match, false);
    a.equal(H.changes(ds[0], d).match, true);
  }
  a.equal(start, JSON.stringify(ds));
  const odd = pair((v) =>
    Object.defineProperty(v.features, "__proto__", { value: v.features.action, enumerable: true }),
  );
  a.equal(odd.match, false);
  a.equal(Object.prototype.dtype, undefined);
  const ch = pair(
    (v) =>
      (v.features.action.custom = Object.fromEntries([
        ["constructor", 55],
        ["__proto__", "literal"],
      ])),
  );
  a.equal(ch.match, false);
});
test("ambiguity and parser bounds", () => {
  const s = JSON.stringify(x);
  a.equal(H.candidate("\ufeff" + s).signature, A.signature);
  reject(s.replace('"fps"', '"f\\u0070s":20,"fps"'), "duplicate");
  reject(s + " trailing", "json");
  reject("[]", "schema");
  reject(" ".repeat(H.MAX + 1), "size");
  reject("例".repeat(H.MAX / 2), "size");
  reject(s.replace('"video.crf":24', '"video.crf":1e999'), "number");
  reject(s.replace('"video.crf":24', '"video.crf":9007199254740993'), "number");
  reject('{"nested":' + "[".repeat(34) + "0" + "]".repeat(34) + "}", "complex");
  for (const [f, code] of [
    [(v) => (v.fps = "30"), "fps"],
    [(v) => (v.fps = 0), "fps"],
    [(v) => delete v.robot_type, "robot"],
    [(v) => (v.features.action.shape = [0]), "feature"],
    [(v) => (v.features.action.names = "x"), "feature"],
    [(v) => (wrist(v).info.is_depth_map = "false"), "depth"],
    [(v) => (wrist(v).video_info = []), "feature"],
    [(v) => delete v.features, "schema"],
    [(v) => delete v.codebase_version, "version"],
  ])
    reject(JSON.stringify(changed(f)), code);
});
test("large reports are explicit about truncation", () => {
  const v = changed((v) => (v.features.action.names = Array(150).fill("sensitive")));
  const d = H.changes(A, conv(v));
  a.equal(d.differences.length, 128);
  a.equal(d.total, 150);
  const summary = H.publicSummary([A, conv(v)]);
  a.equal(summary.compared[0].truncated, true);
  a.doesNotMatch(JSON.stringify(summary), /sensitive|demo_arm|wrist|shoulder/);
});

test("only public IDs, pinned commits and exact homepages", () => {
  const sha = "7".repeat(40);
  const ids = P.parse("owner/one@" + sha + "\n https://huggingface.co/datasets/owner/two/");
  a.equal(ids[0].version, sha);
  a.equal(ids[1].version, "main");
  a.equal(ids[0].url, "https://huggingface.co/datasets/owner/one/raw/" + sha + "/meta/info.json");
  for (const s of [
    "one",
    "me/../two",
    "https://example.org/datasets/me/x",
    "me/x?param=1",
    "me/x#fragment",
    "me/x@main",
    "me/x.git",
    "me/x@mail.invalid",
    "me/three/tree/main",
    "user%20/user",
    "hf_" + "z".repeat(26) + "/data",
    "me/x,me/x",
    " ".repeat(4097),
  ])
    a.throws(() => P.parse(s));
  a.throws(() => P.parse(Array.from({ length: 13 }, (_, i) => "me/" + i).join(" ")), { code: "many" });
});
test("public read bounds, revision, credentials and referrer", async () => {
  const sha = "7".repeat(40);
  const signal = new AbortController().signal;
  const fetcher =
    (body, headers = {}, status = 200, redirected = false) =>
    async (url, opts) => {
      a.equal(opts.method, "GET");
      a.equal(opts.mode, "cors");
      a.equal(opts.redirect, "error");
      a.equal(opts.credentials, "omit");
      a.equal(opts.referrerPolicy, "no-referrer");
      a.equal(opts.body, undefined);
      a.equal(opts.headers, undefined);
      const r = new Response(body, { headers, status });
      Object.defineProperties(r, { url: { value: url }, redirected: { value: redirected } });
      return r;
    };
  const get = (load) => P.get("a/b@" + sha, signal, load, H);
  const r = await get(fetcher(JSON.stringify(x), { "x-repo-commit": sha }));
  a.equal(r.data.signature, A.signature);
  a.equal(r.commit, sha);
  for (const [request, code] of [
    [fetcher("abc", { "x-repo-commit": "0".repeat(40) }), "commit"],
    [fetcher("abc", { "content-length": H.MAX + 1 }), "size"],
    [fetcher("x".repeat(H.MAX + 1)), "size"],
    [fetcher(Uint8Array.of(255)), "json"],
    [fetcher("wrong", {}, 200, true), "load"],
    [fetcher("", {}, 429), "rate"],
    [fetcher("", {}, 403), "missing"],
    [fetcher("", {}, 502), "load"],
  ])
    await a.rejects(get(request), { code });
  const ctl = new AbortController();
  ctl.abort();
  await a.rejects(
    P.get("a/b", ctl.signal, () => a.fail("no call"), H),
    { code: "cancel" },
  );
});
test("CLI local-only output and exit codes", () => {
  const root = mkdtempSync(join(tmpdir(), "robot-meta-"));
  try {
    const input = [
      x,
      y,
      z,
      w,
      { codebase_version: "v2.1" },
      { ...x, robot_type: null },
      Uint8Array.of(255),
    ].map((v, i) => {
      const f = join(root, "private-client" + i + ".json");
      writeFileSync(f, v instanceof Uint8Array ? v : JSON.stringify(v));
      return f;
    });
    const run = (status, ...args) => {
      const p = spawnSync(process.execPath, [join(__dirname, "../check.cjs"), ...args], {
        encoding: "utf8",
      });
      a.equal(p.status, status, p.stderr);
      a.doesNotMatch(p.stdout + p.stderr, /private-client/);
      return p.stdout;
    };
    const [f, g, h, j, k, u, m] = input;
    run(0, f, g);
    run(1, f, h);
    run(2, f, k);
    run(2, u, u);
    run(2, f, m);
    run(2, f);
    run(2, ...new Array(25).fill(g));
    const d = run(1, "--json", f, j, h);
    a.equal(JSON.parse(d).state, "different");
    a.doesNotMatch(d, /demo_arm|wrist|gripper/);
    a.match(run(1, "--details", f, h), /elbow/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
