// SPDX-License-Identifier: Apache-2.0
"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const zh = document.documentElement.lang.startsWith("zh");
  const t = (cn, en) => (zh ? cn : en);
  const pageTop = [$("headline").textContent, $("deck").textContent];
  let step = 0,
    selected = new Set(),
    done = false;
  function make(tag, cls, value) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (value !== undefined) node.textContent = value;
    return node;
  }
  function append(to, tag, cls, value) {
    const node = make(tag, cls, value);
    to.append(node);
    return node;
  }
  function line(to, a, b) {
    const row = append(to, "div", "between line");
    append(row, "b", null, a);
    append(row, "span", null, b);
    return row;
  }
  function segment(to, id, len, style) {
    const cell = append(to, "div", "seg " + style);
    cell.style.gridColumn = "span " + len;
    append(cell, "strong", null, "#" + id);
    append(cell, "small", null, t(len + " 行", len + " rows"));
  }
  function diagram(to, pieces) {
    const strip = append(to, "div", "strip");
    for (const [id, len, style] of pieces) segment(strip, id, len, style);
  }
  function confirmed(to, id, hidden) {
    const cells = append(to, "div", "cells");
    for (const x of id)
      append(cells, "span", !hidden && (x === 1 || x === 2) ? "hot" : "", hidden ? "?" : x);
    if (hidden) cells.classList.add("covered");
  }
  function exercise(stage) {
    const target = $("board");
    const single = stage === 2;
    const unknown = stage === 0;
    line(
      target,
      t("样本 A", "Sample A"),
      single ? t("只收到一份", "One file in hand") : t("4 条轨迹　16 行", "4 episodes　16 rows"),
    );
    const grid = append(target, "div", "grid2");
    const p0 = append(grid, "section", "file");
    const p1 = append(grid, "section", "file");
    [p0, p1].forEach((panel, i) => {
      append(panel, "h3", null, "file-00" + i);
      append(panel, "div", "stamp", t("索引分配", "Index assigns"));
      diagram(
        panel,
        i
          ? [
              [1, 3, "bright"],
              [3, 5, "dim"],
            ]
          : [
              [0, 5, "dim"],
              [2, 3, "bright"],
            ],
      );
      append(
        panel,
        "div",
        "stamp",
        single && i ? t("实际编号未知", "No local rows") : t("实际 8 行", "Eight actual rows"),
      );
      if (single && i) append(panel, "div", "absent", t("还没收到", "Not received"));
      else confirmed(panel, i ? [2, 2, 2, 3, 3, 3, 3, 3] : [0, 0, 0, 0, 0, 1, 1, 1], unknown);
    });
    append(
      target,
      "p",
      "legend",
      unknown
        ? t(
            "# 表示轨迹编号。每个问号代表一帧，尚未读取它的编号。",
            "# marks an episode ID. Each ? is one frame whose ID you have yet to read.",
          )
        : single
          ? t("只依据这次收到的文件作答。", "Base your answer on this delivery alone.")
          : t(
              "下排每格是一行的实际轨迹编号，从左到右为第 0 至 7 行。",
              "Bottom cells show actual IDs, one for each row from 0 to 7.",
            ),
    );
  }
  function example() {
    const board = $("board");
    line(board, "HuggingFaceVLA/libero", "8695891");
    const tag = append(board, "div", "listed");
    append(tag, "span", null, t("索引指向", "Listed in the index"));
    append(tag, "strong", null, "#807 → file-037");
    for (const [f, ids] of [
      ["037", [90, 91, 92]],
      ["211", [801, 802, 803, 804, 805, 806, 807]],
    ]) {
      const card = append(board, "div", "seen");
      line(card, "file-" + f, t("实际编号", "IDs found"));
      const row = append(card, "div", "chips");
      for (const n of ids) append(row, "span", n === 807 ? "found" : "", "#" + n);
    }
    append(
      board,
      "p",
      "legend",
      t(
        "211 中，807 号占第 626 至 768 行。从 0 开始，两端都算。",
        "In 211, ID 807 occupies rows 626 through 768 inclusive, counting from zero.",
      ),
    );
  }
  function summary() {
    const board = $("board");
    line(board, "lerobot/libero", t("只换一份索引", "One index changed"));
    const table = append(board, "table", "outcomes");
    const tr = append(table, "tr");
    for (const txt of [t("检索范围", "Where to look"), "1595a93", "a1aaacb"])
      append(tr, "th", null, txt).scope = "col";
    for (const [k, v] of [
      [t("每条只查所指文件", "Each listed file alone"), "3"],
      [t("合查索引列出的文件", "All listed files together"), "175"],
      [t("全部 377 份帧表", "All 377 frame files"), "1,693"],
    ]) {
      const row = append(table, "tr");
      append(row, "th", null, k).scope = "row";
      append(row, "td", "v", v);
      append(row, "td", null, "1,693");
    }
    append(
      board,
      "p",
      "legend",
      t(
        "表中是能找到的轨迹数。两版 377 份帧表逐份相同。807 号都在 211。",
        "Cells count located episodes. Each of the 377 frame files is identical across these two revisions. Both keep ID 807 in 211.",
      ),
    );
  }
  const steps = [
    {
      top: pageTop,
      cap: t("01　/　拆分之前", "01　/　Before splitting"),
      ask: t("只看行数，能确定 1 号在 001 吗？", "Do the counts prove ID 1 is in 001?"),
      opts: [
        t("能，两边都对上了", "Yes, both files balance"),
        t("还不能，得看每行的编号", "Check the IDs in the rows first"),
      ],
      answer: 1,
      hint: t(
        "如果两条一样长的轨迹指向了对方的文件，会怎样？",
        "What if two episodes of the same length point to each other’s files?",
      ),
      ok: t(
        "行数相等，仍有可能找错。看看每一行。",
        "Equal lengths can hide swapped pointers. Read the rows.",
      ),
      next: t("揭开编号", "Reveal IDs"),
    },
    {
      top: [
        t("哪两条指向了别处？", "Which two pointers disagree?"),
        t(
          "对照索引和实际编号。每个文件都齐了，现在要找出记录和索引说法不同的两条。",
          "Compare the index with the actual row IDs. Both files are present. Pick the two IDs that point to the wrong file.",
        ),
      ],
      cap: t("02　/　选两条", "02　/　Pick two"),
      ask: t("哪些编号需要复核？", "Which IDs need a second look?"),
      hint: t(
        "比较同一个文件上排和下排的数字。两条一样长。",
        "Compare the top and bottom IDs for the same file. Both affected episodes have equal lengths.",
      ),
      ok: t(
        "1 号在 000 第 5–7 行。2 号在 001 第 0–2 行。两条各 3 行。",
        "ID 1 is in 000, rows 5–7. ID 2 is in 001, rows 0–2. Three rows each.",
      ),
      next: t("换成局部副本", "Try a partial copy"),
    },
    {
      top: [
        t("如果只收到了 000 呢？", "What if only 000 arrived?"),
        t(
          "另一位接收者手里只有索引和 000。他在 000 里没有找到 2 号。",
          "A second recipient has only the index and file 000. There is no ID 2 in that file.",
        ),
      ],
      cap: t("03　/　局部证据", "03　/　Partial evidence"),
      ask: t("能发给对方哪一句？", "Which message is justified?"),
      opts: [
        t(
          "000 内没有 2 号，请核对版本并提供 001",
          "ID 2 is absent from 000. Confirm the revision and send 001.",
        ),
        t("你们的整套数据丢了 2 号", "Your dataset lost ID 2."),
      ],
      answer: 0,
      hint: t(
        "另一份还没到。能确认的范围有多大？",
        "The other file has not arrived. How far does the evidence reach?",
      ),
      ok: t(
        "先限定范围，再核对同版本的其余文件。",
        "Limit the claim to this file, then check the same revision.",
      ),
      next: t("查真实报告", "Try the public case"),
    },
    {
      top: [
        t("去哪里取 807 号？", "Where is episode 807?"),
        t(
          "这是公开报告中的一个转换版本。要为同事提取这条轨迹的帧表行，能给出哪一份准确清单？",
          "In this reported conversion, a teammate needs the frame-table rows for ID 807. Which extraction note is correct?",
        ),
      ],
      cap: t("04　/　公开复验", "04　/　Pinned copy"),
      ask: t("选文件和行数", "Pick a file and length"),
      opts: [
        t("037　·　143 行", "037　·　143 rows"),
        t("211　·　142 行", "211　·　142 rows"),
        t("211　·　143 行", "211　·　143 rows"),
      ],
      answer: 2,
      hint: t(
        "先在实际编号里找 807。包含首尾行，长度怎么算？",
        "Look for 807 in the actual IDs. Count both endpoints.",
      ),
      ok: t(
        "768 − 626 + 1 = 143。读到了轨迹，仍需确认索引版本。",
        "768 − 626 + 1 = 143. The rows are present. Confirm the index revision.",
      ),
      next: t("比较更正前后", "Compare revisions"),
    },
  ];
  function respond(good) {
    const obj = steps[step];
    $("message").className = good ? "ok" : "hint";
    $("message").textContent =
      (good ? t("核对通过。", "Correct. ") : t("再想一步。", "Try again. ")) +
      (good ? obj.ok : obj.hint);
    if (!good) return;
    done = true;
    $("next").textContent = obj.next + " →";
    $("next").hidden = false;
    for (const b of $("actions").querySelectorAll("button")) b.disabled = true;
    $("next").focus({ preventScroll: true });
    if ($("next").getBoundingClientRect().bottom > innerHeight)
      $("next").scrollIntoView({ block: "nearest" });
  }
  function button(to, txt, handler) {
    const b = append(to, "button", null, txt);
    b.type = "button";
    b.addEventListener("click", () => handler(b));
    return b;
  }
  function askTwo(box) {
    const grid = append(box, "div", "choices");
    const check = button(box, t("核对这两条", "Check both"), () => {
      const correct = selected.size === 2 && [1, 2].every((n) => selected.has(n));
      respond(correct);
      if (!correct) grid.querySelector("button").focus({ preventScroll: true });
    });
    check.id = "check";
    check.disabled = true;
    for (let id = 0; id < 4; id++) {
      const b = button(grid, "#" + id, (btn) => {
        if (done) return;
        $("message").textContent = "";
        $("message").className = "";
        if (selected.has(id)) selected.delete(id);
        else if (selected.size === 2) {
          $("message").textContent = t(
            "先取消其中一个，再换成新的编号。",
            "Deselect one ID before choosing another.",
          );
          return;
        } else selected.add(id);
        btn.setAttribute("aria-pressed", String(selected.has(id)));
        check.disabled = selected.size !== 2;
      });
      b.setAttribute("aria-pressed", "false");
    }
  }
  function finish() {
    summary();
    $("cap").textContent = t("完成　/　4 步", "Complete　/　4 steps");
    $("headline").textContent = t("有记录，也可能取错文件。", "Present, but in a different file.");
    $("deck").textContent = t(
      "再看另一份转换 lerobot/libero。先看旧版逐条只找索引指向的文件，再看上游更正后的结果。",
      "Now switch to a separate conversion, lerobot/libero. Compare its earlier revision with the upstream correction.",
    );
    $("ask").textContent = t("下次交付，先对照一条。", "Start the next handoff with one ID.");
    append(
      $("actions"),
      "p",
      null,
      t(
        "记下仓库、版本、轨迹编号和实际行。再决定是否需要补文件。",
        "Record the repository, revision, ID and actual rows before requesting another file.",
      ),
    );
    const href = zh ? "../../zh/index.html" : "../index.html";
    const grp = append($("actions"), "div", "links");
    for (const [label, hash] of [
      [t("旧版", "Before"), "#before-807"],
      [t("更正后", "After"), "#after-807"],
    ]) {
      const a = append(grp, "a", null, label + " ↗");
      a.href = href + hash;
      a.target = "_blank";
      a.rel = "noreferrer noopener";
    }
    const text =
      $("note").textContent +
      "\n\n" +
      $("direct").textContent +
      " · https://tryu-ai.github.io/robot-data-planner/receipt/locate/" +
      (zh ? "zh/" : "") +
      "#id-807\nhttps://huggingface.co/datasets/HuggingFaceVLA/libero/discussions/10\n";
    $("save").href = "data:text/plain;charset=utf-8," + encodeURIComponent(text);
  }
  function show(n, focus = true) {
    step = n;
    selected = new Set();
    done = false;
    for (const id of ["message", "board", "actions"]) $(id).replaceChildren();
    $("message").className = "";
    $("next").hidden = true;
    $("handoff").hidden = step !== 4;
    $("intro").hidden = n !== 0;
    $("back").hidden = n === 0;
    $("reset").hidden = n === 0;
    $("desk").className = "desk stage" + step;
    $("counter").textContent = step === 4 ? "04 / 04" : "0" + (step + 1) + " / 04";
    [...$("ticks").children].forEach((el, i) => (el.className = i <= step ? "active" : ""));
    if (step === 4) finish();
    else {
      const obj = steps[step];
      $("headline").textContent = obj.top[0];
      $("deck").textContent = obj.top[1];
      $("cap").textContent = obj.cap;
      $("ask").textContent = obj.ask;
      if (step === 3) example();
      else exercise(step);
      if (step === 1) askTwo($("actions"));
      else
        obj.opts.forEach((label, i) =>
          button($("actions"), label, (b) => {
            for (const el of $("actions").querySelectorAll("button")) el.className = "";
            b.className = i === obj.answer ? "correct" : "incorrect";
            respond(i === obj.answer);
          }),
        );
    }
    if (focus) {
      $("headline").focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }
  $("next").addEventListener("click", () => {
    if (done && step < 4) show(step + 1);
  });
  $("back").addEventListener("click", () => {
    if (step > 0) show(step - 1);
  });
  $("reset").addEventListener("click", () => show(0));
  let from = null;
  function close() {
    if (!from) return;
    $("sheet").hidden = true;
    $("screen").hidden = false;
    from.focus();
    from = null;
  }
  for (const b of document.querySelectorAll("[data-paper]"))
    b.addEventListener("click", () => {
      from = b;
      const id = b.dataset.paper;
      for (const a of ["student", "teacher"]) $(a).hidden = a !== id;
      $("screen").hidden = true;
      $("sheet").hidden = false;
      $(id).querySelector("h1").focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  $("close").addEventListener("click", close);
  $("print").addEventListener("click", () => window.print());
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });
  show(0, false);
})();
