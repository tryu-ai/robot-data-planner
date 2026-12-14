// SPDX-License-Identifier: Apache-2.0
// Node.js 20+, no installation. Read one trusted local meta directory.
"use strict";
const { Worker, isMainThread, workerData, parentPort } = require("node:worker_threads");
const fs = require("node:fs"),
  path = require("node:path");
const fail = () => {
  throw Error("folder");
};
function directory(p) {
  const s = fs.lstatSync(p);
  if (s.isSymbolicLink() || !s.isDirectory()) fail();
}
function entries(meta) {
  if (path.basename(meta) !== "meta") fail();
  directory(meta);
  const episodes = path.join(meta, "episodes");
  directory(episodes);
  const list = [];
  function push(p, name) {
    const stat = fs.lstatSync(p);
    if (!stat.isFile() || stat.isSymbolicLink() || list.length > 2048) fail();
    list.push({ p, name, size: stat.size });
  }
  push(path.join(meta, "info.json"), "info.json");
  for (const c of fs.readdirSync(episodes)) {
    if (c.startsWith(".") && !c.toLowerCase().endsWith(".parquet")) continue;
    if (!/^chunk-[0-9]{3,6}$/.test(c)) fail();
    const dir = path.join(episodes, c);
    directory(dir);
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f);
      if (!fs.lstatSync(p).isFile()) fail();
      if (f.toLowerCase().endsWith(".parquet")) push(p, "episodes/" + c + "/" + f);
    }
  }
  return list;
}
function load({ p, size }) {
  const fd = fs.openSync(p, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const s = fs.fstatSync(fd);
    if (!s.isFile() || size !== s.size) fail();
    const b = new Uint8Array(size);
    let n = 0;
    while (n < size) {
      const r = fs.readSync(fd, b, n, size - n, n);
      if (!r) fail();
      n += r;
    }
    if (fs.fstatSync(fd).size !== size) fail();
    return b.buffer;
  } finally {
    fs.closeSync(fd);
  }
}
async function check(meta) {
  const R = require("./src/reader.js"),
    T = require("./src/audit.js");
  const index = await R.read(entries(meta), load);
  const tested = T.audit(index);
  return T.summary(tested);
}
function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1 || args[0].startsWith("-")) {
    process.stderr.write("node check.cjs path/to/meta\n");
    process.exitCode = 2;
    return;
  }
  let done = false;
  const w = new Worker(__filename, {
    workerData: path.resolve(args[0]),
    resourceLimits: { maxOldGenerationSizeMb: 384 },
  });
  const timer = setTimeout(() => {
    finish(null);
    w.terminate();
  }, 120000);
  function finish(v) {
    if (done) return;
    done = true;
    clearTimeout(timer);
    if (!v) {
      process.stderr.write(
        "Could not check every required file. Use one regular local v3.0 meta directory. See README for limits.\n",
      );
      process.exitCode = 2;
    } else {
      process.stdout.write(JSON.stringify(v, null, 2) + "\n");
      process.exitCode = v.result === "aligned" ? 0 : 1;
    }
  }
  w.once("message", finish);
  w.once("error", () => finish(null));
  w.once("exit", () => finish(null));
}
if (isMainThread) {
  if (require.main === module) {
    try {
      main();
    } catch {
      process.stderr.write("Read unavailable. Check Node.js 20+ and folder permissions.\n");
      process.exitCode = 2;
    }
  }
} else {
  check(workerData)
    .then((v) => parentPort.postMessage(v))
    .catch(() => parentPort.postMessage(null));
}
