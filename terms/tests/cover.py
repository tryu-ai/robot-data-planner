"""Render a link preview with the actual offline example."""

from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
from io import BytesIO

D = Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    w = b.new_page(viewport={"width": 1280, "height": 670})
    w.goto((D / "index.html").as_uri() + "#en")
    w.locator(".chartbox svg").wait_for()
    w.add_style_tag(
        content="""
 #nav,#locale,.tools,.topcard>.bar .actions,.leadblock p,.delay,.financial,.topcard>.muted,
 #detail,.under,.licenses,footer,article {display:none}
 header>.row{height:61px}
 header .shell:after{content:"Trial Ledger  /  Robot data collection";font-weight:650}
 .intro.short{padding:24px 0;max-width:1120px}
 .intro h1{margin:5px 0 0;font-size:49px}
 h1 br{display:none}
 .topcard{padding:24px 36px}
 #dash,.ledgerMain,.tri{margin:8px 0}
 .tri b{font-size:42px}
 .chartbox svg{margin:6px 0}
 """
    )
    w.locator("h1").evaluate("el=>el.querySelector('br').replaceWith(' ')")
    bb = w.locator(".topcard").bounding_box()
    assert bb["y"] + bb["height"] <= 658
    img = Image.open(BytesIO(w.screenshot())).convert("RGB")
    img.info.clear()
    img.save(D / "preview.png", optimize=True)
    b.close()
