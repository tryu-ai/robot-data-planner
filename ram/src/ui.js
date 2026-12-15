// SPDX-License-Identifier: Apache-2.0
"use strict";
(() => {
  const H = FrameHold,
    $ = (id) => document.getElementById(id);
  const lang = document.documentElement.lang.startsWith("zh"),
    t = (a, b) => (lang ? a : b);
  const clean = ORIGINAL.replace(
    "%digest%",
    () =>
      document
        .querySelector('meta[http-equiv="Content-Security-Policy"]')
        .content.match(/sha256-([A-Za-z0-9+/]{43}=)/)[1],
  ).replace("%script%", () => document.currentScript.textContent);
  const set = (id, s) => ($(id).textContent = s);
  const hide = (id, h = true) => ($(id).hidden = h);
  const number = (x) => x.toLocaleString("en-US");
  const stepName = (s) => t("第 " + number(s) + " 步", "Step " + number(s));
  function unit(n) {
    let x = Math.abs(n),
      k = 0;
    while (x >= 1024) {
      x /= 1024;
      k++;
    }
    const str = x.toLocaleString("en-US", { maximumFractionDigits: 2 });
    return [str, ["B", "KiB", "MiB", "GiB", "TiB", "PiB", "EiB"][k]];
  }
  function fmt(n) {
    return unit(n).join(" ");
  }
  function size(id, n) {
    const [v, suffix] = unit(n),
      small = document.createElement("span");
    small.className = "unit";
    small.textContent = suffix;
    $(id).replaceChildren(v + " ", small);
    $(id).title = number(n) + " B";
  }
  function download(name, content, type = "text/plain") {
    const a = document.createElement("a");
    const url = URL.createObjectURL(new Blob([content], { type: type + ";charset=utf-8" }));
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  const examples = [H.replay(MOVES), H.replay(MOVES, true)];
  let sampleLog = false,
    own = false,
    detached = false,
    rows = examples[0],
    stats = H.summary(rows),
    index = 678;
  let token = 0;
  function band(b) {
    const box = document.createElement("div");
    const label = document.createElement("span"),
      count = document.createElement("b");
    const seq = String(b.id + 1).padStart(2, "0");
    count.className = "total";
    count.textContent = String(b.live.length);
    label.append(seq + "·", count);
    label.setAttribute("aria-hidden", "true");
    const grid = document.createElement("div");
    grid.className = "grid";
    grid.setAttribute("aria-hidden", "true");
    const active = new Set(b.live);
    for (let i = 0; i < MOVES.size; i++) {
      const dot = document.createElement("i");
      dot.className = i === b.out ? "out" : active.has(i) ? "a" : !detached || b.latest ? "mem" : "gone";
      grid.append(dot);
    }
    const tag = document.createElement("span");
    const info = b.latest
      ? t("最新批次", "Latest")
      : b.out !== -1
        ? t("刚取出", "Output")
        : t("仅 A", "A only");
    tag.textContent = info;
    box.className = "batch";
    box.setAttribute("role", "img");
    const alt = t(
      "批次 " + seq + "，队列里剩 " + b.live.length + " 帧",
      "Batch " + seq + ", " + b.live.length + " queued",
    );
    box.setAttribute("aria-label", alt + " · " + info + " · " + fmt((b.a + b.b - b.both) * MOVES.bytes));
    box.title = box.getAttribute("aria-label");
    box.append(label, grid, tag);
    return box;
  }
  function drawBands(r) {
    $("bands").replaceChildren(...r.bands.map(band));
    const live = r.bands.filter((b) => b.a);
    let text;
    if (detached) {
      text = t(
        "每帧单独存放。B 保留最新一批与刚取出的那帧，虚线格代表两边都已放开的帧。",
        "Each frame has separate storage. B holds the latest batch and the last output. Dashed slots are outside both groups.",
      );
    } else if (r.step === 693) {
      text = t(
        "第 01 批在 A 里只剩的那帧刚被取出。B 还拿着它，所以合计仍是 67.5 MiB。",
        "The last queued frame from batch 01 just moved to B. Together, A and B still hold 67.5 MiB.",
      );
    } else if (r.step === 694) {
      text = t(
        "上一步的输出已被替换。两组里都找不到第 01 批了，合计少了 13.5 MiB。",
        "The last output has been replaced. Neither group holds batch 01 now. Combined storage fell by 13.5 MiB.",
      );
    } else {
      const k = live[0],
        n = k.live.length;
      text = t(
        "A 的 " +
          r.a_count +
          " 帧分布在 " +
          live.length +
          " 批中。最早一批剩 " +
          n +
          " 帧，仍留住整批 13.5 MiB。",
        "A holds " +
          r.a_count +
          " frames across " +
          live.length +
          (live.length === 1 ? " batch. " : " batches. ") +
          n +
          (n === 1 ? " frame keeps" : " frames keep") +
          " the oldest 13.5 MiB batch alive.",
      );
    }
    set("caption", text);
  }
  function plot() {
    const cvs = $("chart"),
      ctx = cvs.getContext("2d"),
      w = cvs.width,
      h = cvs.height;
    let max = 0;
    for (const x of rows) max = Math.max(max, x.a_held, x.a_logical);
    set("scale", fmt(max));
    const x = (i) => (rows.length > 1 ? 5 + ((w - 10) * i) / (rows.length - 1) : w / 2);
    const y = (n) => h - 10 - ((h - 52) * n) / Math.max(1, max);
    ctx.clearRect(0, 0, w, h);
    const line = (points, color, width, dash = []) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.beginPath();
      for (const [px, py] of points) ctx.lineTo(px, py);
      ctx.stroke();
    };
    for (let i = 0; i <= 4; i++)
      line(
        [
          [0, y((i * max) / 4)],
          [w, y((i * max) / 4)],
        ],
        "#46636f",
        2,
      );
    line(
      [
        [x(index), 0],
        [x(index), h],
      ],
      "#cce1ed",
      3,
    );
    for (const [k, color, dash] of [
      ["a_held", "#56e1bc", []],
      ["only", "#ffac5e", []],
      ["a_logical", "#fff", [10, 6]],
    ]) {
      line(
        rows.map((r, i) => [x(i), y(r[k])]),
        color,
        4,
        dash,
      );
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x(index), y(rows[index][k]), 8, 0, Math.PI * 2);
      ctx.fill();
    }
    const r = rows[index];
    set(
      "plotcap",
      t(
        "第 " + number(index + 1) + " / " + number(rows.length) + " 条。A 独占 " + fmt(r.only) + "。",
        "Sample " +
          number(index + 1) +
          " of " +
          number(rows.length) +
          ". Only A holds " +
          fmt(r.only) +
          ".",
      ),
    );
  }
  function change(r) {
    const v = r.delta;
    if (v === null) return t("暂不估算", "Incomplete");
    if (v < 0) return t("少 " + fmt(v), fmt(v) + " less");
    if (v > 0) return t("多 " + fmt(v), fmt(v) + " more");
    return t("持平", "No change");
  }
  function why(r) {
    if (r.delta === null)
      return t(
        "跳过 A 中 " +
          number(r.a_skipped) +
          " 项、B 中 " +
          number(r.b_skipped) +
          " 项。上方只合计已识别项。",
        "Skipped " +
          number(r.a_skipped) +
          " in A and " +
          number(r.b_skipped) +
          " in B. Totals cover supported entries only.",
      );
    if (r.delta < 0)
      return t(
        "可能放开 " + fmt(r.only) + "，再为 A 的独立副本分配 " + fmt(r.a_logical) + "。",
        "Could release " + fmt(r.only) + " and allocate " + fmt(r.a_logical) + " for copies.",
      );
    if (r.delta > 0 && r.shared === r.a_held && r.shared)
      return t(
        "B 仍保留 A 引用的全部存储，复制会多出一份。",
        "B still holds all of A’s storage. Copies would add another allocation.",
      );
    if (r.delta > 0)
      return t(
        "副本比 A 能独自放开的存储更大。先检查共享、重复项和广播。",
        "Copies would cost more than A alone could release. Check overlap, repeats and broadcasting.",
      );
    return t("新副本和 A 独占的字节数相同。", "Copies would cost as many bytes as A alone holds.");
  }
  function describe(r) {
    const items = [
      [t("A 项数", "A entries"), r.a_count],
      [t("B 项数", "B entries"), r.b_count],
      [t("A 跳过", "Skipped A"), r.a_skipped],
      [t("B 跳过", "Skipped B"), r.b_skipped],
      [t("A 逻辑量", "Logical A"), r.a_logical],
      [t("B 逻辑量", "Logical B"), r.b_logical],
      [t("A 存储", "Held by A"), r.a_held],
      [t("B 存储", "Held by B"), r.b_held],
      [t("共享", "Shared"), r.shared],
      [t("A 独占", "A only"), r.only],
      [t("合计去重", "Union"), r.combined],
      [t("复制 A 后变化", "Copy delta"), r.delta],
    ];
    return items
      .map(([k, v], i) => k + "  " + (v === null ? "—" : number(v) + (i >= 4 ? " B" : "")))
      .join("\n");
  }

  function move(i) {
    index = Math.max(0, Math.min(rows.length - 1, i));
    const r = rows[index];
    $("position").value = index + 1;
    $("position").setAttribute("aria-valuetext", stepName(r.step));
    $("left").disabled = index === 0;
    $("right").disabled = index === rows.length - 1;
    set("step", number(r.step));
    set("n", number(r.a_count));
    for (const [id, val] of Object.entries({
      logical: r.a_logical,
      held: r.a_held,
      total: r.combined,
      other: r.b_held,
      common: r.shared,
      only: r.only,
    }))
      size(id, val);
    if (own) plot();
    else {
      drawBands(r);
      for (const el of document.querySelectorAll("[data-at]"))
        el.setAttribute("aria-pressed", Boolean(Number(el.dataset.at) === r.step));
    }
    set("delta", change(r));
    $("delta").dataset.sign = r.delta > 0 ? "plus" : "";
    set("why", why(r));
    set("detail", describe(r));
    const msg = [
      stepName(r.step),
      t("A 引用 ", "Held by A ") + fmt(r.a_held),
      t("合计 ", "Combined ") + fmt(r.combined),
      t("复制 A ", "Copy A ") + change(r),
    ].join(" · ");
    set("summary", msg);
  }
  function context() {
    const sample = t(
      "A 是随机打乱的队列。B 是最新一整批和刚取出的那一帧。",
      "A is the shuffle queue. B holds the latest batch plus the last output.",
    );
    return own
      ? t(
          "A 和 B 由记录日志时传给 measure 的两组引用决定。",
          "A and B are the groups supplied to measure when this log was written.",
        )
      : sample +
          " " +
          (detached
            ? t(
                "这里在解码时已逐帧复制。上面算的是现在再复制 A 一次。",
                "Each frame was copied on load. The estimate above is for copying A again.",
              )
            : t(
                "每次切片仍引用所在批次的整块存储。",
                "Each view refers to the storage of a full batch.",
              ));
  }
  function draw(start) {
    stats = H.summary(rows);
    hide("headline", own);
    hide("subheader", own);
    hide("minehead", !own);
    set(
      "minehead",
      sampleLog
        ? t("示例队列的存储", "Sample queue storage")
        : t("我的队列占了多少内存？", "What does my queue hold?"),
    );
    for (const id of ["map", "mode", "jumps", "csv"]) hide(id, own);
    for (const id of ["plot", "reset", "mine"]) hide(id, !own);
    hide("error");
    $("position").max = rows.length;
    $("position").disabled = rows.length < 2;
    $("most").disabled = stats.best === -1;
    set(
      "most",
      stats.best !== -1 && stats.saving
        ? t("复制能省最多", "Largest copy saving")
        : t("复制变化最小值", "Lowest copy delta"),
    );
    $("views").setAttribute("aria-pressed", !detached);
    $("copied").setAttribute("aria-pressed", detached);
    set(
      "panelname",
      own
        ? sampleLog
          ? t("示例日志", "Example trace")
          : t("本地日志", "Local trace")
        : t("谁留住了这些帧？", "What keeps the frames alive?"),
    );
    set(
      "intro",
      own
        ? t(
            "本地读取 · " + number(rows.length) + " 条记录",
            "Read locally · " + number(rows.length) + (rows.length === 1 ? " sample" : " samples"),
          )
        : t("单路合成视频 · 192 × 128 RGB", "Synthetic camera · 192 × 128 RGB"),
    );
    set("logicalLabel", own ? t("A 逻辑量", "A logical size") : t("A 的像素量", "A logical size"));
    set("countLabel", own ? t("A 的项数", "Entries in A") : t("队列 A 的帧数", "Frames in A"));
    const { complete, saving, expensive } = stats;
    const ties = complete - saving - expensive;
    set(
      "whole",
      t(
        "共 " +
          number(rows.length) +
          " 次采样，" +
          number(complete) +
          " 次可估算。复制 A 预计在 " +
          number(saving) +
          " 次减少占用，" +
          number(expensive) +
          " 次增加，" +
          number(ties) +
          " 次持平。下列为当前步的读数。",
        number(complete) +
          " of " +
          number(rows.length) +
          " samples have a copy estimate. Lower in " +
          number(saving) +
          ", higher in " +
          number(expensive) +
          ", unchanged in " +
          number(ties) +
          ". Current reading below.",
      ),
    );
    set("context", context());
    move(start);
  }
  function useLog(csv, sample = false) {
    const next = H.parse(csv);
    own = true;
    sampleLog = sample;
    rows = next;
    detached = false;
    draw(H.summary(rows).peak);
    $("explore").focus();
    $("explore").scrollIntoView();
  }
  function showError(e) {
    const error = {
      bad: t("每项都应是非负安全整数。", "Expected unsigned safe integers in every field."),
      header: t(
        "请选择 framehold.py 生成的原始 CSV。",
        "Choose an original CSV written by framehold.py.",
      ),
      empty: t("文件没有记录。", "This file contains no readings."),
      size: t("文件上限为 4 MiB 和 25,000 条记录。", "Limit of 4 MiB and 25,000 records."),
      order: t("步数须严格递增。每个进程单独写文件。", "Steps must increase. Use one file per process."),
      counts: t(
        "计数、字节数或共享范围不一致，或总量过大。",
        "Counts or ranges disagree, or a total is too large.",
      ),
    };
    const reason = error[e.kind] || t("无法读取这个文件。", "Could not read this file.");
    const line = e.line ? t("第 " + number(e.line) + " 行。", "Line " + number(e.line) + ". ") : "";
    set(
      "error",
      line + reason + " " + t("下方仍显示上次结果。", "Previous results are still shown below."),
    );
    hide("error", false);
    $("error").scrollIntoView();
  }
  async function read() {
    const file = $("log").files[0];
    $("log").value = "";
    if (!file) return;
    const id = ++token;
    try {
      if (file.size > H.maxSize) throw { kind: "size" };
      const text = await file.text();
      if (id === token) useLog(text);
    } catch (e) {
      if (id === token) showError(e);
    }
  }
  function mode(copy, i = index) {
    token++;
    own = false;
    detached = copy;
    rows = examples[Number(copy)];
    const ctx = $("chart").getContext("2d");
    ctx.clearRect(0, 0, $("chart").width, $("chart").height);
    set("scale", "");
    set("plotcap", "");
    draw(i);
  }
  function sibling() {
    const other = $("sibling").checked;
    set("after", fmt((other ? 193 : 1) * MOVES.bytes));
    $("newbar").style.width = (other ? 100 : 100 / 193) + "%";
    $("newbar").style.background = other ? "#944907" : "#066957";
    set(
      "consequence",
      other
        ? t("多 72 KiB。B 还引用着全部 13.5 MiB。", "72 KiB more. B still holds the full 13.5 MiB.")
        : t("少 13.43 MiB。旧批次可以放开。", "13.43 MiB less. The old batch can go."),
    );
  }
  $("sibling").onchange = sibling;
  $("views").onclick = () => mode(false);
  $("copied").onclick = () => mode(true);
  $("reset").onclick = () => {
    mode(false, 678);
    $("views").focus();
  };
  $("position").oninput = () => move(Number($("position").value) - 1);
  $("left").onclick = () => move(index - 1);
  $("right").onclick = () => move(index + 1);
  for (const el of document.querySelectorAll("[data-at]"))
    el.onclick = () => move(Number(el.dataset.at) - 1);
  $("peak").onclick = () => move(stats.peak);
  $("most").onclick = () => move(stats.best);
  $("end").onclick = () => move(rows.length - 1);
  $("chart").onclick = (e) => {
    const rect = $("chart").getBoundingClientRect();
    move(Math.round(((e.clientX - rect.left) / rect.width) * (rows.length - 1)));
  };
  $("py").onclick = () => download("framehold.py", PROBE);
  $("offline").onclick = () => download(t("framehold-zh.html", "framehold.html"), clean, "text/html");
  $("csv").onclick = () => {
    if (!own) download(detached ? "copied.csv" : "views.csv", H.toCSV(rows), "text/csv");
  };
  $("note").onclick = () =>
    download(
      "framehold-" + rows[index].step + ".txt",
      [
        "FrameHold · " + stepName(rows[index].step),
        $("panelname").textContent,
        $("intro").textContent,
        context(),
        describe(rows[index]),
        $("why").textContent,
        $("whole").textContent.split(t("下列", "Current"))[0].trim(),
        document.querySelector(".foot").textContent,
        "",
      ].join("\n\n"),
    );
  $("loadTop").onclick = $("load").onclick = () => $("log").click();
  $("sample").onclick = () => {
    token++;
    useLog(H.toCSV(examples[0]), true);
  };
  $("log").onchange = read;
  $("copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText($("snippet").textContent);
      set("copymsg", t("代码已复制。", "Copied."));
    } catch {
      const range = document.createRange();
      range.selectNodeContents($("snippet"));
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      set(
        "copymsg",
        t("已选中代码，请按 Ctrl+C 或 ⌘C 复制。", "Code selected. Press Ctrl+C or ⌘C to copy."),
      );
    }
  };
  draw(index);
  sibling();
})();
