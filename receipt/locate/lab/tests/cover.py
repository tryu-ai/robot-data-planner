# SPDX-License-Identifier: Apache-2.0
"""Render original link cards with local fonts. Chrome, Playwright."""

from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def markup(zh):
    def t(a, b):
        return a if zh else b

    def row(nums):
        return "".join(
            f'<span class="{"pick" if n in (1, 2) else ""}">{n}</span>' for n in nums
        )

    name = t("轨迹定位练习", "EPISODE LAB")
    a = t("两张表，各八行。", "Eight rows each.")
    b = t("文件指对了吗？", "Right file?")
    c = t(
        "交换两个指向，每份文件还是八行。",
        "Two pointers can trade places without changing either count.",
    )
    footer = t("动手试　/　两份样本与讲义", "Try both samples　/　Worksheet included")
    return f"""<!doctype html>
<html lang="{t("zh-Hans", "en")}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
*{{box-sizing:border-box}} body{{margin:0;background:#103a31;color:#fffef9;
font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",Arial,sans-serif;padding:46px 56px}}
header,footer,.middle,.title,.row{{display:flex;align-items:center;justify-content:space-between}}
.title{{font-weight:780;letter-spacing:-.035em;font-size:26px;gap:13px}}
.mark{{position:relative;width:36px;height:36px;border-radius:7px;background:#deff96}}
.mark:after,.mark:before{{content:"";position:absolute;top:7px;left:7px;width:22px;height:8px;border-radius:2px;background:#103a31}}
.mark:after{{top:21px;background:linear-gradient(90deg,#fe9a61 44%,transparent 44% 56%,#103a31 56%)}}
.label{{color:#bbdacb;font-weight:630;letter-spacing:.1em;font-size:20px}}
.middle{{height:421px}}
aside{{width:450px;border-radius:25px;background:#f7f8ef;color:#143932;padding:32px 27px}}
b{{color:#dfff95}}
h1{{font-size:{t("72", "66")}px;line-height:1.19;letter-spacing:-.046em;margin:0 0 24px}}
section{{max-width:600px}} p{{font-size:26px;line-height:1.42;max-width:545px;color:#d1e4d9;margin:0}}
.row{{gap:5px;font:700 24px/63px ui-monospace,monospace;text-align:center;margin-top:11px}}
.row span{{border-radius:6px;flex:1;background:#dce7dd}}
.row span.pick{{background:#ffac76}}
.line{{display:flex;justify-content:space-between;font:650 21px ui-monospace,monospace}}
.gap{{height:25px}}
footer{{border-top:1px solid #658378;padding-top:25px;font-size:22px}}
code{{font:540 21px ui-monospace,monospace;color:#d5e1d6}}
</style></head>
<body>
<header><div class="title"><span class="mark"></span>Robot Data Planner</div><div class="label">{name}　/　LEROBOT V3.0</div></header>
<div class="middle"><section><h1>{a}<br><b>{b}</b></h1><p>{c}</p></section>
<aside>
<div class="line">file-000<span>#0　#2 ?</span></div>
<div class="row">{row([0] * 5 + [1] * 3)}</div><div class="gap"></div>
<div class="line">file-001<span>#1　#3 ?</span></div>
<div class="row">{row([2] * 3 + [3] * 5)}</div>
</aside></div>
<footer><code>tryu-ai　/　{t("合成样本", "Synthetic data")}</code><b>{footer}　→</b></footer>
</body></html>"""


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        for zh in (False, True):
            p = browser.new_page(viewport=dict(width=1200, height=630))
            p.set_content(markup(zh))
            assert p.evaluate(
                "document.body.scrollHeight<=630 && document.documentElement.scrollWidth<=1200"
            )
            assert p.locator("h1").evaluate("e=>e.getBoundingClientRect().height<=179")
            p.screenshot(path=ROOT / ("zh" if zh else "") / "cover.png")
            p.close()
        browser.close()


if __name__ == "__main__":
    main()
