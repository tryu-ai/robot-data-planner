// SPDX-License-Identifier: Apache-2.0
"use strict";
(() => {
  const $ = (id) => document.getElementById(id),
    H = HeaderCheck;
  let zh = INITIAL_ZH;
  const t = (a, b) => (zh ? a : b);
  const label = (i) => String.fromCharCode(65 + i);
  const number = (n) => n.toLocaleString("en-US");
  const el = (tag, s, cls) => {
    const x = document.createElement(tag);
    if (s !== undefined) x.textContent = s;
    if (cls) x.className = cls;
    return x;
  };
  function button(txt, fn, cls) {
    const b = el("button", txt, cls);
    b.type = "button";
    b.onclick = fn;
    return b;
  }
  const sets = {
    demo: examples().map((x) => ({ data: H.candidate(JSON.stringify(x)) })),
    web: [],
    local: [],
  };
  const inputs = ["local", "web"];
  const state = { demo: [0, 3], web: [0, 1], local: [0, 1] };
  let lastRead = "",
    mode = "demo",
    active = null,
    serial = 0,
    isListOpen = false,
    urls = new Set();
  const list = () => sets[mode];
  const data = () => list().map((r) => r.data);
  const WEB = HAS_NETWORK;
  const SAMPLE = FIXED_PUBLIC;
  const exampleRepo = SAMPLE.map((x) => x[0] + "@" + x[1]).join("\n");
  const modeBar = Array.from(document.querySelectorAll("[data-mode]"));
  const options = Array.from(document.querySelectorAll("[data-variant]"));
  const pair = () => state[mode];
  const finder = createLookup({
    $,
    el,
    zhText: t,
    fmt: string,
    issue,
    number,
    getRows: () => sets["local"],
    openLocal: () => activate("local"),
    choose: () => $("files").click(),
    urls,
  });

  function language() {
    document.documentElement.lang = zh ? "zh-Hans" : "en";
    for (const node of document.querySelectorAll("[data-t]"))
      node.textContent = WORDS[node.dataset.t][zh ? 0 : 1];
    for (const node of document.querySelectorAll("[data-aria]"))
      node.setAttribute("aria-label", WORDS[node.dataset.aria][zh ? 0 : 1]);
    $("locale").textContent = t("English", "中文");
    $("locale").lang = t("en", "zh-Hans");
    document.title =
      t("这些 LeRobot 数据能合并吗？", "Can these LeRobot datasets merge?") + " · Robot Data Planner";
    $("receipt").href = "https://tryu-ai.github.io/robot-data-planner/receipt/" + t("zh/", "");
    $("next").href = "https://tryu-ai.github.io/robot-data-planner/#" + t("zh", "en");
    $("webMode").hidden = !WEB;
    $("download").hidden = !WEB;
    if (WEB) {
      const start = location.pathname.endsWith("/zh/") || location.pathname.endsWith("/zh/index.html");
      $("download").href = (start ? "../" : "") + (zh ? "zh/" : "") + "offline.html";
    }
    $("download").download = "lerobot-merge-" + t("zh", "en") + ".html";
    const { files, all, shape, labels, keys, match, labelsMatch, rawWouldReject, cameraKeys } = STUDY;
    $("bars").replaceChildren();
    for (const [s, n] of [
      [t("全部配对", "All pairs"), all],
      [
        t("同机器人标签、帧率、动作形状和动作名", "Same robot label, fps, action shape and labels"),
        labels,
      ],
      [t("再要求全部特征键名相同", "Also share every feature key"), keys],
      [t("通过该版元数据比较", "Pass this metadata check"), match],
    ]) {
      const x = el("div", undefined, "measure"),
        y = el("div", undefined, "row");
      y.append(el("span", s), el("b", number(n)));
      const bar = el("div", undefined, "bar");
      const fill = el("i");
      fill.style.width = (100 * n) / all + "%";
      bar.append(fill);
      x.append(y, bar);
      $("bars").append(x);
    }
    $("lesson").textContent = t(
      "第二行的 " +
        number(labels) +
        " 对中，" +
        number(cameraKeys) +
        " 对的相机字段名集合不同。通过检查的 " +
        number(match) +
        " 对中，若要求原始 features 完全相等，又会排除 " +
        number(rawWouldReject) +
        " 对。",
      "Among the " +
        number(labels) +
        " pairs in row two, " +
        number(cameraKeys) +
        " have different camera key sets. Strict equality of raw features would also reject " +
        number(rawWouldReject) +
        " of the " +
        number(match) +
        " pairs that pass.",
    );
    render();
  }
  function issue(k) {
    return (
      {
        version: t("格式不在 v3.0 范围内", "Outside v3.0"),
        robot: t("机器人类型缺失或未说明", "Robot type missing or unspecified"),
        backend: t("另有存储后端，请检查读取支持", "Check non-default storage support"),
        action: t("未声明 action，需另查动作含义", "No action feature. Check the task representation"),
        labels: t("动作名缺失，无法核对顺序", "No action labels. Verify order independently"),
        system: t("缺少常用的时间或索引字段", "Common time or index keys are missing"),
        count: t("总帧数或轨迹数未确认", "Frame or episode totals are unconfirmed"),
      }[k] || k
    );
  }
  function errorText(k) {
    return (
      {
        version: t(
          "没有可识别的版本字段。请使用 meta/info.json。",
          "Missing version field. Choose meta/info.json.",
        ),
        size: t("单份文件不能超过 256 KiB。", "Each header must be at most 256 KiB."),
        json: t("请检查 UTF-8 编码和 JSON 语法。", "Check UTF-8 encoding and JSON syntax."),
        number: t("数值超出安全比较范围。", "A number is outside the supported range."),
        schema: t("需要包含 features 的元数据对象。", "Expected metadata with a features object."),
        feature: t(
          "特征格式异常。请核对 dtype、shape、names 和 info。",
          "Check feature dtype, shape, names and info.",
        ),
        complex: t("文件过于复杂，无法可靠核对。", "The input exceeds the supported complexity."),
        duplicate: t(
          "发现重复的 JSON 键。请先核对原始文件。",
          "Duplicate JSON key. Verify the source first.",
        ),
        fps: t("缺少有效的正数 fps。", "Missing a positive numeric fps."),
        robot: t("robot_type 格式异常或缺失。", "Missing or invalid robot_type."),
        depth: t("深度标记的格式无法确认。", "Unrecognized depth flag format."),
        id: t(
          "请使用 owner/dataset 或该公开仓库的首页地址。不要粘贴访问令牌或带参数的网址。",
          "Use owner/dataset or its public dataset homepage. Do not paste tokens or URLs with query parameters.",
        ),
        many: t("一次最多读取 12 个公开仓库。", "At most 12 public repositories per request."),
        limit: t("一次最多比较 24 份文件。", "At most 24 files at a time."),
        repeat: t(
          "有重复的仓库和版本，请去重。",
          "Duplicate repository and revision. Remove duplicates.",
        ),
        commit: t("返回的版本与指定版本不符。", "The returned revision differs from the requested one."),
        rate: t(
          "服务器暂时限制访问。可稍后再试或使用本地文件。",
          "Rate limited. Retry later or use local files.",
        ),
        missing: t(
          "无法公开读取。可能没有 meta/info.json，或需要权限。",
          "No public header found. It may be missing or require permission.",
        ),
        load: t(
          "未读到公开文件，请检查网络、仓库和版本。也可以用本地文件。",
          "Could not read the public file. Check the network, ID and revision or use local files.",
        ),
      }[k] || t("无法比较，请检查文件并重试。", "Cannot compare. Verify the file and try again.")
    );
  }
  function problem(text = "") {
    $("problem").hidden = !text;
    $("problem").textContent = text;
  }
  function announce(s) {
    $("notice").textContent = s;
  }
  function clearReport() {
    $("preview").close();
    $("dump").replaceChildren();
  }
  function idName(i) {
    const obj = list()[i];
    if (mode === "demo")
      return (
        label(i) +
        " · " +
        [t("基准", "Base"), t("编码", "Encoding"), t("动作", "Action"), t("机位名", "Camera key")][i]
      );
    if (mode === "web") {
      const same = list().some((o, k) => k !== i && o.label === obj.label);
      return label(i) + " · " + obj.label + (same ? "@" + obj.commit.slice(0, 8) : "");
    }
    return label(i) + " · " + (obj.alias || t("文件 ", "File ") + (i + 1));
  }
  function updateLeft(i, j) {
    if (i === j || !list()[i] || !list()[j]) return;
    state[mode] = [i, j];
    renderPair();
    renderGroup();
  }
  function renderPair() {
    if (list().length < 2) {
      $("pair").hidden = true;
      return;
    }
    $("pair").hidden = false;
    const [i, j] = pair(),
      a = list()[i].data,
      b = list()[j].data;
    for (const [idx, id] of [i, j].map((n, k) => [n, k ? "right" : "left"])) {
      const select = $(id);
      select.replaceChildren(...list().map((_, x) => new Option(idName(x), String(x))));
      select.value = String(idx);
    }
    for (const x of options) x.setAttribute("aria-pressed", String(i === 0 && j === +x.dataset.variant));
    const diff = H.changes(a, b);
    const status = diff.match === null ? "old" : diff.match ? "ok" : "gap";
    $("sign").textContent = status === "old" ? "?" : status === "ok" ? "✓" : "≠";
    $("verdict").dataset.state = status;
    const hints = [];
    if (!a.supported || !b.supported) {
      $("headline").textContent = t("版本不在检查范围内", "Version outside this check");
      $("action").textContent = t(
        "先核对版本。保留原件，在副本上检查迁移条件。没有判定这对能否合并。",
        "Check the format first. Preserve originals and review migration on copies. This pair has no verdict.",
      );
      const l = el("a", t("官方迁移说明 ↗", "Porting guide ↗"));
      l.href = "https://huggingface.co/docs/lerobot/en/porting_datasets_v3";
      l.target = "_blank";
      l.rel = "noreferrer noopener";
      hints.push(l);
    } else if (diff.match) {
      const alert = a.issues.length + b.issues.length > 0;
      if (alert) {
        $("sign").textContent = "!";
        $("verdict").dataset.state = "old";
      }
      $("headline").textContent = alert
        ? t("可比字段一致，另有待核项", "Checked fields match. Review warnings.")
        : t("通过这版的元数据检查", "Headers match this check");
      $("action").textContent = diff.ignored
        ? t(
            "下方列出的差异已按规则忽略。仍要抽取实际轨迹，确认它们代表相同的操作。",
            "The differences below are ignored by this check. Sample actual episodes and verify what the actions mean.",
          )
        : t(
            "先各取一条轨迹验证内容和解码。相同标签可能指向不同机位、单位或动作。",
            "Test decoding and one episode from each. The same label can refer to different views, units or actions.",
          );
    } else {
      const kinds = Array.from(new Set(diff.differences.map((r) => r.kind)));
      const focus = [
        "robot",
        "fps",
        "axes",
        "depth",
        "camera",
        "dtype",
        "shape",
        "names",
        "key",
        "rate",
        "detail",
      ].find((k) => kinds.includes(k));
      $("headline").textContent = conclusion(focus);
      $("action").textContent = nextStep(focus);
      for (const k of kinds.filter((k) => k !== focus)) hints.push(el("p", nextStep(k)));
    }
    $("marks").replaceChildren();
    const compare = (x, y) =>
      x === undefined || y === undefined ? null : JSON.stringify(x) === JSON.stringify(y);
    const mark = (title, x, y, match = compare(x, y)) => {
      const chip = el("span", undefined, match === false ? "different" : "");
      chip.append(
        el("b", title),
        document.createTextNode(
          [x, y].some((v) => v === undefined)
            ? " —"
            : match
              ? " " + string(x)
              : " " + string(x) + " / " + string(y),
        ),
      );
      $("marks").append(chip);
    };
    mark(t("格式", "Format"), a.version, b.version);
    if (diff.match !== null) {
      mark(t("机器人", "Robot"), a.robot ?? undefined, b.robot ?? undefined);
      mark("FPS", a.fps, b.fps);
      mark(t("动作形状", "Action"), a.raw.action?.shape, b.raw.action?.shape);
    }
    $("compare").replaceChildren();
    if (diff.total) draw(deltaLabel(diff.total), diff.differences, diff.total, false);
    if (diff.ignored)
      draw(t("规则允许的差异", "Ignored by this check"), diff.exceptions, diff.ignored, true);
    for (const index of [i, j]) {
      for (const info of list()[index].data.issues)
        hints.push(el("p", label(index) + " · " + issue(info)));
    }
    $("notes").replaceChildren(...hints);
    $("notes").hidden = !hints.length;
    announce(label(i) + " × " + label(j) + " · " + $("headline").textContent);
  }
  function conclusion(k) {
    return (
      {
        robot: t("机器人类型不同", "Different robot types"),
        fps: t("采样频率不同", "Different sampling rates"),
        axes: t("动作或状态的轴标签不同", "Action or state labels differ"),
        depth: t("深度信息不同", "Depth metadata differs"),
        camera: t("相机字段名没有对齐", "Camera keys don’t line up"),
        dtype: t("特征的数据类型不同", "Feature types differ"),
        shape: t("特征的形状不同", "Feature shapes differ"),
        names: t("特征轴标签不同", "Feature labels differ"),
        key: t("特征集合不同", "Feature keys differ"),
        rate: t("特征内部的帧率信息不同", "A feature’s frame rate differs"),
      }[k] || t("元数据还有差异", "Metadata differs")
    );
  }
  function nextStep(k) {
    return (
      {
        robot: t(
          "先核实硬件型号、控制方式和动作定义。不要只把类型名改成一样。",
          "Check the hardware, control mode and action meanings. Renaming the robot is insufficient.",
        ),
        fps: t(
          "先核对时间轴和动作采样方式。直接改 fps 会改变对时间的解释。",
          "Review the time base and action sampling. Editing fps changes the interpretation of time.",
        ),
        axes: t(
          "核对每个位置的关节含义、正方向和单位。只改名称不能重排实际数值。",
          "Verify which joint, direction and unit each column represents. Renaming labels will not reorder values.",
        ),
        depth: t(
          "先区分彩色图和深度图，再核实尺度、单位和缺失值约定。",
          "Check color vs depth, scale, units and missing-value conventions.",
        ),
        camera: t(
          "先对照同一动作的相机画面和标定。名字不同可能是不同视角，不能靠自动改名消除。",
          "Compare the actual view and calibration for the same action first. A different name may mean a different viewpoint.",
        ),
        dtype: t(
          "确认保存格式和解码方式。图片序列和视频即使长宽相同，也需要先统一表示。",
          "Check representation and decoding. Stills and video can share dimensions yet require conversion.",
        ),
        shape: t(
          "对照维度含义和预处理方式，核实裁剪、通道数和排列方向。",
          "Inspect dimension semantics, cropping, channel counts and ordering.",
        ),
        names: t("逐项核实字段顺序和含义。", "Check field order and meaning."),
        key: t(
          "确认缺失字段是否为必需观测。不要凭空补零来通过检查。",
          "Check whether a missing field is required. Avoid inventing placeholder observations.",
        ),
        rate: t(
          "顶层 fps 不足以描述每个视频或特征的采样。",
          "A top-level fps alone does not establish every feature’s sampling rate.",
        ),
      }[k] ||
      t(
        "逐项查看下方原始差异，再用计划采用的版本在副本上验证。",
        "Check the differences below and test copies with the intended release.",
      )
    );
  }
  function string(x) {
    if (x === undefined) return t("无", "Missing");
    const v = typeof x === "string" ? x : JSON.stringify(x);
    return (
      v
        .slice(0, 160)
        .replace(
          /[\x00-\x1f\x7f\u061c\u202a-\u202e\u2066-\u2069]/gu,
          (c) => "[U+" + c.charCodeAt(0).toString(16) + "]",
        ) + (v.length > 160 ? "…" : "")
    );
  }
  const deltaLabel = (n) => t("未通过的字段 · " + n, "Differences · " + n);
  function draw(title, records, total, light) {
    const box = el("div", undefined, "deltas" + (light ? " note" : ""));
    const table = el("table"),
      head = el("thead"),
      line = el("tr");
    for (const s of [title, ...pair().map(idName)]) {
      const h = el("th", s);
      h.scope = "col";
      line.append(h);
    }
    head.append(line);
    table.append(head);
    const body = el("tbody");
    for (const d of records) {
      const r = el("tr");
      const title = d.path
        .filter((_, i) => i !== 0 || d.path[0] !== "features")
        .map((x) => (typeof x === "number" ? "[" + x + "]" : x))
        .join(" / ");
      const h = el("th", title);
      h.scope = "row";
      r.append(h);
      for (const v of [d.left, d.right]) {
        let shown = string(v);
        if (d.path.length === 2 && (d.kind === "camera" || d.kind === "key") && v === "present")
          shown = t("有", "Present");
        if (d.kind === "normal") shown = t("规则已统一", "Normalized");
        const cell = el("td", shown);
        if (v === undefined) cell.className = "absent";
        r.append(cell);
      }
      body.append(r);
    }
    table.append(body);
    box.append(table);
    if (total > records.length)
      box.append(el("p", t("此处只显示前 128 项。", "Showing the first 128 differences.")));
    $("compare").append(box);
  }

  function renderGroup() {
    const arr = list(),
      g = H.groups(data());
    $("summary").textContent = t(
      "共 " + arr.length + " 份 · " + g.pairs + " / " + g.total + " 对元数据相符",
      arr.length + " inputs · " + g.pairs + " / " + g.total + " checked pairs match",
    );
    if (g.unsupported.length)
      $("summary").textContent += t(
        " · " + g.unsupported.length + " 份版本待核",
        " · " + g.unsupported.length + " outside version",
      );
    const root = $("groups");
    root.replaceChildren();
    root.hidden = arr.length < 2;
    for (const cluster of g.clusters) {
      const n = cluster.length;
      const flagged = cluster.some((i) => arr[i].data.issues.length);
      const mark = pack(cluster, "pack" + (n > 1 && !flagged ? " joint" : ""));
      const names = cluster.map((i) => label(i)).join(" + ");
      const cap = el(
        "span",
        flagged ? t("待核", "Review") : n === 1 ? t("单列", "Alone") : t("同组", "Group"),
      );
      mark.append(el("b", names), " ", cap, el("span", " " + mark.title, "sr"));
      root.append(mark);
    }
    for (const id of g.unsupported) {
      const mark = pack([id], "pack");
      mark.append(label(id) + " · " + string(arr[id].data.version), el("span", " " + mark.title, "sr"));
      root.append(mark);
    }
    function pack(members, style) {
      const [a, b] =
        members.length > 1 ? members : [members[0] === pair()[0] ? pair()[1] : pair()[0], members[0]];
      const choice = label(a) + " × " + label(b);
      const node = button(
        "",
        () => {
          updateLeft(a, b);
          $("verdict").focus({ preventScroll: true });
          $("pair").scrollIntoView({ block: "nearest" });
        },
        style,
      );
      node.title = t("查看 ", "Inspect ") + choice;

      return node;
    }
    $("report").disabled = arr.length < 2;
  }
  function listing() {
    const roster = $("roster");
    roster.replaceChildren();
    roster.hidden = !isListOpen;
    $("showList").textContent = isListOpen
      ? t("收起清单", "Collapse list")
      : t("文件清单", "List inputs");
    $("showList").setAttribute("aria-expanded", String(isListOpen));
    for (const [i, obj] of list().entries()) {
      const card = el("div", undefined, "member");
      const desc = el("div");
      const meta = obj.data;
      desc.append(el("b", idName(i)));
      const values = [string(meta.version)];
      if (meta.supported)
        values.push(
          string(meta.robot || "?"),
          meta.fps + " fps",
          meta.episodes === null ? "" : number(meta.episodes) + t(" 条轨迹", " episodes"),
        );
      if (obj.commit) values.push(obj.commit);
      desc.append(el("p", values.filter(Boolean).join(" · ")));
      if (meta.issues.length) desc.append(el("p", meta.issues.map(issue).join(" · "), "attention"));
      card.append(desc);
      if (mode === "local") {
        const input = el("input");
        input.type = "text";
        input.placeholder = t("本机代号", "Local alias");
        input.autocomplete = "off";
        input.autocapitalize = "off";
        input.spellcheck = false;
        input.maxLength = 32;
        input.setAttribute("aria-label", label(i) + t(" 的本机代号", " local alias"));
        input.value = obj.alias || "";
        input.oninput = () => {
          obj.alias = input.value.trim();
          desc.firstChild.textContent = idName(i);
          renderPair();
        };
        card.append(input);
      }
      if (mode !== "demo") {
        const remove = button(
          t("移除 ", "Remove ") + label(i),
          () => {
            list().splice(i, 1);
            state[mode] = [0, 1];
            clearReport();
            render();
          },
          "link",
        );
        card.append(remove);
      }
      roster.append(card);
    }
  }
  function refreshErase() {
    $("erase").hidden =
      active || !(inputs.some((k) => sets[k].length) || $("json").value || $("repos").value);
    $("outdated").hidden = mode !== "web" || active || !sets.web.length || lastRead === $("repos").value;
  }
  function render() {
    for (const b of modeBar) {
      const on = b.dataset.mode === mode;
      b.setAttribute("aria-pressed", String(on));
      $(b.dataset.mode).hidden = !on;
    }
    const n = list().length;
    finder.paint(mode === "local" && !active);
    refreshErase();
    $("empty").hidden = !!n || !$("find").hidden;
    $("empty").textContent =
      mode === "web"
        ? t(
            "可先填入三份公开样例。点击读取才会联网。",
            "Try the three public IDs. Only the read button contacts the Hub.",
          )
        : t(
            "一份可查找公开候选。两份起逐项比较。",
            "Use one header to find public candidates, two or more to compare.",
          );
    $("results").hidden = !n;
    $("pending").hidden = !active;
    $("problem").hidden = !$("problem").textContent;
    $("pair").hidden = n < 2;
    $("report").disabled = n < 2;
    for (const id of [
      "marks",
      "compare",
      "notes",
      "roster",
      "groups",
      "summary",
      "action",
      "headline",
      "left",
      "right",
    ])
      $(id).replaceChildren();
    if (n) {
      listing();
      renderGroup();
      renderPair();
      if (n === 1) {
        $("summary").textContent = t(
          "已读 1 份。再添加一份就能比较。",
          "One file ready. Add another to compare.",
        );
      }
    }
  }
  function halt() {
    serial++;
    if (active) active.abort();
    active = null;
    $("pending").hidden = true;
    for (const id of ["go", "add", "choose", "fill", "repos", "json"]) $(id).disabled = false;
  }
  function activate(name) {
    halt();
    clearReport();
    problem();
    announce("");
    mode = name;
    isListOpen = name !== "demo";
    render();
  }
  function initialize() {
    halt();
    finder.pause();
    clearReport();
    problem();
    announce("");
    const token = serial;
    active = new AbortController();
    for (const id of ["go", "add", "choose", "fill", "repos", "json"]) $(id).disabled = true;
    refreshErase();
    $("pending").hidden = false;
    $("results").hidden = true;
    $("empty").hidden = true;
    return token;
  }
  function done(token, fresh, replace = false) {
    if (token !== serial) return;
    halt();
    if (replace) {
      sets[mode] = fresh;
      lastRead = $("repos").value;
    } else sets[mode].push(...fresh);
    if (mode === "local") finder.updated();
    isListOpen = list().length <= 4;
    state[mode] = [0, 1];
    render();
    if (list().length < 2) announce($("summary").textContent);
  }
  function failed(token, key, index) {
    if (token !== serial) return;
    halt();
    problem(
      t("本批第 " + (index + 1) + " 份读取失败。", "Could not load input " + (index + 1) + ". ") +
        errorText(key) +
        (list().length
          ? t(" 保留先前结果，未添加本批。", " Previous results retained. This batch was not added.")
          : ""),
    );
    render();
    if (mode === "local") {
      if (!list().length) {
        finder.pause();
        $("empty").hidden = false;
      }
      $("problem").scrollIntoView({ block: "nearest" });
    }
  }
  async function local(files) {
    if (!files.length) return;
    if (mode !== "local") activate("local");
    if (list().length + files.length > H.LIMIT) {
      problem(errorText("limit"));
      return;
    }
    const token = initialize(),
      fresh = [];
    try {
      for (const f of files) {
        if (token !== serial) return;
        $("progress").textContent =
          t("本机读取中 ", "Reading locally ") + (fresh.length + 1) + " / " + files.length;
        if (f.size > H.MAX) {
          failed(token, "size", fresh.length);
          return;
        }
        const raw = await f.arrayBuffer();
        if (token !== serial) return;
        const doc = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(raw);
        if (raw.byteLength !== f.size) throw Error();
        const result = H.candidate(doc);
        const probe = await HeaderFinder.identify(result, raw).catch(() => null);
        if (token !== serial) return;
        fresh.push({ data: result, probe });
      }
      if (token === serial) $("json").value = "";
      done(token, fresh);
    } catch (e) {
      failed(token, e?.code, fresh.length);
    }
  }
  async function fromHub() {
    if (!WEB || mode !== "web" || active) return;
    let parsed;
    try {
      parsed = PublicInfo.parse($("repos").value);
    } catch (e) {
      problem(errorText(e?.code));
      return;
    }
    if (parsed.length < 2) {
      problem(
        t("请填写至少两个不同的公开数据集或版本。", "Enter at least two public datasets or revisions."),
      );
      return;
    }
    const token = initialize(),
      fresh = [];
    const signal = active.signal;
    try {
      for (const x of parsed) {
        if (token !== serial) return;
        $("progress").textContent =
          t("正在读取 meta/info.json ", "Reading meta/info.json ") +
          (fresh.length + 1) +
          " / " +
          parsed.length;
        const key = x.repo + (x.version === "main" ? "" : "@" + x.version);
        const r = await PublicInfo.get(key, signal, REQUEST_PUBLIC, H);
        fresh.push(r);
      }
      done(token, fresh, true);
    } catch (e) {
      const code = typeof e?.code === "string" ? e.code : "load";
      failed(token, code, fresh.length);
    }
  }
  // End online loader.
  for (const b of modeBar) b.onclick = () => activate(b.dataset.mode);
  for (const b of options) b.onclick = () => updateLeft(0, Number(b.dataset.variant));
  for (const [index, id] of ["left", "right"].entries())
    $(id).onchange = () => {
      const pair0 = pair().slice(),
        v = Number($(id).value);
      if (pair0[1 - index] === v) pair0.reverse();
      else pair0[index] = v;
      updateLeft(...pair0);
    };
  $("swap").onclick = () => updateLeft(pair()[1], pair()[0]);
  $("locale").onclick = () => {
    zh = !zh;
    halt();
    problem();
    clearReport();
    language();
  };
  $("showList").onclick = () => {
    isListOpen = !isListOpen;
    listing();
  };
  $("choose").onclick = () => $("files").click();
  $("files").onchange = () => {
    const files = [...$("files").files];
    $("files").value = "";
    local(files);
  };
  $("add").onclick = () => local([new Blob([$("json").value])]);
  $("go").onclick = fromHub;
  $("fill").onclick = () => {
    $("repos").value = exampleRepo;
    refreshErase();
    problem();
    $("repos").focus();
  };
  for (const field of ["json", "repos"]) $(field).oninput = refreshErase;
  $("stop").onclick = () => {
    halt();
    render();
    announce(t("已停止。", "Stopped."));
  };
  function clearInputs() {
    halt();
    finder.clear();
    clearReport();
    for (const k of inputs) sets[k] = [];
    for (const u of urls) URL.revokeObjectURL(u);
    urls.clear();
    lastRead = "";
    $("json").value = $("files").value = $("repos").value = "";
    problem();
    announce("");
  }
  $("clear").onclick = () => {
    clearInputs();
    render();
  };
  for (const type of ["dragover", "dragenter", "drop"]) {
    document.addEventListener(type, (e) => {
      e.preventDefault();
      if (active || $("preview").open) return;
      if (type === "drop") {
        $("drop").classList.remove("over");
        const files = [...(e.dataTransfer?.files || [])];
        if (files.length) local(files);
      } else if (mode === "local") $("drop").classList.add("over");
    });
  }
  document.addEventListener("dragleave", (e) => {
    if (!e.relatedTarget) $("drop").classList.remove("over");
  });
  $("report").onclick = () => {
    const doc = H.publicSummary(data());
    doc.inputOrder = list().map((_, i) => label(i));
    doc.synthetic = mode === "demo";
    $("dump").textContent = JSON.stringify(doc, null, 2) + "\n";
    $("preview").showModal();
  };
  $("close").onclick = clearReport;
  $("preview").addEventListener("close", () => {
    $("dump").textContent = "";
  });
  $("save").onclick = () => {
    if (!$("preview").open || !$("dump").textContent) return;
    const a = el("a"),
      u = URL.createObjectURL(new Blob([$("dump").textContent], { type: "application/json" }));
    urls.add(u);
    a.href = u;
    a.download = mode === "demo" ? "example-metadata.json" : "metadata-check.json";
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => {
      URL.revokeObjectURL(u);
      urls.delete(u);
    }, 12000);
  };
  window.addEventListener("pagehide", () => {
    clearInputs();
    activate("demo");
  });
  language();
  // Only named sample views are recognized. A fragment can never trigger a request.
  if (location.hash === "#axes") updateLeft(0, 2);
  if (location.hash === "#encoder") updateLeft(0, 1);
  if (location.hash === "#local") activate("local");
  if (location.hash === "#find") finder.launch();
  if (WEB && location.hash === "#public") {
    activate("web");
    $("repos").value = exampleRepo;
    refreshErase();
  }
})();
