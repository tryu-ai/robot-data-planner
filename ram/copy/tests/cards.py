"""Render the initial state of the offline lab for the two article cards."""
# SPDX-License-Identifier: Apache-2.0
import argparse
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PRINT = """
.frame{width:1080px}
body{height:630px;padding-top:24px}
header.frame{min-height:77px}
header .brand{font-size:29px}
.brand svg{width:39px;height:39px}
header:after{content:"NumPy   /   PyTorch";font:630 21px var(--code);color:var(--pine)}
nav,.bill,section,.statement,footer,.jump,.intro p:not(.tag):not(.hook){display:none}
.opening{height:502px;padding:0;grid-template-columns:1fr 1fr;gap:33px}
.machine{padding:27px 30px}
.tag{font-size:19px}
.intro .hook{font-size:23px;letter-spacing:-.015em;line-height:1.52;max-width:92%}
.machine .legend{font-size:16px}.machine .caption{font-size:17px;min-height:0}
.controls button{font-size:18px;padding:10px 0}
h1,:lang(zh-Hans) h1{font-size:66px;line-height:1.15;margin:20px 0 25px}
:lang(zh-Hans) h1{font-size:63px;line-height:1.23}
.rule small,.meter span{font-size:16px}
"""


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--channel")
    channel = args.parse_args().channel
    with sync_playwright() as pw:
        browser = pw.chromium.launch(**({"channel": channel} if channel else {}))
        for lang in ["", "zh"]:
            p = browser.new_page(viewport={"width": 1200, "height": 630}, offline=True)
            p.goto((ROOT / lang / "index.html").as_uri())
            p.add_style_tag(content=PRINT)
            p.evaluate("document.fonts.ready")
            assert p.locator(".opening").bounding_box()["width"] == 1080
            assert p.locator(".machine").bounding_box()["height"] < 505
            p.screenshot(path=ROOT / ("cover-zh.png" if lang else "cover.png"))
            p.close()
        browser.close()


if __name__ == "__main__":
    main()
