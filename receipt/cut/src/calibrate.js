// SPDX-License-Identifier: Apache-2.0
"use strict";

function makeCalibration({ $, L, text, el, pad, sample, save }) {
  const rangeError = L(
    "请输入整数，起始编号从 0 算起，帧数至少 1，末帧最多 #119。",
    "Use integers. Start at 0 or later, request at least one frame and finish at or before #119.",
  );
  const pick = L("点选或拖入一份 MP4", "Choose or drop one MP4");
  let controller = null,
    timer,
    decoded = null,
    shown = null,
    chosen = 0,
    position = 0,
    indices = [];
  const canvases = [$("wantCard"), $("gotCard")];
  const title = (m) =>
    m === 1
      ? L("直接", "Direct")
      : m === 2
        ? L("经 25 fps", "Via 25 fps")
        : L("本机导出", "Local export");
  function updateStatus(message, kind = "") {
    $("testStatus").dataset.kind = kind;
    text("testStatus", message);
  }
  function showSource(i) {
    chosen = i;
    $("useFirst").setAttribute("aria-pressed", String(i === 1));
    $("useSecond").setAttribute("aria-pressed", String(i === 2));
    $("takeSample").hidden = i < 1;
    $("dropCard").classList.toggle("selectedFile", i === -1);
    $("dropCard").querySelector("label").textContent =
      i === -1 ? L("已选本机文件 · 换一份", "Local file selected · Replace") : pick;
  }
  function clearReading() {
    shown = null;
    position = 0;
    indices = [];
    $("readout").hidden = true;
    $("idMap").replaceChildren();
    for (const node of ["atPosition", "testClock", "testDetail", "wantID", "gotID"]) text(node, "");
    for (const c of canvases) c.getContext("2d").clearRect(0, 0, 512, 288);
  }
  function stop() {
    if (controller) controller.abort();
    controller = null;
    clearTimeout(timer);
    clearReading();
    $("cliAdvice").hidden = true;
    $("testFile").value = "";
    decoded = null;
    showSource(0);
    $("dropCard").classList.remove("over");
    updateStatus(L("选一份样片，或读取编号片的导出结果。", "Pick a sample or read your exported card."));
  }
  function setRange(start, n) {
    $("fromID").value = String(start);
    $("howMany").value = String(n);
    redraw();
  }
  function clear() {
    stop();
    $("cardGuide").open = false;
    setRange(30, 30);
  }
  function target() {
    const [start, n] = ["fromID", "howMany"].map((id) =>
      /^\d{1,3}$/.test($(id).value) ? Number($(id).value) : NaN,
    );
    const valid = start >= 0 && n > 0 && start + n <= 120;
    for (const id of ["fromID", "howMany"]) $(id).setAttribute("aria-invalid", String(!valid));
    text(
      "cardTarget",
      valid ? L("预期 ", "Expect ") + pad(start) + " – " + pad(start + n - 1) : rangeError,
    );
    $("cardTarget").classList.toggle("invalid", !valid);
    return valid ? [start, n] : null;
  }
  const want = (k) => (k < shown.requested_frames ? shown.requested_start + k : undefined);
  const actual = (k) => shown.frame_ids[k];
  const label = (v) =>
    v === null ? L("未读出", "Unknown") : v === undefined ? L("无帧", "No frame") : pad(v);
  const mismatch = (k) => want(k) !== actual(k);
  const info = (k) =>
    L(
      "位置 " + k + "，应有 " + label(want(k)) + "，读到 " + label(actual(k)),
      "Index " + k + ", expected " + label(want(k)) + ", read " + label(actual(k)),
    );
  function select(k, moveFocus = false) {
    const list = $("idMap").children;
    if (k < 0 || k >= list.length) return;
    const old = list[position];
    if (old) {
      old.tabIndex = -1;
      old.removeAttribute("aria-current");
    }
    position = k;
    const selected = list[k];
    selected.tabIndex = 0;
    selected.setAttribute("aria-current", "true");
    if (moveFocus) selected.focus();
    text("atPosition", info(k));
    for (const [i, v] of [want(k), actual(k)].entries()) {
      const c = canvases[i],
        ctx = c.getContext("2d");
      text(i ? "gotID" : "wantID", label(v));
      ctx.clearRect(0, 0, 512, 288);
      if (Number.isInteger(v)) ctx.putImageData(new ImageData(FrameCard.frame(v), 512, 288), 0, 0);
      else {
        ctx.font = "bold 96px monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = "#fffefa";
        ctx.fillText(v === null ? "?" : "–", 256, 175);
      }
    }
    $("testduo").classList.toggle("mismatch", mismatch(k));
  }
  function map() {
    const list = $("idMap"),
      total = Math.max(shown.actual_frames, shown.requested_frames);
    for (let k = 0; k < total; k++) {
      const x = actual(k);
      const node = el("button", x == null ? (x === null ? "?" : "–") : String(x).padStart(3, "0"));
      node.title = info(k);
      node.setAttribute("aria-label", node.title);
      node.tabIndex = -1;
      if (mismatch(k)) {
        node.className = x === null ? "unknown" : "unexpected";
        indices.push(k);
      }
      node.onclick = () => select(k);
      node.onkeydown = (event) => {
        const action = { ArrowLeft: k - 1, ArrowRight: k + 1, Home: 0, End: total - 1 };
        if (Object.hasOwn(action, event.key)) {
          event.preventDefault();
          select(action[event.key], true);
        }
      };
      list.append(node);
    }
    $("nextIssue").hidden = indices.length < 2;
    select(shown.unreadable[0] ?? shown.first_difference ?? 0);
  }
  function complete(out) {
    if (out.status === "unreadable")
      return L(
        out.unreadable.length + " 帧未读出，无法判断是否缺帧。",
        "Unreadable frames (" + out.unreadable.length + "). Missing IDs unknown.",
      );
    if (out.status === "match")
      return L("编号、顺序、时间均符合目标。", "All IDs, order and timestamps match.");
    if (out.status === "timing")
      return out.actual_frames === 1
        ? L("编号一致。只有一帧，无法确认间隔。", "ID matches. One frame cannot confirm cadence.")
        : L("编号顺序一致，时间需复核。", "Correct IDs. Review timestamps.");
    if (out.missing.length > 2 && out.repeated.length > 2 && !out.outside.length) {
      const m = out.missing.length,
        r = out.repeated.length;
      text(
        "testDetail",
        L("缺少 ", "Missing ") + out.missing.slice(0, 8).map(pad).join(" ") + (m > 8 ? " …" : ""),
      );
      return L(m + " 个编号缺失，" + r + " 个编号重复。", m + " IDs missing, " + r + " repeated.");
    }
    const tags = [];
    for (const [arr, z, e] of [
      [out.missing, "缺少", "Missing"],
      [out.repeated, "重复", "Repeated"],
      [out.outside, "超出目标", "Outside"],
    ]) {
      if (arr.length)
        tags.push(L(z, e) + " " + arr.slice(0, 3).map(pad).join(" ") + (arr.length > 3 ? " …" : ""));
    }
    return tags.length
      ? tags.join(" · ")
      : L("编号都在，顺序有变。", "All IDs present, different order.");
  }
  function redraw() {
    const goal = target();
    if (!decoded) return;
    clearReading();
    if (!goal) {
      updateStatus(rangeError, "warn");
      return;
    }
    shown = ExportCard.assess(decoded.ids, ...goal, decoded.clock);
    updateStatus(title(chosen) + "  /  " + complete(shown), shown.status === "match" ? "ok" : "warn");
    text(
      "testClock",
      L(
        "实际 " + shown.actual_frames + " 帧 · 目标 " + shown.requested_frames + " 帧 · ",
        shown.actual_frames + " received · " + shown.requested_frames + " expected · ",
      ) + (shown.clock_30fps ? L("从零起 30 fps", "30 fps from zero") : L("时间需复核", "Review clock")),
    );
    $("readout").hidden = false;
    map();
  }

  function failure(key) {
    const reasons = {
      cancel: L("读取已停止。", "Read stopped."),
      timeout: L("读取超时。可试试离线脚本。", "Timed out. Try the command line reader."),
      support: L("此浏览器不支持所需的 H.264 解码。", "H.264 WebCodecs decoding unavailable here."),
      codec: L("只支持 avc1 格式的 H.264。", "Use avc1 H.264."),
      shape: L(
        "请用 16∶9、宽 256–1920、最多 240 帧的测试片。",
        "Use a 16∶9 card at width 256–1920, up to 240 frames.",
      ),
      size: L("文件应在 32 MiB 以内且包含视频。", "Use a nonempty MP4 up to 32 MiB."),
      order: L("无法核对解码顺序。", "Cannot confirm presentation order."),
      one: L("请只选一份 MP4。", "Choose just one MP4."),
    };
    const label = chosen ? title(chosen) + "  /  " : "";
    if (chosen === -1) showSource(0);
    clearReading();
    decoded = null;
    updateStatus(
      label +
        (reasons[key] ||
          L(
            "未能核对。请用无分片的 H.264 测试片。",
            "No verdict. Try an unfragmented H.264 test export.",
          )),
      "warn",
    );
    $("cliAdvice").hidden = key === "one";
  }
  async function begin(file, i) {
    stop();
    if (!file) {
      failure("one");
      return;
    }
    showSource(i);
    if (i > 0) setRange(30, 30);
    updateStatus(title(i) + L(" · 正在本机解码…", " · Reading locally…"));
    const run = new AbortController();
    controller = run;
    timer = setTimeout(() => {
      if (controller === run) {
        run.abort();
        controller = null;
        failure("timeout");
      }
    }, 20000);
    try {
      const result = await ExportCard.decode(file, run.signal);
      if (controller !== run) return;
      decoded = result;
      redraw();
    } catch (e) {
      if (controller === run) failure(e?.key ?? e?.reason);
    } finally {
      if (controller === run) {
        controller = null;
        clearTimeout(timer);
      }
    }
  }
  const load = (i) => begin(sample("export", String(i)), i);
  $("useFirst").onclick = () => load(1);
  $("useSecond").onclick = () => load(2);
  $("forget").onclick = clear;
  $("nextIssue").onclick = () => {
    if (indices.length) select(indices.find((k) => k > position) ?? indices[0]);
  };
  $("getCard").onclick = () => save(sample("A", "source"), "video/mp4", "A-source.mp4");
  $("takeSample").onclick = () => {
    if (chosen > 0) save(sample("export", String(chosen)), "video/mp4", "export-" + chosen + ".mp4");
  };
  $("cardReport").onclick = () => {
    if (shown) save(JSON.stringify(shown, null, 2) + "\n", "application/json", "cut-check-card.json");
  };
  for (const id of ["howMany", "fromID"]) $(id).oninput = redraw;
  $("fullCard").onclick = () => setRange(0, 120);
  $("oneSecond").onclick = () => setRange(30, 30);
  const pickFiles = async (files) => {
    const section = $("testStatus");
    await begin(files?.length === 1 ? files[0] : null, -1);
    // If the file picker is below the result, take the user back to the readout.
    if ($("test").hidden || controller || !section.dataset.kind) return;
    const rect = section.getBoundingClientRect();
    if (rect.y < 0 || rect.bottom > window.innerHeight) {
      section.focus({ preventScroll: true });
      section.scrollIntoView({ block: "start" });
    }
  };
  $("testFile").onchange = (event) => pickFiles(event.target.files);
  const drop = $("dropCard");
  drop.ondragover = (e) => {
    e.preventDefault();
    drop.classList.add("over");
  };
  drop.ondragleave = () => drop.classList.remove("over");
  drop.ondrop = (e) => {
    e.preventDefault();
    drop.classList.remove("over");
    pickFiles(e.dataTransfer.files);
  };
  return { clear, open: () => load(2) };
}
