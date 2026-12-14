// SPDX-License-Identifier: Apache-2.0
"use strict";
// Find consecutive samples. No averaging, gap interpolation or causal labels.
// The only retained positions are numeric episode, channel, first and length.
const ZeroRuns = (() => {
  const cap = 120000;
  function error(reason) {
    const e = Error(reason);
    e.reason = reason;
    throw e;
  }
  const pos = (v, limit) => {
    if (!Number.isSafeInteger(v) || v < 1 || v > limit) error("size");
    return v;
  };
  const fresh = (d, n) => new Float64Array(d).fill(n);
  function scan({ fps, axes, episodes, frames }) {
    pos(fps, 1000);
    pos(axes, 64);
    pos(episodes, 30000);
    pos(frames, 5000000);
    if (episodes * axes > 250000 || frames * axes > 60000000) error("size");
    let id = -1,
      local = 0,
      total = 0,
      finished = false;
    const rows = [];
    // Hints from observed extrema, recomputed from the same numeric values.
    // E = zero at either state endpoint, command range excludes zero.
    const leads = new Array(axes).fill(0);
    const spans = new Array(axes).fill(0);
    const unchanging = new Array(axes).fill(0);
    const al = fresh(axes, Infinity),
      ah = fresh(axes, -Infinity);
    const sl = fresh(axes, Infinity),
      sh = fresh(axes, -Infinity);
    const hits = fresh(axes, 0),
      run = fresh(axes, 0),
      longest = fresh(axes, 0),
      first = fresh(axes, 0);
    const minZeroAction = fresh(axes, Infinity),
      maxZeroAction = fresh(axes, -Infinity);
    const runMin = fresh(axes, Infinity),
      runMax = fresh(axes, -Infinity),
      runChanges = fresh(axes, 0);
    function flush() {
      if (!local) return;
      for (let i = 0; i < axes; i++) {
        const edge = Number((sl[i] === 0 || sh[i] === 0) && (al[i] > 0 || ah[i] < 0));
        leads[i] += edge;
        spans[i] += Number(sl[i] <= 0 && sh[i] >= 0);
        unchanging[i] += Number(sl[i] === sh[i]);
        if (!hits[i]) continue;
        if (rows.length >= cap) error("size");
        // [episode, axis, episode length, zeros, longest, first start,
        //  action varies in episode, endpoint hint, action varies during longest,
        //  action varies across zero samples]
        rows.push([
          id,
          i,
          local,
          hits[i],
          longest[i],
          first[i],
          Number(al[i] !== ah[i]),
          edge,
          runChanges[i],
          Number(minZeroAction[i] !== maxZeroAction[i]),
        ]);
      }
      local = 0;
      al.fill(Infinity);
      ah.fill(-Infinity);
      sl.fill(Infinity);
      sh.fill(-Infinity);
      minZeroAction.fill(Infinity);
      maxZeroAction.fill(-Infinity);
      for (const a of [hits, run, longest, first, runChanges]) a.fill(0);
    }
    function add(ep, t, ix, a, s) {
      if (
        finished ||
        !Number.isSafeInteger(ep) ||
        ep < 0 ||
        !Number.isSafeInteger(t) ||
        t < 0 ||
        ix !== total
      )
        error("order");
      if (ep !== id) {
        if (ep !== id + 1 || t !== 0) error("order");
        flush();
        id = ep;
      }
      if (t !== local) error("order");
      if (ep >= episodes || total >= frames) error("excess");
      if (a?.length !== axes || s?.length !== axes) error("axes");
      for (let i = 0; i < axes; i++) {
        const u = a[i],
          v = s[i];
        if (!Number.isFinite(u) || !Number.isFinite(v)) error("values");
        if (u < al[i]) al[i] = u;
        if (u > ah[i]) ah[i] = u;
        if (v < sl[i]) sl[i] = v;
        if (v > sh[i]) sh[i] = v;
        if (v !== 0) {
          run[i] = 0;
          continue;
        }
        if (!run[i]) {
          runMin[i] = u;
          runMax[i] = u;
        } else {
          runMin[i] = Math.min(runMin[i], u);
          runMax[i] = Math.max(runMax[i], u);
        }
        hits[i]++;
        run[i]++;
        minZeroAction[i] = Math.min(minZeroAction[i], u);
        maxZeroAction[i] = Math.max(maxZeroAction[i], u);
        if (run[i] > longest[i]) {
          longest[i] = run[i];
          first[i] = local + 1 - run[i];
          runChanges[i] = Number(runMin[i] !== runMax[i]);
        }
      }
      total++;
      local++;
    }
    function finish() {
      if (finished || total !== frames || id + 1 !== episodes) error("short");
      flush();
      finished = true;
      return { fps, axes, episodes, frames, rows, leads, spans, unchanging };
    }
    return { add, finish };
  }
  function test(t, fps, r) {
    if (t === "frame") return r[4] > 0;
    if (t === "second") return r[4] >= fps;
    if (t === "ten") return r[4] >= 10 * fps;
    if (t === "whole") return r[3] === r[2];
    error("threshold");
  }
  function select(data, level = "second", axis = -1) {
    if (!Number.isInteger(axis) || axis < -1 || axis >= data.axes) error("axes");
    const ids = new Set(),
      list = [];
    let entirely = 0,
      edgeHits = 0,
      moving = 0,
      zeros = 0,
      runChanging = 0,
      peak = 0;
    const sum = (values) => (axis === -1 ? values.reduce((a, b) => a + b, 0) : values[axis]);
    for (const row of data.rows) {
      if ((axis !== -1 && row[1] !== axis) || !test(level, data.fps, row)) continue;
      list.push(row);
      ids.add(row[0]);
      moving += row[6];
      edgeHits += row[7];
      runChanging += row[8];
      entirely += Number(row[2] === row[3]);
      zeros += row[3];
      peak = Math.max(peak, row[4]);
    }
    const n = list.length;
    return {
      list,
      counts: {
        pairs: data.episodes * (axis < 0 ? data.axes : 1),
        matches: n,
        episodesWithMatch: ids.size,
        fullEpisode: entirely,
        partial: n - entirely,
        actionVaries: moving,
        actionVariesInLongest: runChanging,
        longestSamples: peak,
        zeroSamplesWithinMatches: zeros,
        endpointHints: sum(data.leads),
        endpointHits: edgeHits,
        endpointMissed: n - edgeHits,
        intervalIncludesZero: sum(data.spans),
        constantState: sum(data.unchanging),
      },
    };
  }
  function summary(d, source = "input") {
    const levels = {};
    for (const criterion of ["frame", "second", "ten", "whole"])
      levels[criterion] = select(d, criterion).counts;
    return {
      format: "lerobot-zero-runs/1",
      source: source === "example" ? "example" : "input",
      header: { axes: d.axes, episodes: d.episodes, frames: d.frames, fps: d.fps },
      levels,
      scope:
        "One match per episode and channel. Exact zeros at nominal fps. No diagnosis, time alignment, video or training validation.",
    };
  }
  return { scan, select, summary, error };
})();
if (typeof module !== "undefined" && module.exports) module.exports = ZeroRuns;
