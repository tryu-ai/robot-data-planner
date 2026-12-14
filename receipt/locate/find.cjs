// SPDX-License-Identifier: Apache-2.0
// Node 20+. Read-only. The CLI never contacts the Hub.
"use strict";
const { Worker, isMainThread, parentPort, workerData } = require("node:worker_threads");
const path = require("node:path");
const H = require("../check.cjs");
const L = require("./src/locations.js");
const R = require("./src/read.js");
const example = require("./src/public.js");
const usage =
  "node find.cjs ( --example | --before | --after | DATASET_ROOT | --data DATA_DIR ) [ IDS | --csv ]\nExamples: --example 3    ./copy 0,3-5    --data ./copy/data --csv\n";
const errors = {
  selection: "Use comma-separated non-negative IDs or inclusive ranges, at most 5000 IDs.",
  unknown: "At least one ID is absent from the supplied index and files. No selection printed.",
  conflict: "Episode index conflicts. Check it first, or scan only the data folder with --data.",
  template: "Requires the standard v3.0 data path template. Try --data for an ID-only scan.",
  size: "The selected files exceed a supported size, row or request limit.",
  folder: "Check folder structure. Use a regular local copy without symbolic links.",
  timeout: "Scan stopped after five minutes. No result.",
  read: "Could not verify the input. Check v3.0, integer columns, sizes and file access.",
};
async function output({ mode, root, choice }) {
  let res;
  let target;
  if (["example", "before", "after"].includes(mode)) {
    const data = example.variant(
      require("./study/map.json"),
      require("./study/versions.json"),
      mode === "example" ? "inline" : mode,
    );
    target = example.target(data.sha);
    res = example.expand(data);
  } else {
    H.directory(root);
    const meta = mode === "root" ? H.entries(path.join(root, "meta")) : null;
    const parts = H.frameFiles(mode === "root" ? path.join(root, "data") : root);
    res = await R.scan({ meta, parts }, H.load);
  }
  if (choice === "--csv") return L.csv(res.rows);
  if (choice !== null) {
    const items = new Map(res.rows.map((r) => [r.id, r]));
    return L.csv(L.choose(choice, items).map((id) => items.get(id)));
  }
  return (
    JSON.stringify(
      {
        format: "episode-locations/1",
        source: target
          ? target.name + "@" + target.sha
          : mode === "root"
            ? "supplied folders"
            : "supplied frame files only",
        listed_episodes: res.declared,
        listed_frames: res.expectedFrames,
        supplied_files: res.files.length,
        supplied_bytes: res.totalBytes,
        observed_ids: res.found,
        observed_rows: res.frames,
        meta_read_bytes: res.metaBytes,
        frame_table_read_bytes: res.bytes,
        counts: res.counts,
        scope:
          "Only selected files and integer ID columns. Counts describe observations, never completeness, media or training.",
      },
      null,
      2,
    ) + "\n"
  );
}
function parse(args) {
  const raw = [...args];
  let mode = "root",
    root = null;
  if (["--example", "--before", "--after"].includes(raw[0])) {
    mode = raw.shift().slice(2);
  } else {
    if (raw[0] === "--data") {
      raw.shift();
      mode = "data";
    }
    if (!raw[0] || raw[0].startsWith("-")) return null;
    root = path.resolve(raw.shift());
  }
  if (raw.length > 1 || raw[0] === "" || (raw[0]?.startsWith("-") && raw[0] !== "--csv")) return null;
  return { mode, root, choice: raw[0] ?? null };
}
function main() {
  const args = parse(process.argv.slice(2));
  if (!args) {
    process.stderr.write(usage);
    process.exitCode = 2;
    return;
  }
  const w = new Worker(__filename, {
    workerData: args,
    resourceLimits: { maxOldGenerationSizeMb: 512 },
  });
  let done = false;
  const timer = setTimeout(() => finish({ error: "timeout" }), 300000);
  function finish(result) {
    if (done) return;
    done = true;
    clearTimeout(timer);
    w.terminate();
    if (typeof result?.text === "string") process.stdout.write(result.text);
    else {
      process.stderr.write(
        (Object.hasOwn(errors, result?.error) ? errors[result.error] : errors.read) + "\n",
      );
      process.exitCode = 2;
    }
  }
  w.once("message", finish);
  w.once("exit", () => finish(null));
  w.once("error", () => finish(null));
}
if (require.main === module) {
  if (isMainThread) {
    try {
      main();
    } catch {
      process.stderr.write(errors.read + "\n");
      process.exitCode = 2;
    }
  } else
    output(workerData)
      .then((text) => parentPort.postMessage({ text }))
      .catch((e) =>
        parentPort.postMessage({ error: e?.reason || (e?.message === "folder" ? "folder" : "read") }),
      );
}
module.exports = { parse, output };
