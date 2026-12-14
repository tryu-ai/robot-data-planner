# SPDX-License-Identifier: Apache-2.0
"""Render the two link-preview cards with local fonts and Chrome."""

from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def markup(zh):
    def t(a, b):
        return a if zh else b

    return """<!doctype html>
<html lang="%s"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
*{box-sizing:border-box}
body{font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",Arial,sans-serif;margin:0;background:#123931;color:#fffef3;letter-spacing:-.03em}
main{padding:50px 58px 0;width:1200px;height:630px}
header,footer,.brand,.case,.number,.tags{display:flex;align-items:center;justify-content:space-between}
header{letter-spacing:.085em;font-size:19px;color:#cce0d8;font-weight:680}
.brand{letter-spacing:-.035em;font-size:24px;gap:14px;color:#fffef3}
.logo{width:35px;height:35px;background:#e3ff9b;border-radius:7px;position:relative}
.logo i{position:absolute;background:#123931;width:23px;left:6px;height:6px;top:8px}
.logo i:nth-child(2){top:20px}
.logo i:last-child{width:9px;height:12px;background:#ff9851;left:13px;top:17px}
section{height:422px;margin-top:15px;display:grid;grid-template-columns:610px 438px;gap:36px;align-items:center}
h1,h2,p{margin:0}
h1{font-size:54px;font-weight:740;line-height:1.15;letter-spacing:-.05em}
:lang(zh) h1{font-size:55px;line-height:1.25;letter-spacing:-.03em}
p{font-size:23px;line-height:1.36;color:#c5dbd2;margin-top:22px}
.number{font-weight:810;line-height:1.05;letter-spacing:-.06em;justify-content:start;gap:33px;font-size:108px;font-variant-numeric:tabular-nums;margin-top:4px;color:#dfff95}
.number b:first-child{color:#ffb587}
.number i{font:600 81px/1 Arial;color:#aecac1}
article{height:328px;border-radius:23px;background:#f9f9f2;padding:28px 26px;color:#153d34}
h2{letter-spacing:-.02em;font-size:24px;margin-bottom:23px;display:flex;justify-content:space-between;align-items:center}
h2 b{font:600 15px ui-monospace,monospace;padding:5px 10px;background:#e6eee2;border-radius:6px}
.case,.tags{display:flex;gap:5px}
.case{font-size:19px;letter-spacing:0;margin-bottom:9px;font-weight:620}
.case b{font:650 18px ui-monospace,monospace}
.tags{margin-bottom:18px}
.tags div{background:#dae9df;flex:1;font:640 20px/51px ui-monospace,monospace;text-align:center;border-radius:6px}
.tags div.here{background:#166153;color:#e5ffa7}
footer{margin-top:7px;border-top:1px solid #4f7368;padding-top:25px;font-size:20px;letter-spacing:.01em;color:#c5dbd2}
code{font:500 18px/1.5 ui-monospace,monospace}
footer strong{color:#dfff95;font-size:21px}
</style></head><body><main>
<header><div class="brand"><span class="logo"><i></i><i></i><i></i></span>Robot Data Planner</div><span>%s　 /　 LEROBOT V3.0</span></header>
<section>
<div>
<h1>%s</h1>
<p>%s</p>
<div class="number"><b>3</b><i>→</i><b>1,693</b></div>
</div>
<article>
<h2>%s <b>1595a93</b></h2>
<div class="case"><span>%s</span><b>file-000</b></div>
<div class="tags"><div>#0</div><div>#1</div><div>#2</div></div>
<div class="case"><span>%s</span><b>file-001</b></div>
<div class="tags"><div class="here">#3</div><div>#4</div><div>#5</div></div>
</article>
</section>
<footer><code>lerobot/libero　 1595a93 → a1aaacb</code><strong>%s　→</strong></footer>
</main></body></html>""" % (
        "zh-Hans" if zh else "en",
        t("轨迹定位", "EPISODE FINDER"),
        t(
            "377 份帧表没变。<br>只换了一份索引。",
            "Same 377 frame files.<br>One index changed.",
        ),
        t("按索引逐条查，能找到的轨迹数", "Episodes found in their listed files"),
        t("3 号在哪？", "Where is ID 3?"),
        t("索引指向", "Listed file"),
        t("实际位置", "Actual file"),
        t("输入编号，自己查", "Look up any ID"),
    )


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(viewport=dict(width=1200, height=630))
        for zh in [False, True]:
            page.set_content(markup(zh))
            if not page.evaluate(
                "document.body.scrollHeight<=630 && [...document.querySelectorAll('article,h2,.number,section')].every(e=>e.scrollWidth<=e.clientWidth)"
            ):
                raise SystemExit("Check card layout")
            page.screenshot(path=ROOT / ("cover-zh.png" if zh else "cover.png"))
        browser.close()
