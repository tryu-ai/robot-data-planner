// SPDX-License-Identifier: Apache-2.0
"use strict";
(() => {
  const $ = (key) => document.getElementById(key),
    zh = document.documentElement.lang === "zh-CN";
  const L = (z, e) => (zh ? z : e),
    locale = zh ? "zh-CN" : "en";
  const names = ["A", "B"],
    pad = (n) => "#" + String(n).padStart(3, "0");
  const count = (n) => n.toLocaleString(locale);
  function text(el, s) {
    $(el).textContent = s;
  }
  function el(name, value) {
    const t = document.createElement(name);
    t.textContent = value;
    return t;
  }
  function clock(seconds) {
    return (
      (Math.round(seconds * 1e6) / 1e3).toLocaleString(locale, { maximumFractionDigits: 3 }) + " ms"
    );
  }
  function save(payload, type, name) {
    const link = URL.createObjectURL(new Blob([payload], { type }));
    const a = document.createElement("a");
    a.href = link;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(link), 5000);
  }
  // Take the offline copy before any files or results are present. Do not serialize the live DOM later.
  const clean = document.documentElement.cloneNode(true);
  clean.querySelector(".brand").setAttribute("href", release.parent);
  clean.querySelector("#lang").setAttribute("href", release.language);
  const original = "<!doctype html>\n" + clean.outerHTML;
  const otherPage = $("lang").getAttribute("href").split("#")[0];
  $("offline").onclick = () =>
    save(original, "text/html;charset=utf-8", "cut-check-" + (zh ? "zh" : "en") + ".html");
  let zipped = null;
  function kit() {
    if (!zipped) zipped = Uint8Array.from(atob(release.kit), (a) => a.charCodeAt(0));
    return zipped;
  }
  $("kit").onclick = () => save(kit(), "application/zip", "cut-check-pairs.zip");
  function sample(name, what) {
    const key = name + "-" + what + ".mp4",
      [a, b] = release.spans[key];
    return new File([kit().subarray(a, b)], key, { type: "video/mp4", lastModified: 0 });
  }
  function controls(range, left, right, fn) {
    const r = $(range);
    function change() {
      $(left).disabled = Number(r.value) <= Number(r.min);
      $(right).disabled = Number(r.value) >= Number(r.max);
      fn(Number(r.value));
    }
    for (const [id, d] of [
      [left, -1],
      [right, 1],
    ])
      $(id).onclick = () => {
        r.value = String(Number(r.value) + d);
        change();
      };
    r.oninput = change;
    return change;
  }
  const pair = {},
    choice = { A: 0, B: 0 };
  function draw(id, point) {
    const result = pair[id],
      first = choice[id],
      selected = result.position.slice(first, first + 30);
    const at = selected[point],
      target = point + 30,
      delta = at - target;
    const valid = selected.every((v, k) => v === k + 30);
    const strip = $("strip" + id);
    for (const [i, item] of Array.from(strip.children).entries()) {
      item.classList.toggle("dim", i < first || i >= first + 30);
      item.classList.toggle("current", i === first + point);
    }
    const last = selected[29];
    const end = selected[28] + 1 !== last;
    const span =
      pad(selected[0]) + "–" + pad(end ? selected[28] : last) + (end ? " + " + pad(last) : "");
    text("range" + id, span);
    const ctx = $("image" + id).getContext("2d");
    ctx.putImageData(new ImageData(FrameCard.frame(at), FrameCard.width, FrameCard.height), 0, 0);
    const badge = $("match" + id);
    badge.dataset.ok = String(delta === 0);
    badge.textContent =
      pad(at) +
      "  " +
      (delta === 0
        ? L("吻合", "matches")
        : zh
          ? (delta < 0 ? "早 " : "晚 ") + Math.abs(delta) + " 帧"
          : (delta < 0 ? "−" : "+") + Math.abs(delta) + "f");
    const card = $("take" + id);
    for (const el of card.querySelectorAll("button"))
      el.setAttribute("aria-pressed", Number(el.dataset.window) === first ? "true" : "false");
    return valid;
  }
  function paint(point) {
    if (!pair.A || !pair.B) return;
    text("wanted", pad(point + 30));
    const correct = names.map((name) => draw(name, point));
    const lesson = $("lesson");
    lesson.classList.toggle("success", correct.every(Boolean));
    lesson.textContent = correct.every(Boolean)
      ? L(
          "两段都选中了 30–59。A 多在开头，B 多在末尾。B 的时间轴仍要另查，起始显示时间约为 66 毫秒。",
          "Both now show 30–59. A has two extra frames at the start, B at the end. Check B’s clock separately. Its first timestamp is about 66 ms.",
        )
      : L(
          "选对了 " +
            correct.filter(Boolean).length +
            " 段，共 2 段。拖动目标帧，对照上面两张画面的编号。这里只改变选区。",
          correct.filter(Boolean).length +
            " of 2 runs match. Drag the target to compare frame IDs. Only the selection changes.",
        );
  }
  const refresh = controls("pointer", "prev", "next", paint);
  async function examples() {
    try {
      for (const id of names) {
        const a = await CutTrack.parse(sample(id, "source")),
          b = await CutTrack.parse(sample(id, "clip"));
        const result = await CutTrack.locate(a, b);
        if (
          result.kind !== "unique" ||
          result.position.length !== 32 ||
          result.position.some((v, i) => release.answers[id].ids[i] !== v)
        )
          throw new Error("sample");
        pair[id] = result;
        const strip = $("strip" + id);
        for (const n of result.position) {
          const cell = el("i", "");
          cell.dataset.group = n < 30 ? "before" : n >= 60 ? "after" : "wanted";
          strip.append(cell);
        }
        for (const b of $("take" + id).querySelectorAll("button"))
          b.onclick = () => {
            choice[id] = Number(b.dataset.window);
            refresh();
          };
      }
      $("reset").onclick = () => {
        choice.A = choice.B = 0;
        $("pointer").value = "0";
        refresh();
      };
      $("solve").onclick = () => {
        for (const id of names) choice[id] = CutTrack.assess(pair[id], 30, 30).head;
        $("pointer").value = "0";
        refresh();
      };
      $("load").hidden = true;
      $("loaded").hidden = false;
      refresh();
    } catch {
      text(
        "load",
        L(
          "本机未能打开示例。可下载文件和脚本复核。",
          "Could not read the built-in files here. Download the kit to check them.",
        ),
      );
    }
  }
  function study() {
    const ids = release.cameras,
      select = $("episode");
    for (const r of ids) select.add(new Option("#" + r[0], String(r[0])));
    function show(id) {
      const row = ids.find((r) => r[0] === id) || ids.find((r) => r[0] === 3);
      const [ep, start, len, first, actual, num] = row;
      select.value = String(ep);
      const board = $("fact"),
        shift = start - first;
      board.classList.toggle("slip", !!shift);
      const term = shift
        ? L("两路切片都早了 1 帧", "Both clips start one frame early")
        : L("两路切片都吻合", "Both clips match");
      const title = el("h3", term);
      const grid = el("dl", "");
      for (const [name, detail] of [
        [L("文件序号", "File"), String(num).padStart(3, "0")],
        [L("预期起点", "Expected"), pad(start)],
        [L("切片首帧", "First in clip"), pad(first)],
        [L("预期 → 实际帧数", "Frames, target → cut"), len + " → " + actual],
      ]) {
        const block = el("div", "");
        block.append(el("dt", name), el("dd", detail));
        grid.append(block);
      }
      board.replaceChildren(title, grid);
      $("otherResult").onclick = () => {
        const contrast =
          ids.find((x) => x[0] > ep && (x[1] === x[3]) === Boolean(shift)) ||
          ids.find((x) => (x[1] === x[3]) === Boolean(shift));
        show(contrast[0]);
      };
    }
    select.onchange = () => show(Number(select.value));
    show(3);
  }
  const err = {
    invalid: L("MP4 表不完整或结构不受支持。", "Incomplete or unsupported MP4 structure."),
    format: L("请选择含有视频数据和索引的 MP4。", "Choose an MP4 with video data and an index."),
    edit: L(
      "编辑列表可能隐藏或裁剪了样本。改用逐帧解码复核。",
      "An edit may be hiding or trimming samples. Use the decoder.",
    ),
    fragment: L("这是分片 MP4，请改用解码脚本。", "Fragmented MP4. Use the decoder."),
    tracks: L("每个文件只能有一条视频轨。", "Each file needs exactly one video track."),
    codec: L("视频轨或编码配置不受支持。", "Unsupported track or codec configuration."),
    references: L("只接受文件自身包含的样本。", "Only self-contained files are supported."),
    time: L("无法可靠还原显示顺序。", "Could not establish a reliable presentation order."),
    variable: L(
      "解码间距不固定。请用下方脚本逐帧核对。",
      "Variable decode times. Check the decoded frames instead.",
    ),
    limit: L("文件或索引超出检查范围，详见下方限制。", "This file or table is beyond the limits below."),
    readLimit: L("候选过多或读取量超限，未得出结论。", "Comparison budget exceeded. Inconclusive."),
    request: L(
      "起点须在原片里，所需帧数须为正整数，区间不能越界。",
      "Enter a start inside the source and a positive length. Stay within the source.",
    ),
    seconds: L(
      "秒数须精确落在原片的帧上。时间不均或起点不为零时请改填帧号。",
      "Seconds must land on a source frame. Use frame numbers for shifted or irregular timing.",
    ),
    fields: L(
      "帧号和长度只接受整数，只有起始秒数可以有小数。",
      "Use whole frame numbers and lengths. Only seconds may contain a decimal.",
    ),
    read: L(
      "读不到文件。请重新选择本机保存的 MP4，或使用命令行。",
      "Could not read this file. Select a local MP4 again or use the script.",
    ),
    timeout: L(
      "本机读取超时。已停止，建议改用下方脚本。",
      "Local read timed out. Stopped. Use the script below.",
    ),
  };
  err.layout = err.structure = err.invalid;
  const outcomes = {
    config: L("编码配置不同", "Different encoding settings"),
    none: L("没有找到逐字节一致的完整片段", "No complete byte match"),
    many: L("重复候选太多，无法定位", "Too many possible positions"),
    ambiguous: L("多个位置完全相同", "Several equally valid locations"),
  };
  function requireOK(cond, code) {
    if (!cond) {
      const e = new Error(code);
      e.reason = code;
      throw e;
    }
  }
  function int(field) {
    const s = $(field).value.trim();
    if (!s) return null;
    requireOK(/^[0-9]{1,7}$/.test(s), "fields");
    return Number(s);
  }
  function expected(meta) {
    if ($("units").value === "frames") return int("start");
    const s = $("start").value.trim();
    if (!s) return null;
    requireOK(/^(?:[0-9]{1,8}(?:\.[0-9]{0,8})?|\.[0-9]{1,8})$/.test(s), "fields");
    const x = (Number(s) * meta.timebase) / meta.step;
    requireOK(meta.uniform && meta.t0 === 0 && Math.abs(x - Math.round(x)) <= 0.001, "seconds");
    return Math.round(x);
  }

  let files = [null, null],
    worker = null,
    objectURL = null,
    timer = null,
    result = null,
    report = null,
    annotation = null;
  function stop() {
    if (timer !== null) clearTimeout(timer);
    if (worker) worker.terminate();
    if (objectURL) URL.revokeObjectURL(objectURL);
    worker = null;
    objectURL = null;
    timer = null;
    text("run", L("对照文件 →", "Compare files →"));
  }
  function status(s, fail = false) {
    text("status", s);
    $("status").classList.toggle("error", fail);
  }
  function clearReport() {
    $("report").hidden = true;
    $("metrics").replaceChildren();
    $("basis").replaceChildren();
    for (const id of ["resulttitle", "interpret", "point"]) text(id, "");
    $("cursor").value = "0";
    $("cursor").max = "1";
    $("inspection").hidden = true;
    $("jump").onclick = null;
    $("mapping").onclick = null;
    $("saveReport").onclick = null;
    annotation = null;
    report = null;
  }
  function resetState() {
    stop();
    status("");
    clearReport();
    result = null;
  }
  function displayFiles() {
    for (const [i, v] of files.entries()) {
      const note = v
        ? ($("names").checked ? v.name : L("已选", "Selected")) +
          " · " +
          count(Math.ceil(v.size / 1024)) +
          " KB"
        : L("点选或拖入一份 MP4", "Choose or drop one MP4");
      text("fileText" + (i + 1), note);
      $("drop" + (i + 1)).classList.toggle("hasFile", Boolean(v));
    }
  }
  function clear() {
    resetState();
    files = [null, null];
    for (const k of ["file1", "file2", "start", "amount"]) $(k).value = "";
    $("units").value = "frames";
    $("names").checked = false;
    $("start").inputMode = "numeric";
    displayFiles();
  }
  function changedSample() {
    if (location.hash === "#a" || location.hash === "#b") history.replaceState(null, "", "#check");
  }
  function choose(i, group) {
    changedSample();
    resetState();
    files[i] = null;
    if (group.length !== 1 || !/\.mp4$/i.test(group[0].name) || group[0].size < 24) {
      status(err.format, true);
    } else files[i] = group[0];
    displayFiles();
  }
  for (const i of [0, 1]) {
    const drop = $("drop" + (i + 1)),
      input = $("file" + (i + 1));
    input.onchange = () => {
      choose(i, input.files);
      input.value = "";
    };
    drop.ondragover = (e) => {
      e.preventDefault();
      drop.classList.add("over");
    };
    drop.ondragleave = () => drop.classList.remove("over");
    drop.ondrop = (e) => {
      e.preventDefault();
      drop.classList.remove("over");
      choose(i, e.dataTransfer.files);
    };
  }
  for (const event of ["dragover", "drop"]) window.addEventListener(event, (e) => e.preventDefault());
  $("names").onchange = displayFiles;
  $("clear").onclick = () => {
    changedSample();
    clear();
  };
  function message(a) {
    const b = result.clip;
    const d = a.delta,
      plus = a.extra;
    const size = L(
      "切片有 " + count(b.frames) + " 帧。",
      "The clip has " + count(b.frames) + " frames.",
    );
    let title, note;
    if (a.kind === "identical") {
      title = L("位置、长度和显示间隔吻合", "Position, length and clock match");
      note = L(
        "连续的编码样本完全一致。要确定解码画面也相同，请用下方脚本。",
        "The encoded samples match byte for byte. Use the script to verify decoded pixels.",
      );
    } else if (a.head !== null && (a.head > 0 || a.tail > 0)) {
      title =
        a.head && a.tail
          ? L(
              "开头多 " + a.head + " 帧，末尾多 " + a.tail + " 帧",
              a.head + " extra at the start, " + a.tail + " at the end",
            )
          : a.head
            ? L(
                "开头多了 " + a.head + " 帧",
                a.head + " extra " + (a.head === 1 ? "frame" : "frames") + " at the start",
              )
            : L(
                "末尾多了 " + a.tail + " 帧",
                a.tail + " extra " + (a.tail === 1 ? "frame" : "frames") + " at the end",
              );
      const last = b.frames - a.tail - 1;
      note = L(
        "切片里从第 " +
          a.head +
          " 到 " +
          last +
          " 帧对应目标，含两端。请重新导出并复核，请勿直接删除编码帧。",
        "Clip ordinals " +
          a.head +
          " through " +
          last +
          " cover the target, inclusive. Re-export and verify. Dropping coded packets can break decoding.",
      );
    } else if (a.kind === "clock") {
      title = L("位置吻合，时间轴需复核", "Positions match. Check timing.");
      note = L(
        "同一编号的显示时间仍可能不同。检查起点、间距和帧率。",
        "A frame ID can appear at a different time. Check the start, spacing and frame rates.",
      );
    } else if (d != null && d !== 0) {
      title =
        d < 0
          ? L("起点提前 " + -d + " 帧", "Starts " + -d + (-d === 1 ? " frame early" : " frames early"))
          : L("起点晚了 " + d + " 帧", "Starts " + d + (d === 1 ? " frame late" : " frames late"));
      note =
        plus === null
          ? size
          : L(
              "没有找到完整连续的目标区间。请核对原片、起点和所需长度。",
              "The full target is not present as one continuous run. Check the source, start and length.",
            );
    } else if (a.kind === "found") {
      title = L("切片首帧来自原片 " + pad(a.first), "The clip starts at source " + pad(a.first));
      note =
        size +
        " " +
        L(
          "填写预期起点和帧数，可以直接看偏差。",
          "Enter the intended start and length to check the cut.",
        );
    } else if (a.kind === "short") {
      title = L("末尾少了 " + -plus + " 帧", "Missing " + -plus + " frames at the end");
      note = L(
        "起点对上了，但切片没到需要的终点。",
        "It starts in the right place but ends before the target.",
      );
    } else if (a.kind === "starts") {
      title = L("起点吻合", "First position matches");
      note = size + " " + L("再填长度可核对尾部。", "Add a length to check the end.");
    } else {
      title = L("显示次序与目标有差异", "Presentation order differs");
      note = L(
        "在下方查看首处不一致，再核对逐帧位置。",
        "Jump to the first difference or inspect the frame map.",
      );
    }
    return [title, note];
  }
  function indicator(label, value) {
    const d = el("div", "");
    d.append(el("span", label), el("strong", value));
    $("metrics").append(d);
  }
  const inspect = controls("cursor", "back", "forward", (index) => {
    if (!result || !result.position || !report) return;
    const act = result.position[index],
      target = report.requested_start !== null ? report.requested_start + index : null;
    const beyond = report.requested_frames != null && index >= report.requested_frames;
    text(
      "point",
      L("切片 ", "Clip ") +
        pad(index) +
        " → " +
        L("原片 ", "source ") +
        pad(act) +
        (target === null
          ? ""
          : beyond
            ? L(" · 目标外", " · outside target")
            : L(" · 预期 ", " · expected ") + pad(target)),
    );
  });
  function saveMapping() {
    if (!report || !result || !result.position) return;
    const rows = ["clip_frame,source_frame,requested_frame"];
    const start = report.requested_start,
      total = report.requested_frames;
    for (const [i, pos] of result.position.entries()) {
      const expected = start === null || (total !== null && i >= total) ? "" : start + i;
      rows.push(i + "," + pos + "," + expected);
    }
    save(rows.join("\r\n") + "\r\n", "text/csv;charset=utf-8", "cut-positions.csv");
  }
  function showResult() {
    if (!result) return;
    clearReport();
    status("");
    try {
      const a = result.source,
        b = result.clip,
        unique = result.kind === "unique";
      const want = expected(a),
        n = int("amount");
      requireOK(
        (n === null || (n > 0 && n <= a.frames)) &&
          (want === null || (want < a.frames && want + (n ?? 1) <= a.frames)),
        "request",
      );
      const k = CutTrack.assess(result, want, n);
      annotation = k;
      const [title, note] = unique
        ? message(k)
        : [
            outcomes[result.kind],
            result.kind === "ambiguous"
              ? L(
                  "找到了 " + result.count + " 段相同的复制内容。仅凭这份切片，无法唯一判断位置。",
                  "Found " + result.count + " identical runs. This clip alone cannot tell them apart.",
                )
              : L(
                  "这一步无法判断画面是否错位。可能是重编码、重封装或选择了不同的原片，请用脚本解码复核。",
                  "Inconclusive. Re-encoding, remuxing or a different source can prevent a match. Try the decoder below.",
                ),
          ];
      text("resulttitle", title);
      text("interpret", note);
      $("report").dataset.kind =
        k.kind === "identical" ? "ok" : unique && want != null ? "review" : "neutral";
      if (unique) {
        indicator(L("原片位置，首 → 尾", "First → last in source"), pad(k.first) + " → " + pad(k.last));
        indicator(
          L("首帧偏差", "Start offset"),
          k.delta == null ? "—" : (k.delta > 0 ? "+" : "") + k.delta,
        );
        indicator(L("切片帧数", "Clip frames"), count(b.frames) + (n == null ? "" : " / " + count(n)));
        indicator(L("时间轴", "Timing"), k.time ? L("吻合", "Matches") : L("需复核", "Review"));
        $("cursor").max = String(b.frames - 1);
        $("cursor").value = "0";
        $("jump").hidden = k.ix == null || k.ix >= b.frames;
        $("jump").onclick = () => {
          $("cursor").value = String(k.ix);
          inspect();
        };
        $("mapping").onclick = saveMapping;
        $("inspection").hidden = false;
        $("basis").append(
          el(
            "p",
            L(
              "对照了 " +
                count(result.bytes) +
                " 个编码样本字节。首个显示时间，原片 " +
                clock(a.t0) +
                "，切片 " +
                clock(b.t0) +
                "。",
              "Compared " +
                count(result.bytes) +
                " coded bytes. First presentation time in the source is " +
                clock(a.t0) +
                " and in the clip is " +
                clock(b.t0) +
                ".",
            ) +
              (k.consecutive
                ? ""
                : L(" 原片位置有跳跃，请看逐帧表。", " There are gaps. Check the frame map.")),
          ),
        );
        if (!k.time)
          $("basis").append(
            el(
              "p",
              L(
                "时间轴需复核。先检查时间是否从零开始、显示间隔是否均匀、两份文件的帧率是否相同。",
                "Review timing. Check for nonzero origins, irregular presentation intervals and differing rates.",
              ),
            ),
          );
        $("basis").append(
          el(
            "p",
            L(
              "帧号从 0 起算，按样本显示顺序编号。这个结果不验证解码画面、音频或动作同步。",
              "Zero-based presentation order. This does not verify decoded pictures, audio or action sync.",
            ),
          ),
        );
      } else {
        indicator(L("原片样本", "Source samples"), count(a.frames));
        indicator(L("切片样本", "Clip samples"), count(b.frames));
      }
      report = {
        schema: 1,
        scope: "encoded video samples only",
        source: a,
        clip: b,
        requested_start: want,
        requested_frames: n,
        unique_run: unique,
        candidates: result.count ?? null,
        assessment: k,
      };
      $("saveReport").onclick = () =>
        save(JSON.stringify(report, null, 2) + "\n", "application/json", "cut-summary.json");
      if (unique) inspect();
      $("report").hidden = false;
    } catch (e) {
      status(err[e.reason] || err.read, true);
    }
  }

  // A saved page may have an opaque origin. Do not require a blob worker on file URLs.
  // Keep the same byte limits, cancellation and stale-result guard in either path.
  function offlineTask() {
    let closed = false;
    const ensure = () => {
      if (closed) throw new Error("cancelled");
    };
    const task = {
      terminate() {
        closed = true;
      },
      async postMessage(values) {
        const emit = (data) => {
          if (!closed) task.onmessage({ data });
        };
        const view = (f) => ({
          size: f.size,
          slice: (a, b) => {
            ensure();
            return f.slice(a, b);
          },
        });
        try {
          const a = await CutTrack.parse(view(values[0]));
          ensure();
          emit({ state: "first" });
          const b = await CutTrack.parse(view(values[1]));
          ensure();
          emit({ state: "second" });
          const checked = await CutTrack.locate(
            a,
            b,
            (at, total) => {
              ensure();
              emit({ state: "bytes", at, total });
            },
            true,
          );
          ensure();
          emit({ state: "done", result: checked });
        } catch (e) {
          emit({ state: "error", reason: e?.reason || "read" });
        }
      },
    };
    return task;
  }
  function compare() {
    if (worker) {
      resetState();
      status(L("已停止。文件没有改动。", "Stopped. Your files were not changed."));
      return;
    }
    if (result) {
      showResult();
      return;
    }
    if (!files.every(Boolean)) {
      status(L("请先选一份原片和一份切片。", "Choose a source and a clip first."), true);
      return;
    }
    clearReport();
    try {
      if (location.protocol === "file:" || typeof Worker === "undefined") worker = offlineTask();
      else {
        objectURL = URL.createObjectURL(new Blob([workerBody], { type: "text/javascript" }));
        worker = new Worker(objectURL);
      }
      const current = worker;
      const failed = (reason) => {
        if (worker !== current) return;
        stop();
        status(err[reason] || err.read, true);
      };
      text("run", L("停止", "Stop"));
      timer = setTimeout(() => failed("timeout"), 90000);
      worker.onerror = (e) => {
        e.preventDefault();
        failed("read");
      };
      worker.onmessageerror = () => failed("read");
      worker.onmessage = ({ data }) => {
        if (worker !== current) return;
        if (data.state === "error") {
          failed(data.reason);
          return;
        }
        if (data.state === "first") status(L("读取切片样本表…", "Reading the clip index…"));
        if (data.state === "second") status(L("逐字节比较候选区间…", "Comparing candidate intervals…"));
        if (data.state === "bytes")
          status(L("核对编码样本 ", "Checking samples ") + count(data.at) + " / " + count(data.total));
        if (data.state === "done") {
          result = data.result;
          stop();
          showResult();
        }
      };
      status(L("读取原片样本表…", "Reading the source index…"));
      worker.postMessage(files);
    } catch {
      stop();
      status(err.read, true);
    }
  }
  $("run").onclick = compare;
  for (const input of ["start", "amount"])
    $(input).oninput = () => {
      changedSample();
      if (result) showResult();
      else if (!worker) status("");
    };
  $("units").onchange = () => {
    changedSample();
    $("start").value = "";
    $("start").inputMode = $("units").value === "time" ? "decimal" : "numeric";
    if (result) showResult();
  };
  const card = makeCalibration({ $, L, text, el, pad, sample, save });
  let mode = null;
  function go(initial = false) {
    const hash = location.hash;
    const which = ["#a", "#b", "#check"].includes(hash)
      ? "own"
      : hash === "#example"
        ? "demo"
        : hash === "#test"
          ? "test"
          : null;
    $("lang").setAttribute(
      "href",
      otherPage + (which || ["#study", "#files"].includes(hash) ? hash : ""),
    );
    if (!which && mode) return;
    const own = which === "own";
    if (!own && mode === "own") clear();
    const next = which || "demo";
    if (next !== "test" && mode === "test") card.clear();
    for (const id of ["own", "demo", "test"]) {
      $(id).hidden = id !== next;
      if (id === next) $(id + "Tab").setAttribute("aria-current", "page");
      else $(id + "Tab").removeAttribute("aria-current");
    }
    if (next === "test" && (initial || mode !== "test")) card.open();
    $("shortcut").setAttribute("href", own ? "#example" : "#check");
    text(
      "shortcut",
      own ? L("试试样例 ↗", "Try the example ↗") : L("检查我的 MP4 ↗", "Check my MP4s ↗"),
    );
    mode = next;
    if (hash === "#a" || hash === "#b") {
      clear();
      const letter = hash.slice(1).toUpperCase();
      files = [sample(letter, "source"), sample(letter, "clip")];
      $("start").value = "30";
      $("amount").value = "30";
      displayFiles();
      compare();
    }
    if (!initial || mode !== "demo")
      requestAnimationFrame(() => $("tool").scrollIntoView({ block: "start" }));
  }
  window.addEventListener("hashchange", () => go());
  window.addEventListener("pagehide", () => {
    clear();
    card.clear();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) go(true);
  });
  for (const link of document.querySelectorAll('a[href^="#"]')) {
    link.addEventListener("click", (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const tag = link.getAttribute("href");
      if (tag === location.hash && ["#a", "#b", "#check", "#example", "#test"].includes(tag)) {
        event.preventDefault();
        go();
      }
    });
  }
  study();
  examples();
  go(true);
})();
