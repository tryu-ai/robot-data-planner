// SPDX-License-Identifier: Apache-2.0
"use strict";
(() => {
  const C = ClipYield,
    $ = (k) => document.getElementById(k),
    qa = (s) => Array.from(document.querySelectorAll(s));
  // Rebuild the exact initial file without serializing the live document.
  const mainSource = document.currentScript.textContent;
  const digest = document
    .querySelector('meta[http-equiv="Content-Security-Policy"]')
    .content.match(/sha256-([A-Za-z0-9+/]{43}=)/)[1];
  const clean = ORIGINAL.replace("@sha@", () => digest).replace("@app@", () => mainSource);
  const exampleText = $("paste").placeholder;
  const msg = (k, t) => ($(k).textContent = t),
    hide = (k, v = true) => ($(k).hidden = v);
  const fmt = (x) => x.toLocaleString("en-US"),
    rate = (a, b) => (b ? ((a / b) * 100).toFixed(2) + "%" : "—");
  const translate = (a, b) => (zh ? a : b);
  const t = translate;
  let zh = INITIAL_ZH;
  let rows = C.example(DATA),
    origin = "sample",
    rule = "any",
    direct = false,
    detailID = 26;
  let plan,
    choice,
    visible = [],
    pins = new Set(),
    limit = 0,
    job = null,
    banner = null,
    exportError = "",
    sourceRead = 0;
  let demoIndex = 0;
  function save(name, text, mime = "text/csv;charset=utf-8") {
    const a = document.createElement("a"),
      url = URL.createObjectURL(new Blob([text], { type: mime }));
    a.href = url;
    a.download = name;
    a.rel = "noopener";
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 25000);
  }
  function translateStatic() {
    document.documentElement.lang = zh ? "zh-Hans" : "en";
    document.title = TITLES[Number(!zh)];
    for (const el of qa("[data-t]")) el.textContent = WORDS[+el.dataset.t][Number(!zh)];
    for (const el of qa("[data-aria]"))
      el.setAttribute("aria-label", WORDS[+el.dataset.aria][Number(!zh)]);
    $("home").href = HOME + (zh ? "#zh" : "#en");
  }
  function buildTape() {
    for (const c of DATA[26].mask) {
      const el = document.createElement("i");
      el.classList.toggle("miss", c === "0");
      el.classList.toggle("solo", c === "1" || c === "2");
      el.setAttribute("aria-hidden", "true");
      $("tape").append(el);
    }
    for (const [name, a] of [
      ["edge", 0],
      ["middle", 29],
    ])
      for (let j = 0; j < 60; j++) {
        const el = document.createElement("i");
        if (j === a || j === a + 1) el.className = "miss";
        $(name).append(el);
      }
  }
  function demo() {
    const a = demoIndex,
      pass = a > 0;
    $("demoN").value = String(a);
    msg("rangeDemo", t("第 " + a + "–" + (a + 29) + " 帧", "Frames " + a + "–" + (a + 29)));
    msg("resultDemo", pass ? t("✓　30 帧连续", "✓　30 in a row") : t("×　缺 1 帧", "×　1 missing"));
    msg("moveDemo", pass ? t("回到起点", "Reset") : t("挪一帧 →", "Move 1 frame →"));
    msg("demoValue", String(a));
    msg(
      "demoHint",
      pass
        ? t(
            "这一段够两秒。全步有 23 个合格起点，最多取 1 段。",
            "Two seconds fit. 23 starts work, but only one clip fits.",
          )
        : t(
            "从第 0 帧切失败，剩下 23 帧不够再切。",
            "Frame 0 breaks this clip. The remaining 23 frames are too short.",
          ),
    );
    $("overlay").style.left = (100 * a) / 53 + "%";
    $("tape").classList.toggle("good", pass);
    $("demo").classList.toggle("good", pass);
    qa("#tape i").forEach((el, i) => {
      el.classList.toggle("covered", i >= a && i < a + 30);
      el.classList.toggle("lane", i % 5 === 0);
    });
  }
  function setCost(n) {
    if (!plan) return;
    limit = Math.max(0, Math.min(plan.limit, Math.floor(n)));
    choice = C.pick(plan, limit);
    const s = plan.summary,
      p = choice;
    $("budget").value = String(limit);
    msg("amount", fmt(limit));
    $("minus").disabled = limit === 0;
    $("plus").disabled = limit === plan.limit;
    for (const b of qa("[data-cost]"))
      b.disabled = b.dataset.cost === "0" ? limit === 0 : limit === plan.limit;
    msg(
      "nextHint",
      p.next === null
        ? !s.max
          ? t(
              "没有足够长的合格区间。试试较短的片长。",
              "No clean run is long enough. Try a shorter clip.",
            )
          : s.blocked
            ? t("已达到保护条件下的上限。", "At the limit with the current pins.")
            : plan.limit === 0
              ? t("不用替换合格旧片，已取到最多。", "The maximum needs no replacements.")
              : t("已达到所选条件下的上限。", "At the limit for this rule.")
        : t(
            "再多 1 段，替换上限至少要调到 " + fmt(p.next) + " 段。",
            "For one more clip, allow at least " + fmt(p.next) + " replacements.",
          ),
    );
    msg("total", fmt(p.total));
    msg("gain", "+" + fmt(p.extra));
    msg(
      "debit",
      t(
        "保留 " +
          fmt(p.kept) +
          " 段，撤换 " +
          fmt(p.retired) +
          " 段，另审 " +
          fmt(p.fresh) +
          " 段新片。",
        fmt(p.kept) + " kept · " + fmt(p.retired) + " retired · " + fmt(p.fresh) + " new for review.",
      ),
    );
    const parts = [t("不设保护时最多 " + fmt(s.max) + " 段。", "Unpinned maximum " + fmt(s.max) + ".")];
    if (pins.size)
      parts.push(
        t(
          "保护了 " + fmt(pins.size) + " 个步骤，少取 " + fmt(s.blocked) + " 段。",
          fmt(pins.size) + " steps pinned, " + fmt(s.blocked) + " gains blocked.",
        ),
      );
    if (p.budget > p.retired)
      parts.push(
        t(
          "有 " + fmt(p.budget - p.retired) + " 个替换名额用不到。",
          fmt(p.budget - p.retired) + " allowed replacements left unused.",
        ),
      );
    parts.push(
      t(
        "条件或帧长改变会把替换上限重置到 0。",
        "Changing the rule or length resets the budget to zero.",
      ),
    );
    msg("resultNote", parts.join(" "));
    $("getChanges").disabled = !p.extra;
    $("getList").disabled = !p.total;
    msg("exportError", "");
    exportError = "";
    renderRow();
  }
  function showSource() {
    const local = origin !== "sample";
    $("sourceLabel").classList.toggle("ownData", local);
    msg(
      "sourceLabel",
      local
        ? t("本机 · " + fmt(rows.length) + " 个步骤", "Local · " + fmt(rows.length) + " steps")
        : t("公开示例 · 106 步", "Sample · 106 steps"),
    );
    msg("switch", local ? t("清除并恢复示例", "Clear & reset") : t("切换到我的表", "Use my table"));
    hide("channelWrap", local);
    hide("proofWrap", local);
    hide("inputInfo", !local);
    if (local) {
      const x = {
        frame: t("逐帧 CSV", "Frame CSV"),
        span: t("缺口 CSV", "Gap CSV"),
        hands: t("手部标志", "Hand flags"),
        column: t("自选二值列", "Custom binary flag"),
      }[origin];
      const y = {
        any: t("任一只手，可换手", "either hand, can switch"),
        left: t("左手", "left"),
        right: t("右手", "right"),
        both: t("双手", "both"),
        one: t("1 为有效", "1 passes"),
        zero: t("0 为有效", "0 passes"),
      }[rule];
      msg(
        "inputInfo",
        x +
          (y ? " · " + y : "") +
          (direct ? t(" · 每只计入的手 21 点均为 1", " · all 21 joint statuses equal 1") : "") +
          (sourceRead
            ? t(" · 已请求 " + fmt(sourceRead) + " 字节", " · " + fmt(sourceRead) + " bytes requested")
            : ""),
      );
    }
  }
  function currentWidth(input = "width") {
    const raw = $(input).value;
    if (!/^[1-9]\d{0,6}$/.test(raw)) return 0;
    const n = Number(raw);
    return n <= C.limits.width ? n : 0;
  }
  function renderPlan() {
    const w = currentWidth();
    showSource();
    hide("widthError", !!w);
    hide("output", !w);
    $("width").setAttribute("aria-invalid", String(!w));
    for (const b of qa("[data-w]")) b.setAttribute("aria-pressed", String(+b.dataset.w === w));
    msg(
      "duration",
      origin === "sample" && w ? t((w / 15).toFixed(2) + " 秒", (w / 15).toFixed(2) + " s") : "",
    );
    if (!w) {
      plan = null;
      choice = null;
      msg("widthError", t("请用 1 到 1,000,000 的整帧。", "Use an integer between 1 and 1,000,000."));
      return;
    }
    plan = C.analyze(rows, w, pins);
    const s = plan.summary;
    msg("rate", rate(s.good, s.frames));
    msg("frameD", fmt(s.good) + " / " + fmt(s.frames));
    msg("rateStart", rate(s.eligible, s.starts));
    msg(
      "startD",
      s.starts
        ? fmt(s.eligible) + " / " + fmt(s.starts)
        : t("没有足够长的步骤", "No step is long enough"),
    );
    msg("aligned", fmt(s.baseline));
    msg("slotD", t("共 " + fmt(s.slots) + " 个整段", "Out of " + fmt(s.slots) + " slots"));
    msg("noMove", "+" + fmt(s.free));
    msg(
      "shortD",
      t("全部保留后可达 " + fmt(s.baseline + s.free), fmt(s.baseline + s.free) + " with all kept"),
    );
    let note = t(
      "起点可以重叠，不能换算成总时长。",
      "Starts can overlap. Don’t convert them to total time.",
    );
    if (direct)
      note += t(
        " 严格假设要求计入的手在每帧都有 21 个状态为 1 的关节。这项规则不验证位置精度。",
        " Each counted hand needs all 21 joint statuses equal to 1 in that frame. This checks labels only.",
      );
    if (origin === "sample" && rule === "any" && w === 30 && !direct)
      note += t(
        " 此例允许换手。如果同一只手须全程在场，只有 6,308 个起点合格。",
        " This example allows hand switches. Requiring the same hand throughout leaves 6,308 starts.",
      );
    if (origin === "hands" || origin === "column")
      note += t(
        " 只检查这份表内的顺序行，无法知道末尾是否缺失。",
        " Only selected rows are counted. A missing tail cannot be detected.",
      );
    msg("rateNote", note);
    msg(
      "stepNote",
      t(
        fmt(s.tooShort) + " 步太短，" + fmt(s.noFit) + " 步够长但无合格整段。",
        fmt(s.tooShort) + " too short, " + fmt(s.noFit) + " long enough but no clip passes.",
      ),
    );
    $("budget").max = String(plan.limit || 1);
    $("budget").disabled = !plan.limit;
    if ($("view").value === "gain" && !plan.steps.some((x) => x.max > x.baseline))
      $("view").value = "all";
    chooseRows();
    setCost(limit);
  }
  function changeWidth(w) {
    if (w !== undefined) $("width").value = String(w);
    limit = 0;
    renderPlan();
  }
  function selectRow(num) {
    if (!visible.length) return;
    const pos = Math.max(0, Math.min(num, visible.length - 1));
    detailID = visible[pos].id;
    renderRow();
  }
  function chooseRows() {
    if (!plan) return;
    const filter = $("view").value;
    visible = plan.steps.filter((x) =>
      filter === "gain"
        ? x.max > x.baseline
        : filter === "none"
          ? x.max === 0
          : filter === "pin"
            ? x.pin
            : true,
    );
    if (!visible.some((x) => x.id === detailID)) detailID = visible[0]?.id ?? null;
    msg("navError", "");
  }
  function draw(canvas, step, base) {
    const box = canvas.getBoundingClientRect();
    if (!box.width) return;
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(box.width * ratio));
    canvas.height = Math.round(37 * ratio);
    const ct = canvas.getContext("2d"),
      scale = canvas.width / step.n,
      y = canvas.height;
    const drawBox = (a, b, color) => {
      ct.fillStyle = color;
      ct.fillRect(a * scale, 0, Math.max(1, (b - a) * scale), y);
    };
    for (const r of step.runs) {
      const { from, count, kind } = base
        ? { from: r.grid, count: r.old, kind: "keep" }
        : C.selection(r, choice);
      if (!count) continue;
      const end = from + count * plan.w;
      drawBox(from, end, kind === "keep" ? "#137360" : "#b4ec52");
      if (plan.w * scale > 3 * ratio) {
        ct.fillStyle = "#fffef9";
        for (let i = 1; i < count; i++)
          ct.fillRect((from + i * plan.w) * scale - 0.7 * ratio, 0, 1.4 * ratio, y);
      }
    }
    for (const [a, b] of step.miss) {
      drawBox(a, b, "#bd4f2a");
      if ((b - a) * scale < 5) continue;
      ct.save();
      ct.beginPath();
      ct.rect(a * scale, 0, (b - a) * scale, y);
      ct.clip();
      ct.strokeStyle = "#ffbb99";
      ct.lineWidth = 2 * ratio;
      ct.beginPath();
      for (let i = a * scale - y; i < b * scale; i += 6 * ratio) {
        ct.moveTo(i, 0);
        ct.lineTo(i + y, y);
      }
      ct.stroke();
      ct.restore();
    }
  }
  function drawBoth() {
    const item = visible.find((x) => x.id === detailID);
    if (!item || !plan || !choice) return;
    draw($("before"), item, true);
    draw($("after"), item, false);
  }
  function listIntervals(item) {
    const out = $("ranges");
    out.replaceChildren();
    function add(label, s) {
      const line = document.createElement("p");
      line.textContent = s === null ? label : label + "　" + (s.join("  ") || "—");
      out.append(line);
    }
    function pickRanges(grid) {
      const tokens = [];
      for (const r of item.runs) {
        const { from, count } = grid ? { from: r.grid, count: r.old } : C.selection(r, choice);
        for (let i = 0; i < count; i++) {
          if (tokens.length === 36) {
            tokens.push("…");
            return tokens;
          }
          const a = from + i * plan.w;
          tokens.push("[" + a + ", " + (a + plan.w) + ")");
        }
      }
      return tokens;
    }
    add(
      t("缺口", "Gaps"),
      item.miss
        .slice(0, 36)
        .map(([a, b]) => "[" + a + ", " + b + ")")
        .concat(item.miss.length > 36 ? ["…"] : []),
    );
    add(t("固定", "Grid"), pickRanges(true));
    add(t("方案", "Plan"), pickRanges(false));
    add(
      t(
        "含起点、不含终点。每行最多预览 36 项。",
        "Start included, end excluded. Preview capped at 36 per row.",
      ),
      null,
    );
  }
  function renderRow() {
    if (!plan || !choice) return;
    const idx = visible.findIndex((x) => x.id === detailID);
    const x = visible[idx];
    $("prevRow").disabled = idx <= 0;
    $("nextRow").disabled = idx < 0 || idx + 1 === visible.length;
    hide("detail", !x);
    $("ids").replaceChildren();
    msg(
      "pos",
      x ? fmt(idx + 1) + " / " + fmt(visible.length) : t("没有符合条件的步骤。", "No matching steps."),
    );
    if (!x) return;
    const size = window.innerWidth <= 560 ? 3 : 6;
    const from = Math.max(0, Math.min(visible.length - size, idx - Math.floor(size / 2)));
    for (let i = from; i < Math.min(from + size, visible.length); i++) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = (visible[i].pin ? "◆ " : "#") + visible[i].id;
      b.setAttribute("aria-current", String(i === idx));
      b.addEventListener("click", () => {
        selectRow(i);
        $("ids").querySelector("[aria-current=true]")?.focus({ preventScroll: true });
      });
      $("ids").append(b);
    }
    const counts = C.stepStats(x, choice);
    msg(
      "stepTitle",
      t("步骤 " + x.id + " · " + fmt(x.n) + " 帧", "Step " + x.id + " · " + fmt(x.n) + " frames"),
    );
    msg("pin", x.pin ? t("解除这步保护", "Unpin this step") : t("保护这步原片", "Pin grid clips"));
    $("pin").setAttribute("aria-pressed", String(x.pin));
    hide("unpin", !pins.size);
    msg("oldCount", fmt(x.baseline));
    msg("newCountStep", fmt(counts.total));
    msg("lastFrame", fmt(x.n));
    let s = t("最长连续 " + fmt(x.longest) + " 帧。", "Longest run " + fmt(x.longest) + " frames.");
    if (counts.extra)
      s += t(
        " 本步多 " +
          counts.extra +
          " 段，撤换 " +
          counts.retired +
          " 段，复审 " +
          counts.fresh +
          " 段。",
        " Gain " + counts.extra + ", retire " + counts.retired + ", review " + counts.fresh + ".",
      );
    if (x.blocked) s += t(" 保护这一步，保留合格原片。", " Grid clips pinned for this step.");
    const notYet = x.runs.filter((r) => r.rank >= choice.chosen).sort((u, v) => u.rank - v.rank)[0];
    if (notYet) {
      const cost = notYet.old;
      s += t(
        " 这一处多切 1 段须替换 " +
          cost +
          " 段。全批按代价排序，要把上限调至 " +
          fmt(plan.costs[notYet.rank + 1]) +
          "。",
        " One more clip here costs " +
          cost +
          " replacements. In the batch order this needs a budget of " +
          fmt(plan.costs[notYet.rank + 1]) +
          ".",
      );
    }
    if (x.longest < plan.w) s += t(" 没有够长的连续区间。", " No continuous interval is long enough.");
    msg("explain", s);
    listIntervals(x);
    drawBoth();
  }

  function errorMessage(code, line = 0) {
    const msg = {
      width: ["片长请填 1 到 1,000,000 的整帧。", "Use 1 to 1,000,000 whole frames per clip."],
      empty: ["还没有数据行。", "No data rows yet."],
      fields: ["列数与表头不符。", "Column count differs from the header."],
      header: [
        "请使用下面两种表头之一，去掉空格以外的附加内容。",
        "Use one of the two headers below, without quotes.",
      ],
      integer: [
        "请用非负整数，不要前导零、引号或小数。",
        "Use non-negative integers without leading zeros, quotes or decimals.",
      ],
      length: ["同一步的总帧数不一致。", "The same step has conflicting lengths."],
      missing: ["起点和终点应同时填写，或同时留空。", "Fill both endpoints or leave both blank."],
      contradiction: [
        "不要把无缺口行与同一步的其他行混合。",
        "An all-good step cannot have another row.",
      ],
      bounds: ["缺口必须满足 0 ≤ 起点 < 终点 ≤ 帧数。", "A gap requires 0 ≤ start < end ≤ frames."],
      range: [
        "数值超出范围，请查帧数、编号和 0/1 值。",
        "Out of range. Check IDs, frame counts and binary flags.",
      ],
      sequence: [
        "每一步从第 0 帧开始，按顺序逐帧列出，不可漏号或重复。",
        "Within each step, start at frame 0. Use every index once, in order.",
      ],
      size: [
        "超出读取限制。请缩小表格或改用缺口 CSV。",
        "Exceeds the read limits. Use a smaller table or a gap CSV.",
      ],
      many: [
        "超出行数或总量限制，请按完整步骤拆分。",
        "Too many rows or frames. Split at step boundaries.",
      ],
      columns: [
        "未找到完整的编号和标志列。请核对输入种类与列名。",
        "Missing or incompatible index and flag columns. Check the input type and field name.",
      ],
      field: [
        "请填写一个简单的二值列名，不能用索引列。",
        "Specify a simple binary flag name, separate from the index.",
      ],
      shape: [
        "标志形状不对。手部模式每帧两位，其他列每帧一位。",
        "Wrong flag shape. Hand flags need two values per frame. Other flags need one.",
      ],
      flag: [
        "发现空值或非二值标志。先明确每一帧的有效条件。",
        "Found a null or non-binary flag. Define a rule for every frame first.",
      ],
      codec: ["该压缩方式不支持。请改用缺口 CSV。", "Unsupported compression. Try a gap CSV."],
      external: ["只支持独立的本地表。", "Only self-contained tables are supported."],
      largeExport: [
        "导出超过 20 万行。按步骤拆分，或只取摘要。",
        "Over 200,000 output rows. Split by step or take counts only.",
      ],
      read: [
        "未能读表。请核对格式、文件是否完整及浏览器的本地读取权限。",
        "Could not read that table. Check the format, completeness and local file permissions.",
      ],
      timeout: ["读取超时，试试较小的表。", "Read timed out. Try a smaller file."],
      cancelled: ["读取已取消。", "Read cancelled."],
      format: ["文件格式与所选种类不符。", "That file does not match the selected input type."],
      example: ["请先清空输入框，再填入示例。", "Clear the input box first to use the example."],
      mode: ["二值标志和手部标志不能混用。", "Choose a mode matching your flag."],
      layout: [
        "文件结构不符合读取要求，请核对列、行数或使用缺口 CSV。",
        "Unsupported table layout. Check columns and row counts or use a gap CSV.",
      ],
    };
    return (
      (line ? t("第 " + line + " 行　", "Row " + line + " · ") : "") + t(...(msg[code] ?? msg.read))
    );
  }
  function showMessage() {
    $("message").classList.toggle("busy", !!job);
    msg(
      "message",
      job
        ? t("正在本机检查…", "Checking locally…")
        : banner
          ? errorMessage(banner.reason, banner.line) + t(" 当前方案未变。", " Current plan unchanged.")
          : "",
    );
  }
  function controls() {
    const csv = $("tableFormat").value === "csv",
      hand = $("tableFormat").value === "hands";
    hide("extraOptions", csv);
    hide("localJoints", !hand || $("localStrength").value !== "direct");
    hide("otherField", hand);
    hide("otherHand", !hand);
    hide("orPaste", !csv);
    $("file").accept = csv ? ".csv,text/csv" : ".parquet";
    msg(
      "columnNote",
      hand
        ? t(
            "按 observation.hands.valid 的左右两位判定。",
            "Read both values of observation.hands.valid.",
          )
        : t("只读一列自选 0/1 标志和两个索引列。", "Read the chosen 0/1 flag plus two index columns."),
    );
    hide("cancel", !job);
    for (const el of qa(".loadData input,.loadData select,.loadData textarea,#run,#fillExample"))
      el.disabled = !!job;
    showMessage();
  }
  function stop() {
    if (!job) return;
    clearTimeout(job.timeout);
    job.worker.terminate();
    URL.revokeObjectURL(job.url);
    job = null;
  }
  function fail(reason, line = 0) {
    stop();
    banner = { reason, line };
    controls();
  }
  function clearInputs() {
    stop();
    banner = null;
    $("file").value = "";
    $("paste").value = "";
    $("field").value = "usable";
    $("hand").value = "any";
    $("localStrength").value = "mask";
    $("scalar").value = "one";
    $("ownWidth").value = "30";
    $("tableFormat").value = "csv";
    controls();
  }
  function use(newRows, which, mode, width, bytes = 0, check = false) {
    direct = check;
    $("strength").value = "mask";
    rows = newRows;
    origin = which;
    rule = mode;
    pins = new Set();
    sourceRead = bytes;
    limit = 0;
    $("width").value = String(width);
    $("view").value = "gain";
    $("channel").value = "any";
    $("goto").value = "";
    $("spans").open = false;
    detailID = which === "sample" ? 26 : null;
    $("widthError").textContent = "";
    $("navError").textContent = "";
    clearInputs();
    renderPlan();
    jump("planner");
  }
  function reset() {
    use(C.example(DATA), "sample", "any", 30);
  }
  function jump(id) {
    const el = $(id);
    el.scrollIntoView({ block: "start" });
    if (id === "planner") el.focus({ preventScroll: true });
  }
  function run(file) {
    if (job) return;
    const w = currentWidth("ownWidth");
    if (!w) return fail("width");
    const how = $("tableFormat").value;
    if (file && !(how === "csv" ? /\.csv$/i : /\.parquet$/i).test(file.name)) return fail("format");
    const field =
      how === "csv" ? null : how === "hands" ? "observation.hands.valid" : $("field").value.trim();
    if (how === "column" && (!field || field === "observation.hands.valid")) return fail("field");
    const extra = how === "hands" && $("localStrength").value === "direct";
    const mode = how === "csv" ? "csv" : how === "hands" ? $("hand").value : $("scalar").value;
    let url;
    try {
      if (!file && $("paste").value.length > C.limits.text) return fail("size");
      url = URL.createObjectURL(new Blob([WORKER], { type: "text/javascript" }));
      const worker = new Worker(url);
      const now = {
        worker,
        url,
        timeout: setTimeout(() => {
          if (job === now) fail("timeout");
        }, 30000),
      };
      job = now;
      banner = null;
      controls();
      worker.onerror = (e) => {
        e.preventDefault();
        if (job === now) fail("read");
      };
      let transfer = 0,
        seq = 0;
      worker.onmessageerror = () => {
        if (job === now) fail("read");
      };
      worker.onmessage = async (e) => {
        if (job !== now) return;
        const result = e.data;
        if (result.type === "slice") {
          const { a, b, k } = result;
          try {
            if (
              !file ||
              k !== seq++ ||
              !Number.isSafeInteger(a) ||
              !Number.isSafeInteger(b) ||
              a < 0 ||
              b <= a ||
              b > file.size ||
              (transfer += b - a) > 32 * 1048576 ||
              seq > 4000
            )
              throw Error();
            const bytes = await file.slice(a, b).arrayBuffer();
            if (job !== now) return;
            if (bytes.byteLength !== b - a) throw Error();
            worker.postMessage({ k, bytes }, [bytes]);
          } catch {
            if (job === now) fail("read");
          }
          return;
        }
        if (!result.ok) return fail(result.reason, result.line);
        const modeName = how === "csv" ? (result.result.header === C.frameHead ? "frame" : "span") : how;
        use(result.result.rows, modeName, mode, w, result.result.bytes || 0, extra);
      };
      worker.postMessage({
        field,
        rule: mode,
        direct: extra,
        size: file?.size,
        text: file ? undefined : $("paste").value,
      });
    } catch {
      if (url && !job) URL.revokeObjectURL(url);
      fail("read");
    }
  }
  function summary() {
    return {
      version: 1,
      source: origin,
      rule,
      requireAllJoints: direct,
      width: plan.w,
      units: "frame slots",
      steps: rows.length,
      pinned_steps: pins.size,
      counts: plan.summary,
      plan: choice,
      minimumBudgetForUnpinnedMaximum: plan.limit,
    };
  }
  function download(which) {
    if (!plan || !choice) return;
    try {
      const tag = "clip-yield-" + (origin === "sample" ? "sample-" : "local-") + plan.w + "f-";
      if (which === "getSummary")
        save(tag + "counts.json", JSON.stringify(summary(), null, 2) + "\n", "application/json");
      if (which === "getCosts") save(tag + "review.csv", C.tradeoffs(plan));
      if (which === "getSource") save(tag + "gaps.csv", C.toCSV(rows));
      if (which === "getList" || which === "getChanges") {
        const changes = which === "getChanges";
        save(tag + (changes ? "changes.csv" : "clips.csv"), C.emit(plan, choice, changes));
      }
      msg("exportError", "");
      exportError = "";
    } catch (e) {
      exportError = e.reason || "read";
      msg("exportError", errorMessage(exportError));
    }
  }
  function locate() {
    const v = $("goto").value.trim();
    if (!/^(0|[1-9]\d{0,9})$/.test(v) || !plan?.steps.some((x) => x.id === Number(v))) {
      msg("navError", t("本表没有这个步骤编号。", "No step with that ID in this table."));
      return;
    }
    detailID = Number(v);
    $("view").value = "all";
    chooseRows();
    renderRow();
  }
  function init() {
    document.documentElement.classList.remove("nojs");
    $("demoN").oninput = (e) => {
      demoIndex = +e.target.value;
      demo();
    };
    $("moveDemo").onclick = () => {
      demoIndex = demoIndex ? 0 : 1;
      demo();
    };
    $("width").oninput = () => changeWidth();
    for (const button of qa("[data-w]")) button.onclick = () => changeWidth(+button.dataset.w);
    $("localStrength").onchange = controls;
    $("channel").onchange = $("strength").onchange = () => {
      if (origin !== "sample") return;
      rule = $("channel").value;
      direct = $("strength").value === "direct";
      rows = C.example(DATA, rule, direct ? "direct" : "mask");
      limit = 0;
      renderPlan();
    };
    $("budget").oninput = (e) => setCost(+e.target.value);
    $("minus").onclick = () => setCost(limit - 1);
    $("plus").onclick = () => setCost(limit + 1);
    for (const b of qa("[data-cost]"))
      b.onclick = () =>
        setCost(
          b.dataset.cost === "0"
            ? 0
            : b.dataset.cost === "max"
              ? plan.limit
              : (choice.next ?? plan.limit),
        );
    $("view").onchange = () => {
      chooseRows();
      renderRow();
    };
    $("pin").onclick = () => {
      if (detailID === null) return;
      if (!pins.delete(detailID)) pins.add(detailID);
      renderPlan();
    };
    $("unpin").onclick = () => {
      pins.clear();
      $("view").value = "all";
      renderPlan();
    };
    $("prevRow").onclick = () => selectRow(visible.findIndex((x) => x.id === detailID) - 1);
    $("nextRow").onclick = () => selectRow(visible.findIndex((x) => x.id === detailID) + 1);
    $("go").onclick = locate;
    $("goto").onkeydown = (e) => {
      if (e.key === "Enter") locate();
    };
    $("run").onclick = () => run(null);
    $("fillExample").onclick = () => {
      if ($("paste").value.trim() && $("paste").value !== exampleText) return fail("example");
      $("paste").value = exampleText;
      banner = null;
      showMessage();
    };
    $("cancel").onclick = () => fail("cancelled");
    $("file").onchange = () => {
      const f = $("file").files[0];
      $("file").value = "";
      if (f) run(f);
    };
    $("tableFormat").onchange = () => {
      banner = null;
      controls();
    };
    $("reset").onclick = reset;
    $("switch").onclick = () => {
      if (origin === "sample") jump("mine");
      else reset();
    };
    for (const id of ["getSource", "getList", "getChanges", "getSummary", "getCosts"])
      $(id).onclick = () => download(id);
    $("save").onclick = () => save("clip-yield.html", clean, "text/html;charset=utf-8");
    $("lang").onclick = () => {
      zh = !zh;
      translateStatic();
      demo();
      controls();
      const err = exportError;
      renderPlan();
      if (err) {
        exportError = err;
        msg("exportError", errorMessage(err));
      }
    };
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(() => {
        if (plan && choice) drawBoth();
      });
      observer.observe($("before"));
      observer.observe($("after"));
    }
    window.addEventListener("resize", () => renderRow());
    window.addEventListener("pagehide", () => stop());
    window.addEventListener("pageshow", (e) => {
      if (e.persisted) controls();
    });
    translateStatic();
    buildTape();
    demo();
    $("channel").value = "any";
    $("width").value = "30";
    $("strength").value = "mask";
    $("view").value = "gain";
    clearInputs();
    // Public entry points use fixed examples only. Never put an input or a result in the URL.
    if (location.hash === "#direct") {
      $("strength").value = "direct";
      direct = true;
      rows = C.example(DATA, rule, "direct");
      limit = 10;
      renderPlan();
      jump("planner");
    } else if (location.hash === "#step-72") {
      detailID = 72;
      limit = 23;
      renderPlan();
      jump("inspect");
    } else if (location.hash === "#five") {
      limit = 5;
      renderPlan();
      jump("planner");
    } else renderPlan();
  }
  init();
})();
