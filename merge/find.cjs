// SPDX-License-Identifier: Apache-2.0
// One local input. Public identifiers only on stdout. Node 20+.
"use strict";
const fs = require("node:fs"),
  H = require("./src/header.js"),
  F = require("./src/finder.js");
const db = require("./study/find/catalog.json");
async function main(args) {
  if (args.length !== 1 || args[0].startsWith("-")) {
    process.stderr.write("node find.cjs path/to/meta/info.json\n");
    return 2;
  }
  const file = args[0],
    stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size > H.MAX) throw Error();
  const bytes = fs.readFileSync(file);
  if (stat.size !== bytes.length) throw Error();
  const m = H.candidate(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes));
  if (!m.supported || m.issues.length) {
    process.stderr.write("Lookup skipped. Check these fields or limits: " + m.issues.join(", ") + ".\n");
    return 2;
  }
  const found = F.lookup(db, await F.identify(m, bytes));
  process.stderr.write(
    "Local metadata only. Check the task, hardware, camera views, axes, files and rights before use.\n" +
      "References " +
      found.base +
      ", other matches " +
      found.exact.length +
      ", same file digest " +
      found.sameBytes.length +
      ", failed but worth inspecting camera keys " +
      found.possible.length +
      ".\n",
  );
  const text = F.shortlist(found);
  if (text) process.stdout.write(text);
  return text ? 0 : 1;
}
main(process.argv.slice(2))
  .then((v) => {
    process.exitCode = v;
  })
  .catch(() => {
    process.stderr.write(
      "Cannot check input. Use Node 20+ and one complete regular UTF-8 info.json up to 256 KiB.\n",
    );
    process.exitCode = 2;
  });
