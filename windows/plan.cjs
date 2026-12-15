#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
"use strict";
const C = require("./src/core.js"),
  fs = require("node:fs");
const help = `Usage (Node 22+)
  node plan.cjs --sample [options]
  node plan.cjs spans.csv --width 30 [options]
  node plan.cjs flags.parquet --width 30 --field observation.hands.valid --rule both

--width N        Consecutive frame slots per clip. Required for your own input.
--budget N|max   Maximum previously qualifying grid clips to replace. Default 0.
--pin 0,4,8      Keep every qualifying grid clip in these steps.
--format report|clips|changes|gaps|review   Print JSON or CSV to stdout. Default report.
--rule any|both|left|right   Per-frame rule for the sample and observation.hands.valid.
--direct         Also require 21 joint flags of 1 on each counted hand (Arete schema).
--field NAME     Required for a Parquet file. Other scalar flags need --rule one or zero.
--help           Show this message.

All local frame indices are zero-based. 'until' is excluded. One table per call.
The reference grid starts at frame 0 of each step. No file is cut, edited or removed.
Sample data and attribution: study/README.md and NOTICE.
`;
function int(s, cap, min = 0) {
  if (typeof s !== "string" || !/^(0|[1-9]\d{0,9})$/.test(s)) C.fail("arguments");
  return C.natural(Number(s), cap, 0, min);
}
function parse(args) {
  let target;
  const opts = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--direct") {
      if (opts.direct) C.fail("arguments");
      opts.direct = true;
      continue;
    }
    if (a === "--sample" || !a.startsWith("-")) {
      if (target !== undefined || !a) C.fail("input");
      target = a;
      continue;
    }
    if (
      !["--width", "--budget", "--pin", "--field", "--rule", "--format"].includes(a) ||
      i + 1 === args.length ||
      Object.hasOwn(opts, a) ||
      !args[i + 1] ||
      args[i + 1].startsWith("--")
    )
      C.fail("arguments");
    opts[a] = args[++i];
  }
  if (target === undefined) C.fail("input");
  const sample = target === "--sample",
    parquet = !sample && /\.parquet$/i.test(target);
  if (!sample && !parquet && !/\.csv$/i.test(target)) C.fail("input");
  if (parquet !== Boolean(opts["--field"]) || (!sample && !parquet && opts["--rule"]))
    C.fail("arguments");
  const width = sample && !opts["--width"] ? 30 : int(opts["--width"], C.limits.width, 1);
  const pin = opts["--pin"] ? opts["--pin"].split(",").map((s) => int(s, C.limits.id)) : [];
  if (pin.length !== new Set(pin).size) C.fail("arguments");
  const budget = opts["--budget"] === "max" ? "max" : int(opts["--budget"] ?? "0", C.limits.total);
  const format = opts["--format"] ?? "report";
  if (!["report", "clips", "changes", "gaps", "review"].includes(format)) C.fail("arguments");
  const field = opts["--field"];
  if (parquet && field !== "observation.hands.valid" && !opts["--rule"]) C.fail("arguments");
  const rule = sample || parquet ? (opts["--rule"] ?? "any") : "csv";
  const direct = !!opts.direct;
  if (direct && !sample && field !== "observation.hands.valid") C.fail("arguments");
  return { target, sample, parquet, width, pin, budget, format, field, rule, direct };
}

async function main(args) {
  if (args.length === 1 && args[0] === "--help") {
    process.stdout.write(help);
    return;
  }
  const o = parse(args);
  let rows;
  if (o.sample) rows = C.example(require("./study/steps.json"), o.rule, o.direct ? "direct" : "mask");
  else {
    const st = fs.lstatSync(o.target);
    if (!st.isFile() || st.isSymbolicLink()) C.fail("file");
    if (o.parquet)
      rows = (
        await require("./src/parquet.js").read(await fs.openAsBlob(o.target), o.field, o.rule, o.direct)
      ).rows;
    else {
      if (st.size > C.limits.text) C.fail("size");
      rows = C.csv(new TextDecoder("utf-8", { fatal: true }).decode(fs.readFileSync(o.target))).rows;
    }
  }
  const plan = C.analyze(rows, o.width, o.pin);
  const choice = C.pick(plan, o.budget === "max" ? plan.limit : o.budget);
  if (o.format === "review") process.stdout.write(C.tradeoffs(plan));
  else if (o.format === "gaps") process.stdout.write(C.toCSV(rows));
  else if (o.format === "clips" || o.format === "changes")
    process.stdout.write(C.emit(plan, choice, o.format === "changes"));
  else
    process.stdout.write(
      JSON.stringify(
        {
          version: 1,
          source: o.sample ? "sample" : o.parquet ? "parquet" : "csv",
          rule: o.rule,
          requireAllJoints: o.direct,
          width: o.width,
          pins: o.pin,
          clock: "frame_index [from,until) per step",
          steps: plan.steps.length,
          counts: plan.summary,
          plan: choice,
          minimumBudgetForAllUnpinnedGains: plan.limit,
          note: "Counts refer to supplied rows only. Frame eligibility does not verify action completeness or quality.",
        },
        null,
        2,
      ) + "\n",
    );
}
if (require.main === module) {
  main(process.argv.slice(2)).catch((e) => {
    const reason = /^[A-Za-z]+$/.test(e.reason) ? e.reason : "read";
    process.stderr.write(
      "No output. Check " +
        reason +
        (Number.isSafeInteger(e.line) && e.line > 0 ? " at row " + e.line : "") +
        ". See --help and README.md.\n",
    );
    process.exitCode = 1;
  });
}
module.exports = { parse, main };
