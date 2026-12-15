"""Render social preview cards with the real frame flags. Optional Playwright."""

from pathlib import Path
from playwright.sync_api import sync_playwright
import json
import argparse

ROOT = Path(__file__).resolve().parents[1]


def preview(zh):
    r = json.loads((ROOT / "study/steps.json").read_bytes())[26]
    assert (
        r["id"] == 26
        and r["mask"].index("0") == 0
        and r["mask"].count("0") == 1
        and len(r["mask"]) == 53
    )

    def t(a, b):
        return a if zh else b

    def tape(a):
        spans = []
        for j, c in enumerate(r["mask"]):
            state = "bad" if c == "0" else "in" if a <= j < a + 30 else "out"
            spans.append(f'<i class="{state}"></i>')
        part = t("连续 30 帧", "30 in a row") if a else t("缺 1 帧", "1 missing")
        return (
            f'<section class="s{a}"><span>{a:02} – {a + 29:02}</span>'
            f'<div class="film">{"".join(spans)}<b></b></div><strong>{part}</strong></section>'
        )

    return f"""<!doctype html><html lang="{t("zh-Hans", "en")}"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
    <style>
    *{{box-sizing:border-box}}
    html,body{{margin:0}} body{{background:#10343b;color:#f6f5ee;width:1200px;height:630px;padding:54px 66px 40px;
      font:600 28px 'Avenir Next',-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif}}
    header,footer,section{{display:flex;align-items:center;justify-content:space-between}}
    header{{font-size:32px;letter-spacing:-1.1px}}
    header strong{{display:flex;align-items:center;gap:14px}}
    header code,footer{{font-weight:500;font-size:22px;color:#c3d9d1;letter-spacing:0}}
    h1{{font-size:{t(83, 64)}px;font-weight:700;line-height:1.1;letter-spacing:-3.1px;margin:47px 0 {t(39, 60)}px}}
    em{{color:#cbff72;font-style:normal}}
    section{{font-size:24px;height:97px;gap:30px}}
    section span{{width:112px;font:500 24px ui-monospace,Menlo,monospace;letter-spacing:-1.4px}}
    section strong{{width:130px;text-align:right;color:#ff9971;white-space:nowrap}}
    .film{{flex:1;display:grid;grid-template-columns:repeat(53,1fr);align-items:center;gap:4px;height:68px;position:relative}}
    i{{background:#426465;height:46px;border-radius:2px}}
    i:nth-child(5n+1){{height:54px}}
    i.in{{background:#bad3c8}}
    i.bad{{background:#ff9872}}
    .s1 i.in{{background:#cbff72}}
    section b{{position:absolute;top:0;left:-5px;height:100%;width:calc((100% + 4px) * 30 / 53 + 6px);
              border:3px solid #ff916a;border-radius:6px}}
    .s1 b{{left:calc((100% + 4px) / 53 - 5px);border-color:#cbff72}}
    .s1 strong{{color:#cbff72}}
    footer{{margin-top:52px;padding-top:25px;border-top:1px solid #466970}}
    </style></head><body>
    <header><strong><svg width="50" height="50" viewBox="0 0 48 48">
      <rect width="48" height="48" rx="11" fill="#22474a"/>
      <path d="M20 12h-8v24h8M28 12h8v24h-8" fill="none" stroke="#cbff72" stroke-width="4"/>
      <path d="M25 16v16" stroke="#ff8f63" stroke-width="4"/></svg>
      Clip Yield</strong><code>{t("步骤", "STEP")} 026　 /　53 {t("帧", "FRAMES")}　 /　15 FPS</code></header>
    <h1>{t("只挪一帧，", "One frame over. ")}<em>{t("多出两秒。", "Two seconds back.")}</em></h1>
    {tape(0)}{tape(1)}
    <footer><span>{t("至少一只手的三维标志有效", "At least one passing 3D hand flag per frame")}</span>
    <span>Arete Robotics · Humanola · CC BY 4.0</span></footer></body></html>"""


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--chrome", action="store_true")
    opts = ap.parse_args()
    with sync_playwright() as pw:
        b = pw.chromium.launch(**({"channel": "chrome"} if opts.chrome else {}))
        for zh in (False, True):
            page = b.new_page(viewport=dict(width=1200, height=630), offline=True)
            page.set_content(preview(zh))
            assert page.evaluate(
                "document.body.scrollHeight<=630 && document.body.scrollWidth<=1200 && document.querySelector('h1').offsetHeight<99"
            )
            page.screenshot(path=ROOT / ("cover-zh.png" if zh else "cover.png"))
        b.close()
