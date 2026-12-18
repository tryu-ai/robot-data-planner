(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const tag = (el, kind, text, cls) => {
    const node = document.createElement(kind);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    el.append(node);
    return node;
  };
  const put = (id, text) => {
    $(id).textContent = text;
  };
  let en = new URLSearchParams(location.search).get("lang") === "en";
  const t = (zh, eng) => (en ? eng : zh);
  const num = (n) => n.toLocaleString("en-US");
  const bytes = (n) => num(n) + " B";
  const refreshLocal = localFiles($, t, put, tag, bytes, num, () =>
    data.slice(0, 2).map((obj) => obj.results[2].shape),
  );
  const modes = Array.from($("choices").querySelectorAll("button"));
  const tabs = Array.from($("tabs").querySelectorAll("button"));
  const cells = [];
  const L = 14400,
    target = 10;
  const pad = (n) => String(n).padStart(2, "0");
  let selected = 1,
    tab = 1,
    mode = 0,
    show = false,
    guess = null;
  let data, input, failed;
  const change = () => selected + 1; // row 1 is the unchanged repeat
  const row = () => data[mode].results[change()];
  const inputType = () => (mode === 2 ? "float32" : "float16");
  const pressed = (button, active) => button.setAttribute("aria-pressed", String(active));
  const short = (n) => t("第 " + n + " 帧", "frame " + n);
  function hint() {
    const message = failed
      ? t("实验未通过校验", "Experiment unavailable")
      : !data
        ? t("正在校验 54 份文件…", "Checking 54 archives…")
        : t(
            "54 份文件已在本机复验。点底片，换一张涂黑。",
            "54 files checked locally. Pick another frame to black out.",
          );
    if ($("progress").textContent !== message) put("progress", message);
    $("issue").hidden = !failed;
    if (failed)
      put(
        "issue",
        failed === "browser"
          ? t(
              "这个浏览器无法在本机解压或校验。换用新版浏览器或下载页末的 Python 实验。下方仍可检查自己的文件。",
              "This browser cannot decompress or verify the samples. Use a recent browser or the Python kit below. You can still check your own files.",
            )
          : t(
              "内置样本未通过校验，已停用答案。请另取一份完整页面。也可以用独立的 Python 实验复查。",
              "The bundled examples failed verification. Results are disabled. Get a fresh copy or reproduce the experiment with Python.",
            ),
      );
  }
  function overview() {
    put(
      "example",
      "x = batch[9].to(torch.float16" + (mode === 1 ? ",\n                copy=True" : "") + ")",
    );
    put("meta", "16 × 90 × 160 · " + inputType());
    const question = !selected
      ? t("原样再存一次。", "Save it again.")
      : t("涂黑" + short(selected) + "。", "Black out " + short(selected) + ".");
    const note = !selected
      ? t(
          "两次保存第 10 帧，所有输入原样不动。",
          "Save frame 10 twice. Keep all the inputs identical.",
        )
      : t(
          "两次都取第 10 帧保存。第二次只把" + short(selected) + "涂黑。",
          "Save frame 10 twice. In between, black out " +
            short(selected) +
            " and leave the other 15 alone.",
        );
    put("firstLine", question);
    put("secondLine", t("10.pt 会变吗？", "Will 10.pt change?"));
    put("prompt", note);
    $("before").hidden = show;
    $("after").hidden = $("proof").hidden = $("inside").hidden = !show;
    $("experiment").classList.toggle("answer", show);
    for (const button of modes) pressed(button, Number(button.dataset.mode) === mode);
    for (const id of ["different", "same", "show", "ptSample"]) $(id).disabled = !data;
    if (!show) return;
    const current = row();
    const changed = current.bytes > 0;
    const caption = "涂黑" + short(selected) + "后，";
    const why =
      mode === 0
        ? t(
            "原来就是半精度。这一行还和另外 15 张图共用存储。",
            "The input is already float16. The slice still shares storage with all 15 neighbors.",
          )
        : mode === 1
          ? t(
              "加上 copy=True，第 10 帧有了独立的存储。",
              "With copy=True, frame 10 gets its own storage.",
            )
          : t(
              "输入改用单精度。转成半精度时，只为第 10 帧分配了存储。",
              "Here the input is float32. Conversion to float16 allocates space for frame 10 alone.",
            );
    const correct =
      guess === null
        ? ""
        : guess === changed
          ? t("猜对了。", "Good call. ")
          : guess
            ? t("你猜会变。", "You guessed it would change. ")
            : t("你猜不变。", "You guessed no change. ");
    put("firstLine", changed ? t("文件变了。", "File changed.") : t("文件没变。", "Same file."));
    put(
      "secondLine",
      current.values
        ? t("第 10 帧也变了。", "New pixels, too.")
        : t("第 10 帧没变。", "Same pixels."),
    );
    put("prompt", correct + why);
    put("allBytes", num(current.bytes));
    put("pixels", num(current.values));
    put(
      "what",
      !selected
        ? t(
            "两次输入完全一样。同名重复保存，三种写法都给出了逐字节相同的文件。",
            "With no edits and the same filename, each method writes a byte-for-byte identical file twice.",
          )
        : selected === target
          ? t(
              "这次涂黑的正是要保存的图。三种写法读回的都是一张黑图，和原图有 14,400 个像素不同。",
              "This time we blacked out the very image we saved. All three return a black image, with all 14,400 pixels changed.",
            )
          : mode === 0
            ? t(
                caption +
                  "原始存储跟着变了。第 10 帧从第 259,200 字节的偏移处开始，读它时只取其中 28,800 字节。",
                "The storage includes the edited frame. Loading frame 10 uses only 28,800 bytes, starting at offset 259,200 within that storage.",
              )
            : t(
                "涂黑的是" +
                  short(selected) +
                  "。这次文件里只有第 10 帧的存储，另一张图怎么改都没影响。",
                "We blacked out " +
                  short(selected) +
                  ". This file holds only frame 10, so that edit has no effect here.",
              ),
    );
    put(
      "breakdown",
      changed
        ? t(
            "变化的 " +
              num(current.bytes) +
              " 个字节里，" +
              num(current.payload) +
              " 个是图像数据，" +
              current.serial +
              " 个是序列化编号里的数字，" +
              current.crc +
              " 个来自 ZIP 的 CRC 校验。",
            "Of the " +
              num(current.bytes) +
              " changed bytes, " +
              num(current.payload) +
              " belong to image data, " +
              current.serial +
              " are digits in the serialization ID and " +
              current.crc +
              " are in the ZIP CRC fields.",
          )
        : !selected
          ? t(
              "现在点一下第 10 帧。只改要保存的这一张，看看哪一列会一起变。",
              "Now select frame 10. Which columns will change when you edit the very frame you save?",
            )
          : t(
              "两份 10.pt 的 SHA-256 也相同。把涂黑的位置改到第 10 帧，再比一次。",
              "Both files also have the same SHA-256 digest. Try blacking out frame 10 and compare again.",
            ),
    );
    put("oldHash", data[mode].results[0].sha256);
    put("newHash", current.sha256);
    put(
      "hashNote",
      (selected
        ? t(
            "先用原图，再涂黑" + short(selected) + "。",
            "Original, then with " + short(selected) + " blacked out. ",
          )
        : t("两次均用原图。", "No input change. ")) +
        inputType() +
        " → float16" +
        (mode === 1 ? " · copy=True" : ""),
    );
    const table = $("table");
    table.replaceChildren();
    data.forEach((obj, k) => {
      const r = obj.results[change()];
      const tr = tag(table, "tr", null, k === mode ? "active" : "");
      const title = tag(tr, "th");
      title.scope = "row";
      tag(title, "span", ["float16", "float16", "float32"][k]);
      tag(title, "code", [t("直接取", "Slice"), "copy=True", "→ float16"][k]);
      if (k === mode) tag(title, "span", t("（当前）", " (current)"), "assist");
      [obj.file, obj.length, r.bytes, r.values].forEach((value) => tag(tr, "td", num(value)));
    });
  }
  function paint(canvas, src, start) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(160, 90);
    for (let p = 0, k = 0; p < L; p++) {
      const a = src[start + p];
      img.data[k++] = a;
      img.data[k++] = a;
      img.data[k++] = a;
      img.data[k++] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  function board() {
    put(
      "where",
      tab !== 2
        ? t("这批图", "Input")
        : mode === 0
          ? t("存了 16 张", "16 stored")
          : t("存了 1 张", "1 stored"),
    );
    for (const b of tabs) pressed(b, +b.dataset.tab === tab);
    put(
      "blackout",
      !selected
        ? t("原样保存", "No edits")
        : (tab === 0 ? t("待涂黑 ", "Editing ") : t("涂黑 ", "Edited ")) + pad(selected),
    );
    pressed($("control"), selected === 0);
    for (const { b, canvas, text, n } of cells) {
      const absent = tab === 2 && mode !== 0 && n !== target;
      const black = n === selected && tab !== 0 && !absent;
      const marker = absent ? (n === selected ? pad(n) + " ×" : "—") : black ? pad(n) : "";
      text.textContent = marker;
      b.classList.toggle("missing", absent);
      b.classList.toggle("black", black);
      b.classList.toggle("chosen", n === selected);
      pressed(b, selected === n);
      const status = absent
        ? t("未存入", "not stored")
        : black
          ? t("已涂黑", "black")
          : t("原图", "original");
      const label =
        short(pad(n) + (absent && n === selected ? " ×" : "")) +
        (n === target ? t("，保存目标", ", save target") : "") +
        t("，", ", ") +
        status +
        t("。选这张涂黑", ". Select to black out");
      b.setAttribute("aria-label", label);
      b.title = label;
      canvas.hidden = absent || (black && tab !== 2);
      if (!canvas.hidden && input) {
        const buf = tab === 2 ? row().images : input;
        paint(canvas, buf, (tab === 2 && mode !== 0 ? 0 : n - 1) * L);
      }
    }
  }
  function draw(announce = false) {
    hint();
    overview();
    board();
    if (announce) {
      const val = show
        ? $("firstLine").textContent +
          " " +
          $("secondLine").textContent +
          " " +
          t("差异 ", "Differences ") +
          bytes(row().bytes) +
          t("，", ", ") +
          num(row().values) +
          t(" 像素。", " pixels.")
        : $("prompt").textContent;
      put("spoken", $("blackout").textContent + " · " + tabs[tab].textContent + " · " + val);
    }
  }
  function translate() {
    document.documentElement.lang = t("zh-Hans", "en");
    document.title = t(
      "第十帧 · 只改第一帧，10.pt 会变吗？",
      "Frame 10 · Change frame 1. Will 10.pt change?",
    );
    document.querySelectorAll("[data-zh]").forEach((el) => {
      el.textContent = t(el.dataset.zh, el.dataset.en);
    });
    put("language", t("English", "中文"));
    $("language").lang = t("en", "zh-Hans");
    $("tabs").setAttribute("aria-label", t("看哪一份", "View"));
    $("choices").setAttribute("aria-label", t("保存方式", "How to save"));
    $("frames").setAttribute("aria-label", t("选择涂黑的帧", "Choose a frame to black out"));
    put("spoken", "");
    refreshLocal();
    draw();
  }
  function select(n) {
    selected = n;
    guess = null;
    if (tab === 0) tab = 1;
    draw(true);
  }
  function reveal(value) {
    if (!data || show) return;
    guess = value;
    show = true;
    tab = 2;
    draw(true);
    $("question").focus({ preventScroll: true });
  }
  for (let n = 1; n <= 16; n++) {
    const b = tag($("frames"), "button", null, n === target ? "target" : "");
    b.type = "button";
    b.dataset.frame = n;
    const canvas = tag(b, "canvas");
    canvas.width = 160;
    canvas.height = 90;
    canvas.setAttribute("aria-hidden", "true");
    const text = tag(b, "span");
    text.setAttribute("aria-hidden", "true");
    b.onclick = () => select(n);
    b.onkeydown = (event) => {
      const diff = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 }[event.key];
      if (diff) {
        event.preventDefault();
        cells[(n - 1 + diff + 16) % 16].b.focus();
      }
    };
    cells.push({ b, canvas, text, n });
  }
  for (const b of tabs)
    b.onclick = () => {
      tab = +b.dataset.tab;
      draw(true);
    };
  for (const b of modes)
    b.onclick = () => {
      mode = +b.dataset.mode;
      tab = 2;
      guess = null;
      draw(true);
    };
  for (const edge of document.querySelectorAll(".edge")) {
    for (let i = 0; i < 13; i++) tag(edge, "i");
  }
  $("different").onclick = () => reveal(true);
  $("same").onclick = () => reveal(false);
  $("show").onclick = () => reveal(null);
  $("language").onclick = () => {
    en = !en;
    translate();
  };
  $("control").onclick = () => select(0);
  $("reset").onclick = () => {
    show = false;
    mode = 0;
    tab = 1;
    selected = 1;
    guess = null;
    $("hashes").open = false;
    draw(true);
    $("question").focus();
  };
  function link() {
    const id = location.hash.slice(1);
    if (!["check", "why", "repeat", "hashes"].includes(id)) return;
    if (id === "hashes") {
      if (!data) return;
      if (!show) reveal(null);
    }
    $(id).open = true;
    $(id).querySelector("summary").focus({ preventScroll: true });
    $(id).scrollIntoView({ block: "start" });
  }
  $("localLink").onclick = () => {
    $("check").open = true;
    if (location.hash === "#check") link();
  };
  window.addEventListener("hashchange", link);
  window.addEventListener("pageshow", () => {
    if (location.hash && !data) link();
  });
  async function verify() {
    try {
      input = FrameArchive.preview(roll);
      translate();
      data = await FrameArchive.restore(preflight, input, compressed);
    } catch (e) {
      failed = e.message === "browser" ? "browser" : "data";
    }
    translate();
    document.documentElement.dataset.verified = failed || "54";
    if (location.hash) link();
  }
  verify();
})();
