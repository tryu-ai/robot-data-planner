// SPDX-License-Identifier: Apache-2.0
"use strict";
// Consume only the study's own locally generated input list. Disallow paths outside its two working folders.
const { readFileSync } = require("node:fs"),
  check = require("node:assert/strict"),
  path = require("node:path");
const T = require("../src/track.js");
const base = path.resolve(process.argv[2] || ".");
const text = (p) => JSON.parse(readFileSync(path.join(base, p), "utf8"));
const rows = text("pairs/expected.json");
const cli = text("multi.json").results;
function body(name) {
  check.ok(/^(?:inputs|pairs)\/[a-z0-9-]+\.mp4$/.test(name));
  return new Blob([readFileSync(path.join(base, name))]);
}
async function run() {
  const ledger = [
    "source,id,decoded_first,shown_first,prefix_frames,suffix_frames,expected_at,clip_frames,clock_equal,whole_equal,packet_count,condition",
  ];
  check.equal(rows.length, cli.length);
  let label = null,
    source;
  for (const [j, x] of rows.entries()) {
    if (x.src !== label) {
      source = await T.parse(body(x.src));
      label = x.src;
    }
    const d = cli[j],
      clip = await T.parse(body(x.clip)),
      r = await T.locate(source, clip);
    check.equal(r.kind, "unique");
    const a = T.assess(r, x.expected, x.length);
    check.deepEqual(Array.from(r.position), x.observed);
    check.equal(a.first, d.first_source_frame);
    check.equal(a.time, x.aligned);
    check.equal(a.time, d.clock_equal);
    check.equal(a.complete, x.whole);
    check.equal(a.complete, d.whole_equal);
    check.equal(a.prefix, x.prefix);
    check.equal(a.prefix, d.prefix_equal);
    check.equal(a.delta === 0, x.first);
    check.equal(a.delta === 0, d.first_equal);
    check.equal(a.head, d.expected_at);
    check.equal(a.extra, x.actual - x.length);
    check.equal(
      a.head && a.tail ? "extra_both" : a.head ? "extra_head" : a.tail ? "extra_tail" : "exact",
      d.status,
    );
    check.ok(/^[a-z0-9-]+$/.test(x.tag) && Number.isInteger(x.ep));
    ledger.push(
      [
        x.tag,
        x.ep,
        d.first_source_frame,
        a.first,
        a.head,
        a.tail,
        d.expected_at,
        d.clip.frames,
        a.time,
        a.complete,
        r.position.length,
        d.status,
      ].join(","),
    );
  }
  process.stdout.write(ledger.join("\n") + "\n");
}
run().catch((err) => {
  process.stderr.write(String(err));
  process.exitCode = 1;
});
