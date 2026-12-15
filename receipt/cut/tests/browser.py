# SPDX-License-Identifier: Apache-2.0
"""Optional offline smoke test. Run python3 -BI tests/browser.py after installing Playwright and a browser."""

from pathlib import Path
import argparse
import io
import json
import tempfile
import zipfile
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
FILES = ROOT / "examples"


def download(page, target):
    with page.expect_download() as info:
        page.locator("#" + target).click()
    return Path(info.value.path()).read_bytes()


def check(browser, locale):
    folder = ROOT / "zh" if locale == "zh" else ROOT
    with tempfile.TemporaryDirectory() as tmp:
        ctx = browser.new_context(
            offline=True, accept_downloads=True, viewport=dict(width=390, height=900)
        )
        page = ctx.new_page()
        page.set_default_timeout(8000)
        failures = []
        page.on("pageerror", lambda e: failures.append(str(e)))
        page.on(
            "request",
            lambda req: (
                failures.append("external request")
                if req.url.startswith(("http:", "https:"))
                else None
            ),
        )
        page.goto((folder / "index.html").as_uri())

        def node(key):
            return page.locator("#" + key)

        node("loaded").wait_for()
        assert node("rangeA").text_content() == "#028–#057"
        node("solve").click()
        assert (
            node("rangeA").text_content()
            == node("rangeB").text_content()
            == "#030–#059"
        )
        for letter, head in [("A", 2), ("B", 0)]:
            page.locator(
                "#takeA a" if letter == "A" else '#own .quick a[href="#b"]'
            ).click()
            node("report").wait_for()
            report = json.loads(download(page, "saveReport"))
            a = report["assessment"]
            assert (a["head"], a["tail"], a["time"]) == (head, 2 - head, letter == "A")
            rows = download(page, "mapping").decode().splitlines()
            assert [int(r.split(",")[1]) for r in rows[1:]] == json.loads(
                (FILES / "ids.json").read_bytes()
            )[letter]["ids"]
        node("clear").click()
        mark = "local-frame-marker"
        for i, tag in enumerate(("source", "clip"), 1):
            node(f"file{i}").set_input_files(
                dict(
                    name=f"{mark}-{i}.mp4",
                    mimeType="video/mp4",
                    buffer=(FILES / f"A-{tag}.mp4").read_bytes(),
                )
            )
        node("run").click()
        node("report").wait_for()
        assert "#028" in node("resulttitle").text_content()
        assert mark not in page.locator("body").inner_text()
        node("names").check()
        assert mark in page.locator("body").inner_text()
        node("start").fill("30")
        node("amount").fill("30")
        raw = download(page, "saveReport")
        assert mark.encode() not in raw and json.loads(raw)["assessment"]["delta"] == -2
        node("start").fill("-1")
        assert not node("report").is_visible()
        html = download(page, "offline")
        assert mark.encode() not in html
        kit = download(page, "kit")
        with zipfile.ZipFile(io.BytesIO(kit)) as z:
            assert len(z.namelist()) == 16 and z.testzip() is None
            for f in z.namelist():
                expected = (
                    ROOT.parents[1] / f
                    if f == "LICENSE"
                    else ROOT / f
                    if f == "NOTICE" or f.endswith(".py")
                    else FILES / f
                )
                assert z.read(f) == expected.read_bytes()
        saved = Path(tmp) / "saved.html"
        saved.write_bytes(html)
        page.goto(saved.as_uri())
        node("loaded").wait_for()
        assert not node("names").is_checked() and not node("start").input_value()
        assert download(page, "kit") == kit and not failures
        node("testTab").click()
        page.locator('#testStatus[data-kind="warn"]').wait_for()
        if node("cliAdvice").is_visible():
            print(
                "Browser does not decode the avc1 example. Testing CLI fallback link."
            )
            assert node("cliAdvice").locator("a").get_attribute("href") == "#files"
        else:
            assert node("wantID").text_content() == "#033"
            assert node("gotID").text_content() == "#032"
            assert page.locator("#idMap .unexpected").count() == 5
            node("useFirst").click()
            page.locator('#testStatus[data-kind="ok"]').wait_for()
            node("testFile").set_input_files(
                dict(
                    name=mark + ".mp4",
                    mimeType="video/mp4",
                    buffer=(FILES / "export-2.mp4").read_bytes(),
                )
            )
            page.locator('#testStatus[data-kind="warn"]').wait_for()
            raw = download(page, "cardReport")
            assert mark.encode() not in raw and json.loads(raw)["missing"] == [
                33,
                39,
                45,
                51,
                57,
            ]
            node("forget").click()
            assert (
                not node("readout").is_visible() and not node("testFile").input_value()
            )
        assert not failures and page.evaluate(
            "document.documentElement.scrollWidth<=innerWidth"
        )
        ctx.close()


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "--browser",
        choices=("chromium", "firefox", "webkit", "chrome"),
        default="chromium",
    )
    opt = p.parse_args()
    with sync_playwright() as engine:
        b = (
            engine.chromium.launch(channel="chrome")
            if opt.browser == "chrome"
            else getattr(engine, opt.browser).launch()
        )
        for lang in ("en", "zh"):
            check(b, lang)
            print(opt.browser, lang, "passed")
        b.close()


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run without -O")
    main()
