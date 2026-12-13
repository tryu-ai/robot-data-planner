#!/usr/bin/env node
"use strict";
const fs = require("node:fs"),
  C = require("./flow.js"),
  O = require("./order.js");
const F = require("./offers.js");
function loadFile(filename, max) {
  const f = fs.openSync(filename, "r");
  let raw;
  try {
    const stat = fs.fstatSync(f);
    if (!stat.isFile() || stat.size > max) throw new C.PlanError("size");
    raw = Buffer.alloc(stat.size);
    let pos = 0;
    while (pos < raw.length) {
      const m = fs.readSync(f, raw, pos, raw.length - pos, null);
      if (!m) throw new C.PlanError("read");
      pos += m;
    }
    if (fs.readSync(f, Buffer.alloc(1), 0, 1, null)) throw new C.PlanError("read");
  } finally {
    fs.closeSync(f);
  }
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(raw);
}
const [filename, l, r, n, mode = "--summary", ...rest] = process.argv.slice(2);
const priced = mode === "--buy" || mode === "--quotes";
if (
  !filename ||
  !l ||
  !r ||
  !n ||
  rest.length !== Number(priced) ||
  !["--summary", "--stock", "--plan", "--proof", "--buy", "--quotes"].includes(mode)
) {
  process.stderr.write(
    "node plan.cjs cells.csv first_limit_percent second_limit_percent target [--summary|--stock|--plan|--proof|--buy prices.csv|--quotes prices.csv]\n",
  );
  process.exitCode = 2;
} else {
  try {
    const f = fs.openSync(filename, "r");
    let raw;
    try {
      const stat = fs.fstatSync(f);
      if (!stat.isFile() || stat.size > O.MAX) throw new C.PlanError("size");
      raw = Buffer.alloc(stat.size);
      let pos = 0;
      while (pos < raw.length) {
        const m = fs.readSync(f, raw, pos, raw.length - pos, null);
        if (!m) throw new C.PlanError("read");
        pos += m;
      }
      if (fs.readSync(f, Buffer.alloc(1), 0, 1, null)) throw new C.PlanError("read");
    } finally {
      fs.closeSync(f);
    }
    const inv = O.read(loadFile(filename, O.MAX));
    const p = O.percent(l),
      q = O.percent(r),
      target = O.units(n);
    const stock = C.solve(inv, p, q),
      order = O.order(inv, p, q, target);
    let txt;
    if (priced) {
      const offers = F.read(inv, loadFile(rest[0], 64000));
      const out = F.solve(inv, offers, p, q, target);
      if (mode === "--buy") txt = F.csv(inv, out);
      else
        txt =
          JSON.stringify(
            {
              target,
              fulfilled: out.fulfilled,
              withinTargetCaps: out.take,
              short: out.short,
              fromStock: out.fulfilled ? out.take - out.buy : null,
              purchase: out.fulfilled ? out.buy : null,
              minimumTicks: out.fulfilled ? out.cost : null,
            },
            null,
            2,
          ) + "\n";
    } else if (mode === "--plan") {
      if (order.blocker) throw new C.PlanError(order.blocker);
      txt = O.allocation(inv, order.used, order.extra);
    } else if (mode === "--stock") txt = O.allocation(inv, stock.last.selected);
    else if (mode === "--proof") txt = JSON.stringify(stock.trail, null, 2) + "\n";
    else
      txt =
        JSON.stringify(
          {
            axes: inv.place ? "site,collector" : "origin,day",
            raw: inv.total,
            firstOnly: stock.leftOnly,
            secondOnly: stock.rightOnly,
            initial: stock.initial.value,
            simultaneous: stock.best,
            target,
            firstSlots: order.net.f,
            secondSlots: order.net.g,
            existingTowardTarget: order.take,
            needAtLeast: order.need,
            feasibleWithFreshUnits: !order.blocker,
            blockedBy: order.blocker,
            minimumNewDates: order.blocker ? null : order.days,
          },
          null,
          2,
        ) + "\n";
    process.stdout.write(txt);
    process.exitCode = order.need ? 1 : 0;
  } catch (error) {
    process.stderr.write(
      (error instanceof C.PlanError ? error.message : "Could not read or solve this inventory") +
        "\n",
    );
    process.exitCode = 2;
  }
}
