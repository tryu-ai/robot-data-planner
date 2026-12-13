/* Buy-plan lower bounds. Any new units must be genuinely available. */
(function (root) {
  "use strict";
  const flow =
    typeof module !== "undefined" && module.exports ? require("./flow.js") : root.Coverage;
  const { PlanError, quota, DEN } = flow;
  const INPUT = "origin,day,units";
  const MAX = 1_000_000;
  function fromGrid(grid, unit = "episodes", side = "all") {
    if (!["episodes", "frames"].includes(unit) || !["all", "success", "failure"].includes(side))
      throw new PlanError("args");
    const at = unit === "episodes" ? 2 : 4;
    return flow.prepare(
      grid.map((x) => [
        x[0],
        x[1],
        (side === "failure" ? 0 : x[at]) + (side === "success" ? 0 : x[at + 1]),
      ]),
    );
  }
  function gridRows(s) {
    const [h, ...v] = s.trim().split(/\r?\n/);
    if (h !== "origin,day,success_episodes,failure_episodes,success_frames,failure_frames")
      throw new PlanError("header");
    return v.map((line, i) => {
      if (!/^S\d{2},D\d{3}(?:,[0-9]{1,8}){4}$/.test(line)) throw new PlanError("record", i + 2);
      const [a, b, ...ns] = line.split(",");
      return [a, b, ...ns.map(Number)];
    });
  }

  function read(input) {
    if (
      typeof input !== "string" ||
      input.length > MAX ||
      new TextEncoder().encode(input).length > MAX
    )
      throw new PlanError("size");
    input = input
      .replace(/^\uFEFF/, "")
      .replace(/\r\n/g, "\n")
      .replace(/\n$/, "");
    if (input.split("\n", 30002).length > 30001) throw new PlanError("size");
    const [h, ...v] = input.split("\n");
    const place = h === "site,collector,units";
    if (!place && h !== INPUT) throw new PlanError("header", 1);
    const seen = new Set();
    const items = v.map((line, i) => {
      if (
        !(
          place
            ? /^S[0-9]{1,6},C[0-9]{1,6},[1-9]\d{0,9}$/
            : /^S[0-9]{1,6},D[0-9]{1,6},[1-9]\d{0,9}$/
        ).test(line)
      )
        throw new PlanError("record", i + 2);
      const [a, b, n] = line.split(",");
      const key = a + "/" + b;
      if (seen.has(key)) throw new PlanError("repeated", i + 2);
      seen.add(key);
      return [a, b, +n];
    });
    return { ...flow.prepare(items), place };
  }

  function csv(inv) {
    return (
      [
        inv.place ? "site,collector,units" : INPUT,
        ...inv.rows.map((e) => [inv.left[e.left], inv.right[e.right], e.n].join(",")),
      ].join("\n") + "\n"
    );
  }

  function order(inv, p, q, target) {
    if (!Number.isSafeInteger(target) || target < 1 || target > flow.LIMIT)
      throw new PlanError("target");
    const net = flow.fixed(inv, p, q, target);
    const take = Math.min(target, net.value),
      need = target - take;
    let excess = net.value - take;
    const used = net.selected.map((v) => {
      const remove = Math.min(excess, v);
      excess -= remove;
      return v - remove;
    });
    const l = inv.left.map(() => 0),
      r = inv.right.map(() => 0);
    inv.rows.forEach((e, i) => {
      l[e.left] += used[i];
      r[e.right] += used[i];
    });
    const left = l.map((v, i) => ({
      alias: inv.left[i],
      used: v,
      room: net.f - v,
      fresh: 0,
      index: i,
    }));
    const spare = left.slice().sort((a, b) => b.room - a.room || a.index - b.index);
    const days = need === 0 ? 0 : !net.g ? null : Math.ceil(need / net.g);
    let blocker = null;
    if (!net.g || !net.f) blocker = "zero";
    else if (net.f * left.length < target) blocker = "few";
    const extra = [];
    if (inv.place && !blocker && net.g * r.length < target) blocker = "fewRight";
    if (inv.place && !blocker && need) {
      // Every site and collector combination is assumed available for new capture.
      const slots = r
        .map((v, i) => ({ alias: inv.right[i], index: i, room: net.g - v }))
        .sort((a, b) => b.room - a.room || a.index - b.index);
      let j = 0,
        pending = need;
      for (const x of spare) {
        let credit = Math.min(x.room, pending);
        x.fresh = credit;
        pending -= credit;
        while (credit) {
          while (j < slots.length && !slots[j].room) j++;
          if (j === slots.length) throw Error("collector capacity");
          const n = Math.min(credit, slots[j].room);
          extra.push({ alias: x.alias, collector: slots[j].alias, n });
          slots[j].room -= n;
          credit -= n;
        }
        if (!pending) break;
      }
      if (pending) throw Error("site capacity");
    } else if (!blocker && need) {
      const daySize = (d) => Math.floor(need / days) + Number(d <= need % days);
      let pending = need,
        day = 1,
        room = daySize(1);
      for (const x of spare) {
        if (!pending) break;
        let credit = Math.min(x.room, pending);
        x.fresh = credit;
        pending -= credit;
        while (credit) {
          if (!room) {
            day++;
            room = daySize(day);
          }
          const n = Math.min(credit, room);
          extra.push({ alias: x.alias, day, n });
          credit -= n;
          room -= n;
        }
      }
      if (pending || day !== days) throw Error("insufficient spare slots");
    }
    const plan = {
      target,
      net,
      take,
      need,
      days: inv.place ? null : days,
      blocker,
      extra,
      left,
      used,
    };
    validate(inv, p, q, plan);
    return plan;
  }
  function validate(inv, p, q, plan) {
    const left = Array(inv.left.length).fill(0),
      right = Array(inv.right.length).fill(0),
      freshDays = new Map();
    const groups = new Map(inv.left.map((k, i) => [k, i]));
    let count = 0,
      totalNew = 0;
    for (const [i, row] of inv.rows.entries()) {
      const n = plan.used[i];
      if (!Number.isSafeInteger(n) || n < 0 || n > row.n) throw Error("overstock");
      left[row.left] += n;
      right[row.right] += n;
      count += n;
    }
    for (const row of plan.extra) {
      const i = groups.get(row.alias);
      if (
        i === undefined ||
        !Number.isSafeInteger(row.n) ||
        row.n <= 0 ||
        (!inv.place && (!Number.isInteger(row.day) || row.day < 1 || row.day > plan.days))
      )
        throw Error("invalid additional row");
      left[i] += row.n;
      if (inv.place) {
        const j = inv.right.indexOf(row.collector);
        if (j < 0) throw Error("collector ID");
        right[j] += row.n;
      } else freshDays.set(row.day, (freshDays.get(row.day) || 0) + row.n);
      totalNew += row.n;
    }
    const f = quota(plan.target, p),
      g = quota(plan.target, q);
    if (
      left.some((v) => v > f) ||
      right.some((v) => v > g) ||
      [...freshDays.values()].some((v) => v > g)
    )
      throw Error("cap violation");
    if (
      count !== plan.take ||
      (!plan.blocker &&
        (count + totalNew !== plan.target ||
          totalNew !== plan.need ||
          (!inv.place && freshDays.size !== plan.days)))
    )
      throw Error("invalid order total");
    return true;
  }

  function allocation(inv, selected, extra = []) {
    const header = inv.place
      ? "status,site,collector,available,selected"
      : "status,origin,day,available,selected";
    const rows = inv.rows.map((e, i) =>
      ["existing", inv.left[e.left], inv.right[e.right], e.n, selected[i]].join(","),
    );
    for (const x of extra)
      rows.push(["new", x.alias, inv.place ? x.collector : "NEXT" + x.day, 0, x.n].join(","));
    return [header, ...rows].join("\n") + "\n";
  }
  function percent(s) {
    if (!/^(?:0|[1-9]\d?|100)(?:\.\d{1,2})?$/.test(s)) throw new PlanError("percent");
    const [a, b = ""] = s.split(".");
    const x = +a * 100 + Number(b.padEnd(2, "0"));
    if (x < 1 || x > DEN) throw new PlanError("percent");
    return x;
  }
  function units(s) {
    if (!/^[1-9]\d{0,9}$/.test(s) || +s > flow.LIMIT) throw new PlanError("target");
    return +s;
  }
  const api = Object.freeze({
    read,
    order,
    validate,
    percent,
    units,
    allocation,
    gridRows,
    fromGrid,
    csv,
    MAX,
  });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Orders = api;
})(globalThis);
