"use strict";
const C = globalThis.Coverage,
  O = globalThis.Orders;
const $ = (s) => document.querySelector(s),
  n = (x) => x.toLocaleString("en-US"),
  bp = (x) => x / 100 + "%";
const inv = O.fromGrid(O.gridRows(db.grid)),
  tiny = O.read(db.small);
const source = "https://github.com/tryu-ai/robot-data-planner";
const pages = ["tools","", "study", "plan"],
  main = $("#main");
let zh = true,
  section = "",
  guess = null,
  pick = null,
  g = { side: "all", unit: "episodes", a: 2000, b: 100 };
let input = { v: inv, p: "20", q: "1", k: "65000" },
  seq = 0;
const lang = (a, b) => (zh ? a : b),
  slug = (id) => "#" + (id ? id + "-" : "") + (zh ? "zh" : "en");
function download(name, value) {
  const b = new Blob(["\ufeff", value], { type: "text/csv;charset=utf-8" });
  const href = URL.createObjectURL(b),
    a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 20000);
}
function bind(id, fn) {
  const el = $(id);
  if (el) el.onclick = fn;
}
function onAll(s, f) {
  document.querySelectorAll(s).forEach((x) => (x.onclick = () => f(x)));
}
function sign(text) {
  return `<div class="kicker"><span class="led"></span>${text}</div>`;
}
function link(id, label, extra = "") {
  return `<a class="btn ${extra}" href="${slug(id)}">${label}<span aria-hidden="true">↗</span></a>`;
}
function tri(a, b, c) {
  return `<div class="tri">${[a, b, c].map(([x, y]) => `<div><b>${x}</b>${y}</div>`).join("")}</div>`;
}
function collar(text, level = "") {
  return `<span class="pill ${level}">${text}</span>`;
}
function reset(v) {
  seq++;
  input = v === tiny ? { v, p: "40", q: "40", k: "50" } : { v, p: "20", q: "1", k: "65000" };
}
function desk(){
  const home=$("#desk");
  home.querySelectorAll("[data-cn]").forEach(e=>{e.textContent=zh?e.dataset.cn:e.dataset.en;});
  $("#splitNote").href = "https://github.com/tryu-ai/robot-data-planner/" + (zh ? "blob/main/overlap/README.zh.md" : "tree/main/overlap");
  home.querySelectorAll("[data-anchor]").forEach(a=>{a.href=slug(a.dataset.anchor);});
  const root=location.protocol==="file:"?"./":"https://tryu-ai.github.io/robot-data-planner/";
  home.querySelectorAll("[data-route]").forEach(a=>{
     const path=a.dataset.route;
     a.href=root+path+(a.dataset.bill?slug(""):(zh?"zh/":"")+(location.protocol==="file:"?"index.html":"")+(a.dataset.end||""));
  });
}
function render() {
  seq++;
  const m = /^#(?:(tools|study|plan)-)?(zh|en)$/.exec(location.hash);
  zh = m ? m[2] === "zh" : navigator.language.startsWith("zh");
  section=m?m[1]||"":"tools";
  main.hidden=section==="tools";$("#desk").hidden=!main.hidden;
  document.documentElement.classList.toggle("tools",main.hidden);
  document.documentElement.lang = zh ? "zh-Hans" : "en";
  document.title =
    lang(
      ["机器人数据检查","80 条能交 50 条吗", "71,907 条实测", "补采计算器"][pages.indexOf(section)],
      ["Check a LeRobot dataset","Can 80 fill 50?", "71,907 episodes", "Order planner"][pages.indexOf(section)],
    ) + " · Robot Data Planner";
  $("#brand").href = slug("tools");
  $("#nav").innerHTML = pages
    .map(
      (id, i) =>
        `<a href="${slug(id)}" ${section === id ? 'aria-current="page"' : ""}>${lang(["数据检查","玩一局", "真实库存", "算补采"][i], ["Tools","Puzzle", "Study", "Planner"][i])}</a>`,
    )
    .join("");
  $("#locale").innerHTML =
    `<a lang="${lang("en", "zh")}" href="#${section ? section + "-" : ""}${lang("en", "zh")}">${lang("EN", "中文")}</a><a class="repo" href="${source}" rel="noreferrer">GitHub ↗</a>`;
  $("#footer").innerHTML =
    `<div><b>Robot Data Planner</b> &nbsp; · &nbsp; ${lang("独立开源项目", "Independent open source")}</div><div><a href="https://tryu-ai.github.io/robot-data-planner/receipt/${lang("zh/", "")}" rel="noreferrer">${lang("核对帧数", "Frame counts")} ↗</a> &nbsp; <a href="https://tryu-ai.github.io/robot-data-planner/merge/${lang("zh/", "")}">${lang("合并前检查","Merge check")} ↗</a> &nbsp; <a href="https://tryu-ai.github.io/robot-data-planner/terms/index.html${slug("")}">${lang("试采账本", "Trial Ledger")} ↗</a> &nbsp; <a href="${source}/blob/main/STUDY.md">${lang("方法与边界", "Methods")}</a> &nbsp; <a href="${source}">GitHub ↗</a></div>`;
  if(section==="tools"){main.replaceChildren();desk();}
  else if (section === "study") study();
  else if (section === "plan") planner();
  else puzzle();
  window.scrollTo(0, 0);
}
function puzzle() {
  const question = lang(
    "上限按交付总量算。每个场地最多占 40%，每个采集员也最多占 40%。",
    "Each site can supply at most 40% of the delivery. The same cap applies to each collector.",
  );
  main.innerHTML = `<div class="hero">
 <div class="pitch">${sign(lang("机器人数据 · 15 秒挑战", "ROBOT DATA  /  15 SEC CHALLENGE"))}
 <h1>${lang("80 条过检，<br>能交 <em>50 条</em>吗？", "80 good clips.<br>Can you ship <em>50?</em>")}</h1>
 <p class="lead">${question}</p>
 <div id="answers"><span>${lang("先看库存，再选一个答案。", "Inspect the stock. Make a call.")}</span>
 <div class="row guesses"><button class="btn light" id="yes">${lang("够，能交 50", "Yes, ship 50")}</button><button class="btn light" id="no">${lang("不够", "No, short")}</button></div></div>
 <section id="feedback" aria-live="polite"></section></div>
 <div class="board"><div class="boardtitle"><div>${collar("01 / 03")} <strong>${lang("库存表", "Stock")}</strong></div><span id="qty"></span></div>
 <div class="pane"><div class="axis">${lang("采集员", "COLLECTOR")} &nbsp; →</div>
 <div id="tiles"></div><div id="guide"></div></div>
 <div id="boardbot"></div></div></div>
 <aside class="under" aria-labelledby="inventoryStart"><div><b id="inventoryStart">${lang("换成真实库存呢？", "Now try real inventory.")}</b><p>${lang("用 71,907 条公开机器人轨迹，算一笔假设订单。", "Test an illustrative order on 71,907 public robot episodes.")}</p></div><div class="actions">${link("study", lang("看结果", "Study"), "light")}${link("plan", lang("算自己的", "Bring CSV"))}</div></aside>
 <aside class="under" aria-labelledby="receiptStart"><div><b id="receiptStart">${lang("收到一批 LeRobot 数据？", "Working with LeRobot v3.0?")}</b><p>${lang("下载前先比表头。交接时，看看同一批索引为什么会有三种总数。", "Compare headers before downloading. Reconcile conflicting counts at handoff.")}</p></div><div class="actions"><a class="btn light" href="https://tryu-ai.github.io/robot-data-planner/merge/${lang("zh/", "")}#find" rel="noreferrer">${lang("找可比数据", "Find candidates")} ↗</a><a class="btn" href="https://tryu-ai.github.io/robot-data-planner/receipt/${lang("zh/", "")}" rel="noreferrer">${lang("核对帧数", "Check counts")} ↗</a></div></aside>`;
  const set = (value) => {
    guess = value;
    pick = null;
    board();
  };
  bind("#yes", () => set(true));
  bind("#no", () => set(false));
  board();
}
function board() {
  const tried = guess !== null,
    played = pick !== null;
  const chosen = tried && (played ? pick % 3 !== 0 && pick < 6 : null);
  const cells = tiny.rows.map((r) => [
    +tiny.left[r.left].slice(1) - 1,
    +tiny.right[r.right].slice(1) - 1,
    r.n,
  ]);
  const ns = Array(9).fill(0),
    used = Array(9).fill(0);
  for (const [i, j, x] of cells) ns[i * 3 + j] = x;
  if (played) ns[pick] += 10;
  const v = {
    ...C.prepare(ns.map((x, i) => ["S" + (1 + Math.floor(i / 3)), "C" + (1 + (i % 3)), x])),
    place: true,
  };
  const o = O.order(v, 4000, 4000, 50);
  v.rows.forEach(
    (r, i) =>
      (used[(+v.left[r.left].slice(1) - 1) * 3 + (+v.right[r.right].slice(1) - 1)] = o.used[i]),
  );
  $("#answers").hidden = tried;
  $("#qty").textContent = n(v.total) + lang(" 条", " clips");
  $(".boardtitle .pill").textContent = played ? "03 / 03" : tried ? "02 / 03" : "01 / 03";
  const bits = ns
    .map((x, i) => {
      const active = pick === i,
        j = i % 3,
        row = Math.floor(i / 3),
        gate = j === 0 || row === 2;
      const dots = Array.from(
        { length: x / 10 },
        (_, i) => `<i class="${active && i === x / 10 - 1 ? "fresh" : ""}"></i>`,
      ).join("");
      return `${j ? "" : `<div class="sideHead">S${row + 1}</div>`}<button class="tile ${!x ? "empty" : ""} ${gate && tried ? "gate" : ""} ${active ? "active" : ""}" data-cell="${i}" ${!tried ? "disabled" : 'aria-pressed="' + active + '"'} aria-label="S${row + 1} C${j + 1} · ${x}${tried ? lang("，试补十条", "; try ten more") : ""}"><span class="dots">${dots}</span><strong>${x || (tried ? "+" : "0")}</strong>${tried ? `<small>${played ? lang("取用 ", "use ") + used[i] : "+10"}</small>` : ""}</button>`;
    })
    .join("");
  $("#tiles").innerHTML =
    `<div class="sideAxis">${lang("场地", "Site")}</div><div>C1</div><div>C2</div><div>C3</div>${bits}`;
  $("#guide").innerHTML = tried
    ? lang(
        "橙边标出受限的 S3 行和 C1 列。每次只试一个格子。",
        "Orange marks row S3 and column C1. Each try replaces the last.",
      )
    : lang(
        "每块代表 10 条。80 条都已单独通过检查。",
        "Each block is 10 clips. All 80 passed individual checks.",
      );
  $("#boardbot").innerHTML = tried
    ? `<b>${lang("按 50 条的配额，最多能用", "Usable toward 50")}</b> <strong>${o.take} / 50</strong>`
    : `<b>${lang("每场地上限 20 条", "20 per site")}</b> &nbsp; + &nbsp; <b>${lang("每人上限 20 条", "20 per collector")}</b>`;
  $("#feedback").innerHTML = tried
    ? `<div class="status">${!played ? (guess ? lang("差 10 条", "Short by 10") : lang("猜对了", "Correct")) : chosen ? lang("刚好够了", "Order filled") : lang("还是差 10 条", "Still 10 short")}</div>
 <p>${lang("原来的每一条都来自 S3 场地或 C1 采集员，两者合计最多占交付量的 80%。不补采的话，连一小单也交不了。", "Every original clip came from site S3 or collector C1. Together they can supply at most 80% of any delivery. Even a smaller order is impossible.")}</p>
 <div class="question">${played ? (chosen ? lang("20 + 20 + 10 = 50。两道限制都满足了。", "20 + 20 + 10 = 50. Both caps met.") : lang("新增的 10 条还在受限行列里，再试一次。", "Those 10 still belong to S3 or C1. Try another cell.")) : lang("只有 10 条补采预算。点一个格子，你会加在哪里？", "You can collect 10 more. Choose a cell. Where should they go?")}</div>
 <div class="actions">${played && chosen ? link("study", lang("挑战真实库存", "Try real stock")) : ""}<button id="again" class="text">${lang("重来", "Restart")} ↺</button></div>`
    : "";
  if (tried) {
    onAll("[data-cell]", (el) => {
      pick = Number(el.dataset.cell);
      board();
      $('[data-cell="' + pick + '"]').focus({ preventScroll: true });
    });
    bind("#again", () => {
      guess = pick = null;
      board();
      $("#yes").focus({ preventScroll: true });
    });
  }
}

function study() {
  const scenarios = db.study.proof.scenarios;
  main.innerHTML = `<div class="intro">${sign(lang("公开库存 / 假设条款", "PUBLIC INVENTORY / ILLUSTRATIVE TERMS"))}
 <h1>${lang("少了 <em>1,578</em> 条，<br>为什么只补 1,172 条？", "Short <em>1,578</em> episodes.<br>Why buy just 1,172?")}</h1>
 <p class="lead">${lang("把 DROID 公开转换版的 71,907 条轨迹都视作合格库存。假设每个来源文件夹最多占交付量的 20%，同一记录日期最多占 1%。", "Assume all 71,907 episodes in a public DROID conversion are eligible. Let each source folder provide at most 20% of the final batch and any one recorded date at most 1%.")}</p></div>
 <article class="paper wide">
 <div class="sideBy"><section><span class="index">01 /</span><h2>${lang("先算库存能交多少", "What ships right now?")}</h2><p>${lang("两条规则单独算，取小值会报 65,102。两条一起算，只能交 63,422。差了 1,680 条。", "Checking each rule separately suggests 65,102. Enforcing both allows 63,422. The gap is 1,680.")}</p>
 <p class="muted">${lang("如果按 71,907 定一次上限，就会选出 65,554 条。交付总量变了，上限也会变。", "Freezing the caps at 71,907 gives 65,554. But a smaller batch also means smaller caps.")}</p></section>
 <div class="graph">${[71907, 70402, 65102, 63422].map((x, i) => `<div class="gline"><span>${lang(["原始库存", "只限日期", "只限来源", "同时满足"][i], ["Inventory", "Date only", "Source only", "Both"][i])}</span><b>${n(x)}</b><div><i style="width:${(100 * x) / 71907}%"></i></div></div>`).join("")}</div></div>
 <div class="divide sideBy"><section><span class="index">02 /</span><h2>${lang("再算 65,000 条的单", "Now target 65,000")}</h2><p>${lang("总量提高到 65,000，单来源上限变成 13,000，单日上限变成 650。旧库存能多用 406 条。", "At 65,000, one source can supply 13,000 and one date can supply 650. That unlocks 406 more existing episodes.")}</p>
 <details><summary>${lang("为什么旧库存最多用 63,828？", "Why cap old stock at 63,828?")}</summary><p>${lang("S12 最多给 13,000 条。其余来源在 D080、D200、D202、D218、D219 五日最多给 3,250 条。其余来源在其余日期一共只有 47,578 条。清单能达到上限。", "S12 can give 13,000. Other sources on D080, D200, D202, D218 and D219 can contribute at most 3,250 together. All other cells outside that row and those dates hold 47,578. The allocation attains the bound.")}</p></details></section>
 <div class="receipt"><span>${lang("保留旧库存", "OLD STOCK")}</span><b>63,828</b><span>${lang("新采合格记录", "NEW RECORDS")}</span><b>+ 1,172</b><strong>${lang("合计", "TOTAL")}</strong><strong>65,000</strong></div></div>
 <div class="divide"><span class="index">03 /</span><h2>${lang("补在哪里，比补多少更关键", "Where to collect the next 1,172")}</h2><p>${lang("换一个来源，再分散到两个新日期。用相同的新增量重算可以独立交付的最大数量。", "Try another source, then spread collection across two fresh dates. Recompute the stand-alone maximum each time.")}</p>
 <div class="tbl"><table><thead><tr><th>${lang("假设新增", "Addition")}</th><th>${lang("最多可交", "Can ship")}</th><th>${lang("距目标", "Short")}</th></tr></thead><tbody>${[
   "asIs",
   "fullOrigin",
   "oneDay",
   "twoDays",
 ]
   .map((k, i) => {
     const val = scenarios[k].deliverNow;
     return `<tr><td>${lang(["保持原状", "S12 · 两天各 586", "S08 · 一天 1,172", "S08 · 两天各 586"][i], ["No new stock", "S12 · 586 × 2 days", "S08 · 1,172 × 1 day", "S08 · 586 × 2 days"][i])}</td><td>${n(val)}</td><td>${n(65000 - val)}</td></tr>`;
   })
   .join("")}</tbody></table></div>
 <p class="muted">${lang("选取 65,000 这个目标时已经知道结果。这里假设能按计划采到合格记录，未考虑排产、授权、重复、合格率、真实客户条款和交易。", "The 65,000 target was picked after seeing the results. This assumes every planned record is available and eligible. No scheduling, rights, deduplication, yield, real customer terms or transaction are implied.")}</p><div class="actions">${link("plan", lang("重算这笔订单", "Recompute"), "dark")}<button class="text" id="dl-example">↓ ${lang("订单清单 CSV", "Plan CSV")}</button></div></div>
 </article>
 <div class="intro short">${sign(lang("反例和灵敏度", "CHECK THE OTHER SETTINGS"))}<h2>${lang("这类误差有多常见？", "How often does the shortcut fail?")}</h2>
 <p>${lang("按轨迹算，40 组假设里只有 6 组出现差额，5 组至少差原库存的 1%。试试改变上限。颜色对应两项单算取小和联合结果的差。", "Counting episodes, only 6 of 40 settings show a gap. Five reach 1% of inventory. Color shows the loss from the tighter separate maximum to the joint maximum.")}</p></div>
 <div class="paper"><div class="actions"><select id="unit" aria-label="${lang("单位", "Units")}"><option value="episodes">${lang("完整轨迹", "Episodes")}</option><option value="frames">${lang("可拆成帧", "Frames")}</option></select><select id="side" aria-label="${lang("子集", "Subset")}">${["all", "success", "failure"].map((s, i) => `<option value="${s}">${lang(["全部", "成功", "失败"][i], ["All outcomes", "Success", "Failure"][i])}</option>`).join("")}</select><button class="text" id="sweep">↓ ${lang("全部 240 组", "240 rows")} CSV</button></div>
 <div class="sideBy chart"><div><div id="grid"></div><p class="muted">${lang("行是来源上限，列是日期上限，格子是差额占原库存的百分比。", "Row = source cap. Column = date cap. Cell = gap as % of available stock.")}</p></div><section id="info" aria-live="polite"></section></div>
 </div>
 <aside class="under"><div><b>${lang("数据边界", "Data boundaries")}</b><p>${lang("NVIDIA Cosmos3-DROID 转换版，13 个来源文件夹，257 个日期字符串。来源不代表真实场地或个人，成功和失败指任务结果。帧可任意拆分时，时长仅为理论上限。", "NVIDIA Cosmos3-DROID conversion. 13 folder labels and 257 date strings. Folders do not identify verified sites or people. Outcomes refer to task completion. Divisible frames only bound duration from above.")}</p><p><a href="https://huggingface.co/datasets/nvidia/Cosmos3-DROID/tree/5c11a20accb11497270a5247a7f1e66ad04c956c">Cosmos3-DROID ↗</a> · <a href="https://arxiv.org/abs/2403.12945">DROID ↗</a> · <a href="${source}/blob/main/plan.md">${lang("原始计划", "Original plan")} ↗</a></p></div></aside>`;
  $("#unit").value = g.unit;
  $("#side").value = g.side;
  $("#unit").onchange = (e) => {
    g.unit = e.target.value;
    matrix();
  };
  $("#side").onchange = (e) => {
    g.side = e.target.value;
    matrix();
  };
  bind("#sweep", () => download("sweep.csv", db.sweep));
  bind("#dl-example", () => {
    const o = O.order(inv, 2000, 100, 65000);
    download("delivery.csv", O.allocation(inv, o.used, o.extra));
  });
  bind(".divide a.btn", () => reset(inv));
  matrix();
}
function matrix() {
  const { origins, dates, rows } = db.study;
  const records = rows.filter((x) => x.unit === g.unit && x.side === g.side);
  const x = records.find((r) => r.a === g.a && r.b === g.b);
  $("#grid").innerHTML = `<span>↓ / →</span>${dates.map((x) => `<b>${bp(x)}</b>`).join("")}${origins
    .map(
      (a) =>
        `<b>${bp(a)}</b>${records
          .filter((r) => r.a === a)
          .map((r) => {
            const gap = (r.hidden * 100) / r.total;
            return `<button class="cell gap${gap >= 5 ? 3 : gap >= 1 ? 2 : gap > 0 ? 1 : 0}" data-a="${r.a}" data-b="${r.b}" aria-label="${bp(r.a)} × ${bp(r.b)} · ${gap.toFixed(3)}%" aria-pressed="${r === x}">${!r.hidden ? "0" : gap < 0.1 ? "‹0.1" : gap.toFixed(1)}</button>`;
          })
          .join("")}`,
    )
    .join("")}`;
  $("#info").innerHTML =
    `<h3>${bp(x.a)} × ${bp(x.b)}</h3><dl>${[x.total, x.leftOnly, x.rightOnly, x.best, x.hidden].map((v, i) => `<dt>${lang(["库存", "只限来源", "只限日期", "一起算", "额外差额"][i], ["Available", "Source only", "Date only", "Both", "Extra loss"][i])}</dt><dd>${n(v)}</dd>`).join("")}</dl>
 <p>${g.unit === "frames" ? lang("每秒 15 帧，理论最多 ", "At 15 fps, at most ") + (x.best / 54000).toFixed(3) + lang(" 小时。", " hours.") : lang("最多可交 ", "At most ") + n(x.best) + lang(" 条完整轨迹。", " complete episodes.")}</p>
 <p class="muted">${lang("只按原库存计算一次上限，选出 ", "A single pass on raw stock picks ") + n(x.initial) + lang("，", ", ") + (x.initialPass ? lang("仍合规。", "within caps.") : lang("超出最终上限。", "over final caps."))}</p>`;
  onAll(".cell", (el) => {
    g.a = Number(el.dataset.a);
    g.b = Number(el.dataset.b);
    matrix();
    $('.cell[aria-pressed="true"]').focus({ preventScroll: true });
  });
}

const F = globalThis.Offers;
function issue(err) {
  const map = {
    size: ["最多 1 MB 或 30,000 行。", "Maximum 1 MB and 30,000 cells."],
    empty: ["没有可用的库存。", "No stock found."],
    header: ["表头不符。请使用示例表头。", "Unexpected header. Use an example header."],
    record: ["记录格式不符。请检查代号和数量。", "Check aliases and positive whole counts."],
    repeated: ["同一组合出现多次，先汇总。", "Duplicate pair. Sum stock by pair first."],
    limit: ["库存合计不得超过十亿。", "Stock cannot exceed a billion units."],
    groups: ["两轴分组合计最多 1,800 个。", "Use at most 1,800 groups across both axes."],
    percent: [
      "上限应为 0.01 到 100，最多两位小数。",
      "Caps must be 0.01 to 100 with up to two decimal places.",
    ],
    target: ["目标应为 1 至十亿的整数。", "Target must be a whole number from 1 to a billion."],
    zero: ["目标太小，至少一项整数上限为零。", "The target rounds at least one allowance to zero."],
    few: [
      "现有第一列分组不够。请增加分组或放宽比例。",
      "Too few first-axis groups. Add groups or adjust caps.",
    ],
    fewRight: [
      "现有采集员不够。请增加人选或放宽比例。",
      "Too few collectors. Add collectors or adjust caps.",
    ],
    offers: [
      "报价格式错误或超过 1,000 行、64 KB。检查表头、代号、数量和单价。",
      "Check quote headers, aliases, counts and prices. Maximum 1,000 offers and 64 kB.",
    ],
    complex: ["报价组合过于复杂，未给出结果。", "Too many price levels. No result."],
  };
  return (
    (err.line ? lang("第 " + err.line + " 行 · ", "Line " + err.line + " · ") : "") +
    lang(...(map[err.code] || ["文件无法读取或计算未完成。", "Could not read or solve."]))
  );
}
function planner() {
  const { v } = input;
  const left = lang(v.place ? "场地" : "来源", v.place ? "Site" : "Origin"),
    right = lang(v.place ? "采集员" : "日期", v.place ? "Collector" : "Day");
  main.innerHTML = `<div class="intro short top">${sign(lang("离线计算 / 无需上传", "LOCAL CALCULATION / NO UPLOAD"))}<h1>${lang("下单前，<em>算一下。</em>", "Before you <em>buy.</em>")}</h1><p>${lang("把已通过单条检查的记录按两个维度汇总。工具只算两种占比上限，按最终交付数量向下取整。", "Group individually eligible units by two attributes. Both percentage caps apply to the final delivery and round down.")}</p></div>
 <div class="paper"><div class="actions stock"><button id="full" class="choice" aria-pressed="${v === inv}">DROID · 71,907</button><button id="mini" class="choice" aria-pressed="${v === tiny}">${lang("谜题", "Puzzle")} · 80</button><label class="file btn dark">${lang("读本地 CSV", "Open local CSV")}<input id="file" type="file" accept=".csv,text/csv"></label><button id="template" class="text">↓ ${lang("当前库存", "Stock")} CSV</button></div>
 <div id="readStatus" role="status"></div>
 <details><summary>${lang("自己的表怎么填？", "What goes in my CSV?")}</summary><p>${lang("只保留汇总数量。先在本地把真实名称换成固定编号，字母后跟 1 至 6 位数字。按下面任一表头填写，每个组合只写一行正整数。不加引号。UTF-8，最多 1 MB、30,000 行数据、两种分组合计 1,800 个，库存总量不超过十亿。", "Use aggregates only. Replace names locally with stable aliases, each a letter plus 1–6 digits. Choose either header. One positive whole count per pair. Unquoted UTF-8, up to 1 MB, 30,000 cells, 1,800 combined groups and a billion total units.")}</p>
 <div class="examples"><code>site,collector,units<br>S1,C2,100<br>S3,C1,20</code><code>origin,day,units<br>S1,D1,100<br>S3,D2,20</code></div>
 <p>${lang("更换库存会清除报价。新文件沿用当前数值，请核对。文件留在本页内存，导出的清单也包含代号和数量。敏感业务请下载单文件离线运行。", "Changing inventory resets quotes. New files keep current settings. Check them. Data stay in tab memory. Exports contain aliases and counts. For sensitive work, download the single HTML file and open offline.")}</p></details>
 <div class="divider"></div><div class="meta" id="input-summary">${collar(v === inv || v === tiny ? lang("示例", "Example") : lang("本地", "Local"))} ${n(v.total)} ${lang("条", "units")} · ${v.left.length} ${left} × ${v.right.length} ${right}</div>
 <div class="controls">${[
   ["p", left + lang("上限 %", " cap %")],
   ["q", right + lang("上限 %", " cap %")],
   ["k", lang("订单数量", "Order size")],
 ]
   .map(
     ([id, name]) =>
       `<label>${name}<input id="${id}" inputmode="${id === "k" ? "numeric" : "decimal"}" maxlength="12" autocomplete="off" spellcheck="false" type="text"></label>`,
   )
   .join(
     "",
   )}<button id="run" class="btn dark">${lang("计算", "Compute")} →</button></div><section id="result" aria-live="polite"></section>
 </div>
 <div class="paper quote"><div class="meta">${collar(lang("可选", "Optional"))}</div><h2>${lang("供应商有报价和限量？", "Have price quotes and limits?")}</h2>
 <p>${lang("考虑限量和单价。买得更多也可能总价更低。价格单位自行统一，例如分。示例单价和可供量均为虚构。", "Buying more can cost less. Minimize price under offer limits. Use one price unit throughout, such as cents. Demo offers and prices are fictitious.")}</p>
 <div class="actions"><label class="btn dark file">${lang("读报价 CSV", "Open quotes CSV")}<input type="file" accept=".csv,text/csv" id="quoteFile"></label>${v === tiny || v === inv ? `<button id="sample" class="choice">${lang("试算虚构报价", "Use demo prices")}</button>` : ""}<button class="text" id="dl-quotes">↓ ${lang("报价模板", "Quote template")} CSV</button><button id="clear" class="text">${lang("清除报价", "Clear offers")}</button></div>
 <details><summary>${lang("报价格式和假设", "Offer format and assumptions")}</summary><div class="examples"><code>${F.header(v)}<br>${v.place ? "S1,C2,300,5" : "S1,N2,300,5"}</code></div>
 <p>${lang(v.place ? "代号 S 和 C 与库存一致，也可增加新场地或新采集员。" : "S 与库存一致，也可增加新来源。用 N1、N2 指明新的日期，同一天沿用相同代号，不能回填旧日期。", v.place ? "Use the same site and collector IDs as in stock. New IDs are allowed." : "Match origin aliases to inventory or add new ones. N1, N2 etc. denote fresh dates. Use the same alias for the same day. No backdating.")}</p>
 <p>${lang("每行是一份独立可叠加的报价，依次是两个代号、最多可买数（正整数，至多十亿）、单价（整数 1 至 999,999）。不含起订量、固定成本、折扣或跨行共享产能。已持有库存的新增成本为零。各行应互不重叠，1,000 行、64 KB 以内。", "Every row adds independent supply. After the two aliases give a limit (1–1 billion) and unit price (1–999,999), both integers. No order minimums, setup costs, discounts or shared capacity. Stock has zero incremental cost. Avoid overlapping offers. At most 1,000 rows and 64 kB.")}</p></details>
 <section id="value" aria-live="polite"></section></div>
 <aside class="under"><div><b>${lang("适用范围", "Scope")}</b><p>${lang("只考虑两项占比。不能判断素材的质量、重复、权利、实际交期或买方是否收货。每条记录须等权。请独立核验后再决策。", "Only two share caps on equally weighted records. Check quality, duplication, rights, lead time and buyer acceptance separately before making decisions.")}</p></div>${link("study", lang("看案例", "Study"), "light")}</aside>
 <aside class="under"><div><b>${lang("准备合并多批 LeRobot 数据？","Combining LeRobot datasets?")}</b><p>${lang("先检查各批的帧率、机器人和特征，确认视频及动作含义后再计入库存。","Check frame rates, robot types and features first. Verify video and action semantics before counting inventory.")}</p></div><a class="btn" href="https://tryu-ai.github.io/robot-data-planner/merge/${lang("zh/", "")}">${lang("合并前检查","Merge check")} ↗</a></aside>
 <aside class="under"><div><b>${lang("按验收时长结算？","Paid only for accepted hours?")}</b><p>${lang("录制、验收、计薪分开算。看看换规则后还能赚多少，第一笔回款前差多少钱。","Compare accepted hours with paid time. Check costs and the gap before the first receipt.")}</p></div><a class="btn" href="https://tryu-ai.github.io/robot-data-planner/terms/index.html${slug("")}">${lang("试采账本", "Trial Ledger")} ↗</a></aside>`;
  for (const id of ["p", "q", "k"]) {
    const node = $("#" + id);
    node.value = input[id];
    node.oninput = () => {
      input[id] = node.value;
      $("#result").replaceChildren();
      $("#value").textContent = lang("参数已更改，请重新计算。", "Inputs changed. Recompute.");
    };
    node.onkeydown = (e) => {
      if (e.key === "Enter") calculate();
    };
  }
  bind("#full", () => {
    reset(inv);
    planner();
  });
  bind("#mini", () => {
    reset(tiny);
    planner();
  });
  bind("#run", calculate);
  bind("#template", () => download("stock.csv", O.csv(v)));
  bind("#dl-quotes", () => download("offers.csv", v.place ? db.miniQuotes : db.quotes));
  bind("#sample", () => {
    input.offers = F.read(v, v === tiny ? db.miniQuotes : db.quotes);
    input.demo = true;
    calculate();
  });
  bind("#clear", () => {
    seq++;
    delete input.offers;
    input.demo = false;
    $("#value").replaceChildren();
  });
  $("#file").onchange = (e) => readLocal(e, false);
  $("#quoteFile").onchange = (e) => readLocal(e, true);
  calculate();
}
async function readLocal(e, isQuote) {
  const control = e.currentTarget,
    f = control.files[0];
  if (!f) return;
  const token = ++seq;
  control.value = "";
  const outlet = isQuote ? "#value" : "#readStatus";
  delete input.offers;
  input.demo = false;
  $("#value").replaceChildren();
  if (!isQuote) $("#result").replaceChildren();
  $(outlet).textContent = lang("正在本地读取…", "Reading locally…");
  try {
    if (f.size > (isQuote ? 64000 : O.MAX)) throw new C.PlanError(isQuote ? "offers" : "size");
    const s = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      await f.arrayBuffer(),
    );
    if (token !== seq) return;
    if (isQuote) {
      input.offers = F.read(input.v, s);
      calculate();
    } else {
      input.v = O.read(s);
      planner();
    }
  } catch (err) {
    if (token !== seq) return;
    $(outlet).textContent =
      issue(err) +
      lang(
        isQuote ? " 未加载报价。" : " 当前仍是之前的库存。",
        isQuote ? " No quotes loaded." : " Previous stock retained.",
      );
  }
}

function calculate() {
  const { v } = input;
  const result = $("#result"),
    offer = $("#value");
  result.replaceChildren();
  offer.replaceChildren();
  try {
    const p = O.percent(input.p),
      q = O.percent(input.q),
      k = O.units(input.k);
    const x = C.solve(v, p, q),
      o = O.order(v, p, q, k);
    const tag = o.need
      ? o.blocker
        ? lang("现有分组下无法补齐", "Blocked with current groups")
        : lang("需补采", "New stock needed")
      : lang("可从库存交齐", "In stock");
    result.innerHTML = `<div class="total">${collar(tag, o.need ? "orange" : "green")}
 ${tri([n(x.best), lang("现货最大交付量", "Max from stock")], [n(o.take), lang("按订单最多用旧货", "Stock usable at target")], [n(o.need), lang("至少要新增", "Minimum new units")])}
 <p>${lang("单独只看一条限制，最大可交 ", "With one cap at a time, maxima are ")}${n(x.leftOnly)} / ${n(x.rightOnly)}${lang("。要交 ", ". To fill ")}${n(k)}${lang("，两项每组限额分别为 ", ", group limits are ")}${n(o.net.f)} / ${n(o.net.g)}.</p>
 ${
   o.blocker
     ? `<p class="warning">${issue(new C.PlanError(o.blocker))} ${lang("下方可用实际报价测试新增分组。", "Test new groups with quotes below.")}</p>`
     : o.need
       ? `<div class="budget"><b>${lang("一种最低补采量方案", "One minimum-volume option")}</b><p>${lang(v.place ? "允许在所有现有场地与采集员间任意搭配。" : "假设现有来源都能在新日期采集，最少需要 " + n(o.days) + " 个新日期。", v.place ? "Assumes every current site and collector can pair up." : "Assumes all origins can collect on fresh dates. Needs at least " + n(o.days) + " new dates.")}</p>
 <div class="rows">${o.extra
   .slice(0, 5)
   .map(
     (r) => `<span>${r.alias} × ${v.place ? r.collector : "NEXT" + r.day} <b>+${n(r.n)}</b></span>`,
   )
   .join("")}</div>
 ${o.extra.length > 5 ? `<p>${lang("清单共 ", "All ")}${n(o.extra.length)}${lang(" 行新增，见下载。", " additions in the CSV.")}</p>` : ""}</div>`
       : ""
 }
 <div class="actions"><button id="stock" class="text">↓ ${lang("现货最大量清单", "Stock maximum")} CSV</button>${o.blocker ? "" : `<button id="delivery" class="btn">↓ ${lang("按订单配单", "Target plan")} CSV</button>`}</div></div>
 <details><summary>${lang("为什么达不到更大数量？", "Why can’t I ship more?")}</summary><p>${lang("交付量变化时，每组上限也会变。每次按当前候选量计算，排除不可能的数量，直到同时满足两条限制。", "Group sizes change with the batch. Recompute quotas at the candidate size. Discard impossible sizes until both caps hold.")}</p>
 <div class="tbl"><table><thead><tr><th>${lang("候选总量", "Try")}</th><th>${lang("可用库存上限", "Stock bound")}</th><th>${lang("下一候选", "Next")}</th></tr></thead><tbody>${x.trail.map((row) => `<tr><td>${n(row.threshold)}</td><td>${n(row.value)}</td><td>${n(row.next)}</td></tr>`).join("")}</tbody></table></div>
 <p>${lang("按订单上限，旧库存可用量不超过以下各项之和。第一组、第二组以及它们之外的所有库存。", "At the requested size, count stock under these first and second group caps, then add all stock outside both.")}</p>
 <b>${o.net.a} × ${n(o.net.f)} + ${o.net.b} × ${n(o.net.g)} + ${n(o.net.between)} = ${n(o.net.value)}</b><p class="muted">${o.net.leftCut.map((i) => v.left[i]).join(", ") || "—"} / ${o.net.rightCut.map((i) => v.right[i]).join(", ") || "—"}</p></details>`;
    bind("#stock", () => download("maximum.csv", O.allocation(v, x.last.selected)));
    bind("#delivery", () => download("plan.csv", O.allocation(v, o.used, o.extra)));
    if (!input.offers) return;
    try {
      const z = F.solve(v, input.offers, p, q, k);
      const supplied = z.counts.slice(v.rows.length);
      const note = collar(
        input.demo ? lang("虚构报价", "Demo offers") : lang("本地报价", "Local offers"),
        input.demo ? "orange" : "",
      );
      offer.innerHTML = `<div class="priced">${note} <b>${input.offers.length} ${lang("份", "rows")}</b>${
        z.fulfilled
          ? tri(
              [n(z.take - z.buy), lang("取自库存", "From stock")],
              [n(z.buy), lang("购买", "Purchase")],
              [n(z.cost), lang("最低总价", "Minimum cost")],
            ) +
            `<div class="tbl"><table><thead><tr><th>${lang("组合", "Pair")}</th><th>${lang("单价", "Price")}</th><th>${lang("采购 / 上限", "Buy / Limit")}</th></tr></thead><tbody>${supplied.map(({ a, b, ticks, qty, limit }) => `<tr><td>${a} · ${b}</td><td>${n(ticks)}</td><td>${n(qty)} / ${n(limit)}</td></tr>`).join("")}</tbody></table></div><button id="buy" class="btn dark">↓ ${lang("最低价配单", "Lowest-cost plan")} CSV</button>`
          : `<p class="warning">${lang("报价不够。按订单限制最多可用 ", "Insufficient offers. Under target caps only ")}${n(z.take)}${lang(" 条，仍缺 ", " available. Still short ")}${n(z.short)}${lang(" 条。这个数量未必能单独交付。", ". A smaller batch could have different limits.")}</p>`
      }</div>`;
      bind("#buy", () => download("purchase-plan.csv", F.csv(v, z)));
    } catch (err) {
      offer.textContent = issue(err);
    }
  } catch (err) {
    result.textContent = issue(err);
    if (input.offers)
      offer.textContent = lang(
        "报价已加载。请修改订单参数。",
        "Offers loaded. Check order settings.",
      );
  }
}
window.addEventListener("hashchange", render);
render();
