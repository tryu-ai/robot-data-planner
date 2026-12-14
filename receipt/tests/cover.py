# SPDX-License-Identifier: Apache-2.0
"""Render link previews from the built-in practice example using a local browser."""

from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
COMPOSE = """zh=>{
 const get=s=>document.querySelector(s);
 function box(tag,text,cls){
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text)el.textContent=text;
    return el;
 }
 const head=box("div","","row");
 head.append(get("#brand"),box("b",zh?"LEROBOT  V3.0    /    交付复核":"LEROBOT  V3.0    /    DELIVERY CHECK"));
 const h1=box("h1",zh?"同一批轨迹，怎么算出三个帧数？":"One delivery. Three frame totals?");
 const subtitle=box("p",zh?"表头声明 400 帧。6 行索引里，2 个编号出现了两次。":"400 frames declared. Six index rows. Two episode IDs appear twice.");
 const grid=box("div","","points");
 for (const b of [...get("#metrics").children].slice(0,3)){
    const row=box("div","","row");
    row.append(...b.children);
    grid.append(row);
 }
 const stage=box("section");
 get("#tracks .bandnote").remove();
 stage.append(grid,get("#tracks"));
 const foot=box("div","","row foot");
 foot.append(box("b",zh?"虚构示例    /    只读索引    /    可离线使用":"Invented example    /    Local metadata only"),box("span","tryu-ai.github.io/robot-data-planner/receipt/"+(zh?"zh/":"")));
 document.body.replaceChildren(head,h1,subtitle,stage,foot);
}"""
STYLE = """
body{width:1200px;height:630px;padding:42px 56px;display:grid;grid-template-rows:44px 108px 72px 263px 59px;color:#fff;background:#143833;overflow:hidden}
#brand{font-size:26px;letter-spacing:-.01em}
#brand svg{border:1px solid #78b8a3;border-radius:8px;width:42px;height:42px}
body>.row b{color:#dafe95;letter-spacing:.06em;font-size:20px}
h1{display:flex;align-items:center;font-size:64px;margin:10px 0 0;letter-spacing:-.035em}
h1:lang(zh-Hans){font-size:63px}
body>p{font-size:28px;color:#dcebe1}
section{display:grid;grid-template-columns:357px 1fr;gap:48px;padding:29px 38px;align-items:center;background:#fafbf4;border-radius:20px;color:#143833}
.points{display:grid}
.points>.row{font-size:23px;font-weight:660;border-bottom:1px solid #ccdacc;padding:5px 0;height:70px}
.points>.row:last-child{border:none}
.points strong{font-size:44px;letter-spacing:-.045em;line-height:1}
.points>.row:first-child strong{color:#a64417}
#tracks{margin:0;--offset:52px}
#tracks .axis{font-size:18px;font-weight:650;margin-top:0}
.range{margin:8px 0}
.rangeTitle,.ribbon div{font-size:20px}
.ribbon{height:38px}
.key{font-size:19px;margin:14px 0 0;gap:28px}
.key i{width:26px;height:16px}
.foot{align-items:end;font-size:19px;color:#ddede6}
body>.foot b{font-size:19px;letter-spacing:0}
"""


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome")
        for locale in ["en", "zh"]:
            zh = locale == "zh"
            page = b.new_page(viewport={"width": 1200, "height": 630})
            page.goto((ROOT / ("zh" if zh else "") / "index.html").as_uri())
            page.add_style_tag(content=STYLE)
            assert page.locator("#value").inner_text().startswith("630")
            page.evaluate(COMPOSE, zh)
            assert page.evaluate(
                "document.body.scrollHeight<=630 && document.body.scrollWidth<=1200 && document.querySelector('h1').scrollHeight<=112"
            )
            page.screenshot(path=ROOT / ("cover-zh.png" if zh else "cover.png"))
            page.close()
        b.close()


if __name__ == "__main__":
    main()
