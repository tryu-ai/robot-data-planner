"""Exercise both single-file editions with Playwright. No data leaves the page."""
# SPDX-License-Identifier: Apache-2.0
import argparse
import csv
import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://tryu-ai.github.io/robot-data-planner/ram/copy/"
REPORTS = json.loads((ROOT / "study/reports.json").read_bytes())


def check(browser, lang, width, live):
    page = browser.new_page(viewport={"width": width, "height": 920}, offline=not live,
                            accept_downloads=True, reduced_motion="reduce")
    errors, calls = [], []
    page.set_default_timeout(7000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: calls.append(r.url) if r.url.startswith(("http:", "https:")) else None)
    src = ROOT / lang / "index.html"
    page.goto(SITE + lang if live else src.as_uri())
    if live:
        assert len(calls) == 1
        page.context.set_offline(True)
    initial = list(calls)

    def layout():
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")
        assert page.evaluate("""()=>[...document.querySelectorAll("button,a,header,main,footer")]
          .every(x=>x.offsetWidth===0 || x.scrollWidth<=x.clientWidth+2 || !x.clientWidth)""")

    def sel(ident):
        return page.locator("#" + ident)

    def click(ident):
        sel(ident).click()

    def text(ident, value):
        expect(sel(ident)).to_contain_text(str(value))

    def save(ident, name):
        with page.expect_download() as event:
            click(ident)
        dl = event.value
        assert dl.suggested_filename == name, dl.suggested_filename
        return Path(dl.path()).read_bytes()

    def activate(*ids):
        page.evaluate("ids=>ids.forEach(x=>document.getElementById(x).click())", ids)

    def live_text(identifier):
        return sel(identifier).inner_text()

    layout()
    expect(page.locator("#tiles i")).to_have_count(192)
    for key, value in [("take", "72 KiB"), ("other", "13.57 MiB"), ("take", "13.5 MiB"), ("other", "13.5 MiB")]:
        click(key)
        text("reading", value)
        layout()
    text("ranges", "17.8–20.1")
    sel("held").focus()
    page.keyboard.press("Space")
    text("ranges", "2.4–4.9")
    text("trial", "864 KiB")
    click("sibling")
    text("trial", "162.844 MiB")
    click("windows")
    text("trial", "48.094 MiB")
    click("resident")
    text("trial", "53.813 MiB")
    layout()
    text("records", "64 MiB")
    text("records", "512 KiB")
    click("total")
    text("records", "709.125 KiB")
    page.locator("#disk details summary").click()
    for version in ["2.15.0", "2.9.0", "2.8.0"]:
        sel("version").select_option(version)
        with (ROOT / "study" / ("export-" + version + ".csv")).open() as f:
            rows = list(csv.DictReader(f))
        for kind in ("single", "rows", "windows"):
            for group in ("one", "eight", "all"):
                activate("disk" + kind.title(), group)
                cells = page.locator("#table td").all_text_contents()
                wanted = [f"{int(r[key]):,}" for r in rows
                          if (r["case"], r["grouping"]) == (kind, group)
                          for key in ("payload", "total")]
                assert cells == wanted, (version, kind, group, cells)
                layout()
    click("payload")
    text("records", "1.781 MiB")
    text("verdict", "7.125")
    assert save("tool", "saveplan.py") == (ROOT / "saveplan.py").read_bytes()
    click("try")
    text("summary", "16.031 KiB")
    text("summary", "8,184")
    assert sel("ranking").locator("tbody th").first.inner_text() == "#2"
    layout()
    raw = json.dumps(REPORTS["rows-one"])
    sel("paste").fill(raw)
    expect(sel("summary")).to_be_hidden()
    click("compare")
    text("summary", "64 MiB")
    text("summary", "512 KiB")
    exported = save("txt", "framehold-plan.txt").decode()
    assert "67108864 B" in exported and "128\t524288\t520192" in exported
    click("try")
    assert sel("paste").input_value() == raw
    click("compare")
    assert sel("paste").input_value() == raw
    sentinel = "PRIVATE_TEST_TEXT_6091251"
    for invalid in ["", '{"format":"saveplan-1"}', '<b>' + sentinel + '</b>']:
        sel("paste").fill(invalid)
        click("compare")
        expect(sel("summary")).to_be_hidden()
        expect(sel("bad")).to_be_visible()
        assert sentinel not in live_text("bad")
    name = "framehold-copy" + ("-zh" if lang else "") + ".html"
    assert save("offline", name) == src.read_bytes()
    click("clear")
    assert sel("paste").input_value() == ""
    assert not live_text("summaryIntro")
    expect(sel("bad")).to_be_hidden()
    layout()
    assert not errors, errors
    assert initial == calls
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--channel", help="Installed Chromium channel, e.g. chrome")
    parser.add_argument("--live", action="store_true", help="Read the public edition once per run")
    args = parser.parse_args()
    with sync_playwright() as pw:
        for engine in (pw.chromium, pw.webkit, pw.firefox):
            b = engine.launch(**({"channel": args.channel} if engine == pw.chromium and args.channel else {}))
            for lang in ("", "zh/"):
                for width in (320, 1280):
                    check(b, lang, width, args.live)
                    print(engine.name, lang or "en", width, "passed", flush=True)
            b.close()
