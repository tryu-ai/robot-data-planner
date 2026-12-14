// SPDX-License-Identifier: Apache-2.0
"use strict";
(() => {
  const L = Locations,
    P = PublicLocations,
    $ = (id) => document.getElementById(id);
  let example = P.expand(DATA);
  const fmt = (n) => Number(n).toLocaleString("en-US");
  let zh = INITIAL_ZH;
  const t = (a, b) => (zh ? a : b);
  const say = (id, str) => {
    $(id).textContent = str;
  };
  const show = (id, flag = true) => {
    $(id).hidden = !flag;
  };
  const clear = (id) => $(id).replaceChildren();
  const make = (tag, str, cl) => {
    const e = document.createElement(tag);
    e.textContent = str;
    if (cl) e.className = cl;
    return e;
  };
  const button = (label, fn, cl = "text") => {
    const e = make("button", label, cl);
    e.type = "button";
    e.onclick = fn;
    return e;
  };
  const external = (label, href) => {
    const e = make("a", label);
    e.href = href;
    e.rel = "noreferrer noopener";
    e.target = "_blank";
    return e;
  };
  const mb = (n) =>
    n >= 1e9
      ? (n / 1e9).toFixed(2) + " GB"
      : n >= 1e6
        ? (n / 1e6).toFixed(2) + " MB"
        : n >= 1000
          ? (n / 1000).toFixed(1) + " kB"
          : fmt(n) + " B";
  const size = (n) => fmt(n) + t(" 字节", " bytes");
  const plural = (n, w) => fmt(n) + " " + w + (n === 1 ? "" : "s");
  const span = (start, n) => start + (n === 1 ? "" : "–" + (start + n - 1));
  const rowLabel = (start, n) =>
    t("第 " + span(start, n) + " 行", (n === 1 ? "Row " : "Rows ") + span(start, n));
  const fileLabel = (f) => "file-" + L.part(f);
  const partLabel = (c, f) => "chunk-" + L.part(c) + "/" + fileLabel(f);
  const localName = (c, f) => (mode === "one" ? t("所选文件", "Selected file") : L.path(c, f));
  const keyOf = (r) => L.key(r.c, r.f);
  const bad = (r) => !["same", "observed"].includes(r.status);
  let mode = "public",
    result = null,
    items = new Map(),
    parts = new Map(),
    byFile = new Map(),
    ids = [],
    flags = [],
    current = 3,
    selection = null,
    task = null,
    problem = null,
    toastTimer = null,
    stepping = null;
  function notice(s) {
    clearTimeout(toastTimer);
    say("toast", s);
    toastTimer = setTimeout(() => say("toast", ""), 3200);
  }
  async function copy(str, anchor) {
    let ok = false;
    try {
      await navigator.clipboard.writeText(str);
      ok = true;
    } catch {
      const e = make("textarea", "");
      e.value = str;
      e.style.cssText = "position:fixed;left:0;top:0;opacity:0";
      document.body.append(e);
      try {
        e.focus();
        e.select();
        ok = !!document.execCommand("copy");
      } catch {}
      e.remove();
      anchor.focus({ preventScroll: true });
    }
    notice(
      ok
        ? t("已复制", "Copied")
        : t("浏览器未允许复制，请手动选择文字。", "Copy unavailable. Select the text manually."),
    );
  }
  function initText() {
    document.documentElement.lang = zh ? "zh-Hans" : "en";
    document.title = t("轨迹在哪里？", "Episode finder") + " · Robot Data Planner";
    for (const e of document.querySelectorAll("[data-t]"))
      e.textContent = WORDS[e.dataset.t][zh ? 0 : 1];
    for (const e of document.querySelectorAll("[data-aria]"))
      e.setAttribute("aria-label", WORDS[e.dataset.aria][zh ? 0 : 1]);
    say("language", zh ? "EN" : "中文");
    $("language").setAttribute("aria-label", zh ? "English" : "简体中文");
    $("home").href = "https://tryu-ai.github.io/robot-data-planner/" + (zh ? "#tools-zh" : "#tools");
    $("counts").href =
      "https://tryu-ai.github.io/robot-data-planner/receipt/" + (zh ? "zh/" : "") + "#files";
    const folder = /\/receipt\/locate\/(zh\/)?index\.html$/.exec(location.pathname);
    for (const a of document.querySelectorAll("a.lessonLink")) {
      const languageFolder = zh ? "zh/" : "";
      a.href =
        location.protocol === "file:" && folder
          ? (folder[1] ? "../" : "") + "lab/" + languageFolder + "index.html"
          : "https://tryu-ai.github.io/robot-data-planner/receipt/locate/lab/" + languageFolder;
    }
    show("savePage", /^https?:$/.test(location.protocol));
  }
  const allPins = ["inline", "before", "after"];
  let version = "inline",
    reference = DATA;
  const maps = new Map(
    allPins.map((id) => {
      const table = P.variant(DATA, VERSIONS, id);
      return [id, { table, value: P.expand(table), ...P.target(table.sha) }];
    }),
  );
  function changeVersion(v, n, update = true) {
    if (!maps.has(v)) return;
    version = v;
    reference = maps.get(v).table;
    example = maps.get(v).value;
    $("version").value = v;
    reset(false, n);
    if (update) mark("#" + (version === "inline" ? "id" : version) + "-" + current);
  }
  function describeVersion() {
    const h = maps.get(version);
    $("version").value = version;
    $("sourceLink").href = h.link + "/tree/" + h.sha;
    const caption = (v) =>
      v === "inline"
        ? t("图片内嵌", "Images inside")
        : v === "before"
          ? t("索引更正前", "Before fix")
          : t("索引更正后", "After fix");
    const media =
      version === "inline" ? t("图片内嵌", "Inline images") : t("视频另存", "Videos separate");
    say("versionsInfo", t("1,693 条轨迹 · 377 份帧表", "1,693 episodes · 377 files") + " · " + media);
    say(
      "versionsPrompt",
      t(
        "点选版本，比较编号 " + current + " 的索引指向与实际文件。",
        "Choose a revision to compare the listed and actual paths for ID " + current + ".",
      ),
    );
    clear("pins");
    clear("compare");
    for (const id of allPins) {
      const m = maps.get(id),
        r = m.value.rows[current],
        x = r.runs[0],
        y = r.expected;
      const b = button("", () => changeVersion(id, current), "versionCard");
      const title = m.name + " · " + m.sha.slice(0, 7);
      b.setAttribute("aria-pressed", String(id === version));
      b.append(make("span", title, "versionName"));
      b.append(make("span", caption(id), "caption"));
      b.append(
        make(
          "strong",
          t(
            "索引 " + L.part(y.f) + " → 实际 " + L.part(x.f),
            "Listed " + L.part(y.f) + " → found " + L.part(x.f),
          ),
          r.status === "same" ? "agree" : "different",
        ),
      );
      b.append(make("span", mb(m.value.files[x.f].size) + t(" / 所在帧表", " frame file"), "volume"));
      const link = external(m.name + " @ " + m.sha + " ↗", m.link + "/tree/" + m.sha);
      link.className = "commit";
      $("pins").append(link);
      $("compare").append(b);
    }
    say(
      "comparisonNote",
      t(
        "三版的三列编号和每份帧表行数一致。lerobot 的视频单独存放，体积未计入。仅凭编号无法判断内容是否相同。",
        "The three ID columns and row counts per file agree across these revisions. Sizes exclude separate videos for lerobot. Matching IDs cannot establish identical recordings.",
      ),
    );
    const missed = maps.get("inline").value.counts.different;
    say("caseTitle", t("同一批帧表，换一份索引", "Same frame files, a new index"));
    say(
      "caseText",
      t(
        "在 lerobot/libero 的 1595a93 版本，逐条只查索引写的那个文件，会有 " +
          fmt(missed) +
          " 条找不到。维护者更正了一个索引文件。到了 a1aaacb 版本，377 份帧表的哈希都没变，1,693 条的路径已全部对上。HuggingFaceVLA/libero 是另一个仓库，8695891 版本仍有相同的路径差异。",
        "At lerobot/libero 1595a93, a lookup in each ID’s listed file misses " +
          fmt(missed) +
          " of 1,693 episodes. The maintainer changed one index file. At a1aaacb all 377 frame file hashes stayed the same, and all 1,693 paths agree. HuggingFaceVLA/libero is a separate repository. Its 8695891 revision has the same path discrepancy as the earlier lerobot revision.",
      ),
    );
  }
  function permal() {
    const url = "https://tryu-ai.github.io/robot-data-planner/receipt/locate/" + (zh ? "zh/" : "");
    return url + "#" + (version === "inline" ? "id" : version) + "-" + current;
  }
  $("version").onchange = () => changeVersion($("version").value, current);
  $("share").onclick = () => {
    if (mode === "public") copy(permal(), $("share"));
  };

  function setView(nextMode) {
    mode = nextMode;
    const pub = mode === "public";
    $("public").setAttribute("aria-pressed", String(pub));
    $("own").setAttribute("aria-pressed", String(!pub));
    show("source", pub);
    show("history", pub);
    show("local", !pub);
    show("insight", pub);
    show("method", pub);
    show("localSummary", !pub && !!result);
    show("localFooter", !pub && !!result);
    show("plan", !!result);
    show("desk", !!result);
    show("clear", !pub && (!!result || !!problem));
    show("work", !!task);
    for (const el of document.querySelectorAll(".file,#tryExercise")) el.disabled = !!task;
    for (const e of document.querySelectorAll("button.file")) {
      if (e.dataset.picker !== "onePicker" && !("webkitdirectory" in $(e.dataset.picker)))
        e.disabled = true;
    }
    show("fail", !!problem);
    if (problem) say("fail", message(problem));
    if (stepping) step(...stepping);
  }
  function prepare(r) {
    result = r;
    items = new Map();
    parts = new Map();
    byFile = new Map();
    ids = [];
    flags = [];
    if (!r) return;
    for (const f of r.files) {
      parts.set(keyOf(f), f);
      byFile.set(keyOf(f), []);
    }
    for (const x of r.rows) {
      items.set(x.id, x);
      ids.push(x.id);
      if (bad(x)) flags.push(x.id);
      for (const a of x.runs) byFile.get(keyOf(a)).push(a);
    }
    for (const arr of byFile.values()) arr.sort((a, b) => a.start - b.start);
  }
  function localSummary() {
    const v = result;
    const name = {
      root: t("所选数据集", "Selected dataset"),
      data: t("所选帧表", "Selected files"),
      one: t("所选帧表", "Selected file"),
      sample: t("模拟练习 · 每份文件 8 行", "Sample · 8 rows per file"),
    }[mode];
    const c = v.counts;
    say(
      "localTitle",
      name +
        " · " +
        t(
          fmt(v.found) + " 个编号 · " + fmt(v.frames) + " 行",
          plural(v.found, "ID") + " · " + plural(v.frames, "row"),
        ),
    );
    const scope = t(
      fmt(v.files.length) +
        " 个文件，帧表请求量 " +
        mb(v.bytes) +
        " / " +
        mb(v.totalBytes) +
        (v.metaBytes ? "，另读取索引和表头 " + mb(v.metaBytes) : "") +
        "。",
      plural(v.files.length, "file") +
        ". Frame ranges requested " +
        mb(v.bytes) +
        " / " +
        mb(v.totalBytes) +
        (v.metaBytes ? ", plus " + mb(v.metaBytes) + " of header and index" : "") +
        ".",
    );
    const counts = Object.entries(c)
      .map(([status, n]) => statusName(status) + " " + fmt(n))
      .join(" · ");
    say("localStats", counts + "。 ".replace("。", zh ? "。" : ".") + scope);
    show("nextFlag", flags.length > 1);
  }
  function statusName(k) {
    return {
      same: t("相符", "Match"),
      different: t("指向不同", "Elsewhere"),
      observed: t("已找到", "Seen"),
      order: t("复核行号", "Review rows"),
      several: t("多段", "Multiple runs"),
      extra: t("表外编号", "Unlisted ID"),
      unseen: t("未提供", "Unseen"),
      notInFile: t("指定文件中未见", "Absent in listed file"),
      elsewhere: t("指定文件未选", "Listed file unavailable"),
    }[k];
  }
  function reason(r) {
    const e = r.expected,
      x = r.runs[0];
    const listed = e ? (mode === "public" ? fileLabel(e.f) : partLabel(e.c, e.f)) : "";
    const found = x ? (mode === "public" ? fileLabel(x.f) : partLabel(x.c, x.f)) : "";
    switch (r.status) {
      case "different":
        return t(
          "索引指向 " +
            listed +
            "，其中没有编号 " +
            r.id +
            "。对应的全部 " +
            fmt(e.n) +
            " 行在 " +
            found +
            "。",
          "The index lists " +
            listed +
            ". It has no rows for ID " +
            r.id +
            ". All " +
            fmt(e.n) +
            " expected rows are in " +
            found +
            ".",
        );
      case "same":
        return t(
          "索引、实际文件和三列编号相符。只核对了所选范围。",
          "The listed file and all three ID columns agree for this episode in the checked files.",
        );
      case "observed":
        return t(
          "按所选文件中的编号定位。没有轨迹索引可比较，无法确认是否完整。",
          "Found by stored IDs. Without an episode index, completeness remains unknown.",
        );
      case "elsewhere":
        return t(
          "编号和区间与索引相符，但没有选入索引指向的 " + listed + "，无法核对该文件。",
          "The IDs and span match. The listed " +
            listed +
            " was not selected, so its contents are unknown.",
        );
      case "notInFile":
        return t(
          "索引指向 " + listed + "，该文件里未找到此编号。先检查是否少选了其他分片。",
          "ID absent in the listed " +
            listed +
            ". Check for other files before concluding that rows are missing.",
        );
      case "unseen":
        return t(
          "索引指向的 " + listed + " 未选入。已选文件中也未见此编号。",
          "The listed " + listed + " was not supplied. The ID was not seen in the selected files.",
        );
      case "order":
        return t(
          "实际行数、起点或编号顺序需要复核。所示行号只代表文件内的位置。",
          "Check the run length, starting IDs and order. The displayed positions are row offsets only.",
        );
      case "several":
        return t(
          "这个编号在所选文件中出现多段。保留每段，先核对版本与分片方式。",
          "This ID occurs in several runs. Keep every run and check the revision and boundaries.",
        );
      case "extra":
        return t(
          "所选索引没有此编号。请确认目录是否属于同一次交付。",
          "The supplied index has no row for this ID. Confirm the files belong to the same delivery.",
        );
    }
  }

  function renderTape(r) {
    clear("tracks");
    const pub = mode === "public";
    const e = r.expected,
      seen = new Set(),
      lines = [];
    let clipped = false;
    function add(q, label) {
      const key = keyOf(q);
      if (seen.has(key)) return;
      seen.add(key);
      lines.push([q, label]);
    }
    if (e) add(e, r.status === "same" ? t("相符", "Match") : t("索引", "Listed"));
    for (const q of r.runs) add(q, t("实际", "Read"));
    say("compareHeading", t("文件里有哪些编号？", "Which IDs are in each file?"));
    say("highlight", t("当前编号", "Current ID") + "  #" + r.id);
    for (const [q, label] of lines.slice(0, 4)) {
      const key = keyOf(q),
        arr = byFile.get(key);
      const el = make("div", "", "rail");
      const name = make("div", "", "railName");
      name.append(
        make("span", label),
        make(
          "b",
          mode === "one"
            ? t("所选帧表", "File")
            : q.c === 0 && pub
              ? fileLabel(q.f)
              : L.part(q.c) + "/" + L.part(q.f),
        ),
      );
      const tape = make("div", "", "tape");
      let note = "";
      if (!arr) {
        el.classList.add("absent");
        tape.textContent = t("本次选择不包含这个文件", "File outside selection");
        note = t("未选", "Not supplied");
      } else {
        const hits = arr.filter((a) => a.id === r.id);
        const position = hits.length ? arr.indexOf(hits[0]) : 0;
        const start = Math.min(Math.max(0, position - 2), Math.max(0, arr.length - 5));
        const visible = arr.slice(start, start + 5);
        const labels = [];
        if (visible.length < arr.length) clipped = true;
        for (const x of visible) {
          const hit = x.id === r.id;
          const text = "#" + x.id;
          const caption = text + " · " + rowLabel(x.start, x.n);
          const b = button(text, () => chooseId(x.id, true), hit ? "hit" : "");
          b.id = "run-" + q.c + "-" + q.f + "-" + x.start;
          b.setAttribute("aria-label", caption);
          b.title = caption;
          if (hit) b.setAttribute("aria-current", "true");
          b.style.flexGrow = "1";
          b.style.flexBasis = "0";
          if (text.length > 6) b.textContent = "#…" + String(x.id).slice(-4);
          tape.append(b);
          labels.push(caption);
        }
        tape.title = labels.join("\n");
        note =
          hits.length === 0
            ? t("没有此编号", "No match")
            : t(
                fmt(hits.reduce((a, x) => a + x.n, 0)) + " 行",
                plural(
                  hits.reduce((a, x) => a + x.n, 0),
                  "row",
                ),
              );
        el.classList.add(hits.length ? "found" : "missing");
      }
      el.append(
        name,
        tape,
        make("div", note, "railNote " + (!arr ? "" : el.classList.contains("found") ? "hit" : "miss")),
      );
      $("tracks").append(el);
    }
    const partial = lines.length > 4 || clipped;
    const a = partial
      ? t(
          "仅展示部分相邻编号。完整位置见下方 CSV。",
          "Showing nearby IDs only. See CSV for all positions.",
        )
      : t(
          "方块按文件顺序排列，宽度不代表行数。",
          "Tiles follow file order. Widths do not represent row counts.",
        );
    say(
      "plotNote",
      a + " " + t("点编号切换，行号从 0 开始。", "Pick an ID to switch. Row numbers start at zero."),
    );
  }
  function renderId() {
    const r = items.get(current),
      x = r.runs[0],
      single = r.runs.length === 1;
    const i = ids.indexOf(current);
    $("previous").disabled = i === 0;
    $("next").disabled = i === ids.length - 1;
    $("idInput").value = String(current);
    $("idInput").classList.toggle("long", String(current).length > 6);
    show("idError", false);
    say(
      "range",
      mode === "public"
        ? t("编号 0–1692", "IDs 0–1692")
        : t(fmt(ids.length) + " 个可查编号", plural(ids.length, "available ID")),
    );
    clear("shortcuts");
    const presets =
      mode === "public"
        ? [0, 3, 1692]
        : [...new Set([ids[0], flags[0], ids.at(-1)].filter((a) => a !== undefined))];
    for (const n of presets) {
      const b = button("#" + n, () => chooseId(n, true));
      b.disabled = n === current;
      $("shortcuts").append(b);
    }
    const hasPath = single && mode !== "one";
    show("folder", hasPath);
    show("targetActions", hasPath || mode === "public");
    show("copyPath", hasPath);
    show("get", mode === "public");
    say(
      "where",
      t("编号", "ID") +
        " " +
        r.id +
        "  /  " +
        (single ? t("实际位置", "STORED LOCATION") : t("查询结果", "RESULT")),
    );
    say("folder", hasPath ? "data/chunk-" + L.part(x.c) + "/" : "");
    $("file").classList.toggle("message", !hasPath);
    if (single) {
      const f = parts.get(keyOf(x));
      say("file", hasPath ? fileLabel(x.f) + ".parquet" : t("所选文件", "Selected file"));
      const label = rowLabel(x.start, x.n) + " · " + t(fmt(x.n) + " 行", plural(x.n, "row"));
      say("offset", label + "  ·  " + mb(f.size) + t(" / 整份文件", " full file"));
      $("offset").title = size(f.size);
    } else {
      say(
        "file",
        r.runs.length
          ? t("找到 " + fmt(r.runs.length) + " 段", plural(r.runs.length, "run") + " found")
          : t("所选范围内未找到", "No match in selection"),
      );
      say(
        "offset",
        r.runs.length
          ? t("下方位置表列出每一段。", "See every run in the table below.")
          : t("完整性未知", "Completeness unknown"),
      );
      $("offset").title = "";
    }
    const status = $("status");
    status.textContent = reason(r);
    status.classList.toggle("warn", bad(r));
    renderTape(r);
    if (mode === "public") describeVersion();
  }
  function chooseId(id, focus = false) {
    if (!items.has(id)) return;
    current = id;
    renderId();
    useId();
    if (mode === "public" && /^(#id|#before|#after)-/.test(location.hash))
      mark("#" + (version === "inline" ? "id" : version) + "-" + current);
    if (focus) {
      $("idInput").focus({ preventScroll: true });
      $("idInput").select();
    }
  }
  function inputId() {
    const s = $("idInput").value.trim(),
      n = Number(s);
    if (!/^\d{1,13}$/.test(s) || !items.has(n)) {
      show("idError");
      say(
        "idError",
        t(
          "该编号不在目前的列表中。下方仍是编号 " + current + " 的结果。",
          "That ID is outside this list. Still showing ID " + current + ".",
        ),
      );
      return;
    }
    chooseId(n);
  }
  function resetPlan() {
    clear("bars");
    say("policyText", "");
    show("policy", false);
    selection = null;
    show("planBody", false);
    show("listError", false);
    $("csvBox").open = false;
    setCode(false);
    clear("files");
    say("csv", "");
    say("python", "");
  }
  function setCode(open) {
    show("codeBox", open);
    $("toggleCode").setAttribute("aria-expanded", String(open));
    say("toggleCode", open ? t("收起 Python", "Hide Python") : t("查看 Python", "Show Python"));
  }
  function table(rows) {
    const csv = L.csv(rows);
    if (mode !== "one") return csv;
    return csv.replaceAll("data/chunk-000/file-000.parquet", "selected_file");
  }
  function fileList(v) {
    clear("files");
    for (const f of v.files.slice(0, 12)) {
      const a = make("div", "", "partLine"),
        label = localName(f.c, f.f);
      a.append(
        mode === "public" ? external(label + " ↗", P.fileUrl(f, reference.sha)) : make("span", label),
        make("span", mb(f.size)),
      );
      $("files").append(a);
    }
    if (v.files.length > 12)
      $("files").append(
        make("p", t("列出前 12 个，其余见 CSV。", "Showing 12 files. See CSV for the rest.")),
      );
  }
  function useId() {
    $("list").value = String(current);
    applySelection();
  }
  function applySelection() {
    resetPlan();
    const pub = mode === "public";
    say(
      "planTitle",
      pub
        ? t("只取需要的分片", "Get only the files you need")
        : t("导出所选位置", "Export row locations"),
    );
    const raw = $("list").value;
    try {
      selection = L.choose(raw, items);
    } catch (e) {
      say(
        "listError",
        e.reason === "unknown"
          ? t(
              "列表中有不存在的编号。请检查选择范围。",
              "At least one ID is outside this list. Check the selection.",
            )
          : t(
              "用逗号分隔编号或范围，一次最多 5,000 个。",
              "Enter up to 5,000 IDs, separated by commas or inclusive ranges.",
            ),
      );
      show("listError");
      return;
    }
    const n = selection.length;
    const v = L.selection(selection, items, parts);
    const k = v.files.length,
      canCode = pub && k > 0 && k <= 6 && n <= 64;
    const label = t(
      fmt(n) + " 个编号 · " + fmt(k) + " 个文件 · " + mb(v.bytes),
      plural(n, "ID") + " · " + plural(k, "file") + " · " + mb(v.bytes),
    );
    say("picked", label);
    const total = t(fmt(v.rows) + " 行。", "Selected " + plural(v.rows, "row") + ". ");
    say(
      "cost",
      total +
        (pub
          ? t(
              "按整个分片计算，同一个文件只计一次。" +
                (version === "inline" ? "含内嵌图片。" : "不含单独的视频。"),
              "Counts whole files once each. " +
                (version === "inline" ? "Includes embedded images." : "Excludes separate videos."),
            )
          : t("对应文件的体积，仅供参考，不会下载。", "Size of the corresponding files. No download.")),
    );
    fileList(v);
    show("policy", pub && n > 1);
    if (pub && n > 1) {
      clear("bars");
      const p = P.comparePaths(selection, items, parts);
      for (const [key, label] of [
        ["single", t("逐条查指定文件", "Each listed file")],
        ["union", t("合查所列文件", "Union of listed files")],
        ["observed", t("按实际位置查", "Observed locations")],
      ]) {
        const row = make("div", "", "rule");
        const track = make("div", "", "barBg"),
          fill = make("div", "", "barFill " + key);
        fill.style.width = (p[key] / p.observed) * 100 + "%";
        track.append(fill);
        row.append(make("span", label), track, make("b", fmt(p[key])));
        $("bars").append(row);
      }
      say(
        "policyText",
        t(
          "所选编号的索引合计指向 " +
            fmt(p.listed) +
            " 份文件。实际需要 " +
            fmt(p.actual) +
            " 份。合查时，即便某一条的指向有误，也可能在另一条指向的文件里找到它。",
          "The index lists " +
            plural(p.listed, "file") +
            " for these IDs. Their rows occupy " +
            plural(p.actual, "file") +
            ". Searching the listed files together can find an ID in a file named by another episode.",
        ),
      );
    }
    show("toggleCode", canCode);
    show("tooMany", pub && !canCode);
    if (canCode) say("python", P.snippet(reference, selection));
    say(
      "exportNote",
      pub
        ? t(
            "公开版本的派生位置。示例仅显示所选结果的前 8 行。",
            "Derived positions in this public revision. Preview limited to the first eight rows of your selection.",
          )
        : t(
            "包含编号、位置和规范分片名，可能泄露数据规模。仅保存在本机，分享前请检查。预览限所选结果的前 8 行。",
            "Contains IDs, positions and normalized file labels. These can reveal dataset scale. Inspect before sharing. Preview limited to eight selected rows.",
          ),
    );
    say(
      "csv",
      table(selection.slice(0, 8).map((i) => items.get(i)))
        .split("\r\n")
        .slice(0, 9)
        .join("\n"),
    );
    say("saveSelection", t("下载所选 " + fmt(n) + " 个编号", "Save " + plural(n, "ID")));
    say("saveAll", t("全部 " + fmt(ids.length) + " 个编号", "All " + plural(ids.length, "ID")));
    show("saveAll", n < ids.length);
    show("planBody");
  }

  function saveRows(rows) {
    const blob = new Blob([table(rows)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download =
      mode === "public"
        ? "libero-" + reference.sha.slice(0, 7) + ".csv"
        : mode === "sample"
          ? "swapped-pointers.csv"
          : "episode-positions.csv";
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  function message(code) {
    switch (code) {
      case "conflict":
        return t(
          "轨迹索引本身有矛盾。先查行数与编号，或只选 data 目录查实际位置。",
          "The episode index conflicts. Check the index first or select only the data directory.",
        );
      case "header":
      case "version":
      case "template":
        return t(
          "根目录需要标准 LeRobot v3.0 的 info.json 和路径模板。也可以只选帧表。",
          "Dataset mode expects standard LeRobot v3.0 info.json and paths. You can check frame files alone.",
        );
      case "folder":
      case "path":
        return t(
          "请选同一版本的根目录或 data 目录。文件应为 chunk-000/file-000.parquet 这样的路径。",
          "Choose one dataset root or data folder with paths like chunk-000/file-000.parquet.",
        );
      case "columns":
      case "value":
        return t(
          "需要三列非负整数编号，且不能为空。请检查文件类型。",
          "Three non-negative integer ID columns without nulls are required. Check the file type.",
        );
      case "codec":
        return t(
          "仅支持未压缩、Snappy 或 Zstd 的编号列。",
          "Only uncompressed, Snappy or Zstd ID columns are supported.",
        );
      case "empty":
        return t(
          "文件没有可检查的行。没有生成部分结果。",
          "A supplied file has no rows. No partial result was produced.",
        );
      case "size":
      case "limits":
      case "runs":
        return t(
          "超过读取上限，请查看“读取哪些内容”或改用单文件模式。",
          "Read limit exceeded. See the supported scope or check a single file.",
        );
      case "worker":
        return t(
          "本机读取线程不可用。请试桌面浏览器或命令行。",
          "Local worker unavailable. Try a desktop browser or the command line.",
        );
      case "timeout":
        return t("已到五分钟上限。可分别检查帧表。", "Five-minute limit reached. Try one frame file.");
      default:
        return t(
          "无法完成检查。请核对文件结构、权限和格式。未生成部分结果。",
          "Could not finish. Check structure, permissions and file format. No partial result was produced.",
        );
    }
  }
  function stop() {
    if (task) {
      const w = task;
      task = null;
      clearTimeout(w.timer);
      w.worker.terminate();
      URL.revokeObjectURL(w.url);
    }
    stepping = null;
    show("work", false);
    say("progress", "");
  }
  function clearState() {
    stop();
    prepare(null);
    problem = null;
    current = 0;
    resetPlan();
    $("idInput").value = $("list").value = "";
    for (const id of [
      "file",
      "where",
      "folder",
      "offset",
      "status",
      "tracks",
      "localTitle",
      "localStats",
      "range",
      "shortcuts",
      "picked",
      "cost",
      "idError",
      "listError",
      "fail",
      "highlight",
      "toast",
      "exportNote",
      "saveAll",
      "saveSelection",
    ])
      clear(id);
    $("offset").title = "";
    for (const id of ["rootPicker", "onePicker", "dataPicker"]) $(id).value = "";
  }
  function failure(code) {
    clearState();
    problem = code || "read";
    setView("local");
  }
  function step(stage, a, b) {
    stepping = [stage, a, b];
    $("meter").max = b;
    $("meter").value = a;
    say(
      "progress",
      (stage === "data" ? t("读取帧表", "Reading files") : t("读取索引", "Reading index")) +
        "  " +
        a +
        " / " +
        b,
    );
  }
  function setupEntries(type, files) {
    if (!files.length || files.length > 100000) L.fail("limits");
    const meta = type === "root" || type === "sample" ? [] : null,
      parts = [],
      buffers = [];
    function add(f, name, out) {
      out.push({ name, size: f.size, slot: buffers.length });
      buffers.push(f);
    }
    if (type === "one") {
      if (files.length !== 1) L.fail("folder");
      add(files[0], "data/chunk-000/file-000.parquet", parts);
    } else {
      let directory = null;
      for (const file of files) {
        const [top, ...rest] = file.webkitRelativePath.split("/");
        if (!top || !rest.length || (directory !== null && top !== directory)) L.fail("folder");
        directory = top;
        const p = rest.join("/");
        if (
          meta &&
          (p === "meta/info.json" ||
            (p.startsWith("meta/episodes/") && p.toLowerCase().endsWith(".parquet")))
        ) {
          add(file, p.slice(5), meta);
          continue;
        }
        if (meta && !p.startsWith("data/")) continue;
        const relative = meta ? p.slice(5) : p;
        if (
          relative.split("/").some((s) => s.startsWith(".")) &&
          !relative.toLowerCase().endsWith(".parquet")
        )
          continue;
        if (!/^chunk-[0-9]{3,6}\/file-[0-9]{3,6}\.parquet$/.test(relative)) L.fail("folder");
        add(file, "data/" + relative, parts);
      }
    }
    if (!parts.length || parts.length > 8192 || (meta && (meta.length === 0 || meta.length > 2049)))
      L.fail("folder");
    return { meta, parts, buffers };
  }
  function start(type, files) {
    clearState();
    setView(type);
    let data;
    try {
      data = setupEntries(type, files);
    } catch (e) {
      failure(e.reason);
      return;
    }
    const url = URL.createObjectURL(new Blob([WORKER], { type: "text/javascript" }));
    let worker;
    try {
      worker = new Worker(url);
    } catch {
      URL.revokeObjectURL(url);
      failure("worker");
      return;
    }
    const timer = setTimeout(() => {
      if (task?.worker === worker) failure("timeout");
    }, 300000);
    task = { worker, url, timer };
    setView(type);
    step(data.meta ? "meta" : "data", 0, (data.meta || data.parts).length);
    const fail = () => {
      if (task?.worker === worker) failure("read");
    };
    worker.onerror = fail;
    worker.onmessageerror = fail;
    worker.onmessage = async (evt) => {
      if (task?.worker !== worker) return;
      const v = evt.data;
      try {
        if (v.type === "read") {
          const f = data.buffers[v.slot];
          if (
            !f ||
            !Number.isSafeInteger(v.start) ||
            !Number.isSafeInteger(v.length) ||
            v.start < 0 ||
            v.length <= 0 ||
            v.length > 32 * 1048576 ||
            v.start + v.length > f.size
          )
            throw Error();
          const bytes = await f.slice(v.start, v.start + v.length).arrayBuffer();
          if (task?.worker !== worker) return;
          if (bytes.byteLength !== v.length) throw Error();
          worker.postMessage({ seq: v.seq, bytes }, [bytes]);
          return;
        }
        if (v.type === "step") {
          step(v.stage, v.done, v.total);
          return;
        }
        if (v.type === "failure") {
          failure(v.reason);
          return;
        }
        if (v.type !== "done") throw Error();
        stop();
        prepare(v.result);
        setView(type);
        localSummary();
        const id =
          flags.find((n) => items.get(n).status === "different") ??
          flags.find((n) => items.get(n).runs.length) ??
          flags[0] ??
          ids[0];
        chooseId(id);
        $("localSummary").scrollIntoView({ block: "start" });
      } catch {
        failure("read");
      }
    };
    worker.postMessage({ meta: data.meta, parts: data.parts });
  }
  function sample() {
    const files = Object.entries(EXERCISE).map(([p, str]) => {
      const b = Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
      const blob = new Blob([b]);
      return { size: b.byteLength, webkitRelativePath: "sample/" + p, slice: blob.slice.bind(blob) };
    });
    start("sample", files);
  }
  function reset(local = false, n = 3) {
    clearState();
    prepare(local ? null : example);
    setView(local ? "local" : "public");
    if (!local) chooseId(items.has(n) ? n : 3);
  }
  function jump(id) {
    $(id).scrollIntoView({ block: "start" });
  }
  function route() {
    const x = location.hash.slice(1);
    if (x === "own") {
      reset(true);
      return;
    }
    if (x === "swap") {
      reset(true);
      sample();
      return;
    }
    const m = /^(id|before|after)-(\d{1,4})$/.exec(x);
    if (m && Number(m[2]) < 1693) {
      changeVersion(m[1] === "id" ? "inline" : m[1], +m[2], false);
      return;
    }
    if (x === "method" || x === "plan" || x === "history") {
      if (x === "method" && mode !== "public") reset(false);
      jump(x);
      return;
    }
    reset(false);
  }
  function mark(hash) {
    try {
      history.replaceState(null, "", hash);
    } catch {}
  }
  $("public").onclick = () => {
    changeVersion(version, mode === "public" ? current : 3);
  };
  $("own").onclick = () => {
    if (mode === "public") reset(true);
    mark("#own");
  };
  $("clear").onclick = $("cancel").onclick = () => {
    reset(true);
    mark("#own");
  };
  $("tryExercise").onclick = () => {
    sample();
    mark("#swap");
  };
  $("nextFlag").onclick = () => chooseId(flags[(flags.indexOf(current) + 1) % flags.length]);
  for (const [k, v] of [
    ["root", "rootPicker"],
    ["data", "dataPicker"],
    ["one", "onePicker"],
  ]) {
    const picker = $(v);
    document.querySelector('[data-picker="' + v + '"]').onclick = () => picker.click();
    picker.onchange = () => {
      const list = Array.from(picker.files);
      picker.value = "";
      if (list.length) {
        mark("#own");
        start(k, list);
      }
    };
  }
  $("previous").onclick = () => chooseId(ids[ids.indexOf(current) - 1]);
  $("next").onclick = () => chooseId(ids[ids.indexOf(current) + 1]);
  $("find").onclick = inputId;
  $("idInput").onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      inputId();
    }
  };
  $("idInput").oninput = () => {
    $("idInput").classList.toggle("long", $("idInput").value.length > 6);
    show("idError", false);
  };
  $("list").oninput = resetPlan;
  $("list").onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      applySelection();
    }
  };
  $("resetList").onclick = useId;
  $("apply").onclick = applySelection;
  $("saveSelection").onclick = () => {
    if (selection) saveRows(selection.map((n) => items.get(n)));
  };
  $("saveAll").onclick = () => saveRows(result.rows);
  $("copyPath").onclick = () => {
    const x = items.get(current)?.runs[0];
    if (x && mode !== "one") copy(L.path(x.c, x.f), $("copyPath"));
  };
  $("copyCode").onclick = () => {
    if (mode === "public" && $("python").textContent) copy($("python").textContent, $("copyCode"));
  };
  $("toggleCode").onclick = () => setCode($("codeBox").hidden);
  $("get").onclick = (e) => {
    e.preventDefault();
    useId();
    setCode(true);
    jump("plan");
  };
  $("demoJump").onclick = () => {
    changeVersion("before", 3);
    jump("desk");
  };
  $("allJump").onclick = () => {
    $("list").value = "0-1692";
    applySelection();
    jump("plan");
  };
  $("toMethod").onclick = (e) => {
    e.preventDefault();
    jump("method");
  };
  $("batchJump").onclick = () => {
    $("list").value = "0-9";
    applySelection();
    jump("plan");
  };
  $("language").onclick = () => {
    const open = !$("codeBox").hidden,
      sel = !!selection,
      csvOpen = $("csvBox").open;
    zh = !zh;
    initText();
    setView(mode);
    if (result) {
      if (mode !== "public") localSummary();
      renderId();
      if (sel) applySelection();
      else {
        resetPlan();
        say(
          "planTitle",
          mode === "public"
            ? t("只取需要的分片", "Get only the files you need")
            : t("导出所选位置", "Export row locations"),
        );
      }
      if (open) setCode(true);
      $("csvBox").open = csvOpen;
    }
  };
  window.addEventListener("hashchange", route);
  initText();
  const originalHash = location.hash;
  if (["#plan", "#method", "#history"].includes(originalHash)) reset();
  route();
})();
