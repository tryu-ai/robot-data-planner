# SPDX-License-Identifier: Apache-2.0
"""Check all four pages under file:// while blocking every network request."""

from argparse import ArgumentParser
import json
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright, expect

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
from browser import check_size, create, upload  # noqa: E402

DB = json.loads((ROOT / "study/find/catalog.json").read_bytes())
ENTRY = next(r for r in DB if r["id"] == "M016")
EXACT = [
    r["repo"] + "@" + r["rev"]
    for r in DB
    if r["signature"] == ENTRY["signature"] and r["original"] != ENTRY["original"]
]
assert len(EXACT) == 13


def run(browser, zh, offline):
    c = browser.new_context(
        offline=True, service_workers="block", accept_downloads=True
    )
    p = c.new_page()
    p.set_default_timeout(7000)
    network = []
    errors = []
    p.on(
        "request",
        lambda x: (
            network.append(x.url) if x.url.startswith(("https:", "http:")) else None
        ),
    )
    p.on("pageerror", lambda x: errors.append(str(x)))
    p.goto(
        (
            ROOT / ("zh" if zh else "") / ("offline.html" if offline else "index.html")
        ).as_uri()
        + "#find"
    )
    sel = p.locator("#pickSource")
    click = p.click
    visible = p.is_visible

    def counts():
        return list(map(int, p.locator(".fCount strong").all_text_contents()))

    def width(w):
        p.set_viewport_size({"width": w, "height": 830})
        check_size(p)
        assert not p.evaluate("""Array.from(document.querySelectorAll('#find button, .fItem, .fCount, .fPick'))
            .some(x=>x.clientWidth && x.scrollWidth>x.clientWidth+1)""")

    def verify_rows(n):
        rows = p.locator(".fItem a")
        assert rows.count() == n
        for a in rows.all():
            assert re.fullmatch(
                re.escape("https://huggingface.co/datasets/")
                + "[a-zA-Z0-9._-]+/[a-zA-Z0-9._-]+/tree/[a-f0-9]{40}",
                a.get_attribute("href"),
            )
            assert "noreferrer" in a.get_attribute("rel")

    expect(sel).to_have_value("M016")
    assert sel.locator("option").count() == 128 and counts() == [127, 67, 59, 13]
    assert not visible("#fSame") and "25" in p.inner_text("#fCamera")
    assert not visible("#empty") and not visible("#results")
    for w in (320, 390, 640, 810, 1200):
        width(w)
    verify_rows(5)
    assert p.is_disabled("#fPrev")
    click("#fNext")
    click("#fNext")
    verify_rows(3)
    assert p.is_disabled("#fNext")
    click("#fPrev")
    assert "6–10" in p.inner_text("#fPage")
    with p.expect_download() as waiting:
        click("#fExport")
    file = waiting.value
    assert file.suggested_filename == "public-header-matches.txt"
    with TemporaryDirectory() as tmp:
        out = Path(tmp) / "list.txt"
        file.save_as(out)
        assert out.read_bytes() == ("\n".join(EXACT) + "\n").encode()
    click("#fCamera")
    assert not visible("#fExport")
    verify_rows(5)
    width(320)
    click("#fNext")
    click("#fExact")
    assert p.is_disabled("#fPrev")
    sel.select_option("M001")
    assert counts() == [127, 0, 0, 0] and not visible("#fExport")
    verify_rows(0)
    sel.select_option("M007")
    assert counts() == [127, 22, 22, 2] and "1" in p.inner_text("#fSame")
    click("#fSame")
    verify_rows(1)
    width(320)
    assert not visible("#fPager") and not visible("#fExport")
    click("#locale")
    assert counts() == [127, 22, 22, 2] and sel.input_value() == "M007"
    click("#locale")
    click("#hideFind")
    assert not visible("#find") and visible("#empty")
    click("#findLaunch")
    with p.expect_file_chooser() as chooser:
        click("#findFile")
    chooser.value.set_files(upload("{bad"))
    expect(p.locator("#problem")).to_be_visible()
    assert not visible("#finderResult") and not visible("#find")
    click("#findLaunch")
    with p.expect_file_chooser() as chooser:
        click("#findFile")
    chooser.value.set_files(upload(create(token="synthetic-hidden-action")))
    expect(p.locator("#originInfo")).to_contain_text("private-robot")
    assert (
        counts() == [128, 0, 0, 0]
        and not visible("#fExport")
        and not visible("#problem")
    )
    assert "private-info" not in p.inner_text("body")
    assert "synthetic-hidden-action" not in p.inner_text("#find")
    assert p.locator(".fItem").count() == 0
    p.set_input_files("#files", upload('{"codebase_version":"v2.1"}'))
    expect(sel).to_have_value("1")
    assert not visible("#finderResult") and visible("#findStatus")
    assert "private-robot" not in p.inner_text("#find")
    assert p.locator("#finderRows a").count() == 0 and visible("#pair")
    sel.select_option("0")
    assert counts() == [128, 0, 0, 0]
    click("#demoMode")
    assert not visible("#find")
    click("#localMode")
    assert counts() == [128, 0, 0, 0]
    click("#clear")
    assert not visible("#find") and not visible("#results")
    assert sel.locator("option").count() == 0
    assert "private-robot" not in p.inner_text("body")
    assert not p.locator("#originInfo").text_content()
    click("#pastebox summary")
    p.fill("#json", create())
    click("#add")
    expect(p.locator("#originInfo")).to_contain_text("private-robot")
    click("#clear")
    click("#findLaunch")
    assert counts() == [127, 67, 59, 13]
    assert not network and not errors, (network, errors)
    c.close()


def main():
    arg = ArgumentParser(description=__doc__)
    arg.add_argument("--chrome", action="store_true")
    opts = arg.parse_args()
    with sync_playwright() as w:
        for e in (w.chromium, w.firefox, w.webkit):
            b = e.launch(
                **(
                    {"channel": "chrome"}
                    if opts.chrome and e.name == "chromium"
                    else {}
                )
            )
            try:
                for offline in (False, True):
                    for zh in (False, True):
                        run(b, zh, offline)
                        print(
                            e.name,
                            "zh" if zh else "en",
                            "offline" if offline else "web",
                            "passed",
                            flush=True,
                        )
            finally:
                b.close()


if __name__ == "__main__":
    main()
