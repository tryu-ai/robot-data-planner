// SPDX-License-Identifier: Apache-2.0
// Independent comparison of the three public LeRobot aggregation metadata checks.
// See study/README.md for the pinned source and the many checks this cannot do.
"use strict";
const HeaderCheck = (() => {
  const REV = "aa0428e97b1cb2e31e4a5215d93f6972fab59cee";
  const MAX = 262144,
    LIMIT = 24,
    FIELDS = 192;
  const kind = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
  const owns = (x, k) => Object.prototype.hasOwnProperty.call(x, k);
  const cfg = new Set(
    ["g", "crf", "preset", "fast_decode", "extra_options", "video_backend"].map((n) => "video." + n),
  );
  const required = ["index", "episode_index", "frame_index", "task_index", "timestamp"];
  function stop(key) {
    const e = new Error(key);
    e.code = key;
    throw e;
  }
  // JSON Lines, duplicate keys, deep objects and numbers that could collide after
  // parsing are out of scope. Check the original text after syntax validation.
  function checkText(s) {
    let work = 0;
    const stack = [];
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === "{" || c === "[") {
        stack.push(c === "{" ? new Set() : null);
        if (++work > 16384 || stack.length > 32) stop("complex");
      } else if (c === "}" || c === "]") stack.pop();
      else if (c === '"') {
        const a = i;
        while (++i < s.length && s[i] !== '"') if (s[i] === "\\") i++;
        let j = i + 1;
        while (j < s.length && " \t\r\n".includes(s[j])) j++;
        if (s[j] === ":") {
          const k = JSON.parse(s.slice(a, i + 1)),
            list = stack[stack.length - 1];
          if (!list || list.has(k)) stop("duplicate");
          if (k.length > 200 || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(k))
            stop("invalid");
          list.add(k);
        }
      }
    }
  }
  function bounded(v) {
    if (v === null) return;
    if (typeof v === "number" && (!Number.isFinite(v) || Math.abs(v) > Number.MAX_SAFE_INTEGER))
      stop("number");
    if (typeof v === "string" && typeof v.isWellFormed === "function" && !v.isWellFormed())
      stop("invalid");
    if (typeof v === "object") for (const x of Object.values(v)) bounded(x);
  }
  function parse(s) {
    if (typeof s !== "string") stop("invalid");
    if (s.length > MAX || new TextEncoder().encode(s).length > MAX) stop("size");
    if (s.startsWith("\uFEFF")) s = s.slice(1);
    let obj;
    try {
      obj = JSON.parse(s);
    } catch {
      stop("json");
    }
    if (!kind(obj)) stop("schema");
    checkText(s);
    bounded(obj);
    return obj;
  }
  function ordered(v, numeric = true) {
    if (Array.isArray(v)) return v.map((x) => ordered(x, numeric));
    if (kind(v)) {
      const o = Object.create(null);
      for (const k of Object.keys(v).sort()) o[k] = ordered(v[k], numeric);
      return o;
    }
    // Python dict equality compares True and 1 equal. This does not relax the
    // explicit integer/shape checks on inputs.
    return numeric && typeof v === "boolean" ? Number(v) : v;
  }
  function key(v, fold = true) {
    return JSON.stringify(ordered(v, fold));
  }
  function bucket(v) {
    return typeof v === "string" && v.trim() !== "" && v.length <= 150;
  }
  function clean(f) {
    const copy = { ...f },
      info = { ...f.info },
      old = { ...f.video_info };
    for (const flag of [info.is_depth_map, info["video.is_depth_map"], old["video.is_depth_map"]]) {
      if (flag !== undefined && flag !== null && typeof flag !== "boolean" && flag !== 0 && flag !== 1)
        stop("depth");
    }
    info.is_depth_map = Boolean(
      info.is_depth_map || info["video.is_depth_map"] || old["video.is_depth_map"],
    );
    delete info["video.is_depth_map"];
    delete old["video.is_depth_map"];
    for (const k of cfg) delete info[k];
    copy.info = info;
    if (Object.keys(old).length) copy.video_info = old;
    else delete copy.video_info;
    return copy;
  }
  function candidate(text) {
    const m = parse(text);
    if (
      typeof m.codebase_version !== "string" ||
      !m.codebase_version.trim() ||
      m.codebase_version.length > 32
    )
      stop("version");
    const version = m.codebase_version;
    if (version !== "v3.0") return { version, issues: ["version"], supported: false };
    if (!kind(m.features) || !Object.keys(m.features).length) stop("schema");
    if (Object.keys(m.features).length > FIELDS) stop("complex");
    if (typeof m.fps !== "number" || !Number.isFinite(m.fps) || m.fps <= 0) stop("fps");
    if (!owns(m, "robot_type") || (m.robot_type !== null && !bucket(m.robot_type))) stop("robot");
    const issues = [];
    if (m.robot_type === null || /^(unknown|none|null|unspecified|n\/a)$/i.test(m.robot_type.trim()))
      issues.push("robot");
    if (m.storage_format != null) issues.push("backend");
    if (!owns(m.features, "action")) issues.push("action");
    if (required.some((k) => !owns(m.features, k))) issues.push("system");
    const normalized = Object.create(null),
      raw = m.features;
    for (const [k, f] of Object.entries(raw)) {
      if (
        !bucket(k) ||
        !kind(f) ||
        !bucket(f.dtype) ||
        !Array.isArray(f.shape) ||
        !f.shape.length ||
        f.shape.length > 16 ||
        !f.shape.every((v) => Number.isSafeInteger(v) && v > 0)
      )
        stop("feature");
      if ((f.info != null && !kind(f.info)) || (f.video_info != null && !kind(f.video_info)))
        stop("feature");
      if (f.names != null && !Array.isArray(f.names) && !kind(f.names)) stop("feature");
      normalized[k] = clean(f);
    }
    if (raw.action && (!raw.action.names || !Object.keys(raw.action.names).length))
      issues.push("labels");
    const episodes =
      Number.isSafeInteger(m.total_episodes) && m.total_episodes >= 0 ? m.total_episodes : null;
    const frames = Number.isSafeInteger(m.total_frames) && m.total_frames >= 0 ? m.total_frames : null;
    if (episodes === null || frames === null || episodes === 0 || frames === 0) issues.push("count");
    return {
      version,
      supported: true,
      issues,
      episodes,
      frames,
      robot: m.robot_type,
      fps: m.fps,
      raw,
      features: normalized,
      signature: key([m.fps, m.robot_type, normalized]),
    };
  }
  function why(path) {
    if (path[0] === "robot_type") return "robot";
    if (path[0] === "fps") return "fps";
    const [, field, name] = path;
    if (path.length === 2) return field.startsWith("observation.image") ? "camera" : "key";
    if (name === "dtype") return "dtype";
    if (name === "shape") return "shape";
    if (name === "names") return field === "action" || field === "observation.state" ? "axes" : "names";
    if (path.some((p) => typeof p === "string" && p.includes("depth"))) return "depth";
    if (name === "fps" || path.includes("video.fps")) return "rate";
    return "detail";
  }
  function changes(a, b) {
    const differences = [],
      exceptions = [];
    let total = 0,
      ignored = 0;
    const add = (path, x, y, ok = false, note = "") => {
      const list = ok ? exceptions : differences;
      if (ok) ignored++;
      else total++;
      if (list.length >= 128) return;
      list.push({ kind: note || why(path), path, left: x, right: y });
    };
    function walk(x, y, p) {
      if (x === y) return;
      if (kind(x) && kind(y)) {
        for (const k of Array.from(new Set([...Object.keys(x), ...Object.keys(y)])).sort()) {
          walk(owns(x, k) ? x[k] : undefined, owns(y, k) ? y[k] : undefined, p.concat(k));
        }
      } else if (Array.isArray(x) && Array.isArray(y)) {
        for (let i = 0; i < Math.max(x.length, y.length); i++) walk(x[i], y[i], p.concat(i));
      } else if (key(x) !== key(y)) add(p, x, y);
    }
    if (!a.supported || !b.supported) {
      return { match: null, reason: "version", total: 0, ignored: 0, differences, exceptions };
    }
    if (a.fps !== b.fps) add(["fps"], a.fps, b.fps);
    if (a.robot !== b.robot) add(["robot_type"], a.robot, b.robot);
    const both = new Set([...Object.keys(a.features), ...Object.keys(b.features)]);
    // Prioritize the action layout, which can change even for identical shapes.
    const order = (k) => (k === "action" ? 0 : k === "observation.state" ? 1 : 2);
    for (const k of [...both].sort((x, y) => order(x) - order(y) || (x < y ? -1 : x > y ? 1 : 0))) {
      const p = ["features", k],
        x = a.features[k],
        y = b.features[k];
      if (!x || !y) {
        add(p, x ? "present" : undefined, y ? "present" : undefined);
        continue;
      }
      walk(x, y, p);
      const f = a.raw[k],
        g = b.raw[k];
      for (const prop of cfg) {
        const v = f.info?.[prop],
          w = g.info?.[prop];
        if (key(v) !== key(w)) add([...p, "info", prop], v, w, true, "encoder");
      }
      if (key(x) === key(y) && key(f, false) !== key(g, false)) {
        const strip = (z) => {
          const o = { ...z },
            info = { ...z.info };
          for (const k of cfg) delete info[k];
          if (z.info != null) o.info = info;
          return key(o, false);
        };
        if (strip(f) !== strip(g)) add(p, "normalized", "normalized", true, "normal");
      }
    }
    if ((a.signature === b.signature) !== (total === 0)) stop("comparison");
    return { match: !total, differences, exceptions, total, ignored };
  }
  function groups(list) {
    if (!Array.isArray(list) || list.length > LIMIT) stop("limit");
    const sets = new Map(),
      unsupported = [];
    let pairs = 0,
      supported = 0;
    list.forEach((x, i) => {
      if (!x.supported) {
        unsupported.push(i);
        return;
      }
      supported++;
      if (!sets.has(x.signature)) sets.set(x.signature, []);
      const row = sets.get(x.signature);
      pairs += row.length;
      row.push(i);
    });
    const clusters = Array.from(sets.values()).sort((a, b) => b.length - a.length || a[0] - b[0]);
    const total = (supported * (supported - 1)) / 2;
    return { clusters, unsupported, pairs, total, blocked: total - pairs, supported };
  }
  function publicSummary(list, verbose = false) {
    const g = groups(list);
    const state =
      g.unsupported.length || list.length < 2
        ? "unchecked"
        : g.blocked
          ? "different"
          : list.some((x) => x.issues.length)
            ? "review"
            : "match";
    const result = {
      format: "lerobot-metadata-check/1",
      source: REV,
      state,
      scope: "Metadata only. Verify views, calibration, units, data and rights separately.",
      ...g,
      issues: list.map((x) => x.issues),
      compared: [],
    };
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const d = changes(list[i], list[j]);
        result.compared.push(
          verbose
            ? { pair: [i, j], ...d }
            : {
                pair: [i, j],
                match: d.match,
                total: d.total,
                ignored: d.ignored,
                reasons: [...new Set(d.differences.map((r) => r.kind))],
                truncated: d.differences.length !== d.total,
              },
        );
      }
    return result;
  }
  return { MAX, LIMIT, REV, candidate, changes, groups, publicSummary };
})();
if (typeof module !== "undefined" && module.exports) module.exports = HeaderCheck;
