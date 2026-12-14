// SPDX-License-Identifier: Apache-2.0
"use strict";
// Node 20+, local files only. No module installation. No downloads.
const fs = require("node:fs"),
  H = require("./src/header.js");
function main(args) {
  const summary = args.includes("--json"),
    detail = args.includes("--details");
  const files = args.filter((x) => x !== "--json" && x !== "--details");
  if (files.length < 2 || files.length > H.LIMIT || files.some((x) => x.startsWith("-"))) {
    process.stderr.write(
      "node check.cjs [--json] [--details] A/info.json B/info.json ... (2–24 regular files)\n",
    );
    return 2;
  }
  const list = [];
  for (const [index, file] of files.entries()) {
    try {
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.size > H.MAX) throw Error();
      const b = fs.readFileSync(file);
      if (b.length !== stat.size) throw Error();
      list.push(H.candidate(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(b)));
    } catch {
      process.stderr.write(
        "Cannot read input " +
          (index + 1) +
          ". Use a regular, complete UTF-8 info.json up to 256 KiB.\n",
      );
      return 2;
    }
  }
  const out = H.publicSummary(list, detail);
  if (summary || detail) process.stdout.write(JSON.stringify(out, null, 2) + "\n");
  else {
    console.log("Metadata only ·", out.state);
    console.log(out.pairs, "matching pairs across", out.total, "checked pairs.");
    console.log(
      "Groups (positions start at 1):",
      out.clusters.map((g) => g.map((i) => i + 1).join("+")).join(" | ") || "none",
    );
    if (out.unsupported.length)
      console.log("Version outside scope:", out.unsupported.map((i) => i + 1).join(", "));
    out.issues.forEach((a, i) => {
      if (a.length) console.log("Inspect", i + 1, a.join(", "));
    });
    for (const p of out.compared)
      if (p.match === false) console.log(p.pair.map((i) => i + 1).join(" vs "), p.reasons.join(", "));
    console.log(out.scope);
  }
  return out.state === "match" ? 0 : out.state === "different" ? 1 : 2;
}
try {
  process.exitCode = main(process.argv.slice(2));
} catch {
  process.stderr.write("Cannot complete the comparison.\n");
  process.exitCode = 2;
}
