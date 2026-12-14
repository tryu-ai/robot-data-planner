// SPDX-License-Identifier: Apache-2.0
"use strict";
(() => {
  const $ = (id) => document.getElementById(id),
    all = (q) => Array.from(document.querySelectorAll(q));
  const el = (tag, value, css = "") => {
    const x = document.createElement(tag);
    if (value !== undefined) x.textContent = value;
    if (css) x.className = css;
    return x;
  };
  const fmt = (n) => n.toLocaleString("en-US"),
    label = (id, v) => ($(id).textContent = v);
  const press = (id, v) => $(id).setAttribute("aria-pressed", String(v));
  let zh = INITIAL_ZH,
    result = null,
    mode = "",
    axis = 13,
    level = "ten",
    partial = false,
    sort = false,
    page = 0,
    visible = [],
    asRows = false,
    sourceHeader = null,
    files = [],
    busy = null,
    timer = null,
    currentError = "",
    part = 0;
  const t = (a, b) => (zh ? a : b);
  const buttons = all("[data-level]"),
    nPer = 6,
    downloads = new Set();
  function language() {
    document.documentElement.lang = t("zh-Hans", "en");
    document.title = t("连续零值检查", "Zero run check") + " · Robot Data Planner";
    for (const e of all("[data-t]")) e.textContent = WORDS[e.dataset.t][zh ? 0 : 1];
    for (const e of all("[data-aria]")) e.setAttribute("aria-label", WORDS[e.dataset.aria][zh ? 0 : 1]);
    label("locale", t("English", "中文"));
    $("savePage").hidden = location.protocol === "file:" || Boolean(EMBEDDED);
    $("savePage").href = (INITIAL_ZH ? "../" : "") + t("zh/", "") + "index.html";
    $("savePage").download = "zero-runs-" + t("zh", "en") + ".html";
    $("home").href = "https://tryu-ai.github.io/robot-data-planner/#tools-" + t("zh", "en");
    const c = SEPARATE;
    label("score", fmt(c.hits) + " / " + fmt(c.flags));
    label(
      "lost",
      t(
        fmt(c.datasets) +
          " 份可复核数据中，候选里有 " +
          fmt(c.hits) +
          " 个符合。另漏掉 " +
          fmt(c.missed) +
          " 个。",
        "Across " +
          fmt(c.datasets) +
          " checked datasets, " +
          fmt(c.hits) +
          " flags met the threshold. It missed " +
          fmt(c.missed) +
          " more.",
      ),
    );
    orderDemo();
    if (mode) refresh();
  }
  function orderDemo() {
    const n = Number($("amount").value);
    label("need", n);
    for (const [id, str, len] of [
      ["A", "111000000111", 6],
      ["B", "101010101010", 1],
    ]) {
      const meet = len >= n;
      $("arr" + id).replaceChildren(
        ...[...str].map((v) => el("span", v, v === "0" ? (meet ? "yes" : "zero") : "")),
      );
      label(
        "res" + id,
        t(
          "最长 " + len + " 帧 · " + (meet ? "符合" : "未达到"),
          "Longest run " + len + " · " + (meet ? "Matches" : "Below threshold"),
        ),
      );
    }
  }
  $("amount").oninput = orderDemo;
  function legend() {
    const channels = [el("option", t("全部通道", "All channels"))];
    channels[0].value = "-1";
    for (let i = 0; i < result.axes; i++) {
      let name = "#" + i;
      if (mode === "example")
        name +=
          " · " +
          (i >= 8 ? t("左", "Left ") : t("右", "Right ")) +
          (i % 8 === 7 ? t("夹爪", "gripper") : t("臂关节 ", "joint ") + ((i % 8) + 1));
      const node = el("option", name);
      node.value = String(i);
      channels.push(node);
    }
    $("axis").replaceChildren(...channels);
    $("axis").value = String(axis);
    label(
      "source",
      mode === "example"
        ? t("公开复算 · 叠衣物", "Public replay · Folding")
        : t("本机帧文件", "Local frame tables"),
    );
    label(
      "context",
      fmt(result.episodes) +
        t(" 条轨迹", " episodes") +
        " · " +
        fmt(result.frames) +
        t(" 帧", " frames") +
        " · " +
        fmt(result.fps) +
        " fps · " +
        result.axes +
        t(" 个通道", " channels"),
    );
  }
  function render() {
    if (!result) return;
    let selection;
    for (const button of buttons) {
      const key = button.dataset.level,
        on = level === key;
      const data = ZeroRuns.select(result, key, axis);
      if (on) selection = data;
      button.setAttribute("aria-pressed", String(on));
      button.querySelector("strong").textContent = fmt(data.counts.matches);
    }
    const { counts: c, list } = selection;
    const many = axis < 0;
    const threshold =
      level === "ten" ? 10 * result.fps : level === "second" ? result.fps : level === "frame" ? 1 : null;
    const rule = threshold
      ? t(
          "至少连续 " + fmt(threshold) + " 帧为零",
          "At least " + fmt(threshold) + " consecutive zero sample" + (threshold > 1 ? "s" : ""),
        )
      : t("轨迹中每一帧都为零", "Every sample in the episode is zero");
    label(
      "unit",
      "* " +
        rule +
        t("。按标称帧率换算，未核对时间戳。", ". Based on nominal fps. Timestamps unchecked."),
    );
    label("match", fmt(c.matches));
    label("label", many ? t("组轨迹与通道", "episode–channel pairs") : t("条轨迹", "episodes"));
    label("full", fmt(c.fullEpisode));
    label("partial", fmt(c.partial));
    $("track1").style.width = (c.matches ? (100 * c.fullEpisode) / c.matches : 0) + "%";
    $("track2").style.width = (c.matches ? (100 * c.partial) / c.matches : 0) + "%";
    const amounts = many
      ? t(
          "共 " + fmt(c.pairs) + " 组。符合条件的来自 " + fmt(c.episodesWithMatch) + " 条轨迹。",
          "Out of " +
            fmt(c.pairs) +
            " pairs, spanning " +
            fmt(c.episodesWithMatch) +
            " matching episodes.",
        )
      : t("共 " + fmt(result.episodes) + " 条轨迹。", "Out of " + fmt(result.episodes) + " episodes. ");
    label(
      "finding",
      amounts +
        (level === "whole"
          ? t("切换到其他门槛看局部连续零值。", "Switch threshold to find partial runs.")
          : c.partial
            ? t(
                "只查整条全零，会漏掉其中 " + fmt(c.partial) + (many ? " 组。" : " 条。"),
                "An all-zero test misses " + fmt(c.partial) + " of these.",
              )
            : ""),
    );
    if (!c.partial) partial = false;
    $("left").disabled = !c.partial;
    press("left", partial);
    press("long", sort);
    visible = partial ? list.filter((r) => r[2] !== r[3]) : list;
    if (sort) visible.sort((a, b) => b[4] - a[4] || a[0] - b[0] || a[1] - b[1]);
    const note = c.matches
      ? t(
          "上方符合条件的 " +
            fmt(c.matches) +
            (many ? " 组中" : " 条中") +
            "，" +
            fmt(c.actionVariesInLongest) +
            (many ? " 组" : " 条") +
            "在最长区间内的同名动作取值有变化。",
          "Across all " +
            fmt(c.matches) +
            " matches above, the same-named action varies within the longest run in " +
            fmt(c.actionVariesInLongest) +
            ". ",
        )
      : "";
    label(
      "interpret",
      note +
        t(
          "静止、补齐和取整也会出现零值。请核对通道定义、录制过程和原始记录。此检查不能判定故障。",
          "Zero can mean a stationary joint, padding or rounding. Check channel definitions, recording conditions and original data. This cannot diagnose faults.",
        ),
    );
    showPage();
  }
  function showPage() {
    const max = Math.ceil(visible.length / nPer);
    page = Math.max(0, Math.min(page, max - 1));
    const from = page * nPer,
      until = Math.min(from + nPer, visible.length),
      subset = visible.slice(from, until);
    $("empty").hidden = Boolean(subset.length);
    label(
      "empty",
      t(
        "没有达到这道门槛的记录。可切换通道或看更短的区间。",
        "No match at this threshold. Try another channel or a shorter run.",
      ),
    );
    const headers = all(".key span");
    $("list").replaceChildren(
      ...subset.map((r) => {
        const [id, ch, n, , length, start, , , moving] = r;
        const li = el("li", undefined, "sample");
        const tag = el("b", "#" + id + " · #" + ch);
        const bar = el("div", undefined, "bar"),
          mark = el("b");
        bar.setAttribute("aria-hidden", "true");
        mark.style.left = (100 * start) / n + "%";
        mark.style.width = (100 * length) / n + "%";
        bar.append(mark);
        const cell = (num, val, cls = "") => {
          const item = el("span", val, cls);
          item.prepend(el("small", headers[num].textContent + " ", "mobile"));
          return item;
        };
        tag.prepend(el("small", headers[0].textContent + " ", "sr"));
        li.append(
          tag,
          bar,
          cell(2, fmt(start) + " → " + fmt(start + length - 1)),
          cell(3, fmt(length) + " / " + fmt(n)),
          cell(4, moving ? t("变化", "Varied") : t("相同", "Constant"), moving ? "moving" : ""),
        );
        return li;
      }),
    );
    $("pages").hidden = max <= 1;
    $("prev").disabled = page === 0;
    $("next").disabled = page >= max - 1;
    label("range", from + 1 + "–" + until + " / " + fmt(visible.length));
  }
  $("prev").onclick = () => {
    page--;
    showPage();
    $("look").focus();
  };
  $("next").onclick = () => {
    page++;
    showPage();
    $("look").focus();
  };
  $("left").onclick = () => {
    partial = !partial;
    page = 0;
    render();
  };
  $("long").onclick = () => {
    sort = !sort;
    page = 0;
    render();
  };
  $("axis").onchange = () => {
    axis = Number($("axis").value);
    partial = false;
    page = 0;
    render();
  };
  for (const node of buttons)
    node.onclick = () => {
      level = node.dataset.level;
      page = 0;
      partial = false;
      render();
    };
  $("locale").onclick = () => {
    zh = !zh;
    language();
  };

  function issue() {
    const code = currentError;
    const errors = {
      folder: t(
        "只选完整的 data 目录，应包含 chunk-000/file-000.parquet 这样的分片。",
        "Choose the complete data folder with parts such as chunk-000/file-000.parquet.",
      ),
      header: t(
        "需要 meta/info.json、v3.0、整数帧率和有效的声明总数。",
        "Check meta/info.json, v3.0, integer fps and declared totals.",
      ),
      axes: t(
        "要求动作与状态通道名称唯一、顺序相同、维度相符。",
        "Use matching action and state vectors with unique names in the same order.",
      ),
      images: t("不支持帧表内嵌图像。", "Inline images are unsupported."),
      excess: t(
        "帧数或轨迹数超过表头声明。请查有无多余分片或版本混用。",
        "More frames or episodes than declared. Check for additional parts or mixed revisions.",
      ),
      short: t(
        "帧数或轨迹数不足。请核对版本和分片清单。",
        "Fewer frames or episodes than declared. Check the revision and part list.",
      ),
      order: t(
        "帧顺序或编号不连续。请核对全局编号、轨迹编号和帧编号，均从 0 开始。",
        "Check physical order, global index, episode and frame IDs. Each sequence starts at 0.",
      ),
      size: t("超出浏览器版的文件或计算限制。请用命令行版。", "Browser limits exceeded. Try the CLI."),
      values: t("存在非有限值或空值。", "Check for non-finite or null values."),
      columns: t(
        "请核对必要的编号、动作和状态列及其类型。",
        "Check required IDs, action and state columns and their types.",
      ),
      codec: t("请用 Snappy、Zstd 或无压缩的副本。", "Try Snappy, Zstd or uncompressed copies."),
      timeout: t("本机计算超时。可尝试命令行版。", "Local check timed out. Try the CLI."),
      external: t("不读取指向外部文件的列。", "External column references are unsupported."),
    };
    $("error").hidden = !code;
    label(
      "error",
      code
        ? t("未产生结果。", "No result. ") +
            (part ? t("序号 " + part + "。", "Part " + part + ". ") : "") +
            (Object.hasOwn(errors, code)
              ? errors[code]
              : t(
                  "请检查所选文件能否读取、浏览器版本和 Parquet 格式。",
                  "Check file access, browser support and Parquet format.",
                ))
        : "",
    );
  }
  function choices() {
    $("wait").hidden = !busy;
    for (const id of ["pickHead", "pickData"]) $(id).disabled = Boolean(busy);
    $("run").disabled = Boolean(busy) || !sourceHeader || !files.length;
    label("heads", sourceHeader ? t("已选表头", "Header selected") : t("等待选择", "No header yet"));
    label(
      "partsCount",
      files.length
        ? t("已选 " + fmt(files.length) + " 份帧文件", fmt(files.length) + " frame part(s) selected")
        : t("等待选择", "No parts yet"),
    );
    issue();
  }
  function refresh() {
    const example = mode === "example",
      report = Boolean(EMBEDDED),
      picker = mode === "select";
    $("localBanner").hidden = !report;
    $("own").hidden = !picker;
    $("scope").hidden = !result;
    $("study").hidden = !example;
    $("jump").hidden = !example;
    $("clear").hidden = example;
    $("open").hidden = picker;
    label(
      "open",
      example ? t("查自己的数据 ↗", "Check my data ↗") : t("检查另一份 ↗", "Check another ↗"),
    );
    if (!example) {
      label("title", t("查找连续零值", "Find consecutive zeros"));
      label(
        "deck",
        t(
          "逐帧检查状态读数，定位连续零值。对照同名动作，找出值得回看的具体区间。",
          "Inspect state samples in order. Locate zero runs and see whether the corresponding action changed.",
        ),
      );
    } else {
      for (const id of ["title", "deck"]) {
        const e = $(id);
        e.replaceChildren(el("span", WORDS[Number(e.dataset.content)][zh ? 0 : 1]));
      }
    }
    if (result) {
      legend();
      render();
    }
    choices();
  }
  function releaseWorker() {
    clearTimeout(timer);
    timer = null;
    if (busy) busy.terminate();
    busy = null;
  }
  function reset() {
    releaseWorker();
    sourceHeader = null;
    files = [];
    part = 0;
    currentError = "";
    $("head").value = $("parts").value = "";
    $("progress").removeAttribute("value");
    label("distance", "");
    if ($("dialog").open) $("dialog").close();
    for (const url of downloads) URL.revokeObjectURL(url);
    downloads.clear();
    for (const id of [
      "list",
      "axis",
      "context",
      "source",
      "interpret",
      "label",
      "full",
      "partial",
      "match",
      "finding",
      "unit",
      "data",
      "range",
      "advice",
    ])
      $(id).replaceChildren();
    for (const b of buttons) b.querySelector("strong").textContent = "";
    $("track1").style.width = $("track2").style.width = "0";
    $("scope").hidden = true;
    visible = [];
    mode = "";
    result = null;
    axis = -1;
    page = 0;
    sort = partial = asRows = false;
    level = "second";
    choices();
  }
  function start(key) {
    reset();
    mode = key;
    if (key === "example") {
      result = PUBLIC_CASE;
      axis = 13;
      level = "ten";
    }
    if (key === "embedded") result = EMBEDDED;
    refresh();
  }
  function failed(reason, index = 0) {
    releaseWorker();
    currentError = reason;
    part = index;
    choices();
  }
  $("pickHead").onclick = () => $("head").click();
  $("pickData").onclick = () => $("parts").click();
  $("head").onchange = () => {
    if (busy) return;
    part = 0;
    currentError = "";
    sourceHeader = $("head").files[0] || null;
    $("head").value = "";
    if (
      !sourceHeader ||
      sourceHeader.name !== "info.json" ||
      sourceHeader.size < 2 ||
      sourceHeader.size > 262144
    ) {
      sourceHeader = null;
      currentError = "header";
    }
    choices();
  };
  $("parts").onchange = () => {
    if (busy) return;
    part = 0;
    currentError = "";
    const found = [];
    let bytes = 0;
    for (const f of $("parts").files) {
      const name = f.webkitRelativePath;
      if (name.split("/").some((k) => k.startsWith("."))) continue;
      if (!/^data\/chunk-\d{3,6}\/file-\d{3,6}\.parquet$/.test(name)) {
        currentError = "folder";
        break;
      }
      if (f.size > 32 * 1048576 || (bytes += f.size) > 256 * 1048576 || found.length >= 2048) {
        currentError = "size";
        break;
      }
      found.push(f);
    }
    if (!found.length && !currentError) currentError = "folder";
    files = currentError ? [] : found;
    $("parts").value = "";
    choices();
  };
  $("run").onclick = () => {
    if (mode !== "select" || busy || !sourceHeader || !files.length) return;
    part = 0;
    currentError = "";
    $("progress").removeAttribute("value");
    label("distance", "0 / " + fmt(files.length));
    const url = URL.createObjectURL(new Blob([READER], { type: "text/javascript" }));
    let w;
    try {
      w = new Worker(url);
      busy = w;
    } catch {
      failed("read");
      return;
    } finally {
      URL.revokeObjectURL(url);
    }
    choices();
    timer = setTimeout(() => {
      if (w === busy) failed("timeout");
    }, 120000);
    w.onerror = (event) => {
      event.preventDefault();
      if (busy === w) failed("read");
    };
    w.onmessage = async ({ data }) => {
      if (w !== busy) return;
      if (data.type === "buffer") {
        try {
          const f = data.slot === 0 ? sourceHeader : files[data.slot - 1];
          const bytes = await f.arrayBuffer();
          if (w === busy) w.postMessage({ slot: data.slot, bytes }, [bytes]);
        } catch {
          if (w === busy) failed("read");
        }
      } else if (data.type === "progress") {
        $("progress").max = data.total;
        $("progress").value = data.done - 1;
        label("distance", fmt(data.done) + " / " + fmt(data.total));
      } else if (data.type === "result") {
        reset();
        mode = "input";
        result = data.result;
        refresh();
        $("axis").focus();
      } else failed(data.reason || "read", data.part);
    };
    try {
      w.postMessage(
        [sourceHeader, ...files].map((f, slot) => ({
          name: slot ? f.webkitRelativePath : "meta/info.json",
          size: f.size,
          slot,
        })),
      );
    } catch {
      failed("read");
    }
  };
  $("open").onclick = () => {
    start("select");
    $("ownTitle").focus();
  };
  $("stop").onclick = () => {
    start("select");
    $("pickHead").focus();
  };
  for (const b of all(".reset"))
    b.onclick = () => {
      start("example");
      $("open").focus();
    };

  function exported() {
    if (!asRows)
      return (
        JSON.stringify(ZeroRuns.summary(result, mode === "example" ? "example" : "input"), null, 2) +
        "\n"
      );
    const head =
      "episode_index,channel_index,episode_frames,zero_count,longest_run,start_inclusive,end_inclusive,action_varies_in_run,fps,minimum_samples,whole_only,public_example";
    const min = { frame: 1, second: result.fps, ten: 10 * result.fps, whole: 0 }[level];
    const rows = visible.map(([ep, channel, len, zeros, n, start, u, v, move]) =>
      [
        ep,
        channel,
        len,
        zeros,
        n,
        start,
        start + n - 1,
        move,
        result.fps,
        min,
        Number(level === "whole"),
        Number(mode === "example"),
      ].join(","),
    );
    return [head, ...rows].join("\r\n") + "\r\n";
  }
  function preview(rows) {
    if (!result) return;
    asRows = rows;
    press("asCounts", !rows);
    press("asRows", rows);
    const note =
      mode === "example" ? t("公开案例。", "Public example. ") : t("本机数据。", "Local input. ");
    label(
      "advice",
      note +
        (rows
          ? t(
              "当前筛选下的全部 " +
                fmt(visible.length) +
                " 行，含数字编号、区间和计数。请勿公开敏感位置。",
              "All " +
                fmt(visible.length) +
                " rows for the current filter, including numeric IDs, positions and counts. Keep sensitive positions confidential.",
            )
          : t(
              "所有通道的四档汇总，不含文件名、轨迹编号或动作值。",
              "All channels at all four thresholds. No filenames, episode IDs or action values.",
            )),
    );
    const body = exported();
    label(
      "data",
      body.length > 12000
        ? body.slice(0, body.lastIndexOf("\n", 12000)) +
            "\n… " +
            t(
              "仅截短预览，保存时包含所有筛选行。",
              "Preview shortened. File includes all filtered rows.",
            )
        : body,
    );
    $("data").scrollTop = 0;
  }
  $("preview").onclick = () => {
    if (result) {
      preview(false);
      $("dialog").showModal();
    }
  };
  $("asCounts").onclick = () => preview(false);
  $("asRows").onclick = () => preview(true);
  $("close").onclick = () => $("dialog").close();
  $("dialog").onclose = () => {
    if (!$("dialog").open) {
      label("data", "");
      label("advice", "");
    }
  };
  $("save").onclick = () => {
    if (!$("dialog").open || !result) return;
    const url = URL.createObjectURL(
      new Blob([exported()], { type: asRows ? "text/csv;charset=utf-8" : "application/json" }),
    );
    downloads.add(url);
    const a = el("a");
    a.href = url;
    a.download =
      (mode === "example" ? "example-" : "") + "zero-" + (asRows ? "positions.csv" : "counts.json");
    a.click();
    setTimeout(() => {
      downloads.delete(url);
      URL.revokeObjectURL(url);
    }, 12000);
  };
  for (const id of ["title", "deck"]) $(id).dataset.content = $(id).querySelector("[data-t]").dataset.t;
  function init() {
    language();
    start(EMBEDDED ? "embedded" : location.hash === "#own" ? "select" : "example");
    if (!EMBEDDED && ["#shortcut", "#order", "#own"].includes(location.hash))
      requestAnimationFrame(() => $(location.hash.slice(1)).scrollIntoView());
  }
  window.addEventListener("pagehide", reset);
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) init();
  });
  window.addEventListener("hashchange", () => {
    if (EMBEDDED) return;
    if (location.hash === "#own") start("select");
    if (["#shortcut", "#order"].includes(location.hash) && mode !== "example") start("example");
    if (!location.hash && mode === "select") start("example");
  });
  init();
})();
