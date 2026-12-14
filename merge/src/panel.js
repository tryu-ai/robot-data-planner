// SPDX-License-Identifier: Apache-2.0
"use strict";
function createLookup({ $, el, zhText: t, fmt, issue, number, getRows, openLocal, choose, urls }) {
  const F = HeaderFinder;
  const db = FROZEN_HEADERS;
  const PAGE = 5;
  const keys = ["exact", "possible", "sameBytes"];
  const ids = ["fExact", "fCamera", "fSame"];
  let enabled = false,
    suppressed = false,
    source = "M016",
    selection = 0,
    kind = 0,
    cursor = 0,
    result = null;
  const menu = $("pickSource");
  const chip = (value, txt) => {
    const b = el("div", undefined, "fCount");
    b.append(el("strong", String(value)), el("span", txt));
    return b;
  };
  function resetResults() {
    result = null;
    kind = cursor = 0;
    $("finderResult").hidden = true;
    for (const k of [
      "fCounts",
      "fDecision",
      "fExplain",
      "finderRows",
      "originInfo",
      "findStatus",
      "fPage",
      ...ids,
    ])
      $(k).replaceChildren();
  }
  function pause() {
    resetResults();
    $("find").hidden = true;
    menu.replaceChildren();
  }
  function clear() {
    pause();
    enabled = false;
    suppressed = false;
    source = "M016";
    selection = 0;
    $("findEvidence").open = false;
  }
  function itemCard(r) {
    const card = el("div", undefined, "fItem");
    const body = el("div");
    const a = el("a", r.repo + " ↗");
    a.href = F.link(r);
    a.target = "_blank";
    a.rel = "noreferrer noopener";
    const aliases = r.cameras.map((k) => k.replace(/^observation\.images\./, ""));
    const about = [r.robot, r.fps + " fps", number(r.episodes) + t(" 条轨迹", " episodes")];
    body.append(a, el("p", about.join(" · ")));
    if (aliases.length) body.append(el("p", t("相机键 ", "Camera keys ") + aliases.join(" · "), "fCam"));
    const code = el("code", r.rev.slice(0, 8));
    code.title = r.rev;
    card.append(body, code);
    return card;
  }
  function page() {
    if (!result) return;
    const amounts = keys.map((k) => result[k].length);
    const names = t(
      ["表头相符", "需核对相机", "文件摘要相同"],
      ["Header matches", "Check cameras", "Same file digest"],
    );
    for (const [i, key] of ids.entries()) {
      const tab = $(key);
      tab.hidden = i === 2 && !amounts[i];
      tab.textContent = names[i] + " · " + amounts[i];
      tab.setAttribute("aria-pressed", String(i === kind));
    }
    const rows = result[keys[kind]];
    $("fExplain").textContent = [
      t(
        "通过固定版本的三项表头检查。以下链接指向冻结版本，顺序不代表质量。",
        "Passes three metadata checks at the pinned version. Links open frozen revisions in sample order.",
      ),
      t(
        "这些没有通过检查。忽略相机键与字段的对应关系后，其他条件才相符。即使名字一样也要核对视角、左右、时间同步和标定，切勿自动改名。",
        "These fail the check. They coincide only after dropping the association between camera keys and descriptors. Verify views, sides, synchronization and calibration. Never rename automatically.",
      ),
      t(
        "与输入的表头文件逐字节摘要相同。可能是同一份文件，不代表它们包含相同轨迹。这些条目不会加入下载清单。",
        "Identical header file digests may identify the same input. They say nothing about trajectory duplication. These entries are excluded from the download.",
      ),
    ][kind];
    const pieces = rows.slice(cursor * PAGE, (cursor + 1) * PAGE);
    $("finderRows").replaceChildren(...pieces.map(itemCard));
    if (!pieces.length)
      $("finderRows").append(
        el(
          "p",
          kind === 0
            ? t(
                "本样本中没有其他相符的表头。可逐项比对自己找到的两份文件。",
                "No other matching header in this sample. You can still compare files you found elsewhere.",
              )
            : t("这个类别中没有记录。", "No records in this category."),
          "fEmpty",
        ),
      );
    $("fPager").hidden = rows.length <= PAGE;
    $("fPage").textContent =
      cursor * PAGE + 1 + "–" + (cursor * PAGE + pieces.length) + " / " + rows.length;
    $("fPrev").disabled = cursor === 0;
    $("fNext").disabled = (cursor + 1) * PAGE >= rows.length;
    $("fExport").hidden = kind !== 0 || !amounts[0];
  }
  function draw(probe, sample) {
    if (!probe) {
      $("findStatus").textContent = t(
        "此环境无法计算摘要。可在现代浏览器用离线 HTML 打开，或继续做普通的两两比较。",
        "Digest support unavailable. Open the offline HTML in a modern browser or continue with pair comparison.",
      );
      return;
    }
    result = F.lookup(db, probe);
    const labels = probe.cameras.map((k) => fmt(k.replace(/^observation\.images\./, "")));
    const lead = sample
      ? t("公开样例 · 已排除当前条目", "Public example · selected entry excluded")
      : t("本机文件 · 未发送", "Local file · no upload");
    $("originInfo").textContent = [
      lead,
      fmt(probe.robot),
      probe.fps + " fps",
      ...(labels.length ? [t("相机键 ", "Camera keys ") + labels.join(" · ")] : []),
    ].join("  /  ");
    $("finderResult").hidden = false;
    const { base, robot, action, exact, possible, sameBytes } = result;
    $("fCounts").replaceChildren(
      chip(base, t("候选池", "Reference pool")),
      chip(robot, t("机器人标签相同", "Robot label")),
      chip(action, t("再看帧率和动作名", "Also fps and axes")),
      chip(exact.length, t("其他相符表头", "Other matches")),
    );
    const note = el(
      "strong",
      t("找到 " + exact.length + " 份相符候选", "Other matching headers · " + exact.length),
    );
    let explanation = t(
      "匹配仅限表头，未核对任务和真实场景。",
      "This checks header structure only. Tasks and scenes are unverified.",
    );
    if (possible.length)
      explanation = t(
        "另有 " + possible.length + " 份只有忽略相机键的对应关系后才相符，已另列。",
        possible.length +
          " more only coincide if camera key assignments are ignored. Listed separately.",
      );
    if (sameBytes.length)
      explanation += t(
        " 另列 " + sameBytes.length + " 份摘要相同的表头。",
        " Another " + sameBytes.length + " with the same file digest are separate.",
      );
    $("fDecision").replaceChildren(note, el("p", explanation));
    $("findStatus").textContent = t(
      "已在本机查完，未加载视频。",
      "Checked locally without loading video.",
    );
    page();
  }
  function paint(active = true) {
    const rows = getRows();
    pause();
    if (!active || suppressed || (!enabled && rows.length !== 1)) return;
    $("find").hidden = false;
    if (rows.length) {
      selection = Math.min(selection, rows.length - 1);
      $("sourceCaption").textContent = t("按本地清单选一份", "Choose one local input");
      menu.replaceChildren(
        ...rows.map(
          (x, i) =>
            new Option(
              t("本地 ", "Local ") + String.fromCharCode(65 + i) + " · " + fmt(x.data.version),
              String(i),
            ),
        ),
      );
      menu.value = String(selection);
      const item = rows[selection],
        m = item.data;
      if (!m.supported || m.issues.length) {
        $("findStatus").textContent =
          t("暂不查找。", "Lookup unavailable. ") + m.issues.map(issue).join(" · ");
        return;
      }
      draw(item.probe, false);
    } else {
      $("sourceCaption").textContent = t(
        "选一份公开样例，或添加本地文件",
        "Pick a public example or add your file",
      );
      menu.replaceChildren(...db.map((v) => new Option(v.repo, v.id)));
      menu.value = source;
      draw(
        db.find((v) => v.id === source),
        true,
      );
    }
  }
  function launch() {
    enabled = true;
    suppressed = false;
    openLocal();
    $("findTitle").focus({ preventScroll: true });
    $("find").scrollIntoView({ block: "start" });
  }
  function current() {
    const r = getRows();
    if (r.length) selection = Number(menu.value);
    else source = menu.value;
    paint();
    menu.focus({ preventScroll: true });
  }
  function jump(n) {
    cursor += n;
    page();
    $(ids[kind]).focus({ preventScroll: true });
    $("fTabs").scrollIntoView({ block: "start" });
  }
  $("findLaunch").onclick = launch;
  $("hideFind").onclick = () => {
    pause();
    enabled = false;
    suppressed = true;
    $("empty").hidden = !!getRows().length;
    $("findLaunch").focus();
  };
  $("findFile").onclick = () => choose();
  menu.onchange = current;
  for (const [i, id] of ids.entries())
    $(id).onclick = () => {
      kind = i;
      cursor = 0;
      page();
    };
  $("fPrev").onclick = () => jump(-1);
  $("fNext").onclick = () => jump(1);
  $("fExport").onclick = () => {
    const txt = F.shortlist(result);
    if (!txt || kind !== 0) return;
    const url = URL.createObjectURL(new Blob([txt], { type: "text/plain;charset=utf-8" }));
    urls.add(url);
    const a = el("a");
    a.href = url;
    a.download = "public-header-matches.txt";
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      urls.delete(url);
    }, 12000);
  };
  function updated() {
    selection = Math.max(getRows().length - 1, 0);
    suppressed = false;
  }
  return { pause, paint, clear, launch, updated };
}
