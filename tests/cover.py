"""Generate a preview from the app. Chrome and Pillow are optional."""

from pathlib import Path
from io import BytesIO
from playwright.sync_api import sync_playwright
from PIL import Image

D = Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome")
    p = b.new_page(viewport=dict(width=1280, height=670))
    p.goto((D / "index.html").as_uri() + "#en")
    p.locator(".board").wait_for()
    p.add_style_tag(
        content="""
    #nav,#locale,.under,footer,.licenses {display:none}
    header>.row{height:68px}
    header .shell:after{content:'Robot data planner   /   Free & offline';font-weight:620;color:#cbd2df}
    .hero{padding:18px 0}
    #tiles{grid-template-rows:auto repeat(3,94px)}
    """
    )
    bb = p.locator(".board").bounding_box()
    assert bb["y"] + bb["height"] < 662
    image = Image.open(BytesIO(p.screenshot())).convert("RGB")
    image.info.clear()
    image.save(D / "preview.png", optimize=True)
    b.close()
