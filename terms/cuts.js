/* Deduplicate accepted intervals without keeping recording IDs in the ledger. */
(function (root) {
  "use strict";
  const T = typeof module !== "undefined" && module.exports ? require("./core.js") : root.Trial;
  const HEADER = "day,batch,paid_s,recorded_s,rule,start_s,end_s";
  function reduce(segments) {
    // Simultaneous events add or remove coverage at one boundary.
    const positions = new Map();
    for (const [kind, start, end] of segments) {
      if (kind === "none") continue;
      for (const [t, step] of [
        [start, 1],
        [end, -1],
      ]) {
        const v = positions.get(t) || [0, 0];
        v[kind === "A" ? 0 : 1] += step;
        positions.set(t, v);
      }
    }
    let last = 0,
      n = 0,
      m = 0,
      a = 0,
      b = 0,
      both = 0;
    for (const position of [...positions.keys()].sort((i, j) => i - j)) {
      const d = position - last;
      if (n > 0) a += d;
      if (m > 0) b += d;
      if (n > 0 && m > 0) both += d;
      const [x, y] = positions.get(position);
      n += x;
      m += y;
      last = position;
    }
    if (n !== 0 || m !== 0) throw new T.Invalid("cuts");
    return { a, b, both };
  }
  function load(text) {
    if (
      typeof text !== "string" ||
      text.length > T.MAX ||
      new TextEncoder().encode(text).length > T.MAX
    )
      throw new T.Invalid("size");
    if (text.replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0] !== HEADER) return T.parse(text);
    const rows = text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n", 5002).slice(1);
    if (!rows.length || rows.length > 5000) throw new T.Invalid("size");
    const batches = new Map();
    for (const [i, line] of rows.entries()) {
      const fail = () => {
        throw new T.Invalid("cuts", i + 2);
      };
      if (
        !/^[1-9]\d{0,3},B[1-9]\d{0,5},[1-9]\d{0,7},(?:0|[1-9]\d{0,7}),(A|B|none),(?:0|[1-9]\d{0,7}),(?:0|[1-9]\d{0,7})$/.test(
          line,
        )
      )
        fail();
      const [day, id, paid, rec, kind, start, end] = line.split(",");
      if (+day > 3650 || +rec > +paid || +end > +rec) fail();
      if (kind === "none" ? +start !== 0 || +end !== 0 : +start >= +end) fail();
      const g = batches.get(id) || { day: +day, paid: +paid, recorded: +rec, segments: [] };
      if (g.day !== +day || g.paid !== +paid || g.recorded !== +rec) fail();
      if (g.segments.length && (kind === "none" || g.segments[0][0] === "none")) fail();
      g.segments.push([kind, +start, +end]);
      batches.set(id, g);
    }
    const output = [...batches.values()].map(({ segments, ...meta }) => ({
      ...meta,
      ...reduce(segments),
    }));
    output.seconds = true;
    return T.parse(T.csv(output));
  }
  const api = Object.freeze({ HEADER, reduce, load });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Segments = api;
})(globalThis);
