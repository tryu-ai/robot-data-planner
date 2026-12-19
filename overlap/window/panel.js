"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const cn = document.documentElement.lang === "zh",
    l = (en, zh) => (cn ? zh : en);
  const fmt = (n) => n.toLocaleString("en-US"),
    file = (n) => String(n).padStart(3, "0");
  const text = (name, value) => {
    $(name).textContent = value;
  };
  const show = (name, yes) => {
    $(name).hidden = !yes;
  };
  const group = (q, fn) => document.querySelectorAll(q).forEach(fn);
  const on = (key, event, callback) => $(key).addEventListener(event, callback);
  const button = (key, callback) => on(key, "click", callback);
  const tspan = (tag, copy) => {
    const el = document.createElement(tag);
    el.textContent = copy;
    return el;
  };
  const width = RowLookup.width;
  let db,
    set,
    storage = "full",
    record = 0,
    windowRow,
    page = 0,
    display = [],
    focusStep = 1;
  const size = 12;
  function warn(key, problem) {
    const other = key === "fileErr",
      control = other ? "files" : "ids";
    const range = other ? "086–155" : "0–95657";
    const msg = {
      noIDs: l("Enter at least one number.", "请至少填一个编号。"),
      outside: l("Use numbers in " + range + ".", "编号范围是 " + range + "。"),
      syntax: l(
        "Use whole numbers, separated by commas or spaces.",
        "请用整数，编号之间加逗号或空格。",
      ),
      duplicate: l(
        "A number is repeated. List each once.",
        "有重复编号。请只保留一次。",
      ),
      tooLong: l(
        "Too much input. Paste the list of IDs only.",
        "内容太长，请只粘贴编号。",
      ),
    };
    text(
      key,
      problem
        ? msg[problem.message] || l("Check this input.", "请检查输入。")
        : "",
    );
    show(key, !!problem);
    $(control).setAttribute("aria-invalid", String(!!problem));
  }
  function syncButtons() {
    const manual = $("which").value === "ids";
    group("[data-ids]", (b) =>
      b.setAttribute(
        "aria-pressed",
        String(
          (manual &&
            set &&
            set.ids.length <= 2 &&
            set.ids.join(", ") === b.dataset.ids) ||
            false,
        ),
      ),
    );
    group("[data-store]", (b) =>
      b.setAttribute("aria-pressed", String(storage === b.dataset.store)),
    );
    show("extras", storage === "mixed");
  }
  function invalidate() {
    set = null;
    windowRow = null;
    display = [];
    record = 0;
    for (const key of [
      "chart",
      "rlist",
      "totals",
      "takeaway",
      "verdict",
      "where",
      "startLabel",
      "sumTitle",
      "scopeText",
      "scopeNote",
      "expect",
      "observed",
      "stepNumber",
      "rowNumber",
      "page",
      "empty",
    ])
      text(key, "");
    show("outcomes", false);
    show("viewer", false);
    show("empty", true);
    $("download").disabled = true;
    $("allRows").disabled = true;
    $("browse").open = false;
    $("filter").value = "";
    $("hitsOnly").checked = false;
    text(
      "empty",
      l("Enter your IDs or pick an example.", "输入轨迹编号，或选上面的例子。"),
    );
    syncButtons();
  }
  function compute(lock = false) {
    const held =
      lock === true && windowRow ? { id: windowRow.id, i: windowRow.i } : null;
    const mode = $("which").value;
    warn("error");
    warn("fileErr");
    try {
      db.episodes(mode, $("ids").value);
    } catch (e) {
      invalidate();
      warn("error", e);
      return;
    }
    try {
      db.cache(storage, $("files").value);
    } catch (e) {
      invalidate();
      warn("fileErr", e);
      return;
    }
    set = db.compare(mode, $("ids").value, storage, $("files").value);
    syncButtons();
    text(
      "scopeNote",
      mode === "implicit"
        ? l(
            "No ID lookup. This checks the sampler’s original starts only.",
            "没有编号映射。这里只看采样器原定的起点。",
          )
        : storage === "index"
          ? l(
              "Only the indexed files for this selection.",
              "只加载所选轨迹在索引中指向的文件。",
            )
          : storage === "full"
            ? l(
                "86 indexed files and 70 extras. Last row wins.",
                "索引内 86 份，另有 70 份。同号取后读的行。",
              )
            : l(
                "Indexed files plus " +
                  set.fileIDs.length +
                  " extra. Last row wins.",
                "索引列出的表外加 " +
                  set.fileIDs.length +
                  " 份。同号取后读的行。",
              ),
    );
    $("filter").value = "";
    $("hitsOnly").checked = false;
    $("browse").open = false;
    record = set.hint;
    const isactive = !!set.rows.length;
    show("outcomes", true);
    show("empty", !isactive);
    show("viewer", isactive);
    $("download").disabled = !isactive;
    $("allRows").disabled = !isactive;
    if (isactive) {
      const at = held ? set.rows.findIndex((r) => r.id === held.id) : -1;
      if (at < 0) choose(record);
      else choose(at, held.i);
    } else {
      windowRow = null;
      text(
        "empty",
        l(
          "No starts left. Every selected episode is at most 93 frames long. This sampler drops 93 starts per episode.",
          "没有可用起点。这几段都不超过 93 帧，这个采样器会去掉每段最后 93 个起点。",
        ),
      );
    }
    totals();
    filterRows();
  }
  function totals() {
    const c = set.totals,
      N = set.ids.length;
    const omitted = N - c.active;
    text(
      "sumTitle",
      l(fmt(N) + (N === 1 ? " episode" : " episodes"), fmt(N) + " 段轨迹") +
        (omitted
          ? l(
              " · " + fmt(omitted) + " too short",
              " · " + fmt(omitted) + " 段不足 94 帧",
            )
          : l(" · 93 steps per window", " · 每个窗口 93 步")),
    );
    const title = $("which").selectedOptions[0].textContent;
    const condition =
      storage === "index"
        ? l("Indexed only", "只读索引")
        : storage === "full"
          ? l("All 156 files", "全部 156 份")
          : l("Extras ", "额外文件 ") +
            (set.fileIDs.length <= 5
              ? set.fileIDs.map(file).join(", ")
              : fmt(set.fileIDs.length) + l(" files", " 份"));
    text("scopeText", title + "  /  " + condition);
    const holder = $("totals");
    holder.replaceChildren();
    for (const [name, n] of [
      [l("Possible starts", "可用起点"), c.starts],
      [l("Affected windows", "碰到额外行的窗口"), c.affected],
      [l("First step intact", "其中，起点仍正确"), c.affected - c.atStart],
      [l("With padding", "其中，有填充"), c.padded],
    ]) {
      const b = tspan("b", fmt(n));
      b.dataset.hot = String(n > 0);
      const row = document.createElement("div");
      row.append(b, tspan("span", name));
      holder.append(row);
    }
    let message;
    if (!c.starts)
      message = l(
        "Short episodes are still passed to the row filter.",
        "不够长的轨迹仍参与底表筛选。",
      );
    else if (c.affected === 0) {
      message =
        set.mode === "implicit"
          ? l(
              "With episodes=None there is no last-row map. The sampler here uses the indexed positions in the first 86 files. Direct iteration over all rows is a different test.",
              "不传编号就不建同号映射。这里的采样器直接用前 86 份里的位置。逐行遍历整张底表会得到另一种结果。",
            )
          : storage === "index"
            ? l(
                "The reference has no extra files. Switch to All 156 to check a larger cache.",
                "作为参照，目录中只放索引列出的文件。切到“全部 156 份”对比。",
              )
            : l(
                "No requested row would be replaced in these windows. Other rows can still be loaded. Check the actual reader before drawing conclusions about your training run.",
                "这些窗口的请求行不会被替换。读取器仍有可能载入多余行。这个结果不代表其他读取方式也一样。",
              );
    } else {
      const other = c.affected - c.padded;
      const e = c.affectedEpisodes;
      const scope = l(
        "Of " +
          fmt(c.affected) +
          " affected windows, " +
          fmt(other) +
          " have no padding. An affected window requests at least one row that also occurs in a later file.",
        "这 " +
          fmt(c.affected) +
          " 个窗口里，有 " +
          fmt(other) +
          " 个没有填充。这里按请求的行号计算，只要一步遇到后读进来的同号行，就计入一次。",
      );
      if (c.atStart === 0)
        message =
          l(
            "Every start still points to the expected row. ",
            "所有起点都对。 ",
          ) + scope;
      else if (c.padded === c.affected)
        message = l(
          "Every affected window has padding. Check the anchor episode and its bounds first.",
          "每个受影响的窗口都有填充。先核实起点实际落入的轨迹和它的边界。",
        );
      else
        message =
          l(
            fmt(c.atStart) +
              " starts point to another row across " +
              fmt(e) +
              " affected episodes. ",
            fmt(e) + " 段轨迹受影响，" + fmt(c.atStart) + " 个起点本身换了行。",
          ) + scope;
    }
    text("takeaway", message);
    text(
      "browseLabel",
      l(
        "Browse " + fmt(c.active) + (c.active === 1 ? " episode" : " episodes"),
        "查看 " + fmt(c.active) + " 段轨迹的起点",
      ),
    );
    show("browse", c.active > 0);
  }
  function choose(n, prior) {
    record = n;
    const entry = set.rows[record],
      max = entry.starts - 1;
    $("start").max = String(max);
    $("start").disabled = max === 0;
    $("start").value = String(prior ?? Math.max(0, entry.first));
    drawWindow(prior === undefined);
  }
  function mark() {
    return windowRow.points.find((v) => v.matchedExtra || v.padded);
  }
  function drawWindow(jump) {
    if (!set || !set.rows.length) return;
    const i = Number($("start").value);
    const r = set.rows[record];
    windowRow = set.trace(record, i);
    const a = windowRow.anchor,
      pts = windowRow.points,
      first = mark();
    text(
      "where",
      l("Episode ", "轨迹 ") + r.id + "   /   " + l("f", "帧 ") + i,
    );
    text(
      "startLabel",
      l("Start frame ", "起点帧 ") + i + " / " + (r.starts - 1),
    );
    $("prevStart").disabled = i === 0;
    $("nextStart").disabled = i === r.starts - 1;
    $("start").setAttribute("aria-valuetext", $("startLabel").textContent);
    $("jump").disabled = !first;
    let touched = pts.filter((p) => p.matchedExtra).length,
      pad = pts.filter((p) => p.padded).length;
    const verdict = $("verdict");
    verdict.replaceChildren();
    if (pad) {
      const val =
        pad === width
          ? l("All 93 steps are padded.", "93 步全是填充。")
          : l(pad + " padded steps.", pad + " 步是填充。");
      verdict.append(
        tspan("strong", val + " "),
        document.createTextNode(
          l(
            "The reader starts on " +
              a.id +
              " in file " +
              file(a.file) +
              " and clamps requests to its indexed bounds.",
            "读取器从 " +
              file(a.file) +
              " 里的 " +
              a.id +
              " 起步，越界的请求改用该轨迹的边界帧。",
          ),
        ),
      );
    } else if (first) {
      verdict.append(
        tspan(
          "strong",
          l(
            "Step " + first.step + " is the first switch. ",
            "第 " + first.step + " 步换了来源。 ",
          ),
        ),
        document.createTextNode(
          l(
            touched +
              (touched === 1 ? " step uses" : " steps use") +
              " extra rows. No padding is flagged.",
            "这个窗口有 " + touched + " 步取自额外文件，没有填充标记。",
          ),
        ),
      );
    } else {
      verdict.append(
        tspan("b", l("All 93 row positions agree. ", "93 步位置都对得上。 ")),
        document.createTextNode(
          r.affected
            ? l(
                "Try start frame " + r.first + ".",
                "把起点移到帧 " + r.first + " 试试。",
              )
            : l("No padding is flagged.", "没有填充标记。"),
        ),
      );
    }
    if (jump) focusStep = first ? first.step : 1;
    else if (!focusStep) focusStep = 1;
    position(focusStep);
  }
  function position(t) {
    if (!windowRow) return;
    focusStep = t;
    $("cursor").value = String(t);
    const k = windowRow.points[t - 1];
    $("stepDetail").classList.toggle("diff", k.padded || k.matchedExtra);
    text("stepNumber", l("Step " + t, "第 " + t + " 步"));
    text("rowNumber", "#" + fmt(k.requested));
    const info = (f, e, n) =>
      l(
        "file " + file(f) + " · " + e + " · f" + n,
        "文件 " + file(f) + " · " + e + " · 帧 " + n,
      );
    text("expect", info(k.expectedFile, k.expectedEpisode, k.expectedFrame));
    text(
      "observed",
      info(k.actualFile, k.actualEpisode, k.actualFrame) +
        (k.padded ? l(" (pad)", " (填充)") : ""),
    );
    $("cursor").setAttribute(
      "aria-valuetext",
      [
        $("stepNumber").textContent,
        $("expect").textContent,
        $("observed").textContent,
      ].join(", "),
    );
    const first = mark()?.step;
    const dest = first === t ? (t > 1 ? t - 1 : width) : first;
    text(
      "jump",
      first
        ? l("Go to step " + dest, "看第 " + dest + " 步") + " ↗"
        : l("All steps agree", "各步一致"),
    );
    $("jump").dataset.to = String(dest || 1);
    graph();
  }
  const ns = "http://www.w3.org/2000/svg";
  function graph() {
    const graph = $("chart");
    if (!windowRow || !graph.clientWidth) return;
    const pts = windowRow.points;
    const W = graph.clientWidth,
      H = graph.clientHeight,
      x0 = 39,
      x1 = W - 18,
      y0 = 28,
      y1 = H - 32;
    const span = (x1 - x0) / (width - 1),
      x = (i) => x0 + span * i;
    const hi = Math.max(
      ...pts.map((p) => Math.max(p.expectedFrame, p.actualFrame)),
    );
    const lo = Math.min(
      ...pts.map((p) => Math.min(p.expectedFrame, p.actualFrame)),
    );
    const y = (v) => y1 - ((v - lo) / (hi - lo)) * (y1 - y0);
    graph.setAttribute("viewBox", [0, 0, W, H].join(" "));
    const paper = document.createDocumentFragment();
    function add(node, attrs, label) {
      const e = document.createElementNS(ns, node);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
      if (label !== undefined) e.textContent = label;
      paper.appendChild(e);
      return e;
    }
    const changed = (p) => p.padded || p.matchedExtra;
    for (let i = 0; i < width; ) {
      if (!changed(pts[i])) {
        i++;
        continue;
      }
      let j = i + 1;
      while (j < width && changed(pts[j])) j++;
      add("rect", {
        x: x(i) - span / 2,
        y: y0 - 8,
        width: (j - i) * span,
        height: y1 - y0 + 14,
        fill: "#ffedd9",
      });
      i = j;
    }
    const label = (u, v, t, a = "middle") =>
      add("text", { x: u, y: v, "text-anchor": a, class: "chartLabel" }, t);
    label(1, 12, l("Frame", "帧号"), "start");
    label(x1, 12, l("Step →", "步 →"), "end");
    for (const n of [lo, Math.round((hi + lo) / 2), hi]) {
      add("line", { x1: x0, x2: x1, y1: y(n), y2: y(n), stroke: "#d9dfd4" });
      label(x0 - 8, y(n) + 4, n, "end");
    }
    for (let i = 0; i < width; i++) {
      const minor = i % 10 !== 9;
      add("line", {
        x1: x(i),
        x2: x(i),
        y1: y1 + 6,
        y2: y1 + (minor ? 9 : 12),
        stroke: "#a9b9a7",
      });
    }
    for (const n of W < 430 ? [1, 30, 60, 93] : [1, 15, 30, 45, 60, 75, 93])
      if (Math.abs(n - focusStep) * span > 24) label(x(n - 1), H - 6, n);
    const tick = label(x(focusStep - 1), H - 6, focusStep);
    tick.setAttribute("class", "chartLabel selectedTick");
    const line = (points, color, size, dash = "") =>
      add("path", {
        d: "M" + points.map(([a, b]) => a + "," + b).join("L"),
        fill: "none",
        stroke: color,
        "stroke-width": size,
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        ...(dash ? { "stroke-dasharray": dash } : {}),
      });
    line(
      pts.map((p, i) => [x(i), y(p.expectedFrame)]),
      "#006951",
      2,
      "5 5",
    );
    for (let i = 0; i < width - 1; ) {
      const what = changed(pts[i]) || changed(pts[i + 1]);
      let j = i + 1;
      while (j < width - 1 && (changed(pts[j]) || changed(pts[j + 1])) === what)
        j++;
      const poly = [];
      for (let k = i; k <= j; k++) poly.push([x(k), y(pts[k].actualFrame)]);
      line(poly, what ? "#b83915" : "#173634", 2.8);
      i = j;
    }
    const k = focusStep - 1,
      at = pts[k],
      mid = x(k);
    add("line", {
      x1: mid,
      x2: mid,
      y1: y0 - 9,
      y2: y1 + 9,
      stroke: "#173634",
      "stroke-width": 1.1,
    });
    const mark = (frame, fill, color, r) =>
      add("circle", {
        cx: mid,
        cy: y(frame),
        r: r,
        stroke: color,
        fill,
        "stroke-width": 2,
      });
    if (changed(at)) mark(at.expectedFrame, "#fffef9", "#006951", 4.4);
    mark(at.actualFrame, changed(at) ? "#b83915" : "#173634", "#fffef9", 5.6);
    graph.replaceChildren(paper);
  }
  function filterRows() {
    if (!set) return;
    const name = $("filter").value.trim(),
      only = $("hitsOnly").checked;
    display = [];
    set.rows.forEach((row, i) => {
      if ((!only || row.affected) && String(row.id).startsWith(name))
        display.push(i);
    });
    page = 0;
    renderList();
  }
  function renderList() {
    if (!set) return;
    const n = display.length;
    const tab = $("rlist");
    tab.replaceChildren();
    for (const i of display.slice(page * size, (page + 1) * size)) {
      const rec = set.rows[i],
        line = document.createElement("tr");
      const cell = document.createElement("td");
      const item = tspan("button", rec.id);
      item.addEventListener("click", () => {
        choose(i);
        renderList();
        $("viewer").scrollIntoView({ block: "center" });
        $("cursor").focus({ preventScroll: true });
      });
      cell.append(item);
      line.append(cell);
      for (const val of [
        rec.starts,
        rec.affected,
        rec.affected - rec.atStart,
        rec.padded,
      ])
        line.append(tspan("td", val));
      if (i === record) line.classList.add("current");
      tab.append(line);
    }
    text(
      "page",
      n
        ? fmt(page * size + 1) +
            "–" +
            fmt(Math.min(n, (page + 1) * size)) +
            " / " +
            fmt(n)
        : l("No matches", "没有相符的轨迹"),
    );
    $("back").disabled = page === 0;
    $("next").disabled = (page + 1) * size >= n;
  }
  function download(name, rows) {
    const url = URL.createObjectURL(
      new Blob([rows.join("\r\n") + "\r\n"], {
        type: "text/csv;charset=utf-8",
      }),
    );
    const a = document.createElement("a");
    a.download = name;
    a.href = url;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 20000);
  }
  function steps() {
    if (!set || !windowRow) return;
    const a = windowRow.anchor;
    const lines = [
      "step,requested_index,expected_file,expected_episode,expected_frame,anchor_file,anchor_episode,anchor_frame,requested_has_extra,pad,lookup_index,actual_file,actual_episode,actual_frame",
    ];
    for (const p of windowRow.points)
      lines.push(
        [
          p.step,
          p.requested,
          p.expectedFile,
          p.expectedEpisode,
          p.expectedFrame,
          a.file,
          a.id,
          a.frame,
          +p.matchedExtra,
          +p.padded,
          p.lookup,
          p.actualFile,
          p.actualEpisode,
          p.actualFrame,
        ].join(","),
      );
    download(
      "droid-" + windowRow.id + "-f" + windowRow.i + "-" + storage + ".csv",
      lines,
    );
  }
  function report() {
    if (!set || !set.rows.length) return;
    const lines = [
      "episode_id,selection,cache,extra_files,starts,requested_touches_extra,at_start,later_only,start_episode_or_frame_changed,padded,fully_padded,first_affected_start_frame",
    ];
    const key = set.fileIDs.join("|");
    let i = 0;
    for (const id of set.ids) {
      const q =
        set.rows[i]?.id === id
          ? set.rows[i++]
          : {
              starts: 0,
              affected: 0,
              atStart: 0,
              wrongID: 0,
              padded: 0,
              fullyPadded: 0,
              first: -1,
            };
      lines.push(
        [
          id,
          set.mode,
          storage,
          storage === "mixed" ? key : "",
          q.starts,
          q.affected,
          q.atStart,
          q.affected - q.atStart,
          q.wrongID,
          q.padded,
          q.fullyPadded,
          q.first < 0 ? "" : q.first,
        ].join(","),
      );
    }
    download("droid-93-" + set.mode + "-" + storage + ".csv", lines);
  }
  function boot() {
    db = RowLookup.open(BUNDLE);
    const local = location.protocol === "file:";
    if (local) {
      $("offline").hidden = true;
      $("lang").href = cn
        ? "https://tryu-ai.github.io/robot-data-planner/overlap/"
        : "https://tryu-ai.github.io/robot-data-planner/overlap/zh/";
    }
    const submit = (f) => (e) => {
      e.preventDefault();
      f();
    };
    on(
      "control",
      "submit",
      submit(() => {
        $("which").value = "ids";
        compute();
      }),
    );
    on("extras", "submit", submit(compute));
    on("which", "change", compute);
    on("ids", "input", () => {
      $("which").value = "ids";
      warn("error");
      invalidate();
    });
    on("ids", "keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing && !e.shiftKey) {
        e.preventDefault();
        $("which").value = "ids";
        compute();
      }
    });
    on("files", "input", () => {
      warn("fileErr");
      invalidate();
    });
    group("[data-ids]", (b) =>
      b.addEventListener("click", () => {
        $("ids").value = b.dataset.ids;
        $("which").value = "ids";
        if (storage === "mixed" && !$("files").value.trim())
          $("files").value = "086";
        compute();
      }),
    );
    group("[data-store]", (b) =>
      b.addEventListener("click", () => {
        storage = b.dataset.store;
        compute(true);
      }),
    );
    button("erase", () => {
      $("ids").value = "";
      $("files").value = "086";
      storage = "full";
      $("which").value = "ids";
      warn("error");
      warn("fileErr");
      invalidate();
      $("ids").focus();
    });
    button("jump", () => {
      if (mark()) position(Number($("jump").dataset.to));
    });
    on("start", "input", () => drawWindow(true));
    on("cursor", "input", () => position(Number($("cursor").value)));
    for (const [key, v] of [
      ["prevStart", -1],
      ["nextStart", 1],
    ])
      button(key, () => {
        $("start").value = Number($("start").value) + v;
        drawWindow(true);
      });
    on("filter", "input", filterRows);
    on("hitsOnly", "change", filterRows);
    button("back", () => {
      if (page) {
        page--;
        renderList();
      }
    });
    button("next", () => {
      if ((page + 1) * size < display.length) {
        page++;
        renderList();
      }
    });
    button("download", steps);
    button("allRows", report);
    window.addEventListener("resize", graph);
    window.addEventListener("beforeprint", graph);
    window.addEventListener("afterprint", graph);
    if (typeof ResizeObserver !== "undefined")
      new ResizeObserver(graph).observe($("chart"));
    show("desk", true);
    compute();
  }
  try {
    boot();
  } catch (e) {
    show("desk", false);
    show("problem", true);
    throw e;
  }
})();
