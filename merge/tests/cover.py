# SPDX-License-Identifier: Apache-2.0
"""Render the app's synthetic action swap at 1,200 x 630. No network access."""

from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]

CREATE = """zh=>{
 const get=s=>document.querySelector(s);
 const node=(tag,txt,cls)=>{
  const n=document.createElement(tag);
  if(txt)n.textContent=txt;
  if(cls)n.className=cls;
  return n;
 };
 const top=node("header");
 top.append(get('.brand'),get('.kicker'));
 const body=node("section");
 const heading=node("h1",zh?"同样是 6 维，动作顺序一样吗？":"Six axes. Same order?");
 const subtitle=node("p",zh?"合并前，先对比几份 meta/info.json。":"Compare meta/info.json before downloading the videos.");
 const box=node("div",null,"sample");
 const caption=node("div",null,"caption");
 caption.append(get("#marks"),node("span",zh?"虚构示例":"Synthetic example","tag"));
 box.append(caption,get('#compare'));
 body.append(heading,subtitle,box);
 const foot=node("footer");
 foot.append(node("b",zh?"离线可用   /   只查元数据":"Works offline   /   Metadata only"),node("span","tryu-ai.github.io/robot-data-planner/merge/"+(zh?"zh/":"")));
 document.body.replaceChildren(top,body,foot);
}"""
STYLE = """
body{padding:36px 52px;height:630px;display:grid;grid-template-rows:58px auto 62px;background:#192334;color:white}
header,footer,.caption{display:flex;align-items:center;justify-content:space-between}
.brand{font-size:26px}.brand svg{height:46px;width:46px}
.kicker,footer{font-size:21px}
section{display:grid;align-content:center}
h1{font-size:69px;margin:0 0 11px;letter-spacing:-.045em}
h1:lang(zh-Hans){letter-spacing:-.016em;font-size:65px}
section>p{font-size:29px;color:#d4dfeb;margin-bottom:28px;line-height:1.38}
.sample{padding:24px 27px 23px;border-radius:18px;background:white;color:var(--ink)}
#marks{margin:0;font-size:19px}
.tag{font-size:18px;color:#485463}
.deltas{margin:17px 0 0}
th,td,tbody th{font-size:22px;padding:9px 17px}
tbody td{background:#ffeddb;color:#7c2a04}
tbody td:nth-child(3){background:#ffe1c8}
footer{color:#d9fa80;padding:15px 0 0;border-top:1px solid #485564}
footer span{font-family:var(--mono);font-size:20px;color:white}
"""


def main():
    with sync_playwright() as w:
        b = w.chromium.launch(channel="chrome")
        for zh in (True, False):
            p = b.new_page(offline=True, viewport=dict(width=1200, height=630))
            p.goto((ROOT / ("zh" if zh else "") / "index.html").as_uri() + "#axes")
            assert "elbow" in p.inner_text("#compare")
            p.evaluate(CREATE, zh)
            p.add_style_tag(content=STYLE)
            assert p.evaluate(
                "document.body.scrollHeight===630 && document.body.scrollWidth===1200"
            )
            assert p.evaluate(
                'document.querySelector("footer").getBoundingClientRect().bottom<=630'
            )
            p.screenshot(path=ROOT / ("cover-zh.png" if zh else "cover.png"))
            p.close()
        b.close()


if __name__ == "__main__":
    main()
