"""Download the page after entering a local file, then open it in a new browser."""

import argparse
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright, expect

from portable import render, with_language
from test_blocks import fixture
from test_page import check_bytes as check_source
from test_page import responsive, tray


def launch(api, engine, channel):
    opts = {"channel": channel} if engine == "chromium" and channel else {}
    return getattr(api, engine).launch(**opts)


def page_in(browser, url, width, logs):
    p = browser.new_page(viewport={"width": width, "height": 800}, offline=True)
    p.on("pageerror", lambda ex: logs.append(str(ex)))
    p.on(
        "request",
        lambda req: (
            logs.append("request") if req.url.startswith(("http:", "https:")) else None
        ),
    )
    p.set_default_timeout(10500)
    p.goto(url)
    expect(p.locator("html")).to_have_attribute("data-verified", "54")
    responsive(p)
    return p


def carry(p, original, lang, opts, engine, width):
    pick = p.locator
    p.click("#different")
    expect(pick("#allBytes")).to_have_text("28,522")
    expect(pick("#pixels")).to_have_text("0")
    if opts.screens:
        pick(".carry").first.scroll_into_view_if_needed()
        pick(".carry").first.screenshot(
            path=opts.screens / f"experiment-{engine}-{width}-{lang}.png"
        )
    first = tray(p, "carryPage", "frame10.html")
    assert first == with_language(original, lang).encode("utf-8")
    pick("#localLink").click()
    files = pick("#ptFiles")
    files.set_input_files(
        [
            {
                "name": "private-123456-file.pt",
                "buffer": fixture((0, 17, 179, 9181)),
                "mimeType": "application/octet-stream",
            }
        ]
    )
    expect(pick("#ptKeep")).to_have_value("0+17+179+9181")
    pick("#ptNames").check()
    expect(pick("#ptView")).to_contain_text("private-123456-file.pt")
    pick("#ptRef").select_option("digits")
    pick("#ptSpec").fill("0+17+179+9181")
    expect(pick("#ptMarks .match")).to_have_count(1)
    responsive(p)
    if opts.screens:
        pick("#carryCheck").evaluate("el => el.scrollIntoView({block:'center'})")
        p.screenshot(path=opts.screens / f"local-{engine}-{width}-{lang}.png")
    # Simulate unrelated DOM text added by a browser extension.
    p.evaluate("""() => {
       let el = document.createElement('div'); el.innerText = 'injected-personal-text'; document.body.append(el);
    }""")
    pick("#language").click()
    other = "en" if lang == "zh" else "zh"
    second = tray(p, "carryCheck", "frame10.html")
    assert second == with_language(original, other).encode("utf-8")
    pick("#language").click()
    assert tray(p, "carryCheck", "frame10.html") == first
    for buf in (first, second):
        for secret in [
            b"private-123456",
            b"injected-personal-text",
            b"0+17+179+9181",
            b"private-6789",
        ]:
            assert secret not in buf
    return second, other


def use_again(p, lang):
    q = p.locator
    expect(q("html")).to_have_attribute("lang", "zh-Hans" if lang == "zh" else "en")
    expect(q("#after")).to_be_hidden()
    expect(q("#different")).to_be_enabled()
    assert q("#carryCheck").count() == 0
    p.click("#same")
    expect(q("#allBytes")).to_have_text("28,522")
    p.click("#localLink")
    assert not q("#ptNames").is_checked()
    assert not q("#ptSpec").input_value()
    expect(q("#ptView")).to_be_hidden()
    q("#ptSample").click()
    expect(q("#ptView")).to_be_visible()
    expect(q("#ptKeep")).to_have_value("28800")
    responsive(p)
    check_source(p)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Assertions required")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("standalone", type=Path)
    parser.add_argument("page", type=Path)
    parser.add_argument("--channel")
    parser.add_argument("--screens", type=Path)
    opt = parser.parse_args()
    plain = opt.standalone.read_text(encoding="utf-8")
    assert render(plain).encode("utf-8") == opt.page.read_bytes()
    if opt.screens:
        opt.screens.mkdir(exist_ok=False)
    engines = ("chromium", "firefox", "webkit")
    logs = []
    with TemporaryDirectory() as temp, sync_playwright() as api:
        for j, engine in enumerate(engines):
            following = engines[(j + 1) % 3]
            a = launch(api, engine, opt.channel)
            b = launch(api, following, opt.channel)
            for width, lang in ((320, "en"), (390, "zh"), (1180, "en"), (1320, "zh")):
                url = opt.page.resolve().as_uri() + f"?lang={lang}&item=private-6789"
                p = page_in(a, url, width, logs)
                export, other = carry(p, plain, lang, opt, engine, width)
                p.context.close()
                out = Path(temp) / "frame10.html"
                out.write_bytes(export)
                r = page_in(b, out.as_uri(), width, logs)
                use_again(r, other)
                r.context.close()
                assert not logs, logs
                print(
                    engine,
                    width,
                    lang,
                    "to",
                    following,
                    other,
                    sha256(export).hexdigest()[:16],
                    flush=True,
                )
            b.close()
            a.close()
