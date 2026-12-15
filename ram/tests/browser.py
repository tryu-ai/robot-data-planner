# SPDX-License-Identifier: Apache-2.0
"""Exercise offline downloads and log handling in Playwright browsers."""

import argparse
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
HEADER = (ROOT / "study/views.csv").read_bytes().splitlines()[0] + b"\n"


def check(browser, lang, width, server=None):
    page = browser.new_page(
        viewport={"width": width, "height": 950},
        offline=server is None,
        accept_downloads=True,
    )
    page.set_default_timeout(6500)
    errors = []
    calls = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on(
        "request",
        lambda r: (
            calls.append(r.url) if r.url.startswith(("http:", "https:")) else None
        ),
    )
    local = ROOT / lang / "index.html"
    page.goto(
        (server.rstrip("/") + "/" + (lang + "/" if lang else ""))
        if server
        else local.as_uri()
    )
    initial = calls[:]
    if server:
        assert len(initial) == 1
        page.context.set_offline(True)

    def check_width():
        assert page.evaluate("document.body.scrollWidth<=innerWidth+1")

    def result(id, part):
        expect(page.locator("#" + id)).to_contain_text(str(part))

    def save(selector):
        with page.expect_download() as ev:
            page.locator("#" + selector).click()
        dl = ev.value
        return dl.suggested_filename, Path(dl.path()).read_bytes()

    def send(data):
        page.locator("#log").set_input_files(
            {"name": "ignored-file-name.csv", "mimeType": "text/csv", "buffer": data}
        )

    def details():
        page.locator("#explore details").evaluate("(node)=>node.open=true")

    result("n", 95)
    result("held", "67.5 MiB")
    result("delta", "47.32 MiB")
    assert page.locator(".grid i.a").count() == 95
    assert page.locator(".grid i").count() == 960
    check_width()
    page.click("[data-at='693']")
    result("held", "54 MiB")
    result("total", "67.5 MiB")
    page.click("#right")
    result("step", "694")
    result("total", "54 MiB")
    page.click("#left")
    result("step", "693")
    page.click("[data-at='679']")
    page.click("#copied")
    result("held", "6.68 MiB")
    result("delta", "360 KiB")
    details()
    assert save("csv") == ("copied.csv", (ROOT / "study/copied.csv").read_bytes())
    page.click("#views")
    assert save("csv") == ("views.csv", (ROOT / "study/views.csv").read_bytes())
    assert save("py") == ("framehold.py", (ROOT / "framehold.py").read_bytes())
    assert (
        page.locator("#snippet").text_content().strip()
        == (ROOT / "example.py").read_text().strip()
    )
    page.check("#sibling")
    result("consequence", "72 KiB")
    page.uncheck("#sibling")
    result("consequence", "13.43 MiB")
    page.click("#sample")
    result("panelname", "示例" if lang else "Example")
    result("step", 674)
    page.click("#most")
    result("step", 679)
    page.click("#end")
    result("step", "1,152")
    page.click("#peak")
    result("step", 674)
    check_width()
    page.click("#reset")
    expect(page.locator("#chart")).to_be_hidden()
    send(HEADER + b"31337,1,1,0,0,128,128,512,512,512\n31415,2,1,1,1,99,0,512,0,0\n")
    result("panelname", "本地" if lang else "Local")
    result("step", "31,337")
    result("delta", "128 B")
    page.click("#end")
    result("why", "跳过" if lang else "Skipped")
    assert "ignored-file-name" not in page.inner_text("body")
    name, note = save("note")
    assert name == "framehold-31415.txt" and b"31,415" in note
    assert b"ignored-file-name" not in note
    assert save("offline")[1] == local.read_bytes()
    for bad in [
        b"foo",
        HEADER + b"1,1,2,0,0,10,10,100,100,200",
        HEADER + b"=123,0,0,0,0,0,0,0,0,0",
        HEADER + (b"1,0,0,0,0,0,0,0,0,0\n" * 2),
    ]:
        send(bad)
        expect(page.locator("#error")).to_be_visible()
        result("step", "31,415")
        send(HEADER + b"31415,1,0,1,0,0,0,0,0,0")
        expect(page.locator("#error")).to_be_hidden()
        expect(page.locator("#most")).to_be_disabled()
        expect(page.locator("#position")).to_be_disabled()
    send(HEADER + b"9007199254740991,9007199254740991,0,0,0,7,0,9007199254740991,0,0")
    result("step", "9,007,199,254,740,991")
    check_width()
    page.click("#reset")
    result("step", "679")
    assert "9,007,199" not in page.content()
    assert not errors, errors
    assert calls == initial, calls
    page.close()
    print(browser.browser_type.name, lang or "en", width, "OK", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--channel")
    parser.add_argument(
        "--site", help="Also verify a published copy against local files"
    )
    args = parser.parse_args()
    with sync_playwright() as pw:
        for engine in [pw.chromium, pw.firefox, pw.webkit]:
            browser = engine.launch(
                **(
                    {"channel": args.channel}
                    if engine == pw.chromium and args.channel
                    else {}
                )
            )
            for lang, width in [("", 1240), ("zh", 390), ("", 320), ("zh", 800)]:
                check(browser, lang, width, args.site)
            browser.close()
