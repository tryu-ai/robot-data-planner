# SPDX-License-Identifier: Apache-2.0
"""Exercise the offline lesson, answers, downloads, and round-trip A/B checks."""

from pathlib import Path
from tempfile import TemporaryDirectory
from io import BytesIO
from zipfile import ZipFile
import argparse
import importlib.util

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("lesson_build", HERE / "build.py")
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)
EXPECTED = build.as_zip(build.inputs())


def save(p, selector, name):
    with p.expect_download() as pending:
        p.locator(selector).click()
    download = pending.value
    assert download.suggested_filename == name, (selector, download.suggested_filename)
    raw = download.path().read_bytes()
    download.delete()
    return raw


def fit(p, stage, widths):
    for w in widths:
        p.set_viewport_size(dict(width=w, height=838))
        bad = p.evaluate("""()=>{
        return Array.from(document.querySelectorAll("body, header, .file, nav, .desk, #board, .covered span, .cells, .seg, .chips span, table, .line, #test, section,#actions, .choices button, .paper, .paperhead, footer, blockquote"))
          .filter(e=>e.getBoundingClientRect().width>0&&e.scrollWidth>e.clientWidth+2)
          .map(e=>[e.tagName,e.id,e.className,e.scrollWidth,e.clientWidth])
        }""")
        assert not bad, (stage, w, bad)


def check(b, locale, root, pictures=None):
    suffix = "zh/index.html" if locale == "zh" else "index.html"
    link = (root / suffix).as_uri()
    context = b.new_context(accept_downloads=True)
    errors = []
    web = []
    context.on(
        "request",
        lambda req: (
            web.append(req.resource_type)
            if req.url.startswith(("https:", "http:"))
            else None
        ),
    )
    context.route("https://**", lambda r: r.abort())
    context.route("http://**", lambda r: r.abort())
    p = context.new_page()
    p.set_default_timeout(8000)
    p.on("pageerror", lambda exc: errors.append(str(exc)[:100]))
    p.goto(link)

    def g(name):
        return p.locator("#" + name)

    def layout(name):
        fit(
            p, name, [320, 352, 375, 390, 412, 600, 601, 768, 900, 901, 970, 1024, 1250]
        )
        if pictures:
            for w in (375, 1250):
                p.set_viewport_size(dict(width=w, height=850))
                p.screenshot(path=pictures / f"{locale}-{name}-{w}.png")

    assert g("ticks").locator(".active").count() == 1
    assert (
        p.locator(".covered span").count() == 16
        and p.locator(".covered .hot").count() == 0
    )
    assert (
        len(
            set(
                p.locator(".covered span").evaluate_all(
                    "(els)=>els.map(e=>getComputedStyle(e).backgroundColor)"
                )
            )
        )
        == 1
    )
    layout("start")

    def choice(i, ok):
        p.locator("#actions>button").nth(i).click()
        assert g("next").is_visible() == ok
        assert g("message").get_attribute("class") == ("ok" if ok else "hint")

    choice(0, False)
    choice(1, True)
    g("next").press("Enter")
    assert p.locator(".cells").all_text_contents() == ["00000111", "22233333"]
    buttons = p.locator(".choices button")
    for wrong in (0, 3):
        buttons.nth(wrong).click()
    g("check").click()
    assert g("next").is_hidden()
    buttons.nth(1).click()
    assert len(g("message").text_content()) > 5
    for wrong in (0, 3):
        buttons.nth(wrong).click()
    assert g("check").is_disabled()
    buttons.nth(1).click()
    buttons.nth(2).click()
    g("check").click()
    assert g("next").is_visible()
    layout("two")
    g("next").click()
    assert p.locator(".absent").count() == 1 and p.locator(".cells span").count() == 8
    choice(1, False)
    choice(0, True)
    layout("partial")
    g("next").click()
    assert p.locator(".chips span").count() == 10
    assert p.locator(".found").inner_text() == "#807"
    choice(0, False)
    choice(1, False)
    choice(2, True)
    layout("report")
    g("next").click()
    assert g("handoff").is_visible()
    assert p.locator(".outcomes td").all_text_contents() == [
        "3",
        "1,693",
        "175",
        "1,693",
        "1,693",
        "1,693",
    ]
    layout("finish")
    note = save(p, "#save", "episode-807.txt").decode()
    assert note.startswith(g("note").text_content()) and all(
        k in note
        for k in ["211", "143", "626", "768", "8695891", "037", "discussions/10"]
    )
    assert "file:" not in note.lower()
    for name in ["teacher", "student"]:
        p.locator(f'[data-paper="{name}"]').click()
        assert g(name).is_visible()
        assert p.locator(".paper:visible").count() == 1
        layout(name)
        if pictures:
            p.pdf(
                path=pictures / f"{locale}-{name}.pdf",
                prefer_css_page_size=True,
                display_header_footer=False,
            )
        if name == "teacher":
            p.keyboard.press("Escape")
        else:
            g("close").click()
        assert g("screen").is_visible() and g("sheet").is_hidden()
    g("back").click()
    assert p.locator(".found").inner_text() == "#807" and g("next").is_hidden()
    g("reset").click()
    assert p.locator(".covered span").count() == 16
    raw = save(p, "#pair", "episode-pair.zip")
    assert raw == EXPECTED
    checker = g("checker").evaluate("e=>e.href")
    assert checker == (root.parent / suffix).as_uri() + "#own"
    p.goto(checker)
    with TemporaryDirectory() as d:
        with ZipFile(BytesIO(raw)) as z:
            z.extractall(d)
        for version, count in (("A", 2), ("B", 0)):
            g("rootPicker").set_input_files(Path(d) / version)
            g("localSummary").wait_for()
            if not g("csvBox").evaluate("e=>e.open"):
                g("csvBox").locator("summary").click()
            with p.expect_download() as pending:
                g("saveAll").click()
            csv = pending.value.path().read_bytes()
            pending.value.delete()
            assert (
                csv.count(b",different,") == count and csv.count(b",same,") == 4 - count
            )
            g("clear").click()
    for mode, listed in [("id", "037"), ("before", "037"), ("after", "211")]:
        p.goto((root.parent / suffix).as_uri() + "#" + mode + "-807")
        p.wait_for_function(
            "() => document.querySelector('#idInput').value==='807' && document.querySelector('#version').value==='"
            + ("inline" if mode == "id" else mode)
            + "'",
            timeout=6500,
        )
        assert g("file").text_content() == "file-211.parquet"
        if mode != "after":
            assert "file-" + listed in g("status").inner_text()
        else:
            assert not g("status").evaluate("e=>e.classList.contains('warn')")
    assert not web and not errors, (web, errors)
    context.close()


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument(
        "--images", type=Path, help="Empty output directory for Chromium previews"
    )
    cli.add_argument("--root", type=Path, default=HERE)
    args = cli.parse_args()
    if args.images:
        args.images.mkdir(exist_ok=False, parents=True)
    with sync_playwright() as pw:
        for i, engine in enumerate([pw.chromium, pw.firefox, pw.webkit]):
            b = engine.launch(**({"channel": "chrome"} if i == 0 else {}))
            for locale in ("zh", "en"):
                check(b, locale, args.root.resolve(), args.images if i == 0 else None)
                print(
                    engine.name,
                    b.version,
                    locale,
                    "offline, A/B round trip and ID 807 OK",
                    flush=True,
                )
            b.close()


if __name__ == "__main__":
    main()
