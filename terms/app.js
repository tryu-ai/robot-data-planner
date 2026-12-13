"use strict";
const T = globalThis.Trial,
  $ = (s) => document.querySelector(s),
  main = $("#main");
const source = "https://github.com/tryu-ai/robot-data-planner";
const inventory = "https://tryu-ai.github.io/robot-data-planner/";
const dataCard =
  "https://huggingface.co/datasets/mcobzarenco/community_curated_v0/blob/a9f652f4df65eb096ba9f96d325e27a3a089cb06/README.md";
let zh = true,
  study = false,
  rule = "a",
  mode = "daily",
  advance = "0",
  page = 0,
  seq = 0,
  rate = 60,
  score = 7,
  trial = "keep",
  detail = "opus";
const blank = () => ({
  price: "40",
  labor: "20",
  extra: "4",
  setup: "600",
  buffer: "5000",
  lag: "14",
});
let args = blank(),
  book = T.parse(db.example),
  example = true;
const l = (x, y) => (zh ? x : y);
const num = (x) => x.toLocaleString("en-US");
function amount(x) {
  const [a, b] = T.format(x, !!book.seconds).split(".");
  return (a === "-0" ? "-0" : num(+a)) + (b === "00" ? "" : "." + b);
}
const unitName = () => (book.seconds ? l("秒", "seconds") : l("分钟", "minutes"));
const priceDisplay = (x) =>
  num(Math.floor(x / 100)) + (x % 100 ? "." + String(x % 100).padStart(2, "0") : "");
const signed = (x) => (x > 0 ? "+" : "") + amount(x);
const hours = (t) =>
  (t / (book.seconds ? 3600 : 60)).toLocaleString("en-US", {
    maximumFractionDigits: book.seconds ? 4 : 2,
  });
const pct = (a, b) => (b ? ((100 * a) / b).toFixed(1) + "%" : "—");
const when = (d) =>
  d === null
    ? l("未超", "None")
    : d === 0
      ? l("开工前", "Setup")
      : l("第 " + d + " 天", "Day " + d);
const bind = (s, fn) => {
  if ($(s)) $(s).onclick = fn;
};
const bindAll = (s, fn) =>
  document.querySelectorAll(s).forEach((el) => (el.onclick = () => fn(el)));
const heading = (k, h, p) =>
  `<div class="intro short"><div class="kicker"><span class="led"></span>${k}</div><h1>${h}</h1><p>${p}</p></div>`;
function download(name, s) {
  const url = URL.createObjectURL(new Blob(["\ufeff", s], { type: "text/csv;charset=utf-8" })),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 20000);
}
function recordsCsv(v) {
  return (
    [Object.keys(v[0]).join(","), ...v.map((x) => Object.values(x).join(","))].join("\n") + "\n"
  );
}
function show() {
  seq++;
  const hit = /^#(study-)?(zh|en)$/.exec(location.hash);
  study = !!hit?.[1];
  zh = hit ? hit[2] === "zh" : navigator.language.startsWith("zh");
  const lang = l("zh", "en");
  document.documentElement.lang = l("zh-Hans", "en");
  document.title =
    (study ? l("换验收规则的代价", "The cost of review changes") : l("试采账本", "Trial Ledger")) +
    " · Can It Ship?";
  $("#brand").href = inventory + "#" + lang;
  $("#nav").innerHTML =
    `<a ${study ? "" : 'aria-current="page"'} href="#${lang}">${l("试采账本", "Ledger")}</a><a ${study ? 'aria-current="page"' : ""} href="#study-${lang}">${l("换规则", "Study")}</a>`;
  $("#locale").innerHTML =
    `<a href="#${study ? "study-" : ""}${l("en", "zh")}">${l("EN", "中文")}</a><a class="repo" href="${source}">GitHub ↗</a>`;
  $("#footer").innerHTML =
    `<div>Trial Ledger &nbsp; · &nbsp; <a href="${inventory}#plan-${lang}">${l("回到补采配单", "Order planner")} ↗</a></div><div><a href="${source}/tree/main/terms">${l("数据、假设和源码", "Methods & code")}</a> · <a href="${dataCard}">Community Curated v0 ↗</a></div>`;
  if (study) analysisPage();
  else ledger();
  scrollTo(0, 0);
}
function issue(x) {
  const errors = {
    size: ["只接受 1 至 5,000 行数据，最大 500 KB。", "Use 1 to 5,000 rows, up to 500 kB."],
    cuts: [
      "区间表不符合要求。请检查批次、时间、标签和起止秒数。",
      "Check batch, times, rule and interval boundaries.",
    ],
    header: ["表头不对，请按模板填写。", "Use the exact template header."],
    row: ["需要六个非负整数，首列从 1 开始。", "Use six whole numbers and start days at 1."],
    paid: [
      "在场计薪时间要大于零且不少于记录时长，日期编号最多 3650。",
      "Use a positive paid duration at least as long as recorded time. Day limit is 3,650.",
    ],
    overlap: [
      "两边均通过的时长不能超过任一方，取并集不能大于记录时长。",
      "Overlap must fit both accepted totals. The union cannot exceed recorded time.",
    ],
    volume: ["最多一千万分钟或九千万秒。", "Limit 10 million minutes or 90 million seconds."],
    money: [
      "检查金额。小时价至多 100,000，开工、预收与周转金额至多 100,000,000。非负、最多两位小数，验收报价须大于零。",
      "Use nonnegative amounts up to 100,000 per hour or 100,000,000 for setup, advance and buffer, with up to two decimals. Price must be positive.",
    ],
    lag: ["回款天数为 0 至 365 的整数。", "Use a payment delay from 0 to 365 whole days."],
  };
  return (
    (x.line ? l("第 " + x.line + " 行 · ", "Line " + x.line + " · ") : "") +
    l(...(errors[x.code] || ["未能读取或计算。", "Could not read or compute."]))
  );
}
function ledger() {
  const first =
    example && rule === "a" && mode === "daily" && JSON.stringify(args) === JSON.stringify(blank())
      ? l(
          "一单能赚 <em>840</em>，<br>第 4 天却没钱了？",
          "Earn <em>840</em> on the job.<br>Run out on day 4?",
        )
      : l("试采之后，<em>要扩量吗？</em>", "After a pilot, <em>scale up?</em>");
  main.innerHTML = `<div class="leadblock">${heading(l("试采账本 / 本地计算", "TRIAL LEDGER / OFFLINE"), first, example ? l("六天的虚构订单。按在场时间付钱，按验收时间收钱。切换验收规则，再把回款从 14 天改成 2 天。", "A fictional six-day order. Pay for time worked. Get paid for time accepted. Switch the rule, then try a 2-day payment delay.") : l("下方为本次在浏览器内打开的汇总时长。请先核对单价、成本、付款口径和天数。", "This tab is using your duration totals. Check price, costs, timing and payment assumptions."))}
 <div class="actions tools"><label class="btn file">${l("用自己的 CSV", "Open CSV")}<input type="file" id="file" accept=".csv,text/csv"></label><button class="text" id="sample">↓ ${l("示例", "Example")} CSV</button><button class="text" id="cuts">↓ ${l("区间模板", "Intervals")} CSV</button><button class="text" id="reset">${l("清空并还原", "Reset")} ↺</button></div></div>
 <div id="notice" role="alert"></div>
 <div class="paper topcard">
 <div class="bar"><span id="tag" class="pill">${example ? l("虚构示例", "Fictional example") : l("本地数据", "Local totals")}</span><div class="actions"><button class="choice" data-rule="a">${l("规则 A", "Rule A")}</button><button class="choice" data-rule="b">${l("规则 B", "Rule B")}</button></div></div>
 <div id="dash" aria-live="polite"></div>
 <div class="delay settlement"><strong>${l("付款方式", "Payment")}</strong><button class="choice" data-mode="daily">${l("逐日回款", "Per day")}</button><button class="choice" data-mode="final">${l("整单结算", "One settlement")}</button><label id="advanceLabel" hidden>${l("开工前实收预付款", "Advance before setup")}<input type="text" autocomplete="off" inputmode="decimal" maxlength="14" id="advance"></label></div>
 <div class="delay spacing"><strong>${l("回款间隔", "Paid after")}</strong>${[0, 2, 7, 14, 30].map((x) => `<button class="choice" data-delay="${x}">${x} ${l("天", "d")}</button>`).join("")}</div>
 <div class="financial">${Object.keys(args)
   .map(
     (k, i) =>
       `<label>${l(["每验收小时收入", "每计薪小时人力", "每计薪小时杂费", "开工前一次支出", "可用周转金", "回款间隔（天）"][i], ["Per accepted h", "Labor / paid h", "Other / paid h", "Upfront cost", "Cash available", "Delay (days)"][i])}<input type="text" id="${k}" autocomplete="off" inputmode="${k === "lag" ? "numeric" : "decimal"}" maxlength="14"></label>`,
   )
   .join("")}</div>
 <p id="flowNote" class="muted"></p>
 </div>
 <div id="detail"></div>
 <article class="paper"><div class="bar"><h2>${l("一行一批", "One row per batch")}</h2><span id="rows"></span></div>
 <p>${l("同一批记录用两套规则判断。可直接改数或在顶部导入 CSV。下表的时长单位为", "Review the same work under two rules. Edit directly or open a CSV above. Time unit in table")} <b>${unitName()}</b></p>
 <div id="sheet"></div><div class="actions"><button id="more" class="choice">+ ${l("加一行", "Add row")}</button><button id="save" class="text">↓ ${l("当前记录", "Current rows")} CSV</button></div>
 <details id="instructions"><summary>${l("字段、限制和隐私", "Columns, limits and privacy")}</summary><code>${T.HEADER}<br>1,600,540,420,330,280<br>${T.SECOND}<br>1,600,540,420,330,280</code>
 <p>${l("首列为相对工作日编号 1–3650，可重复。后面按表头统一用分钟或秒，依次是计薪、录下、按 A 接受、按 B 接受、两种规则接受的同一段时间。若只有一套规则且知道接受时长，最后三列都填这一数值。若有两套规则但不知道交集，不能假定是较小者。", "Day is a relative work day 1–3,650. Multiple rows per day are fine. Then give paid, recorded, accepted A, accepted B and accepted by both on the same intervals, in minutes or seconds, as specified in the header. With one known rule repeat its accepted duration in the last three columns. With two rules you must know the overlap.")}</p>
 <p>${l("也可以读区间模板。每个独立批次用唯一的 B 加正整数编号，每行重复工作日、整批计薪秒数和记录秒数。A 或 B 的通过区间包含起点、不含终点。相同批次内自动合并重叠区间，再取交集。两边都无通过片段时只填一行 none,0,0。导出仅保留汇总秒数。", "You can also open the intervals template. Use one B plus a positive integer per unique batch. Repeat day, paid seconds and recorded seconds on each row. A and B ranges include the start and exclude the end. Overlap is merged within a batch. If neither rule accepts anything use one none,0,0 row. Export retains only totals in seconds.")}</p><p>${l("请先去掉重叠录制和多机位重复计数。假设记录时长不超过计薪时长。仅接受整数、UTF-8、无引号或空格。最多 5,000 行，500 KB，合计 1,000 万计薪分钟或 9,000 万计薪秒。输入不上传，不储存到浏览器。公开托管服务会收到常规访问请求。敏感数据请使用下载的单文件离线计算。", "Deduplicate overlap and simultaneous camera views first. Recorded time must fit paid time. Use whole numbers, UTF-8 without quotes or spaces. Limit 5,000 rows, 500 kB and ten million paid minutes or 90 million paid seconds. Inputs stay in tab memory. Hosted visits have normal request logs. For sensitive work use the downloaded HTML offline.")}</p>
 </details></article>
 <aside class="under"><div><b>${l("同一批 50,592 条模型判断，改规则影响多大？", "What changes across 50,592 model judgments?")}</b><p>${l("独立的公开数据复算，不使用你的账本。", "A separate replay with public data. Your workbook stays separate.")}</p></div><a class="btn" href="#study-${l("zh", "en")}">${l("看实测", "See study")} ↗</a></aside>`;
  for (const k of Object.keys(args)) {
    const x = $("#" + k);
    x.value = args[k];
    x.oninput = () => {
      args[k] = x.value;
      update();
    };
  }
  bindAll("[data-rule]", (el) => {
    rule = el.dataset.rule;
    update();
  });
  bindAll("[data-mode]", (el) => {
    mode = el.dataset.mode;
    update();
  });
  $("#advance").value = advance;
  $("#advance").oninput = () => {
    advance = $("#advance").value;
    update();
  };
  bindAll("[data-delay]", (el) => {
    args.lag = el.dataset.delay;
    $("#lag").value = args.lag;
    update();
  });
  bind("#cuts", () => download("cuts.csv", db.cuts));
  bind("#sample", () => download("example.csv", db.example));
  bind("#reset", () => {
    seq++;
    book = T.parse(db.example);
    args = blank();
    mode = "daily";
    advance = "0";
    page = 0;
    rule = "a";
    example = true;
    ledger();
    scrollTo(0, 0);
  });
  bind("#more", () => {
    if (book.length >= 5000) return;
    book.push({
      day: Math.min(3650, 1 + Math.max(0, ...book.map((x) => Number(x.day) || 0))),
      paid: book.seconds ? 3600 : 60,
      recorded: 0,
      a: 0,
      b: 0,
      both: 0,
    });
    editBook();
    page = Math.floor((book.length - 1) / 10);
    sheet();
    update();
  });
  bind("#save", () => {
    if (!$("#save").disabled) download("inputs.csv", T.csv(book));
  });
  $("#file").onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    const token = ++seq;
    try {
      if (f.size > T.MAX) throw new T.Invalid("size");
      const v = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        await f.arrayBuffer(),
      );
      if (seq !== token) return;
      book = globalThis.Segments.load(v);
      example = false;
      page = 0;
      ledger();
    } catch (err) {
      if (seq !== token) return;
      $("#notice").textContent = issue(err) + l(" 仍显示之前的数据。", " Previous rows retained.");
    }
  };
  sheet();
  update();
}
function editBook() {
  seq++;
  if (!example) return;
  example = false;
  $("#tag").textContent = l("已编辑", "Edited");
  $(".leadblock .intro h1").innerHTML = l(
    "试采之后，<em>要扩量吗？</em>",
    "After a pilot, <em>scale up?</em>",
  );
  $(".leadblock .intro p").textContent = l(
    "正在对比编辑后的时长。输入仅保存在本页内存。",
    "Comparing edited times. Values stay in this tab.",
  );
}
function sheet() {
  const count = Math.ceil(book.length / 10);
  page = Math.min(count - 1, Math.max(page, 0));
  const head = l(
    ["天", "计薪", "录下", "A 通过", "B 通过", "都通过"],
    ["Day", "Paid", "Rec", "A", "B", "Both"],
  );
  $("#rows").textContent = book.length + l(" 批", " batches");
  $("#sheet").innerHTML =
    `<div class="editor"><div class="labels">${head.map((a) => `<b>${a}</b>`).join("")}<span></span></div>${book
      .slice(10 * page, 10 * page + 10)
      .map((x, j) => {
        const i = page * 10 + j;
        return `<div class="batch">${["day", "paid", "recorded", "a", "b", "both"].map((k, h) => `<label><span>${head[h]}</span><input type="text" maxlength="8" inputmode="numeric" autocomplete="off" data-i="${i}" data-k="${k}" aria-label="${head[h]} · ${i + 1}"></label>`).join("")}<button class="choice" data-rm="${i}" ${book.length === 1 ? "disabled" : ""} aria-label="${l("删掉第 ", "Remove ")}${i + 1}${l(" 行", "")}">×</button></div>`;
      })
      .join(
        "",
      )}</div>${count > 1 ? `<div class="actions steps"><button id="prev" class="choice" ${!page ? "disabled" : ""}>←</button>${page + 1} / ${count}<button id="next" class="choice" ${page + 1 === count ? "disabled" : ""}>→</button></div>` : ""}<div id="msg" role="alert"></div>`;
  for (const x of document.querySelectorAll("[data-i]")) {
    const { i, k } = x.dataset;
    x.value = book[i][k];
    x.oninput = () => {
      editBook();
      book[i][k] = x.value;
      update();
    };
  }
  bindAll("[data-rm]", (el) => {
    if (book.length > 1) {
      book.splice(+el.dataset.rm, 1);
      editBook();
      sheet();
      update();
    }
  });
  bind("#prev", () => {
    page--;
    sheet();
    update();
  });
  bind("#next", () => {
    page++;
    sheet();
    update();
  });
  $("#more").disabled = book.length >= 5000;
}

function three(parts) {
  return `<div class="tri">${parts.map(([label, v, col = ""]) => `<div><b class="${col}">${v}</b>${label}</div>`).join("")}</div>`;
}
function graph(ledger, o) {
  const rows = ledger.events,
    W = 640,
    H = 170,
    plotW = W - 18,
    plotH = H - 20;
  const points = rows.flatMap((e) => [
    [e.day, e.before + o.buffer],
    [e.day, e.after + o.buffer],
  ]);
  const max = Math.max(6000, o.buffer, ...points.map((x) => x[1])),
    min = Math.min(0, ...points.map((x) => x[1])),
    end = rows.at(-1).day;
  const sx = (d) => 9 + (d / end) * plotW,
    sy = (y) => 10 + (plotH * (max - y)) / (max - min),
    f = (x) => x.toFixed(2);
  let path = `M9 ${f(sy(o.buffer))}`;
  for (const [day, v] of points) path += `H${f(sx(day))}V${f(sy(v))}`;
  const bottom = sy(o.buffer - ledger.peak),
    zero = sy(0);
  return `<div class="chartbox"><div class="bar"><span>${l("周转金余额", "Remaining cash")}</span><b>${l("最低 ", "Low ")}${amount(o.buffer - ledger.peak)}</b></div>
 <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${l("每天先付款后的余额变化", "Cash after each payment and receipt")}">
 <rect x="0" y="${f(zero)}" width="640" height="${f(H - zero)}" fill="#61393d" opacity=".65"/>
 <path d="M0 ${f(zero)}H640" stroke="#ffb483" stroke-dasharray="6 5" stroke-width="2"/>
 <path d="${path}" stroke="#d9fa80" stroke-linecap="round" stroke-linejoin="round" fill="none" stroke-width="3"/>
 <circle cx="${f(sx(ledger.peakDay))}" cy="${f(bottom)}" r="6" fill="#ffb483" stroke="#1d2331" stroke-width="2"/>
 </svg>
 <div class="bar"><span>${when(0)}</span><span>${l("虚线 = 0", "Dashed = 0")}</span><span>${when(end)}</span></div></div>`;
}
function update() {
  const final = mode === "final";
  for (const x of document.querySelectorAll("[data-mode]"))
    x.setAttribute("aria-pressed", x.dataset.mode === mode);
  $("#advanceLabel").hidden = !final;
  $("#flowNote").textContent =
    (final
      ? l(
          "第 0 天先收固定预付款，再付开工费。最后一个工作日加上回款间隔后，整单收余款，多收则退。验收和开票时间一并计入间隔，天数按自然日。",
          "Receive a fixed advance before setup on day 0. Settle once after the last work day. Deduct the advance or refund any excess. Include review and invoicing in the calendar-day delay.",
        )
      : l(
          "第 0 天付开工费。每个工作日先支付当天费用，再收当日到期款。每批回款间隔从该批工作日算。",
          "Pay setup on day 0. Pay each day's costs before collecting receipts due that day. Count delay from each work day.",
        )) +
    l(
      "金额统一用同一币种。只含列出的直接成本，未计税费、融资、坏账等。",
      " Use one currency. Listed costs only. Excludes taxes, financing and defaults.",
    );
  for (const x of document.querySelectorAll("[data-rule]"))
    x.setAttribute("aria-pressed", x.dataset.rule === rule);
  for (const x of document.querySelectorAll("[data-delay]"))
    x.setAttribute("aria-pressed", x.dataset.delay === args.lag);
  const dash = $("#dash"),
    detail = $("#detail");
  dash.replaceChildren();
  detail.replaceChildren();
  $("#save").disabled = true;
  $("#msg").textContent = "";
  let z, o;
  try {
    const numeric = book.every((row) =>
      Object.values(row).every((x) => /^\d{1,8}$/.test(String(x))),
    );
    if (!numeric)
      throw new T.Invalid(
        "row",
        book.findIndex((row) => Object.values(row).some((x) => !/^\d{1,8}$/.test(String(x)))) + 2,
      );
    const fixed = T.parse(T.csv(book));
    $("#save").disabled = false;
    o = T.settings({ ...args, mode, advance: mode === "final" ? advance : "0" }, !!book.seconds);
    z = T.analyze(fixed, o);
  } catch (err) {
    $("#msg").textContent = dash.textContent = issue(err);
    return;
  }
  if (example) {
    $(".leadblock h1").innerHTML =
      rule === "a" && mode === "daily" && JSON.stringify(args) === JSON.stringify(blank())
        ? l(
            "一单能赚 <em>840</em>，<br>第 4 天却没钱了？",
            "Earn <em>840</em> on the job.<br>Run out on day 4?",
          )
        : l("换了条件，<br><em>这单能接吗？</em>", "New terms.<br><em>Take the order?</em>");
  }
  const x = z[rule],
    c = x.ledger,
    total = z.all;
  const money = (v) => (v < 0 ? "loss" : "gain");
  const lag =
    x.maximumLag < 0
      ? final
        ? l("完工当天也不足", "Short even at completion")
        : l("当日收也不足", "Even same-day falls short")
      : x.maximumLag === 365
        ? l("至少 365 天", "365+ days")
        : x.maximumLag + l(" 天", " days");
  const go = x.contribution > 0,
    short = c.gap > 0;
  const message =
    final && short && go
      ? l(
          "能覆盖直接成本。即使完工就结清，开工时的钱也不够。",
          "Positive contribution. Even immediate payment at completion would leave a cash gap.",
        )
      : short && go
        ? l(
            "收入覆盖直接成本，但现有周转金撑不到收款。",
            "Contribution is positive. Cash runs short before receipts.",
          )
        : short
          ? l(
              "资金有缺口，提早收钱也无法让这单产生正贡献。",
              "Cash is short. Earlier payment alone cannot produce a positive contribution.",
            )
          : go
            ? l(
                "在给定假设下，收入覆盖直接成本，周转金也够。",
                "These inputs cover both direct costs and timing.",
              )
            : l(
                "周转金够用，收入仍未高于直接成本。",
                "Cash covers the schedule, but revenue does not exceed direct costs.",
              );
  dash.innerHTML =
    three([
      [l("收款减直接成本", "Contribution"), signed(x.contribution), money(x.contribution)],
      [l("最多需先垫", "Peak cash needed"), amount(c.peak)],
      [l("首次超出周转金", "First shortfall"), when(c.miss), short ? "loss" : "gain"],
    ]) +
    `<div class="ledgerMain">${graph(c, o)}<div class="verdict"><b>${message}</b><dl><dt>${l("资金缺口", "Funding gap")}</dt><dd>${amount(c.gap)}</dd><dt>${l("能等多久", "Delay covered")}</dt><dd>${lag}</dd><dt>${l("保本单价 / 通过小时", "Break-even / accepted h")}</dt><dd>${x.minimumPrice === null ? l("无通过时长", "No hours") : priceDisplay(x.minimumPrice)}</dd></dl></div></div>`;
  const compare = [
    [l("验收通过小时", "Accepted hours"), (k) => hours(k.accepted)],
    [l("占记录时长", "Of recorded time"), (k) => pct(k.accepted, total.recorded)],
    [l("占计薪时长", "Of paid time"), (k) => pct(k.accepted, total.paid)],
    [l("按规则可收", "Receivable"), (k) => amount(k.revenue)],
    [l("直接成本", "Direct costs"), () => amount(total.cost)],
    [l("收款减成本", "Contribution"), (k) => signed(k.contribution)],
    [l("资金缺口", "Cash shortfall"), (k) => amount(k.ledger.gap)],
  ];
  const moved = [total.both, z.lost, z.gained, z.neither];
  const endNote = final
    ? `<div class="termsNote" id="settled"><strong>${l("整单结算", "One settlement")} · ${when(c.events.at(-1).day)} · ${x.refund ? l("需退 ", "Refund ") + amount(x.refund) : l("尾款 ", "Balance due ") + amount(x.revenue - o.advance)}</strong><p>${x.contribution + o.buffer < 0 ? l("即使全部提前收款，项目结束后资金仍会为负。", "Even full prepayment would leave a negative ending balance.") : l("只考虑已填支出，开工前至少预收 ", "To cover the schedule, receive at least ") + priceDisplay(x.minimumAdvance) + l(" 才够周转。若不付预款，完工后再快结账也无法减少所需垫资。", " before setup. Without an advance, a faster final payment cannot lower peak cash needs.")}</p>
   <p>${l("若每 4.5 通过小时折一个计费人天，允许按比例结算，折合约 ", "If one unit is 4.5 accepted hours, with fractions allowed, this is about ")}${(x.accepted / (o.unit * 4.5)).toLocaleString("en-US", { maximumFractionDigits: 5 })}${l(" 人天。每人天的直接成本保本价为 ", " units. Cost-covering price per unit is ")}${x.minimumBlockPrice === null ? l("无可行价格", "unavailable") : priceDisplay(x.minimumBlockPrice)}${l("。仅为换算示例。", ". Illustrative conversion.")}</p></div>`
    : "";

  detail.innerHTML = `<div class="paper"><div class="sideBy"><div><div class="index">A → B</div><h2>${l("验收规则一换，<br>收入变 ", "Change in revenue<br>")}<span class="${money(z.change)}">${signed(z.change)}</span></h2>
 <p>${l("计薪 ", "Paid ")}${hours(total.paid)} h · ${l("实际记录 ", "Recorded ")}${hours(total.recorded)} h</p>
 <div class="band">${total.recorded ? moved.map((v, i) => `<i class="b${i}" style="width:${(100 * v) / total.recorded}%"></i>`).join("") : ""}</div>
 <dl class="legend">${moved.map((v, i) => `<dt><i class="b${i}"></i>${l(["两边都通过", "只在 A 通过", "只在 B 通过", "两边都没过"][i], ["Both rules", "A only", "B only", "Neither"][i])}</dt><dd>${hours(v)} h</dd>`).join("")}</dl></div>
 <div class="tbl"><table><thead><tr><th>${l("按同一批记录", "Same work")}</th><th>A</th><th>B</th></tr></thead><tbody>${compare.map(([s, v]) => `<tr><td>${s}</td><td>${v(z.a)}</td><td>${v(z.b)}</td></tr>`).join("")}</tbody></table></div></div>
 ${endNote}<div class="divide"><h3>${l("签单前先核实", "Before agreeing terms")}</h3>
 <ol><li>${l("每条数据的起止点由谁定？待复核、重采、设备归位和重复片段分别如何处理？", "Who defines start and stop? How do holds, retries, resets and duplicates count?")}</li>
 <li>${l("新标准能否追溯到已交付的批次？保留带规则版本、批次和复核截止日的结算回执。", "Can a change apply retroactively? Keep a receipt with a batch reference, rule version and review deadline.")}</li>
 <li>${l("周转金应从哪一天算？合同用交付日、验收日还是开票日？把中间等待一并计入回款间隔。", "When does the clock start? Include all time to review, invoice and pay in the delay.")}</li></ol>
 <p class="muted">${l("按当前价格至少要通过 ", "At this price, break-even needs at least ")}<b>${num(x.requiredUnits)} ${unitName()}</b>${x.requiredUnits > total.recorded ? l("，已经超过本批全部录制时长。", " — more than all recorded time.") : l("。", ".")} ${l("结果按输入时间单位计算，金额显示到分，保本价向上取到分。可等待天数仅看周转金，最多试算到 365 天。", "Use whole minutes or whole seconds. Amounts display to cents. The break-even unit price rounds up. Delay tests liquidity through day 365 of lag, independently of profitability.")}</p><div class="actions"><button class="btn dark" id="cash">↓ ${l("每日收付明细", "Daily cash")} CSV</button><button class="text" id="print">${l("打印复核单", "Print review")}</button></div>
 <p class="muted summary">${l("规则", "Rule")} ${rule.toUpperCase()} · ${l("每小时验收单价 / 人力 / 其他", "Hourly price / labor / other")} ${args.price} / ${args.labor} / ${args.extra} · ${l("开工", "Setup")} ${args.setup} · ${l("周转金", "Available")} ${args.buffer} · ${final ? l("整单预收 ", "Advance ") + advance + " · " + l("完工后", "After completion") : l("逐日回款", "Daily delay")} ${args.lag} ${l("天", "days")} · ${book.length} ${l("批", "batches")}</p></div></div>`;
  bind("#cash", () => download("ledger.csv", T.exportCSV(z, o)));
  const pad = document.createElement("div");
  pad.className = "pad";
  for (const caption of l(
    [
      "规则版本及生效批次",
      "验收回执、未计入原因与复核截止日",
      "开票条件与最晚回款日",
      "下一步与暂停条件",
    ],
    [
      "Rule version and first affected batch",
      "Acceptance receipt, hold reasons and review deadline",
      "Invoice trigger and latest payment day",
      "Next step and stop condition",
    ],
  )) {
    const div = document.createElement("div");
    div.textContent = caption;
    pad.append(div);
  }
  detail.append(pad);
  bind("#print", () => window.print());
}

const hrs = (f) => (f / 108000).toFixed(2);
const names = {
  opus: "Opus 4.8 → Opus 5",
  opusAllOverlap: "Opus 4.8 → Opus 5 · " + l("放宽", "relaxed"),
  commonOpus: "Opus 4.8 → Opus 5",
  commonHaikuOld: "Haiku 4.5 → Opus 4.8",
  commonHaikuNew: "Haiku 4.5 → Opus 5",
  sameSamplesHaikuOld: "Haiku 4.5 → Opus 4.8",
  sameSamplesHaikuNew: "Haiku 4.5 → Opus 5",
};
function analysisPage() {
  main.innerHTML =
    heading(
      l("公开数据复算 / 假设计价", "PUBLIC REPLAY / HYPOTHETICAL PRICING"),
      l(
        "换一条验收规则，<br><em>91 组</em>从盈转亏。",
        "A rule change puts<br><em>91 groups</em> in the red.",
      ),
      l(
        "同一批机器人记录，比较按模型的「保留」标签和按至少 7 分计费。以 60% 的通过时长保本，954 个数据集有 91 个从正变负。数据集不是企业，研究没有真实收款。",
        "Use the judge’s keep label or require a score of 7. At 60% break-even, 91 of 954 datasets move from positive to negative contribution. These are datasets. No real invoices were observed.",
      ),
    ) +
    `<article class="paper">
 <div class="index">01 / 50,592</div><h2>${l("同一轮判断，改一个条件", "Same judgments, different cutoff")}</h2><p>${l("主日志有 50,592 条有效判断，全部为每秒 30 帧。整段按计费或不计费处理。基准只认 keep，review 和 discard 暂时都不算。点分数选择另一条规则。", "The main journal has 50,592 valid judgments at 30 fps. Count a clip in full or hold it out. Rule A accepts keep. Review and discard earn nothing immediately. Choose a score cutoff for B.")}</p>
 <div class="actions cutoffs">${[5, 6, 7, 8, 9].map((v) => `<button class="choice" data-score="${v}">≥ ${v}</button>`).join("")}</div>
 <div id="counts" aria-live="polite"></div>
 <div class="actions"><button class="text" id="comparisons">↓ ${l("规则对照", "Score comparison")} CSV</button></div>
 </article>
 <article class="paper"><div class="index">02 / 954</div><h2>${l("多少批次会改变决定？", "How many change sign?")}</h2>
 <p>${l("这一步固定比较 keep 和至少 7 分。主日志按原始数据集分组，保留至少 5 条有效判断的 954 组。假设计薪时长与记录时长相等，每通过一小时收入 40。只改变每计薪小时成本。", "Here B is fixed at 7. Use the 954 source datasets with at least 5 valid records in the main journal. Assume paid time equals recorded time and revenue is 40 per accepted hour. Vary the paid-hour cost.")}</p>
 <div class="actions cutoffs">${[50, 60, 70, 80, 90].map((v) => `<button class="choice" data-rate="${v}">${v}%</button>`).join("")}</div><section id="cross" aria-live="polite"></section><div class="actions"><button class="text" id="decisions">↓ ${l("全部分组", "Group counts")} CSV</button></div>
 </article>
 <article class="paper"><div class="index">03 / 621</div><h2>${l("多试 5 条，能少看错几次？", "Does a larger pilot help?")}</h2>
 <p>${l("主日志中至少有 20 条的 621 组。按轨迹编号排序，先用前 5 条、再用前 10 条判断是否扩量。两次都拿第 11 条起的相同记录复核，只有正贡献才扩量。编号不一定是时间顺序。", "Take the 621 groups with at least 20 records. Sort by episode index. Decide using the first 5, then 10. Test both on the same records starting at position 11. Expand only if contribution is positive. Index order need not match time.")}</p>
 <div class="actions cutoffs"><button class="choice" data-trial="keep">Keep</button><button class="choice" data-trial="seven">${l("评分", "Score")} ≥ 7</button></div>
 <div id="pilot" aria-live="polite"></div><div class="actions"><button class="text" id="held">↓ ${l("同一留出集", "Same holdout")} CSV</button><button class="text" id="trials">↓ ${l("其他切分", "Other splits")} CSV</button></div></article>
 <article class="paper"><div class="index">04 / 219</div><h2>${l("两个评审真的看了同样的东西？", "Did the judges see the same inputs?")}</h2>
 <p>${l("两个 Opus 试验日志有 1,894 条重合，1,675 条的抽帧数不同。只留下相同任务、相机、长度、采样数、图像尺寸上限和提示版本的 219 条。相同采样数不能证明采样位置和像素相同。", "The two Opus pilot journals overlap on 1,894 valid episodes. Sample counts differ for 1,675. The 219 strict pairs match on task, cameras, length, sample count, image limit and prompt version. Frame positions and pixel identity remain unverified.")}</p>
 <select id="journal" aria-label="${l("选择日志", "Choose journals")}">${Object.keys(names)
   .map(
     (k) =>
       `<option value="${k}">${k.startsWith("common") ? l("三方共同 · ", "All three · ") : k === "opusAllOverlap" ? l("放宽 · ", "Relaxed · ") : l("严格 · ", "Strict · ")}${names[k].split(" · ")[0]}</option>`,
   )
   .join("")}</select>
 <div id="judge"></div><p class="muted">${l("这些名字照录自数据作者的日志。没有官方模型核验或人的正确答案。试验每个数据集最多两条，不能做原计划的五条起分组比较。", "Model names come from journal entries. No official model verification or human ground truth. Each pilot group has at most two episodes, too few for the planned five-record comparison.")}</p>
 </article>
 <aside class="under"><div><b>${l("哪些结论不能推？", "Limits")}</b><p>${l("数据在进入日志前已经过筛。20 条全程未得到有效判断，未计成失败。试验和主日志不混用，附表另列合并结果。结论对应这批数据与假设规则，不能预测收款、客户需求、模型准确率或未来的回报。", "Pre-filtered data. Twenty unresolved episodes are excluded, with separate pooled counts in the downloads. Results describe these journals under illustrative rules. They cannot predict payments, demand, model accuracy or future returns.")}</p>
 <p><a href="${dataCard}">Community Curated v0</a> · <a href="${source}/blob/main/terms/protocol.md">${l("原始计划", "Initial protocol")}</a> · <a href="${source}/blob/main/terms/extension.md">${l("追加分析", "Extension")}</a></p></div>
 <a class="btn" href="#${l("zh", "en")}">${l("试算账本", "Open ledger")} ↗</a></aside>`;
  bindAll("[data-rate]", (el) => {
    rate = +el.dataset.rate;
    computeThreshold();
  });
  bindAll("[data-score]", (el) => {
    score = +el.dataset.score;
    computeCounts();
  });
  bindAll("[data-trial]", (el) => {
    trial = el.dataset.trial;
    computeThreshold();
  });
  $("#journal").value = detail;
  $("#journal").onchange = (e) => {
    detail = e.target.value;
    judge();
  };
  for (const id of ["decisions", "comparisons", "trials", "held"]) {
    bind("#" + id, () => download(id + ".csv", recordsCsv(db[id])));
  }
  computeCounts();
  computeThreshold();
  judge();
}
function select(attr, value) {
  document
    .querySelectorAll("[data-" + attr + "]")
    .forEach((x) => x.setAttribute("aria-pressed", x.dataset[attr] === String(value)));
}
function computeCounts() {
  select("score", score);
  const r = db.comparisons.find((x) => x.scope === "full" && x.threshold === score);
  const sum = (s) => ["inIn", "inOut", "outIn", "outOut"].reduce((a, k) => a + r[k + s], 0);
  const a = r.inInFrames + r.inOutFrames,
    b = r.inInFrames + r.outInFrames;
  $("#counts").innerHTML =
    three([
      ["A · Keep", pct(a, sum("Frames"))],
      ["B · ≥ " + score, pct(b, sum("Frames"))],
      [
        l("净变化 / 小时", "Net change / h"),
        (b > a ? "+" : "") + hrs(b - a),
        b < a ? "loss" : "gain",
      ],
    ]) +
    `<p class="muted">${l("百分比按记录时长计算，合计 ", "Shares are duration-weighted. Total ")}${hrs(sum("Frames"))} h</p>
 <div class="tbl"><table><thead><tr><th>${l("计入哪边", "Accepted by")}</th><th>${l("条数", "Episodes")}</th><th>${l("小时", "Hours")}</th></tr></thead><tbody>${["inIn", "inOut", "outIn", "outOut"].map((k, i) => `<tr><td>${l(["两边", "只在 A", "只在 B", "两边都不"][i], ["Both", "A only", "B only", "Neither"][i])}</td><td>${num(r[k + "Episodes"])}</td><td>${hrs(r[k + "Frames"])}</td></tr>`).join("")}</tbody></table></div>`;
}
function computeThreshold() {
  select("rate", rate);
  select("trial", trial);
  const c = db.decisions.find((x) => x.policy === "full-all" && x.rate === rate);
  const b = ["P", "Z", "N"];
  const label = (i) => l(["正", "持平", "负"][i], ["Positive", "Zero", "Negative"][i]);
  $("#cross").innerHTML =
    `<p>${l("每计薪小时成本 ", "Cost per paid hour ")}<b>${rate * 0.4}</b> · ${l("通过 ", "Break-even ")}${rate}%${l(" 保本。", "")}</p>
 <div class="tbl"><table><thead><tr><th>A ↓ / B →</th>${b.map((k, i) => `<th>${label(i)}</th>`).join("")}</tr></thead><tbody>${b.map((k, i) => `<tr><td>${label(i)}</td>${b.map((y) => `<td class="${k === "P" && y === "N" ? "mark" : ""}">${num(c[k + y + "Groups"])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
 <p>${l("正转负的 ", "The ")}<b>${c.PNGroups}</b>${l(" 组含全部记录时长 ", " groups moving from positive to negative contain ")}${hrs(c.PNFrames)} h${l("。这段时间包含通过和未通过的记录。", " of work across all outcomes.")}</p>`;
  const y = db.held.find((x) => x.rule === trial && x.rate === rate);
  const fixed = y.YNNGroups + y.NYYGroups,
    broken = y.YNYGroups + y.NYNGroups;
  $("#pilot").innerHTML =
    `<p>${l("沿用上面的 ", "Using ")}${rate}%${l(" 保本线。把原先看错的改对 ", " break-even. Corrected ")}<b>${fixed}</b>${l(" 组，同时又把原先对的改错 ", ", introduced ")}<b>${broken}</b>${l(" 组。", " new errors.")}</p>
 <div class="tbl"><table><thead><tr><th>${l("用多少条试采", "Pilot size")}</th><th>${l("5 条", "5")}</th><th>${l("10 条", "10")}</th></tr></thead>
 <tbody><tr><td>${l("误扩量", "False expansion")}</td><td>${y.YYNGroups + y.YNNGroups}</td><td>${y.YYNGroups + y.NYNGroups}</td></tr>
 <tr><td>${l("错过正贡献", "Missed upside")}</td><td>${y.NYYGroups + y.NNYGroups}</td><td>${y.YNYGroups + y.NNYGroups}</td></tr>
 <tr><td>${l("误扩涉及小时", "False expansion h")}</td><td>${hrs(y.YYNFrames + y.YNNFrames)}</td><td>${hrs(y.YYNFrames + y.NYNFrames)}</td></tr></tbody></table></div>`;
}
function judge() {
  const data = db.p.pilots[detail],
    labels = ["keep", "review", "discard"],
    m = data.matrix;
  const up = m.review.keep[1] + m.discard.keep[1],
    down = m.keep.review[1] + m.keep.discard[1];
  $("#judge").innerHTML =
    three([
      [l("配对记录", "Paired episodes"), num(data.n)],
      [l("新增分钟", "New minutes"), (up / 1800).toFixed(2)],
      [l("失去分钟", "Lost minutes"), (down / 1800).toFixed(2)],
    ]) +
    `<p class="muted">${detail === "opusAllOverlap" ? l("这行保留采样数不同的记录，只作敏感性分析。", "Relaxed pairs include unequal sampling. Sensitivity analysis only.") : l("限采样数相同。", "Same sample count only.")}</p>
 <div class="tbl"><table><thead><tr><th>1 ↓ / 2 →</th>${labels.map((x) => `<th>${x}</th>`).join("")}</tr></thead><tbody>${labels.map((a) => `<tr><td>${a}</td>${labels.map((b) => `<td class="${a === b ? "diag" : ""}">${m[a][b][0]}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
window.addEventListener("hashchange", show);
show();
