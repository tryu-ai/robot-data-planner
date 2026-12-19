/* Row lookup only. No cameras, coordinates, task text, or user identifiers. */
"use strict";

const RowLookup = (() => {
  const width = 93;
  const numberOfEpisodes = 95658;
  const single = "71da9dcba338f53889907ac5762a2ebc6c2e55ff";
  const firstExtra = 86;
  const limit = 156;

  // A literal list only. Reject partial parses, repeated IDs and coerced numbers.
  function parse(raw, files = false) {
    if (typeof raw !== "string" || raw.length > 1500000) throw Error("tooLong");
    let s = raw.trim();
    if (!s) throw Error("noIDs");
    if (s[0] === "[") {
      if (s.at(-1) !== "]") throw Error("syntax");
      s = s.slice(1, -1).trim();
    }
    if (!s) throw Error("noIDs");
    if (/(^|[,，])\s*([,，]|$)/u.test(s)) throw Error("syntax");
    const items = s.replace(/[,，]/gu, " ").trim().split(/\s+/u);
    const cap = files ? limit : numberOfEpisodes;
    const taken = new Uint8Array(cap),
      list = [];
    for (const item of items) {
      if (!/^[0-9]{1,6}$/.test(item)) throw Error("syntax");
      const id = Number(item);
      if (id < (files ? firstExtra : 0) || id >= cap) throw Error("outside");
      if (taken[id]) throw Error("duplicate");
      taken[id] = 1;
      list.push(id);
    }
    return list.sort((a, b) => a - b);
  }
  function seq(n, offset = 0) {
    return Array.from({ length: n }, (_, i) => i + offset);
  }
  function above(ends, point) {
    let i = 0,
      j = ends.length;
    while (i < j) {
      const k = (i + j) >>> 1;
      if (ends[k] <= point) i = k + 1;
      else j = k;
    }
    return i;
  }
  function cumulative(widths) {
    let p = 0;
    return Int32Array.from(widths, (x) => (p += x));
  }
  function baseTotals() {
    return {
      starts: 0,
      affected: 0,
      atStart: 0,
      wrongID: 0,
      padded: 0,
      fullyPadded: 0,
    };
  }
  function open(doc) {
    if (
      doc.revision !== single ||
      doc.episodes !== numberOfEpisodes ||
      doc.episode_shift !== 41 ||
      doc.row_shift !== 11724 ||
      doc.extra_first !== 52973 ||
      doc.indexed_files !== firstExtra ||
      doc.rows_per_file.length !== limit
    )
      throw Error("table");
    const data = atob(doc.packed);
    if (data.length !== 2 * numberOfEpisodes) throw Error("table");
    const keep = [],
      widths = new Int32Array(numberOfEpisodes);
    for (let i = 0; i < numberOfEpisodes; i++) {
      const v = data.charCodeAt(2 * i) + (data.charCodeAt(2 * i + 1) << 8);
      widths[i] = v & 32767;
      if (widths[i] === 0 || widths[i] > 3191) throw Error("table");
      if (v & 32768) keep.push(i);
    }
    const ends = cumulative(widths),
      loc = (i) => (i === 0 ? 0 : ends[i - 1]),
      fileEnds = cumulative(doc.rows_per_file.slice(0, firstExtra));
    const step = doc.episode_shift,
      offset = doc.row_shift;
    const start = loc(doc.extra_first + step) - offset;
    const others = cumulative(doc.rows_per_file.slice(firstExtra));
    const stop = start + others[others.length - 1];
    if (
      start !== 15253563 ||
      stop !== 27618651 ||
      ends[numberOfEpisodes - 1] !== 27630375 ||
      fileEnds[firstExtra - 1] !== 27630375 ||
      keep.length !== 71506
    )
      throw Error("table");
    const files = Int16Array.from(ends, (x) => above(fileEnds, x - 1));
    // Each extra run starts at frame 0 and has no split across files.
    const extra = Int16Array.from(ends, (x, y) =>
      y < doc.extra_first + step
        ? -1
        : firstExtra + above(others, x - offset - start - 1),
    );
    function episodes(mode, raw = "") {
      switch (mode) {
        case "ids":
          return parse(raw);
        case "recipe":
          return keep.slice();
        case "tiny":
          return keep.slice(0, 256);
        case "all":
        case "implicit":
          return seq(numberOfEpisodes);
        default:
          throw Error("mode");
      }
    }
    function cache(mode, raw = "") {
      switch (mode) {
        case "full":
          return seq(limit - firstExtra, firstExtra);
        case "index":
          return [];
        case "mixed":
          return parse(raw, true);
        default:
          throw Error("mode");
      }
    }
    function compare(mode, raw, storage = "full", fileText = "") {
      const ids = episodes(mode, raw),
        selected = new Uint8Array(numberOfEpisodes);
      for (const j of ids) selected[j] = 1;
      const fileIDs = cache(storage, fileText),
        present = new Uint8Array(limit);
      if (mode !== "implicit") for (const f of fileIDs) present[f] = 1;
      const mapped = (d) => selected[d - step] && present[extra[d]];
      function locate(g, e) {
        if (g >= start && g < stop) {
          const d = above(ends, g + offset);
          if (mapped(d))
            return { file: extra[d], id: d - step, frame: g + offset - loc(d) };
        }
        return { file: files[e], id: e, frame: g - loc(e) };
      }
      let firstHint = -1;
      const rows = [],
        totals = {
          ...baseTotals(),
          active: 0,
          affectedEpisodes: 0,
          onlyLaterEpisodes: 0,
        };
      const counters = Object.keys(baseTotals());
      for (const e of ids) {
        const left = loc(e),
          right = ends[e],
          until = right - width;
        if (until <= left) continue;
        totals.active++;
        const rec = {
          id: e,
          length: widths[e],
          file: files[e],
          ...baseTotals(),
          starts: until - left,
          first: -1,
        };
        if (
          fileIDs.length &&
          mode !== "implicit" &&
          right - 1 > start &&
          left < stop
        ) {
          // A run [a,b) can affect requested starts [a-92,b).
          // Merge these unions once even when the window touches two runs.
          let counted = left;
          for (
            let d = above(ends, Math.max(start, left) + offset);
            d < numberOfEpisodes && loc(d) - offset < right - 1;
            d++
          ) {
            if (!mapped(d)) continue;
            const a = loc(d) - offset,
              b = ends[d] - offset,
              k = d - step;
            const from = Math.max(a - width + 1, left, counted),
              to = Math.min(b, until);
            if (to > from) {
              rec.affected += to - from;
              if (rec.first < 0) rec.first = from - left;
              counted = to;
            }
            const x = Math.max(left, a),
              y = Math.min(b, until);
            if (y > x) {
              rec.atStart += y - x;
              if (k !== e || a !== left) rec.wrongID += y - x;
              const fullyInside = Math.max(
                0,
                Math.min(ends[k] - width + 1, y) - Math.max(x, loc(k)),
              );
              const someInside = Math.max(
                0,
                Math.min(ends[k], y) - Math.max(x, loc(k) - width + 1),
              );
              rec.padded += y - x - fullyInside;
              rec.fullyPadded += y - x - someInside;
            }
          }
        }
        if (rec.affected > 0) {
          totals.affectedEpisodes++;
          if (!rec.atStart) totals.onlyLaterEpisodes++;
          if (firstHint < 0) firstHint = rows.length;
        }
        for (const c of counters) totals[c] += rec[c];
        rows.push(rec);
      }
      function trace(which, i) {
        const r = rows[which];
        if (
          !Number.isInteger(which) ||
          !r ||
          !Number.isInteger(i) ||
          i < 0 ||
          i >= r.starts
        )
          throw Error("range");
        const e = r.id,
          begin = loc(e) + i,
          anchor = locate(begin, e),
          points = [];
        for (let k = 0; k < width; k++) {
          const requested = begin + k;
          const g = Math.min(
            ends[anchor.id] - 1,
            Math.max(requested, loc(anchor.id)),
          );
          const next = locate(g, anchor.id);
          points.push({
            step: k + 1,
            requested,
            expectedFile: r.file,
            expectedEpisode: e,
            expectedFrame: i + k,
            lookup: g,
            actualFile: next.file,
            actualEpisode: next.id,
            actualFrame: next.frame,
            padded: g !== requested,
            matchedExtra: locate(requested, e).file >= firstExtra,
          });
        }
        return { id: e, i, anchor, points };
      }
      return {
        mode,
        ids,
        fileIDs,
        storage,
        rows,
        totals,
        hint: Math.max(0, firstHint),
        trace,
      };
    }
    return { compare, episodes, cache };
  }
  return { parse, open, width };
})();
if (typeof module !== "undefined" && module.exports) module.exports = RowLookup;
