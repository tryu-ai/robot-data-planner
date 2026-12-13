"""Browser checks using only local, artificial or aggregated inputs."""

from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import sys

D = Path(__file__).resolve().parents[1]
URL = sys.argv[1] if len(sys.argv) > 1 else (D / "index.html").as_uri()
assert URL.startswith(("file:", "https://", "http://127.0.0.1"))


def run(browser, w, lang):
    ctx = browser.new_context(
        viewport={"width": w, "height": 860}, accept_downloads=True
    )
    p = ctx.new_page()
    p.set_default_timeout(4500)
    seen = []
    issues = []
    p.on("pageerror", lambda e: issues.append(str(e)[:120]))
    p.on(
        "console", lambda c: issues.append(c.text[:130]) if c.type == "error" else None
    )
    p.on("request", lambda r: seen.append(r.url.split("#")[0]))
    f = p.locator

    def box():
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"), (
            p.url,
            w,
        )
        extra = p.evaluate(
            """Array.from(document.querySelectorAll('.paper,.board,.pill,.cell,.tile,.btn,nav,.pitch,.graph,.controls,.tri')).filter(x=>x.clientWidth>0&&x.scrollWidth>x.clientWidth+2).map(x=>x.className)"""
        )
        assert not extra, (extra, p.url, w)

    def dl(s):
        with p.expect_download() as d:
            f(s).click()
        return d.value.path().read_text(encoding="utf-8-sig")

    def feed(s, content):
        f(s).set_input_files(
            dict(name="local-do-not-echo.csv", mimeType="text/csv", buffer=content)
        )

    def click(s):
        f(s).click()

    def switch(section):
        click('#nav a[href="#' + section + "-" + lang + '"]')
        f("#grid" if section == "study" else "#run").wait_for()
        box()

    p.goto(URL + "#" + lang)
    f("#yes").wait_for()
    box()
    click("#yes")
    expect(f("#boardbot")).to_contain_text("40 / 50")
    for i in range(9):
        click(f'[data-cell="{i}"]')
        expect(f("#boardbot")).to_contain_text(
            "50 / 50" if i in (1, 2, 4, 5) else "40 / 50"
        )
        box()
    click("#again")
    click("#no")
    box()
    switch("study")
    assert f(".cell").count() == 40
    expect(f("#info")).to_contain_text("1,680")
    f("#side").select_option("failure")
    expect(f("#info")).to_contain_text("12,658")
    f("#unit").select_option("frames")
    expect(f("#info")).to_contain_text("3,203,667")
    click('.cell[data-a="10000"][data-b="10000"]')
    expect(f("#info")).to_contain_text("3,721,431")
    box()
    assert dl("#sweep") == (D / "sweep.csv").read_text()
    assert dl("#dl-example") == (D / "with-top-up.csv").read_text()
    switch("plan")
    expect(f("#result")).to_contain_text("63,422")
    assert dl("#stock") == (D / "stock-only.csv").read_text()
    assert dl("#delivery") == (D / "with-top-up.csv").read_text()
    full = dl("#template")
    cost = dl("#dl-quotes")
    click("#sample")
    expect(f("#value")).to_contain_text("4,300")
    box()
    assert "offer,3,S08,N1,700,3,650,1950" in dl("#buy")
    f("#k").fill("66000")
    assert not f("#buy").count()
    click("#run")
    assert not f("#buy").count()
    click("#mini")
    assert dl("#template") == (D / "tiny.csv").read_text()
    assert not f("#buy").count()
    assert "new,S2,C3,0,10" in dl("#delivery")
    f("#p").fill("30")
    click("#run")
    assert not f("#delivery").count()
    f("#p").fill("0.001")
    click("#run")
    assert not f("#stock").count()
    click("#mini")
    feed("#file", b"site,collector,units\nS1,C2,3\nS4,C1,=NeverEchoThis\n")
    expect(f("#readStatus")).not_to_be_empty()
    expect(f("#readStatus")).to_contain_text("3")
    assert not f("#stock").count()
    assert "NeverEchoThis" not in f("body").inner_text()
    feed("#file", (D / "tiny.csv").read_bytes())
    f("#stock").wait_for()
    assert f("#mini").get_attribute("aria-pressed") == "false"
    feed("#quoteFile", (D / "tiny-quotes.csv").read_bytes())
    f("#buy").wait_for()
    expect(f("#value")).to_contain_text("38")
    feed("#quoteFile", b"site,collector,limit,ticks\nS1,C1,2,=NeverEchoThis\n")
    expect(f("#value")).to_contain_text("2")
    assert not f("#buy").count()
    click("#full")
    feed("#file", full.encode())
    expect(f("#full")).to_have_attribute("aria-pressed", "false")
    feed("#quoteFile", cost.encode())
    expect(f("#value")).to_contain_text("4,300")
    box()
    click("#locale a:first-child")
    expect(f("html")).to_have_attribute("lang", "zh-Hans" if lang == "en" else "en")
    expect(f("#value")).to_contain_text("4,300")
    click("#clear")
    assert not f("#buy").count()
    assert "NeverEchoThis" not in f("body").inner_text()
    assert "local-do-not-echo" not in f("body").inner_text()
    assert seen == [URL], seen
    assert not issues, issues
    assert p.evaluate("localStorage.length===0 && sessionStorage.length===0")
    print(w, lang, "passed", flush=True)
    ctx.close()


with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome")
    for w in [320, 390, 768, 1360]:
        for lang in ("zh", "en"):
            run(b, w, lang)
    b.close()
