// This panel consumes ZIP directory counts. It never evaluates a model.
function localFiles($, t, put, tag, bytes, num, example) {
  "use strict";
  const pick = $("ptFiles"),
    reveal = $("ptNames"),
    shape = $("ptShape"),
    dtype = $("ptPrecision"),
    reference = $("ptRef");
  let cycle = 0,
    parts = [],
    state = "none",
    count = 0;
  function clear() {
    cycle++;
    pick.value = "";
    reveal.checked = false;
    shape.value = "";
    dtype.value = "";
    parts = [];
    reference.replaceChildren();
    $("ptSpec").value = "";
    $("ptPass").open = false;
    $("ptPrint").open = false;
    $("ptRefArea").hidden = true;
    state = "none";
    count = 0;
    $("ptMore").open = false;
    refresh();
  }
  function compare(one, expect) {
    if (one.reason || one.entries !== 1 || !expect || expect < 0) return "noCount";
    return one.storage > expect ? "up" : one.storage < expect ? "down" : "match";
  }
  function desc(r, expect) {
    if (!r.reason) {
      const s = bytes(r.storage);
      if (r.entries > 1)
        return t(num(r.entries) + " 块存储，共 " + s, num(r.entries) + " storages · " + s);
      if (!(expect > 0)) return s;
      const delta = r.storage - expect;
      if (!delta) return t("正好 " + s, s + " · exact byte count");
      const times =
        r.storage > expect && r.storage % expect === 0 ? " · " + num(r.storage / expect) + "×" : "";
      return s + " (" + (delta > 0 ? "+" : "−") + bytes(Math.abs(delta)) + ")" + times;
    }
    return r.reason === "batch"
      ? t("已到本次 4 MiB 读取上限，分批再试", "4 MiB read limit reached. Try fewer files.")
      : r.reason === "limit"
        ? t("目录超过 256 KiB 或 1,024 项", "Over 256 KiB or 1,024 directory entries")
        : r.reason === "read"
          ? t("无法读取", "Could not read")
          : r.reason === "bound"
            ? t("超出计数范围", "Too large to count")
            : r.reason === "format"
              ? t("未找到常规 ZIP 结尾", "No standard ZIP ending")
              : t("未识别这种目录结构", "Unsupported ZIP layout");
  }
  function updateReferences(validCount) {
    const last = reference.value;
    $("ptRefArea").hidden = state !== "own" || !validCount;
    reference.replaceChildren();
    if ($("ptRefArea").hidden) return -1;
    tag(reference, "option", t("比较文件之间的差别", "Compare files with each other")).value = "";
    tag(reference, "option", t("填入字节数", "Enter byte counts")).value = "digits";
    if (validCount > 1)
      for (const [j, p] of parts.entries()) {
        if (p.reason) continue;
        const name = reveal.checked ? " · " + p.name : "";
        tag(reference, "option", "#" + num(j + 1) + " · " + bytes(p.storage) + name).value = String(
          j + 1,
        );
      }
    reference.value = last;
    return reference.value && reference.value !== "digits" ? Number(reference.value) - 1 : -1;
  }
  function withRef(i, ref, base) {
    const r = parts[i];
    if (r.reason) return "noCount";
    if (i === ref) return "reference";
    if (r.storage !== base.storage) return r.storage > base.storage ? "up" : "down";
    return r.entries === base.entries && r.units.every((b, j) => b === base.units[j])
      ? "match"
      : "changed";
  }
  function savedNumbers(value) {
    if (!value || value.length > 4096) return null;
    const numbers = value.split("+");
    if (numbers.length > 1024 || numbers.some((n) => !/^(?:0|[1-9][0-9]{0,15})$/u.test(n)))
      return null;
    const units = numbers.map(Number).sort((a, b) => a - b);
    const storage = units.reduce((a, b) => a + b, 0);
    if (!Number.isSafeInteger(storage)) return null;
    return { storage, entries: units.length, units };
  }
  function resetNote() {
    $("ptPass").hidden = true;
    $("ptFrom").textContent = "";
    $("ptKeep").value = "";
    $("ptSave").removeAttribute("href");
    $("ptText").textContent = "";
  }
  function writeNote(base, origin) {
    const spec = base.units.join("+");
    if (!savedNumbers(spec)) return;
    // Only generated labels, positions and sizes cross this boundary.
    const count = { up: 0, down: 0, match: 0, changed: 0, noCount: 0 };
    const labels = {
      up: t("偏大", "over"),
      down: t("偏小", "under"),
      match: t("相符", "match"),
      changed: t("总量相同，分块不同", "same total, different blocks"),
      noCount: t("跳过", "skipped"),
    };
    let first = "";
    for (let i = 0; i < parts.length; i++) {
      const code = withRef(i, origin, base);
      if (code === "reference") continue;
      ++count[code];
      if (!first && code !== "match" && code !== "noCount") {
        const r = parts[i];
        first =
          t("首个差异", "First difference") +
          "  #" +
          (i + 1) +
          "  " +
          labels[code] +
          "  " +
          bytes(r.storage);
        const items = r.units.map(bytes).join(" · ");
        if (items.length <= 192) first += "\n" + t("这份的分块", "Observed blocks") + "  " + items;
      }
    }
    const source =
      origin < 0
        ? t("填入的数字", "Entered sizes")
        : state === "sample"
          ? t("示例第 2 份 · 已复制的第 10 帧", "Example #2 · independent copy of frame 10")
          : t("第 " + num(origin + 1) + " 份", "File #" + num(origin + 1));
    put(
      "ptFrom",
      source +
        "  ·  " +
        bytes(base.storage) +
        t("。确认大小合适后，留下这一行。", " — keep this line if those sizes are expected."),
    );
    const measured = parts.length - (origin >= 0 ? 1 : 0);
    const summary = measured
      ? Object.entries(count)
          .filter(([, n]) => n > 0)
          .map(([k, n]) => n + t(" 份", " ") + labels[k])
          .join("  /  ")
      : "";
    const lines = [
      t("第十帧", "Frame 10") + "  /  tryu-ai  /  torch.save",
      state === "sample"
        ? t("内置实验 · 仅作示例", "Built-in example")
        : t("本地检查", "Local check"),
      t("参照", "Reference") + "  " + source + "  ·  " + bytes(base.storage),
      "",
    ];
    if (measured) {
      lines.push(
        t("按本次选取顺序编号", "Numbers follow this selection order") +
          (origin >= 0 ? t("，不计参照", " · reference excluded") : ""),
        summary,
      );
      if (first) lines.push(first);
      if (count.noCount)
        lines.push(
          t(
            "有文件未读到。单独检查后再下结论。",
            "Incomplete. Check the skipped files separately.",
          ),
        );
      lines.push("");
    }
    lines.push(
      t(
        "下一批 · 选文件，再选“填入字节数”。粘贴下一行，每块一个数，顺序不限。",
        "Next batch · choose ‘Enter byte counts’. Paste the line below, one size per block in any order.",
      ),
      spec,
      "",
      t(
        "或用本页的 ptbytes.py 检查 features 文件夹第一层的 .pt 和 .pth 文件",
        "Or use this page’s ptbytes.py on .pt and .pth files directly in features",
      ),
      "python ptbytes.py features --blocks " + spec,
      t("退出码 0 相符，1 差异，2 未完成。", "Exit 0 match, 1 different, 2 incomplete."),
      "",
      t(
        "只比较 ZIP 目录中存储块的大小和次数。形状、类型、内容和文件完整性还要另查。",
        "Compares sizes and counts of storage blocks in the ZIP directory. Check shape, dtype, values and file integrity separately.",
      ),
    );
    const note = lines.join("\n") + "\n";
    $("ptKeep").value = spec;
    put("ptText", note);
    $("ptSave").href = "data:text/plain;charset=utf-8," + encodeURIComponent(note);
    $("ptPass").hidden = false;
  }
  function blockSizes(r) {
    const list = [];
    for (const units of r.units) {
      const item = list[list.length - 1];
      if (item && item.bytes === units) item.n++;
      else list.push({ bytes: units, n: 1 });
    }
    return list.map((v) => bytes(v.bytes) + (v.n === 1 ? "" : " × " + num(v.n))).join(" + ");
  }
  function compared(r, base, code) {
    if (r.reason) return desc(r, null);
    const amount = bytes(r.storage);
    if (code === "reference") return t("参照 · ", "Reference · ") + amount;
    if (code === "changed")
      return t("总量相同，分块不同", "Same total, different blocks") + " · " + amount;
    if (code === "match") return t("分块大小相符", "Block sizes match") + " · " + amount;
    const gap = r.storage - base.storage;
    const times =
      gap > 0 && base.storage > 0 && r.storage % base.storage === 0
        ? " · " + num(r.storage / base.storage) + "×"
        : "";
    return amount + " (" + (gap > 0 ? "+" : "−") + bytes(Math.abs(gap)) + ")" + times;
  }
  function tellGroups(groups, ref, base) {
    const types = [
      ["up", t("偏大", "over")],
      ["down", t("偏小", "under")],
      ["changed", t("总量相同，分块不同", "same total, different blocks")],
      ["match", t("相符", "match")],
      ["noCount", t("跳过", "skipped")],
    ];
    const output = types
      .filter(([k]) => groups[k].length)
      .map(([k, n]) => num(groups[k].length) + t(" 份", " ") + n);
    put("ptFinding", output.join(" · "));
    const first = parts.findIndex((_, j) =>
      ["up", "down", "changed"].includes(withRef(j, ref, base)),
    );
    let shown = "";
    if (first >= 0) {
      const target = parts[first];
      const factor = base.storage ? target.storage / base.storage : 0;
      const label = "#" + num(first + 1);
      if (
        Number.isInteger(factor) &&
        factor > 1 &&
        target.storage % base.storage === 0 &&
        base.entries === target.entries &&
        base.units.every((b, j) => b * factor === target.units[j])
      ) {
        const n = num(factor);
        shown =
          label + t(" 的存储是参照的 " + n + "×。", " uses " + n + "× the reference storage. ");
        if (factor <= 8192) {
          shown += t(
            "如果每批恰好有 " + n + " 条，先查 torch.save 前取出的那一条是否还和整批共用存储。",
            "Batch size " +
              n +
              "? Check if the slice you passed to torch.save still shares the batch.",
          );
        }
      } else {
        shown = label + " · " + compared(target, base, withRef(first, ref, base));
      }
      shown += "\n";
    }
    put(
      "ptWhy",
      shown +
        t(
          "只比分块大小和次数，顺序不限。名称、形状和内容要另查。",
          "Compares block sizes in any order. Check names, shapes and values separately.",
        ),
    );
  }
  // With no expected size, differences are observations, not a verdict.
  function overview(valid) {
    const label = (r) => "#" + num(parts.indexOf(r) + 1);
    const line = (r, text) => {
      const row = tag($("ptPair"), "div");
      const title = tag(row, "b", label(r));
      if (reveal.checked) tag(title, "bdi", " " + r.name);
      tag(row, "span", text);
    };
    if (!valid.length) {
      put("ptFinding", t("没读到可用的目录", "No files to compare"));
      line(parts[0], desc(parts[0], null));
      put("ptWhy", t("只支持普通 torch.save ZIP。", "Use ordinary torch.save ZIPs."));
      return;
    }
    const first = valid[0];
    if (valid.length === 1) {
      put("ptFinding", t("只读到一份文件", "One readable file"));
      line(first, desc(first, null));
      put("ptWhy", t("要对照两份，请一起选。", "For a comparison, choose both files together."));
      return;
    }
    let lo = first,
      hi = first,
      split;
    // A different number of blocks, or different sorted sizes at the
    // same total. Even a zero-sized block matters. Compare within totals.
    const byTotal = new Map();
    for (const file of valid) {
      if (file.storage < lo.storage) lo = file;
      if (file.storage > hi.storage) hi = file;
      const peer = byTotal.get(file.storage);
      if (!peer) byTotal.set(file.storage, file);
      else if (
        !split &&
        (file.entries !== peer.entries || file.units.some((n, j) => n !== peer.units[j]))
      )
        split = [peer, file];
    }
    if (hi !== lo) {
      const multiple =
        lo.storage > 0 && hi.storage % lo.storage === 0 ? hi.storage / lo.storage : 0;
      put(
        "ptFinding",
        multiple
          ? t(
              label(hi) + " 存储量是 " + label(lo) + " 的 " + num(multiple) + " 倍",
              label(hi) + " uses " + num(multiple) + "× the storage of " + label(lo),
            )
          : t(
              label(hi) + " 比 " + label(lo) + " 多 " + bytes(hi.storage - lo.storage),
              label(hi) + " uses " + bytes(hi.storage - lo.storage) + " more than " + label(lo),
            ),
      );
      line(lo, bytes(lo.storage));
      line(hi, bytes(hi.storage));
      let why = t("列出存储量最小和最大的两份。", "Showing the smallest and largest totals. ");
      if (split) {
        const [l, r] = split;
        why = t(
          label(l) + " 和 " + label(r) + " 总量相同，分块不同。",
          label(l) + " and " + label(r) + " have the same total but different blocks.",
        );
      } else if (multiple && multiple <= 8192 && lo.entries === 1 && hi.entries === 1) {
        why = t(
          "如果每批正好 " + num(multiple) + " 条，检查单条是否还和整批共用存储。",
          "Batch size " + num(multiple) + "? Check if a single slice still shares the whole batch.",
        );
      } else {
        why += t("先确认它们是否应该一样大。", "Did you expect them to match?");
      }
      put("ptWhy", why);
      return;
    }
    if (split) {
      const [a, b] = split;
      put(
        "ptFinding",
        t(
          "每份 " + bytes(a.storage) + "，分块有差别",
          bytes(a.storage) + " each, different blocks",
        ),
      );
      const short = Math.max(a.entries, b.entries) <= 4;
      const entry = b.units.findIndex((n, j) => n !== a.units[j]);
      const j = entry < 0 ? b.units.length : entry;
      for (const file of [a, b]) {
        line(
          file,
          short
            ? file.units.map(num).join(" + ") + " B"
            : j >= file.entries
              ? t("到此已无下一块", "No next block")
              : t("第 " + num(j + 1) + " 块 · ", "Block " + num(j + 1) + " · ") +
                bytes(file.units[j]),
        );
      }
      put(
        "ptWhy",
        short
          ? t("每个数代表一块存储，按大小排序。", "Each number is one block, sorted by size.")
          : t("按大小排序后，列出第一处差异。", "First difference after sorting blocks by size."),
      );
      return;
    }
    put(
      "ptFinding",
      t(
        "分块大小相同 · 每份 " + bytes(first.storage),
        "Block sizes match · " + bytes(first.storage) + " each",
      ),
    );
    put(
      "ptWhy",
      t(
        "块数也一致。形状和数值仍可能不同。",
        "Block sizes and counts match. Shapes and values can differ.",
      ),
    );
  }
  function hint(mode) {
    if (mode === "up")
      return t(
        "这一行还和整批数据共用存储吗？如果只需要独立的值，可以另存一份 row.clone()，读回再比。",
        "Does this row share the batch? If you only need the values, try saving row.clone() separately and compare after loading.",
      );
    if (mode === "down")
      return t(
        "先核对形状和类型。广播展开也可能让许多数共用少量存储。",
        "Check shape and type. An expanded view can also share a smaller storage.",
      );
    if (mode === "match")
      return t(
        "字节数相符。还需按原程序核对形状、内容和共享关系。",
        "Byte counts agree. Check shapes, values and sharing separately.",
      );
    return t(
      "有多个存储块的文件，可以选一份作参照来比。",
      "Choose a reference for files with multiple storages.",
    );
  }
  function refresh() {
    resetNote();
    $("ptTyped").hidden = true;
    $("ptView").hidden = !parts.length || state === "busy";
    $("ptClear").hidden = state === "none";
    $("ptPair").replaceChildren();
    $("ptData").replaceChildren();
    $("ptMarks").replaceChildren();
    $("ptReveal").hidden = state !== "own";
    put("ptFinding", "");
    put("ptTotals", "");
    put("ptWhy", "");
    put("ptPlan", "");
    if (state === "none") {
      put("ptNote", "");
      return;
    }
    if (state === "many") {
      put(
        "ptNote",
        t(
          "超过 128 份，尚未读取。请选少一些。",
          "More than 128 files. None read. Please select fewer.",
        ),
      );
      return;
    }
    if (state === "busy") {
      put(
        "ptNote",
        t("正在本机检查", "Checking locally") + " · " + num(parts.length) + " / " + num(count),
      );
      return;
    }
    const valid = parts.filter((r) => !r.reason),
      miss = parts.length - valid.length;
    const multi = valid.filter((r) => r.entries !== 1).length;
    const sample = state === "sample";
    const expected = PTDirectory.expected(shape.value, +dtype.value);
    const invalid = shape.value.trim() && dtype.value && expected === -1;
    const intro = sample
      ? t(
          "示例 · 涂黑第 1 帧后保存的两份 10.pt",
          "Two versions of 10.pt after blacking out frame 1",
        )
      : t(
          "按文件列表编号，已读 " + num(valid.length) + " 份",
          num(valid.length) + " read · numbered in file list order",
        );
    put(
      "ptNote",
      intro +
        (miss ? t("，跳过 " + num(miss) + " 份", " · skipped " + num(miss)) : "") +
        (multi
          ? t(
              "，其中 " + num(multi) + " 份含多块存储",
              " · " + num(multi) + " with multiple storages",
            )
          : ""),
    );
    const fields = $("ptView").querySelector(".ptFields");
    const ref = updateReferences(valid.length);
    const typed = reference.value === "digits";
    const entered = typed ? $("ptSpec").value.trim() : "";
    const base = ref >= 0 ? parts[ref] : savedNumbers(entered);
    const plan = !typed && ref < 0 && expected > 0 ? expected : null;
    fields.hidden = sample || !valid.length || valid.length === multi || ref >= 0 || typed;
    $("ptTyped").hidden = !typed;
    $("ptSpec").setAttribute("aria-invalid", String(Boolean(entered && !base)));
    shape.setAttribute("aria-invalid", String(Boolean(invalid)));
    $("ptPlan").classList.toggle("bad", Boolean(invalid));
    put(
      "ptPlan",
      sample
        ? t(
            "每份 90 × 160 个半精度数，预期存储 28,800 B。第 1 份直接取，第 2 份先复制。",
            "Each frame has 90 × 160 float16 values. Expect 28,800 B. #1 is a slice and #2 a copy.",
          )
        : !valid.length
          ? t("展开下方明细，逐份查看原因。", "See each reason in the breakdown below.")
          : multi === valid.length
            ? t(
                "也可以选一份已知正常的文件作参照。",
                "You can also compare against a known good file.",
              )
            : invalid
              ? t(
                  "形状请填正整数，维度之间用 × 隔开，最多 16 维。",
                  "Use up to 16 positive dimensions separated by ×.",
                )
              : plan
                ? t(
                    "每份预期 " +
                      bytes(plan) +
                      "。按每个文件一个密集张量估算。有多块存储的文件可另选参照。",
                    "Expect " +
                      bytes(plan) +
                      " each. Compare only single-storage files meant to hold one dense tensor.",
                  )
                : t(
                    "每份只存一个同样大小的密集张量？填形状和类型，还能核对预期大小。",
                    "Optional. Enter both if each file should hold one dense tensor of the same shape and type.",
                  ),
    );
    if (ref >= 0) {
      $("ptPlan").classList.remove("bad");
      put(
        "ptPlan",
        t(
          "已选 #" +
            num(ref + 1) +
            " 作参照，" +
            num(parts[ref].entries) +
            " 块存储，共 " +
            bytes(parts[ref].storage) +
            "。只比较本应一致的文件。",
          "Compare the other files to #" +
            num(ref + 1) +
            " · " +
            num(parts[ref].entries) +
            (parts[ref].entries === 1 ? " storage block, " : " storage blocks, ") +
            bytes(parts[ref].storage) +
            ". Use only for files expected to match.",
        ),
      );
    }
    if (typed) {
      $("ptPlan").classList.toggle("bad", Boolean(entered && !base));
      put(
        "ptPlan",
        base
          ? t(
              "按每份 " +
                num(base.entries) +
                " 块，共 " +
                bytes(base.storage) +
                " 检查读到的文件。",
              "Comparing readable files to " +
                num(base.entries) +
                (base.entries === 1 ? " block" : " blocks") +
                " · " +
                bytes(base.storage) +
                ".",
            )
          : entered
            ? t(
                "用不带逗号的整数，如 8192+401408。最多 1,024 块、4,096 个字符。暂时只显示大小。",
                "Use whole numbers without commas, e.g. 8192+401408. Limit 1,024 blocks and 4,096 characters. Showing sizes only.",
              )
            : t("填好再比，下面先显示各份大小。", "Showing sizes until you enter the numbers."),
      );
    }
    const groups = { up: [], down: [], match: [], noCount: [], changed: [], reference: [] };
    for (const [j, r] of parts.entries()) {
      const code = base ? withRef(j, ref, base) : compare(r, plan);
      groups[code].push(j);
      if (plan || base) tag($("ptMarks"), "i", null, code);
      const line = tag($("ptData"), "div", null, "unit " + code);
      const label = tag(line, "b", "#" + num(j + 1));
      if (!sample && reveal.checked) tag(label, "bdi", " " + r.name);
      const note = tag(line, "div");
      tag(note, "strong", base ? compared(r, base, code) : desc(r, plan));
      if (!r.reason) {
        tag(
          note,
          "small",
          t(
            "整个文件 " + bytes(r.file) + " · 其他 " + bytes(r.file - r.storage),
            "File " + bytes(r.file) + " · other bytes " + bytes(r.file - r.storage),
          ),
        );
        if (r.units && r.entries > 1) {
          const extra = tag(note, "details");
          tag(
            extra,
            "summary",
            t(num(r.entries) + " 块存储的大小", "Sizes of " + num(r.entries) + " blocks"),
          );
          tag(extra, "p", blockSizes(r));
        }
      }
    }
    $("ptMarks").style.gridTemplateColumns = "repeat(" + Math.min(count, 16) + ",minmax(0,1fr))";
    const measured = ref < 0 ? valid : valid.filter((r) => r !== parts[ref]);
    const sum = (k) => measured.reduce((acc, r) => acc + BigInt(r[k]), 0n);
    const data = sum("storage"),
      file = sum("file");
    if (valid.length) {
      put(
        "ptTotals",
        t(
          "合计存储 " + bytes(data) + " · 其他 " + bytes(file - data) + " · 文件共 " + bytes(file),
          "Storage " +
            bytes(data) +
            " · other bytes " +
            bytes(file - data) +
            " · files " +
            bytes(file),
        ) +
          (ref >= 0 ? t(" · 不含参照", " · reference excluded") : "") +
          (miss ? t(" · 不含跳过的文件", " · skipped files excluded") : ""),
      );
    }
    if (sample) writeNote(parts[1], 1);
    else if (base) writeNote(base, ref);
    else if (
      !typed &&
      parts.length === 1 &&
      valid.length === 1 &&
      !invalid &&
      (!plan || (parts[0].storage === plan && parts[0].entries === 1))
    )
      writeNote(parts[0], 0);
    if (base) tellGroups(groups, ref, base);
    else if (plan && valid.length) {
      const types = [
        ["up", t("偏大", "over")],
        ["down", t("偏小", "under")],
        ["match", t("相符", "exact")],
        ["noCount", t("未比", "uncompared")],
      ];
      const out = types
        .filter(([k]) => groups[k].length)
        .map(([k, n]) => num(groups[k].length) + t(" 份", " ") + n);
      const lead = types.find(([k]) => groups[k].length)[0],
        idx = groups[lead][0];
      put("ptFinding", out.join(" · "));
      const first = sample
        ? t(
            "第 1 份用了 460,800 B，正好是 16 帧。对这批半精度图再转一次半精度，存储仍由整批图共用。",
            "The first file uses 460,800 B of storage, enough for all 16 frames. Calling .to(torch.float16) on this float16 slice kept the shared storage.",
          )
        : (lead === "up" || lead === "down"
            ? "#" + num(idx + 1) + " · " + desc(parts[idx], plan) + "\n"
            : "") + hint(lead);
      put("ptWhy", first);
    } else overview(valid);
  }
  $("ptPick").onclick = () => pick.click();
  $("ptSample").onclick = () => {
    clear();
    state = "sample";
    parts = example();
    count = parts.length;
    shape.value = "90 × 160";
    dtype.value = "2";
    refresh();
  };
  $("ptClear").onclick = () => {
    clear();
    $("ptPick").focus();
  };
  reveal.onchange = () => {
    $("ptMore").open = true;
    refresh();
  };
  reference.onchange = () => {
    $("ptPass").open = $("ptPrint").open = false;
    refresh();
    if (reference.value === "digits") $("ptSpec").focus();
  };
  $("ptSpec").oninput = refresh;
  $("ptSelect").onclick = () => {
    $("ptKeep").focus();
    $("ptKeep").select();
    $("ptKeep").setSelectionRange(0, $("ptKeep").value.length);
  };
  shape.oninput = refresh;
  dtype.onchange = refresh;
  pick.onchange = async () => {
    if (!pick.files.length) return;
    if (pick.files.length > 128) {
      clear();
      state = "many";
      refresh();
      return;
    }
    const files = Array.from(pick.files);
    clear();
    const token = cycle;
    state = "busy";
    count = files.length;
    refresh();
    const budget = 4 * 1024 * 1024;
    let read = 0;
    for (const f of files) {
      let item;
      try {
        item = await PTDirectory.inspect({
          size: f.size,
          slice: (a, b) => {
            if (token !== cycle) throw Error("restart");
            if (read + b - a > budget) throw Error("batch");
            read += b - a;
            return f.slice(a, b);
          },
        });
      } catch (e) {
        const known = ["format", "layout", "limit", "bound", "batch"];
        item = { reason: known.includes(e.message) ? e.message : "read" };
      }
      if (token !== cycle) return;
      parts.push({ ...item, name: f.name });
      if (parts.length % 12 === 0)
        put(
          "ptNote",
          t("正在本机检查", "Checking locally") + " · " + num(parts.length) + " / " + num(count),
        );
    }
    state = "own";
    refresh();
  };
  return refresh;
}
