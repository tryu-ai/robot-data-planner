# SPDX-License-Identifier: Apache-2.0
"""Capture the two README previews from the real offline UI."""

from pathlib import Path
from playwright.sync_api import sync_playwright
import argparse

ROOT = Path(__file__).resolve().parents[1]
CSS = """
body{padding:38px 64px;width:1200px;height:630px}
header.wrap{height:44px;border:none;margin:0 0 18px}
header .mark{font-size:26px}
.mark svg{width:40px;height:40px}
header:after{content:"NumPy  /  PyTorch    ·    CPU";font:600 20px var(--mono);letter-spacing:.04em}
.wrap{width:100%;max-width:100%}
.lead{padding:0}h1{font-size:59px;margin:0 0 18px;letter-spacing:-.04em}
.panel{padding:0;box-shadow:none;border:0;background:none}
nav,.lead p,.actions,.intro,.controls,.decision,#context,.foot,details,.example,.local,footer,header nav,#caption{display:none}
.figures{grid-template-columns:1fr 1.2fr 1.2fr 1.2fr;margin:0 0 17px;padding-top:12px;border-color:#a5bab8}
.figures span{font-size:19px}
.figures strong{font-size:35px}
.map{padding:16px 26px 22px}
.key,.legend{font-size:17px}
#bands{gap:10px;margin:14px 0 0}
.batch span:first-child,.batch span:last-child{font-size:19px}
.batch .total{font-size:21px}
.grid{grid-auto-rows:8px}
.batch{grid-template-columns:100px 1fr 114px}
"""
if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--channel")
    args = parser.parse_args()
    with sync_playwright() as pw:
        b = pw.chromium.launch(**({"channel": args.channel} if args.channel else {}))
        for lang in ["", "zh"]:
            p = b.new_page(
                viewport={"width": 1200, "height": 630}, offline=True, bypass_csp=True
            )
            p.goto((ROOT / lang / "index.html").as_uri())
            assert p.locator(".grid .a").count() == 95
            p.add_style_tag(content=CSS)
            rect = p.locator("#map").bounding_box()
            assert rect["y"] + rect["height"] < 621, rect
            p.screenshot(path=ROOT / ("cover-zh.png" if lang else "cover.png"))
            p.close()
        b.close()
