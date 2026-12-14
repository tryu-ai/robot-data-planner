// SPDX-License-Identifier: Apache-2.0
"use strict";
const { once } = require("node:events");
const card = require("../src/card.js");
async function main() {
  for (let k = 0; k < 120; k++) {
    if (!process.stdout.write(Buffer.from(card.frame(k)))) await once(process.stdout, "drain");
  }
}
main().catch(() => {
  process.exitCode = 1;
});
