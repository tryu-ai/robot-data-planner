"""Check the local ledger and study in a fresh Chrome context."""

from pathlib import Path
import sys
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
URL = sys.argv[1] if len(sys.argv) > 1 else (ROOT / "index.html").as_uri()
assert URL.startswith(("file:", "https://", "http://127.0.0.1"))


def data(file):
    return (ROOT / file).read_text(encoding="utf8")


def test(b, w, lang):
    ctx = b.new_context(viewport=dict(width=w, height=820), accept_downloads=True)
    p = ctx.new_page()
    p.set_default_timeout(5000)
    f = p.locator
    errors = []
    seen = []
    p.on("request", lambda r: seen.append(r.url.split("#")[0]))
    p.on("pageerror", lambda e: errors.append(str(e)[:110]))
    p.on(
        "console", lambda e: errors.append(e.text[:110]) if e.type == "error" else None
    )

    def box():
        assert p.evaluate("innerWidth>=document.documentElement.scrollWidth")
        extra = p.evaluate(
            """Array.from(document.querySelectorAll('.paper,.tri,.btn,.chartbox,.batch,.financial,.ledgerMain,.intro')).filter(x=>x.clientWidth>0&&x.scrollWidth>x.clientWidth+1).map(x=>x.className)"""
        )
        assert not extra, (w, p.url, extra)

    def grab(button, file=None):
        with p.expect_download() as d:
            f(button).click()
        s = d.value.path().read_text(encoding="utf-8-sig")
        if file:
            assert s == data(file), (button, file)
        return s

    def feed(raw):
        f("#file").set_input_files(
            dict(name="never-echo-me.csv", mimeType="text/csv", buffer=raw)
        )

    def has(s, t):
        expect(f(s)).to_contain_text(t)

    def click(s):
        f(s).click()

    p.goto(URL + "#" + lang)
    has("#dash", "+840")
    has("#dash", "9,240")
    has("#dash", "36.67")
    has("#dash", "4,240")
    box()
    grab("#sample", "example.csv")
    grab("#cuts", "cuts.csv")
    feed(data("cuts.csv").encode())
    has("#dash", "-605.26")
    grab("#save", "seconds.csv")
    click('[data-rule="b"]')
    has("#dash", "-605.88")
    click("#more")
    assert grab("#save").endswith("3,3600,0,0,0,0\n")
    click("#reset")
    grab("#cash", "timeline.csv")
    grab("#save", "example.csv")
    click('[data-rule="b"]')
    has("#dash", "-1,320")
    has("#dash", "46.67")
    click('[data-delay="2"]')
    has("#dash", "-1,320")
    assert "4,240" not in f("#dash").inner_text()
    box()
    click('[data-mode="final"]')
    has("#dash", "4,240")
    has("#settled", "210")
    has("#settled", "44")
    f("#advance").fill("8800")
    has("#settled", "880")
    has("#dash", "1,320")
    assert "4,240" not in f("#dash").inner_text()
    box()
    click('[data-rule="a"]')
    has("#settled", "165")
    has("#settled", "56")
    has("#settled", "1,280")
    has("#dash", "+840")
    click('[data-delay="0"]')
    f("#advance").fill("0")
    has("#dash", "4,240")
    f("#advance").fill("4240")
    has("#dash", "5,000")
    f("#advance").fill("-1")
    assert not f("#cash").count()
    click('[data-mode="daily"]')
    assert not f("#advance").is_visible()
    click('[data-delay="2"]')
    click('[data-rule="b"]')
    f("#price").fill("0")
    assert not f("#cash").count()
    f("#price").fill("40")
    f("#lag").fill("999")
    assert not f("#cash").count()
    click("#reset")
    f('[data-i="0"][data-k="both"]').fill("0")
    assert not f("#cash").count()
    assert f("#save").is_disabled()
    f('[data-i="0"][data-k="both"]').fill("2340")
    grab("#cash", "timeline.csv")
    click("#more")
    assert f(".batch").count() == 7
    click('[data-rm="6"]')
    grab("#save", "example.csv")
    feed(
        b"day,paid_min,recorded_min,old_min,new_min,both_min\n1,60,60,=SecretInput,1,1\n"
    )
    has("#notice", "2")
    assert "SecretInput" not in f("body").inner_text()
    feed(
        (
            data("example.csv").splitlines()[0] + "\n" + "1,60,50,40,50,40\n" * 12
        ).encode()
    )
    f("#next").wait_for()
    click("#next")
    assert f(".batch").count() == 2
    click("#prev")
    box()
    click("#reset")
    feed(data("example.csv").encode())
    has("#tag", "Local" if lang == "en" else "本地")
    assert "never-echo-me" not in f("body").inner_text()
    grab("#cash", "timeline.csv")
    click('#nav a[href="#study-' + lang + '"]')
    has("#counts", "17.42")
    has("#cross", "91")
    has("#pilot", "19")
    has("#judge", "219")
    box()
    click('[data-rate="80"]')
    has("#cross", "102")
    click('[data-score="5"]')
    has("#counts", "6,439")
    click('[data-trial="seven"]')
    has("#pilot", "80%")
    f("#journal").select_option("commonOpus")
    has("#judge", "209")
    f("#journal").select_option("opusAllOverlap")
    has("#judge", "1,894")
    box()
    # Separate two bursts of human-initiated exports in Chrome.
    p.wait_for_timeout(1100)
    for s in ["comparisons", "decisions", "trials", "held"]:
        grab("#" + s, s + ".csv")
    click("#locale a:first-child")
    expect(f("html")).to_have_attribute("lang", "en" if lang == "zh" else "zh-Hans")
    click("#nav a:first-child")
    has("#dash", "840")
    box()
    assert not errors, errors
    assert seen == [URL], seen
    assert p.evaluate("localStorage.length===0&&sessionStorage.length===0")
    print(w, lang, "ledger and public study passed", flush=True)
    ctx.close()


with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome")
    for w in [320, 390, 768, 1360]:
        for lang in ("zh", "en"):
            test(b, w, lang)
    b.close()
