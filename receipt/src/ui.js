// SPDX-License-Identifier: Apache-2.0
"use strict";
(() => {
  const $ = (id) => document.getElementById(id),
    el = (tag, v, cls) => {
      const a = document.createElement(tag);
      if (v !== undefined) a.textContent = v;
      if (cls) a.className = cls;
      return a;
    };
  const fmt = (n) => n.toLocaleString("en-US"),
    pad = (n) => String(n).padStart(3, "0");
  const cases = Array.from(document.querySelectorAll("[data-case]"));
  const downloads = new Set();
  let edgeMode = false,
    plain = true;
  let zh = INITIAL_ZH,
    mode = "mixed",
    result = null,
    rule = 0,
    current = 0,
    all = false,
    groups = [],
    shown = [],
    worker = null,
    timer = null,
    lastError = null;
  const t = (a, b) => (zh ? a : b);
  const names = () =>
    t(
      ["逐行相加", "同号取首", "同号取末", "按位置去重"],
      ["Sum all rows", "First row per ID", "Last row per ID", "Distinct positions"],
    );
  const number = (s) => [s.lengthSum, s.firstByID, s.lastByID, s.coveredPositions];
  function lang() {
    document.documentElement.lang = t("zh-Hans", "en");
    document.title = t("这批轨迹有多少帧？", "Do the frame counts add up?") + " · Robot Data Planner";
    for (const a of document.querySelectorAll("[data-t]"))
      a.textContent = WORDS[a.dataset.t][zh ? 0 : 1];
    for (const a of document.querySelectorAll("[data-aria]"))
      a.setAttribute("aria-label", WORDS[a.dataset.aria][zh ? 0 : 1]);
    $("locale").textContent = t("English", "中文");
    $("locale").lang = t("en", "zh-Hans");
    const locator = "https://tryu-ai.github.io/robot-data-planner/receipt/locate/" + (zh ? "zh/" : "");
    $("getRows").href = locator + "#own";
    $("compareRuns").href = locator + "#swap";
    $("nextStep").href = "https://tryu-ai.github.io/robot-data-planner/motion/" + t("zh/", "");
    $("compareHeaders").href = "https://tryu-ai.github.io/robot-data-planner/merge/" + t("zh/", "");
    $("savePage").hidden = location.protocol === "file:";
    const inChinese = location.pathname.endsWith("/zh/") || location.pathname.endsWith("/zh/index.html");
    $("savePage").href = (inChinese ? "../" : "") + t("zh/", "") + "index.html";
    $("savePage").download = "episode-counts-" + t("zh", "en") + ".html";
    if (lastError) problem(...lastError);
    if (result) draw();
  }
  const descriptions = () => {
    const s = result.s;
    return {
      ids: t(
        fmt(s.repeatedIDs) +
          " 个编号重复，其中 " +
          fmt(s.conflictingIDs) +
          " 个的长度、位置或文件指向不同。",
        fmt(s.repeatedIDs) +
          " repeated IDs. Of these, " +
          fmt(s.conflictingIDs) +
          " differ in length, position or data reference.",
      ),
      domain: t(
        "声明范围内缺 " + fmt(s.missingIDs) + " 个编号，范围外有 " + fmt(s.outsideIDs) + " 个。",
        fmt(s.missingIDs) +
          " IDs missing from the expected range and " +
          fmt(s.outsideIDs) +
          " outside it.",
      ),
      total: t(
        "索引行数或不同编号数与表头不一致。",
        "Row count or distinct ID count differs from the header.",
      ),
      frames: t("逐行长度合计与表头不一致。", "Row lengths add up to a different frame count."),
      length: t(
        fmt(s.lengthErrors) + " 行的长度与起止位置之差不符。",
        fmt(s.lengthErrors) + " lengths differ from end minus start.",
      ),
      overlap: t(
        fmt(s.reusedPositions) + " 个位置被多行占用，多算 " + fmt(s.extraReferences) + " 次。",
        fmt(s.reusedPositions) +
          " positions appear more than once, with " +
          fmt(s.extraReferences) +
          " extra references.",
      ),
      gaps: t(
        "声明范围内缺 " +
          fmt(s.missingPositions) +
          " 个位置，范围外有 " +
          fmt(s.outsidePositions) +
          " 个。",
        fmt(s.missingPositions) +
          " positions missing from the declared range and " +
          fmt(s.outsidePositions) +
          " outside it.",
      ),
      pointer: t(
        fmt(s.wrongPartPointers) + " 行指向的索引分片编号与所在文件不一致。",
        fmt(s.wrongPartPointers) +
          " rows point to a different metadata part than the file containing them.",
      ),
      order: t(
        "编号回退 " +
          fmt(s.idDescents) +
          " 次。唯一相邻编号的位置有 " +
          fmt(s.discontinuities) +
          " 处未接上。",
        fmt(s.idDescents) +
          " decreases in ID order. " +
          fmt(s.discontinuities) +
          " discontinuities at unambiguous boundaries.",
      ),
    };
  };
  function mark(row, dup, breaks) {
    const flags = [];
    if (dup.has(row.id)) flags.push(t("重复编号", "Repeated ID"));
    if (row.id >= result.s.declaredEpisodes) flags.push(t("编号越界", "Outside ID range"));
    if (row.to > result.s.declaredFrames) flags.push(t("位置越界", "Outside frame range"));
    if (row.mismatch) flags.push(t("长度不同", "Length mismatch"));
    if (row.pointer === false) flags.push(t("分片指向", "Part pointer"));
    if (breaks.has(row.pos)) flags.push(t("顺序或衔接", "Order or boundary"));
    return flags;
  }
  function prepareRows() {
    const dup = new Set(result.repeated.map((x) => x.id));
    const breaks = new Set(),
      single = new Map();
    for (const r of result.rows) {
      if (!dup.has(r.id)) single.set(r.id, r);
      if (r.pos && r.id < result.rows[r.pos - 1].id) {
        breaks.add(r.pos);
        breaks.add(r.pos - 1);
      }
    }
    for (const r of single.values()) {
      const prev = single.get(r.id - 1);
      if (r.id === 0 && r.from !== 0) breaks.add(r.pos);
      if (prev && r.from !== prev.to) {
        breaks.add(prev.pos);
        breaks.add(r.pos);
      }
    }
    const records = result.rows.map((v) => ({ v, flags: mark(v, dup, breaks) }));
    const flagged = records.filter((v) => v.flags.length);
    $("backRows").hidden = !edgeMode;
    $("showAll").hidden = edgeMode || !flagged.length || flagged.length === records.length;
    $("showAll").textContent = all
      ? t("只看线索", "Show flagged rows")
      : t("查看全部行", "Show all rows");
    shown =
      all || !flagged.length ? records : flagged.sort((a, b) => a.v.id - b.v.id || a.v.pos - b.v.pos);
    $("guide").textContent = t(
      "共显示 " + fmt(shown.length) + " 行。终点不计入。标记仅供查找原文件，未逐行验证实际数据。",
      fmt(shown.length) +
        " rows shown. End positions are excluded. Flags help locate source rows. The underlying data has not been checked.",
    );
    if (edgeMode && result.boundary) {
      const last = result.s.declaredEpisodes;
      shown = records.slice(last - 1, last + 1);
      $("guide").textContent = t(
        "上行为达到声明总数时的最后一行，下行为下一份索引的第一行。请核对两份文件是否应同时存在。",
        "Last row at the declared total, then the first row of the next part. Confirm whether these parts belong together.",
      );
    }
    page();
  }
  function page() {
    const max = Math.ceil(shown.length / 8);
    current = Math.min(Math.max(0, current), max - 1);
    const pageRows = shown.slice(8 * current, 8 * (current + 1));
    $("rows").replaceChildren(
      ...pageRows.map(({ v, flags }) => {
        const tr = el("tr");
        tr.setAttribute("role", "row");
        const labels = document.querySelectorAll("#tablewrap th");
        for (const [i, z] of [
          "P" + (v.source + 1) + " · " + fmt(v.line + 1),
          fmt(v.id),
          fmt(v.n),
          fmt(v.from) + " → " + fmt(v.to),
          flags.join(" · ") || "—",
        ].entries()) {
          const cell = el("td");
          cell.setAttribute("role", "cell");
          const title = el("span", labels[i].textContent, "mobileLabel");
          title.setAttribute("aria-hidden", "true");
          cell.append(title, el("span", z));
          tr.append(cell);
        }
        if (flags.length) tr.className = "flagged";
        return tr;
      }),
    );
    $("prev").disabled = current === 0;
    $("next").disabled = current + 1 >= max;
    $("page").textContent = current + 1 + " / " + max;
    $("page").parentElement.hidden = max === 1;
    const visible = [...new Set(pageRows.map(({ v }) => v.source))];
    $("paths").replaceChildren(
      ...visible.map((i) => {
        const [c, f] = groups[i];
        return el(
          "code",
          "P" + (i + 1) + " · episodes/chunk-" + pad(c) + "/file-" + pad(f) + ".parquet",
        );
      }),
    );
  }
  function view() {
    const s = result.s,
      amounts = number(s),
      value = amounts[rule];
    $("metrics")
      .querySelectorAll("button")
      .forEach((n, i) => n.setAttribute("aria-pressed", String(i === rule)));
    $("viewTitle").textContent = names()[rule];
    $("value").textContent = fmt(value) + t(" 帧", " frames");
    const explain = t(
      [
        "每行长度都计入，包括重复编号。两行覆盖同一位置时也会重复加。",
        "按分片与行号顺序，每个编号只取第一行。这可能丢掉另一条不同的轨迹。",
        "按分片与行号顺序，每个编号只取最后一行。最后出现不保证是正确版本。",
        "计算所有起止区间的并集。同一个位置只算一次，不能由此断定内容相同。",
      ],
      [
        "Sum each length, including repeated IDs. Two rows can claim the same position.",
        "Keep the first row per ID in part and row order. This could hide another recording.",
        "Keep the last row per ID in part and row order. The last occurrence may be stale.",
        "Count each frame position once across all spans. Shared positions can contain different values.",
      ],
    )[rule];
    const cmp = value - s.declaredFrames;
    $("meaning").replaceChildren(
      el(
        "strong",
        cmp === 0
          ? t("刚好等于声明值。", "Equals the declared total.")
          : t(
              "比表头" + (cmp > 0 ? "多 " : "少 ") + fmt(Math.abs(cmp)) + " 帧。",
              fmt(Math.abs(cmp)) + (cmp > 0 ? " above" : " below") + " the declared total.",
            ),
      ),
      document.createTextNode(" " + explain),
    );
    const tracks = $("tracks");
    tracks.replaceChildren();
    const extent = Math.max(s.declaredFrames, result.spans.at(-1).to);
    const line = el("div", undefined, "axis");
    line.append(
      el("span", "0"),
      el("span", t("全局帧位置", "Frame positions")),
      el("span", fmt(extent)),
    );
    tracks.append(line);
    // The same physical positions stay on both tracks, regardless of the count rule.
    const simple = result.rows.length <= 18 && groups.length <= 5;
    function track(label, pieces) {
      const outer = el("div", undefined, "range");
      outer.append(el("div", label, "rangeTitle"));
      const band = el("div", undefined, "ribbon");
      for (const piece of pieces) {
        const node = el("div", undefined, piece.style);
        node.style.left = (piece.from / extent) * 100 + "%";
        node.style.width = ((piece.to - piece.from) / extent) * 100 + "%";
        if (piece.text) node.textContent = piece.text;
        node.title = piece.name;
        band.append(node);
      }
      outer.append(band);
      tracks.append(outer);
    }
    if (simple) {
      const keep = new Set();
      if (rule === 1 || rule === 2) {
        const map = new Map();
        for (const r of result.rows) if (rule === 2 || !map.has(r.id)) map.set(r.id, r.pos);
        for (const p of map.values()) keep.add(p);
      }
      for (let i = 0; i < groups.length; i++) {
        const parts = result.rows.filter((r) => r.source === i);
        const lanes = [];
        for (const r of parts) {
          const lane = lanes.find((x) => x.at(-1).to <= r.from);
          if (lane) lane.push(r);
          else lanes.push([r]);
        }
        for (const lane of lanes)
          track(
            "P" + (i + 1),
            lane.map((r) => ({
              from: r.from,
              to: r.to,
              style: keep.size && !keep.has(r.pos) ? "mutedPart" : "unit",
              text: (r.to - r.from) / extent >= 0.13 && String(r.id).length < 4 ? "#" + r.id : "",
              name: "#" + r.id + " · " + fmt(r.from) + " → " + fmt(r.to),
            })),
          );
      }
    }

    const bands = result.spans.filter((v) => v.inside || v.depth);
    if (bands.length <= 240) {
      track(
        t("占用", "All"),
        bands.map((v) => ({
          from: v.from,
          to: v.to,
          style: (!v.depth ? "hole" : v.depth > 1 ? "shared" : "held") + (v.inside ? "" : " beyond"),
          name: fmt(v.from) + " → " + fmt(v.to) + " · ×" + v.depth,
        })),
      );
    } else {
      line.remove();
      tracks.append(
        el(
          "p",
          t("区间较多，仅列出完整计数。", "Many intervals. Full counts shown without the diagram."),
          "condensed",
        ),
      );
    }
    const key = el("div", undefined, "key");
    const addKey = (label, style) => {
      const cell = el("span", label);
      cell.prepend(el("i", undefined, style));
      key.append(cell);
    };
    addKey(t("重叠 ", "Shared ") + fmt(s.reusedPositions), "shared");
    addKey(t("缺口 ", "Missing ") + fmt(s.missingPositions), "hole");
    if (s.outsidePositions) addKey(t("越界 ", "Outside ") + fmt(s.outsidePositions), "held beyond");
    tracks.append(key);
    const how = el(
      "p",
      t(
        "底行始终按所有区间算，极短区间可能不可见。",
        "Bottom band uses all spans. Very short ones may be invisible.",
      ),
      "bandnote",
    );
    if (bands.length <= 240) tracks.append(how);
  }
  let extra = null,
    extraError = "",
    extraPage = 0;
  function clearExtra() {
    extra = null;
    extraError = "";
    extraPage = 0;
    $("dataFolder").value = "";
    $("cross").hidden = $("crossWait").hidden = $("crossResult").hidden = $("crossError").hidden = true;
    $("preview").disabled = false;
    for (const n of [
      "crossProgress",
      "crossRows",
      "crossDetail",
      "crossStats",
      "crossError",
      "crossRange",
    ])
      $(n).replaceChildren();
  }
  function rowNames() {
    return {
      missingParts: t("未选到文件", "File missing"),
      unreferencedParts: t("索引未引用", "Unreferenced"),
      differentCounts: t("行数不同", "Different counts"),
    };
  }
  function partNotes() {
    const s = extra.counts;
    const difference = s.reportedSurplusRows + s.reportedShortfallRows;
    return [
      t(
        "索引引用 " +
          fmt(s.referencedParts) +
          " 份帧文件。所选 " +
          fmt(s.suppliedParts) +
          " 份帧文件共报告 " +
          fmt(s.frameTableRows) +
          " 行。",
        "The index references " +
          fmt(s.referencedParts) +
          " files. The " +
          fmt(s.suppliedParts) +
          " supplied files report " +
          fmt(s.frameTableRows) +
          " rows.",
      ),
      t(
        "找不到 " +
          fmt(s.missingParts) +
          " 份，未引用 " +
          fmt(s.unreferencedParts) +
          " 份，行数不同 " +
          fmt(s.differentCounts) +
          " 份。",
        fmt(s.missingParts) +
          " missing, " +
          fmt(s.unreferencedParts) +
          " unreferenced, " +
          fmt(s.differentCounts) +
          " with different counts.",
      ),
      difference
        ? t(
            "逐份对照索引，多报 " +
              fmt(s.reportedSurplusRows) +
              " 行，少报 " +
              fmt(s.reportedShortfallRows) +
              " 行。",
            "Relative to the index, parts report " +
              fmt(s.reportedSurplusRows) +
              " surplus and " +
              fmt(s.reportedShortfallRows) +
              " missing rows in total.",
          )
        : "",
    ]
      .filter(Boolean)
      .join(t("", " "));
  }
  function crossPage() {
    const list = extra.review,
      max = Math.ceil(list.length / 5);
    extraPage = Math.max(0, Math.min(max - 1, extraPage));
    const format = (n) => (n === null ? "—" : fmt(n));
    $("crossRows").replaceChildren(
      ...list.slice(extraPage * 5, (extraPage + 1) * 5).map((r) => {
        const row = el("div");
        row.className = "fileLine";
        row.append(
          el("code", "chunk-" + pad(r.c) + "/file-" + pad(r.f) + ".parquet"),
          el("b", rowNames()[r.reason]),
          el(
            "span",
            t("索引 ", "Index ") + format(r.need) + " → " + t("文件 ", "File ") + format(r.have),
          ),
        );
        return row;
      }),
    );
    $("crossPages").hidden = max <= 1;
    $("crossPrev").disabled = extraPage === 0;
    $("crossNext").disabled = extraPage + 1 >= max;
    $("crossRange").textContent = extraPage + 1 + " / " + max;
  }
  function crossUI() {
    $("cross").hidden = !(mode === "input" || mode === "files");
    $("attach").hidden = mode !== "input" || Boolean(worker) || Boolean(extra);
    $("crossHint").hidden = mode !== "input" || Boolean(extra);
    $("remove").hidden = !extra || mode !== "input";
    $("preview").disabled = Boolean(worker);
    $("crossError").hidden = !extraError;
    if (extraError)
      $("crossError").textContent = t(
        "未完成帧文件检查。请选完整的 data 目录，检查文件格式与读取上限。现在只显示索引结果。",
        "File check unavailable. Select a complete data folder and check the format and limits. Showing the index only.",
      );
    $("crossResult").hidden = !extra;
    $("cross").classList.toggle("mismatch", Boolean(extra?.review.length));
    if (!extra) return;
    const s = extra.counts;
    $("crossStats").replaceChildren(
      ...[
        [t("表头帧数", "Header frames"), s.declaredFrames],
        [t("索引逐行相加", "Sum of lengths"), s.indexLengthSum],
        [t("帧文件报告行数", "Footer rows"), s.frameTableRows],
        [t("待查帧文件", "File discrepancies"), extra.review.length],
      ].map(([k, n]) => {
        const box = el("div");
        box.append(el("span", k), el("strong", fmt(n)));
        return box;
      }),
    );
    $("crossDetail").textContent =
      partNotes() +
      (mode === "input"
        ? t(
            " 从帧文件请求 " + fmt(extra.bytes) + " 字节。",
            " Requested " + fmt(extra.bytes) + " bytes from frame files.",
          )
        : "");
    crossPage();
  }
  function checkFolders(files) {
    if (mode !== "input" || !result || worker || extra) return;
    clearExtra();
    const items = [];
    let url;
    try {
      for (const file of files) {
        const name = file.webkitRelativePath;
        if (name.split("/").some((s) => s.startsWith(".")) && !name.toLowerCase().endsWith(".parquet"))
          continue;
        if (!/^data\/chunk-[0-9]{3,6}\/file-[0-9]{3,6}\.parquet$/.test(name) || items.length >= 8192)
          throw Error();
        items.push({ name, size: file.size, file });
      }
      if (!items.length) throw Error();
      url = URL.createObjectURL(new Blob([READER], { type: "text/javascript" }));
      const w = new Worker(url);
      worker = { w, url };
      const fail = () => {
        if (worker?.w === w) {
          stop();
          clearExtra();
          extraError = "read";
          draw();
        }
      };
      w.onerror = (e) => {
        e.preventDefault();
        fail();
      };
      w.onmessageerror = fail;
      w.onmessage = async ({ data: d }) => {
        if (worker?.w !== w) return;
        if (d.type === "buffer") {
          const { slot, start, length } = d;
          const f = Number.isSafeInteger(slot) && items[slot]?.file;
          if (
            !f ||
            !Number.isSafeInteger(start) ||
            !Number.isSafeInteger(length) ||
            start < 0 ||
            length <= 0 ||
            length > 8388608 ||
            start + length > f.size
          )
            return fail();
          try {
            const bytes = await f.slice(start, start + length).arrayBuffer();
            if (worker?.w !== w) return;
            if (bytes.byteLength !== length) return fail();
            w.postMessage({ slot, bytes }, [bytes]);
          } catch {
            fail();
          }
        } else if (d.type === "progress") {
          $("crossProgress").textContent = fmt(d.done) + " / " + fmt(d.total);
        } else if (d.type === "files") {
          try {
            extra = FrameFooters.compare(result, d.counts);
          } catch {
            fail();
            return;
          }
          stop();
          $("crossWait").hidden = true;
          draw();
          $("crossTitle").focus();
        } else fail();
      };
      timer = setTimeout(fail, 180000);
      $("crossProgress").textContent = "0 / " + fmt(items.length);
      $("crossWait").hidden = false;
      crossUI();
      w.postMessage({
        type: "footers",
        parts: items.map(({ name, size }, slot) => ({ name, size, slot })),
      });
    } catch {
      stop();
      if (url) URL.revokeObjectURL(url);
      clearExtra();
      extraError = "read";
      draw();
    }
  }
  $("crossPrev").onclick = () => {
    if (extra) {
      extraPage--;
      crossPage();
    }
  };
  $("crossNext").onclick = () => {
    if (extra) {
      extraPage++;
      crossPage();
    }
  };
  $("crossStop").onclick = $("remove").onclick = () => {
    stop();
    clearExtra();
    if (result) draw();
  };
  $("attach").onclick = () => $("dataFolder").click();
  $("dataFolder").onchange = () => checkFolders(Array.from($("dataFolder").files));

  function draw() {
    const { s, status, reasons } = result;
    const flagged = status === "review",
      invented = mode !== "input";
    $("board").hidden = $("details").hidden = false;
    $("origin").textContent =
      (invented ? t("虚构示例", "Invented example") : t("本机索引", "Local index")) +
      "　/　" +
      fmt(s.parts) +
      t(" 份索引", s.parts === 1 ? " part" : " parts");
    $("board").classList.toggle("clean", !flagged);
    let headline, explanation;
    if (!flagged) {
      headline = t("索引计数相符", "Index counts agree");
      explanation = t(
        "编号、长度与区间在已检查的范围内对得上。仍需另查实际文件。",
        "IDs, lengths and positions agree within these checks. Inspect the underlying files separately.",
      );
    } else if (s.repeatedIDs) {
      headline = t(
        fmt(s.rows) + " 行索引，只有 " + fmt(s.distinct) + " 个不同编号",
        fmt(s.rows) + " rows, " + fmt(s.distinct) + " distinct IDs",
      );
      explanation = t(
        "有 " + fmt(s.repeatedIDs) + " 个编号重复。请先确认要交付哪个版本，再决定怎么计算。",
        fmt(s.repeatedIDs) + " repeated IDs. Confirm the intended version before counting.",
      );
    } else if (s.reusedPositions || s.missingPositions || s.outsidePositions) {
      headline =
        s.lengthSum === s.declaredFrames
          ? t("总数相同，位置却没对上", "Matching totals, mismatched positions")
          : t("帧位置需要复核", "Check the frame positions");
      explanation = t(
        "声明范围内缺 " +
          fmt(s.missingPositions) +
          " 个位置，共有 " +
          fmt(s.reusedPositions) +
          " 个位置重叠，" +
          fmt(s.outsidePositions) +
          " 个越界。",
        fmt(s.missingPositions) +
          " missing positions in the declared range, " +
          fmt(s.reusedPositions) +
          " shared and " +
          fmt(s.outsidePositions) +
          " outside.",
      );
    } else if (s.wrongPartPointers && reasons.length === 1) {
      headline = t("帧数对上了，分片指向需确认", "Counts agree. Check part references.");
      explanation = t(
        fmt(s.wrongPartPointers) + " 行的分片编号与所在文件不一致。请核对是否变更过存放位置。",
        fmt(s.wrongPartPointers) +
          " rows name a different metadata part. Check whether files were moved.",
      );
    } else {
      headline = t("索引需要复核", "Check the index");
      explanation = descriptions()[reasons[0]];
    }
    if (extra) {
      const s2 = extra.counts;
      $("board").classList.toggle("clean", extra.status === "aligned");
      if (extra.review.length && !flagged) {
        headline =
          s2.frameTableRows === s.declaredFrames
            ? t("总数相同，逐份对不上", "Same total, different file counts")
            : t("索引对得上，帧文件对不上", "The index agrees. The files differ.");
        explanation = t(
          "请核对下面列出的 " + fmt(extra.review.length) + " 份帧文件。相同位置可能包含不同内容。",
          "Review the " +
            fmt(extra.review.length) +
            " file discrepancies below. Identical positions can contain different data.",
        );
      } else if (extra.review.length)
        explanation += t(" 帧文件也有差异。", " The frame files also differ.");
      else if (!flagged) {
        headline = t("逐份行数相符", "File counts agree");
        explanation = t(
          "表头、索引和各帧文件的行数声明相符。仍需另查具体帧和视频。",
          "Header, index and per-file footer counts agree. Check frame contents and videos separately.",
        );
      }
    }
    crossUI();
    $("verdict").textContent = headline;
    $("short").textContent = explanation;
    $("live").textContent = headline + " " + explanation;
    $("totalLine").replaceChildren(
      ...[
        [t("表头声明", "Declared"), fmt(s.declaredFrames) + t(" 帧", " frames")],
        [t("声明轨迹", "Expected IDs"), fmt(s.declaredEpisodes)],
        [t("索引行", "Rows"), fmt(s.rows)],
        [t("不同编号", "Distinct IDs"), fmt(s.distinct)],
      ].map(([label, v]) => {
        const x = el("div");
        x.append(el("span", label), el("strong", v));
        return x;
      }),
    );
    const b = result.boundary;
    $("edge").hidden = !b;
    if (b) {
      $("edgeTitle").textContent = t(
        "到 P" + b.partsBefore + " 末尾，编号和位置已与声明完全相符。",
        "IDs and positions already match the header at the end of P" + b.partsBefore + ".",
      );
      $("edgeDetail").textContent = t(
        "从 P" +
          (b.partsBefore + 1) +
          " 起还有 " +
          fmt(b.rowsAfter) +
          " 行，长度合计 " +
          fmt(b.lengthAfter) +
          " 帧。请核对版本，保留所有原件。",
        "Starting at P" +
          (b.partsBefore + 1) +
          ", another " +
          fmt(b.rowsAfter) +
          " rows add " +
          fmt(b.lengthAfter) +
          " frames. Check versions and keep all originals.",
      );
    }
    $("context").textContent = flagged
      ? t("点击查看每种数法会丢掉什么。", "Select a rule to see what it could miss.")
      : t("四种数法都只用了索引。", "All four rules use only the index.");
    $("metrics").replaceChildren(
      ...number(s).map((v, i) => {
        const b = el("button");
        b.type = "button";
        b.append(el("span", names()[i]), el("strong", fmt(v)));
        b.onclick = () => {
          rule = i;
          view();
          $("live").textContent = $("viewTitle").textContent + " " + $("meaning").textContent;
        };
        return b;
      }),
    );
    $("warning").replaceChildren();
    const notes = descriptions(),
      ul = el("ul");
    for (const key of reasons) ul.append(el("li", notes[key]));
    if (s.absentPartPointers)
      ul.append(
        el(
          "li",
          t(
            fmt(s.absentPartPointers) + " 行没有可选分片指向，未查此项。",
            fmt(s.absentPartPointers) +
              " rows lack optional part references. Skipped this check on them.",
          ),
        ),
      );
    if (ul.childElementCount) {
      const d = el("details");
      d.append(
        el("summary", t("查看全部复核说明", "See all review notes") + " (" + ul.childElementCount + ")"),
        ul,
      );
      $("warning").append(d);
    }
    view();
    prepareRows();
  }
  function stop() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (worker) {
      const { w, url } = worker;
      worker = null;
      w.terminate();
      URL.revokeObjectURL(url);
    }
    $("reading").hidden = true;
    $("progress").textContent = "";
  }
  function wipe() {
    stop();
    clearExtra();
    result = null;
    groups = [];
    shown = [];
    rule = 0;
    all = false;
    current = 0;
    lastError = null;
    mode = "empty";
    $("directory").value = "";
    $("board").hidden =
      $("details").hidden =
      $("error").hidden =
      $("clear").hidden =
      $("empty").hidden =
        true;
    if ($("dialog").open) $("dialog").close();
    edgeMode = false;
    plain = true;
    $("edge").hidden = true;
    $("partList").open = false;
    $("edgeTitle").textContent = $("edgeDetail").textContent = "";
    for (const id of [
      "live",
      "origin",
      "verdict",
      "short",
      "totalLine",
      "metrics",
      "context",
      "viewTitle",
      "value",
      "tracks",
      "meaning",
      "warning",
      "rows",
      "paths",
      "page",
      "guide",
      "json",
      "error",
    ])
      $(id).replaceChildren();
    for (const a of cases) a.setAttribute("aria-pressed", "false");
    for (const url of downloads) URL.revokeObjectURL(url);
    downloads.clear();
  }
  function problem(reason, part = 0) {
    lastError = [reason, part];
    const errors = {
      folder: t(
        "请只选名为 meta 的目录，含 info.json 和 episodes 内的索引。",
        "Select the folder named meta with info.json and the index files under episodes.",
      ),
      header: t(
        "请核对 info.json。需完整、有效且不超过 256 KiB。",
        "Check info.json. It must be complete, valid and at most 256 KiB.",
      ),
      columns: t(
        "所需索引列缺失。请核对格式和版本。",
        "Some index columns are missing. Check the format and version.",
      ),
      version: t(
        "目前仅支持部分 LeRobot v3.0 表头。",
        "Only a subset of LeRobot v3.0 headers is supported.",
      ),
      path: t(
        "分片路径不规范或编号重复，请查看目录示例。",
        "Unexpected part path or repeated part number. See the folder example.",
      ),
      size: t(
        "文件数量、体积或解压后大小超出支持范围。",
        "File count, file size or decoded size is outside supported limits.",
      ),
      totals: t("表头需包含正数轨迹和帧数。", "The header must give positive episode and frame totals."),
      format: t(
        "索引不是支持的 Parquet 文件，确认是否下载了完整文件。",
        "Unsupported Parquet file. Check that it was downloaded in full.",
      ),
      layout: t("暂不支持该列类型或文件布局。", "Unsupported column type or layout."),
      value: t(
        "检查整数列、空值、区间范围和行数上限。",
        "Check integer columns, nulls, range boundaries and row limits.",
      ),
      codec: t("暂不支持这种压缩方式或压缩块。", "Unsupported compression format or block."),
      external: t("不支持指向外部文件的列。", "External column files are unsupported."),
      limits: t("超出读取上限，请查看支持范围。", "Read limit reached. See supported sizes above."),
      timeout: t(
        "检查超过两分钟。可改用命令行分批复核不同目录。",
        "Check exceeded two minutes. Try the CLI on one separate directory at a time.",
      ),
      worker: t(
        "浏览器无法启动本机计算。可换用近期桌面浏览器或命令行。",
        "Local worker unavailable. Try a recent desktop browser or the CLI.",
      ),
      read: t(
        "没能读完所有文件。检查版本、访问权限和完整性。",
        "Could not read every required file. Check the version, access and file integrity.",
      ),
    };
    $("error").textContent =
      t("检查未完成", "Check incomplete") +
      (part ? " · P" + part : "") +
      "　" +
      (errors[reason] || errors.read);
    $("error").hidden = $("clear").hidden = false;
  }
  function cancel() {
    wipe();
    $("empty").hidden = false;
    $("live").textContent = $("empty").textContent;
  }
  function loadExample(kind) {
    wipe();
    mode = kind;
    const data = Receipt.example(kind);
    groups = data.groups.map((g) => g.part);
    result = Receipt.audit(data);
    if (kind === "files")
      extra = FrameFooters.compare(result, {
        files: [
          [0, 0, 160],
          [0, 1, 240],
        ],
      });
    for (const el of cases) el.setAttribute("aria-pressed", String(el.dataset.case === mode));
    draw();
  }
  function select(files) {
    wipe();
    const items = [];
    for (const file of files) {
      const path = file.webkitRelativePath?.split("/");
      if (!path || path.shift() !== "meta" || path.some((k) => !k || k === ".." || k === "."))
        return problem("folder");
      const name = path.join("/");
      if (
        name === "info.json" ||
        (name.startsWith("episodes/") && name.toLowerCase().endsWith(".parquet"))
      ) {
        if (items.length >= 2049) return problem("limits");
        items.push({ name, size: file.size, file });
      }
    }
    if (!items.length) return problem("folder");
    let url;
    try {
      url = URL.createObjectURL(new Blob([READER], { type: "text/javascript" }));
      const w = new Worker(url);
      worker = { w, url };
      const fail = (k, p) => {
        if (worker?.w === w) {
          stop();
          problem(k, p);
        }
      };
      w.onerror = (e) => {
        e.preventDefault();
        fail("worker");
      };
      w.onmessageerror = () => fail("read");
      w.onmessage = async ({ data: d }) => {
        if (worker?.w !== w) return;
        if (d.type === "buffer") {
          const item = Number.isInteger(d.slot) && items[d.slot];
          if (!item?.file) {
            fail("read");
            return;
          }
          try {
            const bytes = await item.file.arrayBuffer();
            item.file = null;
            if (worker?.w !== w) return;
            if (bytes.byteLength !== item.size) {
              fail("read");
              return;
            }
            w.postMessage({ slot: d.slot, bytes }, [bytes]);
          } catch {
            fail("read");
          }
        } else if (d.type === "progress") {
          $("progress").textContent =
            t("正在本机读取", "Reading locally") + "　" + d.done + " / " + d.total;
        } else if (d.type === "result") {
          stop();
          mode = "input";
          result = d.result;
          groups = d.groups;
          $("clear").hidden = false;
          draw();
        } else fail(d.reason, d.part);
      };
      timer = setTimeout(() => fail("timeout"), 120000);
      $("progress").textContent = t("正在检查目录…", "Checking the folder…");
      $("reading").hidden = false;
      w.postMessage(items.map(({ name, size }, slot) => ({ name, size, slot })));
    } catch {
      stop();
      if (url) URL.revokeObjectURL(url);
      problem("worker");
    }
  }
  for (const e of cases) e.onclick = () => loadExample(e.dataset.case);
  $("locale").onclick = () => {
    zh = !zh;
    lang();
  };
  $("pick").onclick = () => {
    if (!("webkitdirectory" in $("directory"))) {
      wipe();
      return problem("worker");
    }
    $("directory").click();
  };
  $("directory").onchange = () => select(Array.from($("directory").files));
  $("cancel").onclick = $("clear").onclick = cancel;
  $("jump").onclick = () => {
    if (!result?.boundary) return;
    edgeMode = true;
    current = 0;
    prepareRows();
    $("partList").open = true;
    $("reviewTitle").focus({ preventScroll: true });
    $("details").scrollIntoView({ block: "start" });
  };
  $("backRows").onclick = () => {
    edgeMode = false;
    current = 0;
    prepareRows();
    $("reviewTitle").focus();
  };
  $("showAll").onclick = () => {
    all = !all;
    current = 0;
    prepareRows();
  };
  $("prev").onclick = () => {
    current--;
    page();
  };
  $("next").onclick = () => {
    current++;
    page();
  };
  function note() {
    const { s, reasons, boundary: b } = result;
    const review = Boolean(reasons.length);
    const out = [
      "LeRobot v3.0 · " +
        (extra
          ? t("索引与帧文件复核", "Index and frame file review")
          : t("轨迹索引复核", "Episode index review")),
      mode !== "input"
        ? t("虚构练习，请勿当作交付凭证。", "Invented example for practice.")
        : extra
          ? t(
              "只核对表头、索引和帧文件尾部元数据。",
              "Based on the selected header, index and frame table footers only.",
            )
          : t("仅按所选目录的表头和索引计算。", "Based only on the supplied header and index."),
      "",
      t(
        "表头声明 " + fmt(s.declaredEpisodes) + " 条轨迹，" + fmt(s.declaredFrames) + " 帧。",
        "Declared totals are " +
          fmt(s.declaredEpisodes) +
          " episodes and " +
          fmt(s.declaredFrames) +
          " frames.",
      ),
      t(
        "读取 " +
          fmt(s.parts) +
          " 份索引，共 " +
          fmt(s.rows) +
          " 行，" +
          fmt(s.distinct) +
          " 个不同编号。",
        fmt(s.parts) +
          " index parts, " +
          fmt(s.rows) +
          " rows and " +
          fmt(s.distinct) +
          " distinct IDs.",
      ),
      "",
      t("四种计数（帧）", "Four counts in frames"),
      ...number(s).map((z, i) => names()[i] + "    " + fmt(z)),
      t(
        "首末顺序按数字分区、文件号和文件内行号确定。按位置去重只计算区间并集，不能判断内容是否重复。",
        "First and last follow numeric chunk, file and stored row order. Distinct positions count a range union and cannot identify duplicated content.",
      ),
      "",
      t("复核结论", "Review"),
      ...(review
        ? reasons.map((key) => descriptions()[key])
        : [t("已检查的索引计数相符。", "The index counts agree within these checks.")]),
    ];
    if (s.absentPartPointers)
      out.push(
        t(
          fmt(s.absentPartPointers) + " 行没有可选的分片指向，未检查该项。",
          fmt(s.absentPartPointers) +
            " rows lack optional part references. Skipped this check on those rows.",
        ),
      );
    if (b)
      out.push(
        t(
          "按上述顺序读完前 " +
            fmt(b.partsBefore) +
            " 份完整索引后，编号和位置已与声明相符。其余 " +
            fmt(b.partsAfter) +
            " 份还有 " +
            fmt(b.rowsAfter) +
            " 行，长度合计 " +
            fmt(b.lengthAfter) +
            " 帧。",
          "The first " +
            fmt(b.partsBefore) +
            " complete part(s) already match the declared IDs and positions. The remaining " +
            fmt(b.partsAfter) +
            " part(s) contain " +
            fmt(b.rowsAfter) +
            " more rows totaling " +
            fmt(b.lengthAfter) +
            " frames.",
        ),
      );
    if (extra)
      out.push("", t("帧文件核对", "Frame file counts"), partNotes(), $("crossLimits").textContent);
    out.push("", t("待确认", "Question"));
    if (extra?.review.length)
      out.push(
        t(
          "请确认这些帧文件和索引属于同一个版本，并核对每份文件应有的行数。请保留原件。",
          "Do all the selected parts and indexes belong to one revision? Confirm expected row counts by file. Preserve all originals.",
        ),
      );
    else if (b)
      out.push(
        t(
          "请确认本次交付的版本和完整文件清单。达到声明总数后出现的索引与前面的索引，是否应同时保留在这个版本中？请先保留原件。",
          "Please confirm the intended revision and complete file list. Should the parts after the declared total coexist with the earlier ones in this revision? Please preserve the originals.",
        ),
      );
    else if (s.wrongPartPointers && reasons.length === 1)
      out.push(
        t(
          "请确认文件位置是否有过变动，并核对分片编号。",
          "Were files moved? Please check that part references still point to the intended locations.",
        ),
      );
    else if (review)
      out.push(
        t(
          "请确认版本、文件清单和计数规则，解释以上差异后再复核一份副本。",
          "Which revision, file list and counting rule apply? Please reconcile the differences before checking a copy.",
        ),
      );
    else
      out.push(
        t(
          "能否再按同一版本核对实际帧和视频文件？",
          "Can the frame data and videos be checked at the same revision?",
        ),
      );
    out.push(
      "",
      t(
        "只检查元数据，不证明内容、录像、可训练性、权利或结算金额。",
        "Metadata only. No verification of content, video, training suitability, rights or payment.",
      ),
    );
    return out.join("\n");
  }
  function format(useText) {
    if (!result) return;
    plain = useText;
    $("asNote").setAttribute("aria-pressed", String(plain));
    $("asData").setAttribute("aria-pressed", String(!plain));
    $("json").textContent = plain
      ? note()
      : JSON.stringify(FrameFooters.summary(Receipt.summary(result, mode !== "input"), extra), null, 2);
    $("json").scrollTop = 0;
  }
  $("asNote").onclick = () => format(true);
  $("asData").onclick = () => format(false);

  $("preview").onclick = () => {
    if (!result) return;
    format(true);
    $("dialog").showModal();
  };
  $("save").onclick = () => {
    if (!result || !$("dialog").open) return;
    const url = URL.createObjectURL(
      new Blob([$("json").textContent + "\n"], {
        type: plain ? "text/plain;charset=utf-8" : "application/json",
      }),
    );
    downloads.add(url);
    const a = el("a");
    a.href = url;
    a.download =
      (mode === "input" ? "" : "example-") +
      (extra ? "delivery-counts." : "index-counts.") +
      (plain ? "txt" : "json");
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      downloads.delete(url);
    }, 12000);
  };
  $("close").onclick = () => $("dialog").close();
  $("dialog").onclose = () => {
    if (!$("dialog").open) $("json").textContent = "";
  };
  function start() {
    const code = location.hash.slice(1);
    if (code === "own") {
      cancel();
      $("empty").hidden = true;
      $("pick").focus({ preventScroll: true });
    } else loadExample(["balanced", "clean", "files"].includes(code) ? code : "mixed");
  }
  window.addEventListener("pagehide", wipe);
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) start();
  });
  window.addEventListener("hashchange", start);
  lang();
  start();
})();
