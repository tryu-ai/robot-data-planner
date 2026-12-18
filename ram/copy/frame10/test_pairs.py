"""Check the first result after file selection, with no shape or reference.

Offline ZIP fixtures, never load them as tensors. Use --channel chrome for
a local build of Chrome. These tests run with Python Playwright.
"""

import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from test_blocks import fixture

CASES = (
    ([(192,), (3072,)], "16 倍", "16×", (1, 2)),
    ([(3072,), (192,)], "16 倍", "16×", (2, 1)),
    ([(0,), (1,)], "多 1 B", "1 B more", (1, 2)),
    ([(60, 132), (128, 64)], "分块有差别", "different blocks", (1, 2)),
    ([(60, 132), (132, 60)], "分块大小相同", "Block sizes match", ()),
    ([(60, 132), (60, 132, 0)], "分块有差别", "different blocks", (1, 2)),
    ([(64, 64, 64), (192,)], "分块有差别", "different blocks", (1, 2)),
    ([(1, 2, 3, 4, 5), (1, 2, 3, 3, 6)], "分块有差别", "different blocks", (1, 2)),
    ([(0,) * 4, (0,) * 5], "分块有差别", "different blocks", (1, 2)),
    ([(0,) * 5, (0,) * 4], "分块有差别", "different blocks", (1, 2)),
    ([(1,), (1,), (0, 1), (3,)], "3 倍", "3×", (1, 4)),
    ([None, (1,), (2,)], "2 倍", "2×", (2, 3)),
    ([None, (0,)], "一份", "One readable", (2,)),
    ([None], "没读到", "No files", (1,)),
    ([(1,)] * 127 + [(2,)], "2 倍", "2×", (1, 128)),
)


def run(browser, url, lang):
    page = browser.new_page(
        offline=True, viewport={"width": 390, "height": 844}, reduced_motion="reduce"
    )
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on(
        "request",
        lambda r: (
            errors.append("request") if r.url.startswith(("http:", "https:")) else None
        ),
    )
    page.goto(url + "?lang=" + lang + "#check")
    expect(page.locator("html")).to_have_attribute("data-verified", "54")
    q = page.locator
    for values, zh, en, indices in CASES:
        files = [
            dict(
                name=f"private-check-{j}.pt",
                mimeType="application/octet-stream",
                buffer=fixture(row) if row is not None else b"",
            )
            for j, row in enumerate(values)
        ]
        q("#ptFiles").set_input_files(files)
        expect(q("#ptFinding")).to_contain_text(en if lang == "en" else zh)
        pair = q("#ptPair").text_content()
        assert (
            tuple(
                int(text.removeprefix("#"))
                for text in q("#ptPair b").all_text_contents()
            )
            == indices
        )
        assert "private-check" not in q("body").inner_text()
        if values == [(60, 132), (128, 64)]:
            assert "60 + 132 B" in pair and "64 + 128 B" in pair
        if values == [(1,), (1,), (0, 1), (3,)]:
            why = q("#ptWhy").inner_text()
            assert "#1" in why and "#3" in why
        if len(values) == 2 and indices:
            q("#ptNames").check()
            assert "private-check" in q("#ptPair").inner_text()
            q("#ptNames").uncheck()
            assert "private-check" not in q("body").inner_text()
        q("#ptClear").click()
        assert q("#ptPair").text_content() == ""
    page.close()
    assert not errors, errors


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("page", type=Path)
    parser.add_argument("--channel")
    opts = parser.parse_args()
    with sync_playwright() as api:
        for engine in (api.chromium, api.firefox, api.webkit):
            kwargs = (
                {"channel": opts.channel}
                if opts.channel and engine.name == "chromium"
                else {}
            )
            b = engine.launch(**kwargs)
            for lang in ("en", "zh"):
                run(b, opts.page.resolve().as_uri(), lang)
                print(engine.name, lang, len(CASES), "checks passed", flush=True)
            b.close()
