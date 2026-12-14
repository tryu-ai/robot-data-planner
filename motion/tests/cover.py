# SPDX-License-Identifier: Apache-2.0
"""Generate two bilingual sets of 1200 x 630 preview cards using local pages."""

from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parents[1]
CASE = """zh=>{
 const $=id=>document.getElementById(id);
 const box=(tag,v)=>{const n=document.createElement(tag);n.textContent=v;return n;};
 const top=box("div","");top.className="row";
 top.append($("brand"),box("b",zh?"LEROBOT   /   公开复算":"LEROBOT   /   PUBLIC REPLAY"));
 const intro=box("h1",zh?"只查整条全零，会漏掉多少？":"What does an all-zero check miss?");
 const sub=box("p",zh?"左臂第 6 关节    ·    1,200 条轨迹    ·    每秒 30 帧":"Left joint 6    ·    1,200 episodes    ·    30 samples per second");
 const stage=document.querySelector(".board");
 stage.querySelector(".over").remove();
 const bottom=box("div",""); bottom.className="row";
 bottom.append(box("b","lerobot/high_quality_folding"),box("span","tryu-ai.github.io/robot-data-planner/motion/"+(zh?"zh/":"")));
 document.body.replaceChildren(top,intro,sub,stage,bottom);
}"""
CASE_STYLE = """
body{width:1200px;height:630px;padding:42px 54px 31px;display:grid;grid-template-rows:44px 100px 63px 288px 62px;color:#143833;overflow:hidden}
#brand{font-size:25px}body>.row:first-child b{font-size:20px;color:#13685a;letter-spacing:.05em}
h1{font-size:60px;display:flex;align-items:center;letter-spacing:-.04em;margin:10px 0 0}
body>p{font-size:28px}
.board{border-radius:20px;padding:20px 34px}
#levels{margin:0 0 7px}#levels button{font-size:20px;padding:11px 15px}
#levels strong{font-size:44px}
#unit{font-size:19px}
#split{margin:10px 0 0;padding-top:13px}
.fraction small,.big span,.fraction .row{font-size:19px}.line{margin:7px 0}
body>.row:last-child{font-size:20px;padding-top:10px}
"""
TOOLS = """zh=>{
 const head=document.querySelector(".deskhead");
 head.querySelector(".eyebrow").textContent="ROBOT DATA PLANNER     /     LEROBOT V3.0";
 const doors=document.querySelector(".doorways");
 for(const d of doors.children){
   d.querySelector(".secondary").remove();
   d.querySelector("p").remove();
   d.querySelector(".go").removeAttribute("href");
 }
 const bottom=document.createElement("div");
 bottom.className="tail";
 const b=document.createElement("b");b.textContent=zh?"本机处理   /   开源":"Local checks   /   Open source";
 const s=document.createElement("span");s.textContent="tryu-ai.github.io/robot-data-planner/";
 bottom.append(b,s);
 const desk=document.querySelector("#desk");
 desk.replaceChildren(head,doors,bottom);
 document.body.replaceChildren(desk);
}"""
TOOLS_STYLE = """
body{width:1200px;height:630px;color:#143833;overflow:hidden}
#desk{padding:34px 50px;margin:0;width:1200px;height:630px;display:grid;grid-template-rows:213px 288px 63px}
.deskhead{padding:0}.eyebrow{font-size:19px}.deskhead h1{margin:7px 0 12px;font-size:60px}
.deskhead p{font-size:23px;line-height:1.35}
#desk .door h2{font-size:28px}
.door code{font-size:16px}
#desk .symbol{margin-bottom:17px}
#desk .door .go{margin-top:auto;text-decoration:none;font-size:21px}
.tail{display:flex;align-items:end;justify-content:space-between;font-size:22px;color:#2a5c4f}
"""


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(viewport={"width": 1200, "height": 630})
        for case in (False, True):
            for zh in (False, True):
                page.goto("about:blank")
                if case:
                    page.goto((HERE / ("zh" if zh else "") / "index.html").as_uri())
                    assert page.locator("#match").text_content() == "39"
                    target = HERE / ("cover-zh.png" if zh else "cover.png")
                else:
                    page.goto(
                        (HERE.parent / "index.html").as_uri()
                        + "#tools-"
                        + ("zh" if zh else "en")
                    )
                    assert page.locator("#desk").is_visible()
                    target = HERE.parent / ("tools-zh.png" if zh else "tools.png")
                page.evaluate(CASE if case else TOOLS, zh)
                page.add_style_tag(content=CASE_STYLE if case else TOOLS_STYLE)
                assert page.evaluate("""[...document.querySelectorAll("body *")].every(e=>{
 const b=e.getBoundingClientRect();return b.left>=-1&&b.right<=1201&&b.top>=-1&&b.bottom<=631;
})"""), target.name
                page.screenshot(path=str(target))
        browser.close()


if __name__ == "__main__":
    main()
