"""Offline checks for each edition. Pass fixtures.py's directory. No private inputs."""

from __future__ import annotations
import argparse
import csv
import io
import json
from pathlib import Path
import tempfile
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parents[1]
WIDTHS = (320, 360, 390, 470, 560, 580, 760, 810, 1000, 1110, 1370)


def run(b, code, fixture, original=None):
    errors = []
    unexpected = []
    path = HERE / ("zh" if code == "zh" else "") / "index.html"
    ctx = b.new_context(
        offline=True, accept_downloads=True, viewport={"width": 1365, "height": 865}
    )
    p = ctx.new_page()
    p.on(
        "request",
        lambda r: (
            unexpected.append(r.url.split(":")[0])
            if not r.url.startswith(("file:", "blob:", "data:"))
            else None
        ),
    )
    p.on("pageerror", lambda e: errors.append(str(e)[:180]))
    p.on(
        "console", lambda m: errors.append(m.text[:120]) if m.type == "error" else None
    )
    p.set_default_timeout(6800)
    p.goto(path.as_uri())
    loc = lambda id: p.locator("#" + id)
    val = lambda id: loc(id).inner_text()
    tap = lambda id: loc(id).click()

    def want(id, s):
        assert val(id) == s, (id, val(id), s, errors)

    def click_cost(level):
        p.locator('[data-cost="' + level + '"]').click()

    saved = []

    def download(id):
        with p.expect_download() as wait:
            tap(id)
        f = wait.value
        saved.append(f.suggested_filename)
        return Path(f.path()).read_bytes()

    def gaps(id):
        return list(csv.DictReader(io.StringIO(download(id).decode())))

    layouts = 0

    def layout(state):
        nonlocal layouts
        for width in WIDTHS:
            p.set_viewport_size(dict(width=width, height=800))
            result = p.evaluate("""() => {
             const outside=[...document.querySelectorAll("body *")].filter(x=>{
                if(!x.offsetWidth||x.matches('input,textarea,script,option,svg *,a.skip'))return false;
                const r=x.getBoundingClientRect();return r.right>innerWidth+2||r.left< -2||(x.clientWidth>0&&x.scrollWidth>x.clientWidth+4);
             }).map(x=>[x.tagName,x.className,x.id,x.scrollWidth,x.clientWidth]).slice(0,8);
             return [document.documentElement.scrollWidth-innerWidth,outside]
            }""")
            assert result[0] <= 1 and not result[1], (width, state, result)
            layouts += 1
        p.set_viewport_size(dict(width=1120, height=831))

    want("total", "269")
    want("noMove", "+4")
    want("rate", "96.45%")
    want("rateStart", "85.84%")
    layout("initial")
    loc("strength").select_option("direct")
    want("total", "58")
    click_cost("max")
    want("total", "65")
    assert json.loads(download("getSummary"))["requireAllJoints"]
    layout("direct")
    loc("strength").select_option("mask")
    want("total", "269")
    tap("moveDemo")
    want("demoValue", "1")
    loc("demoN").press("End")
    want("demoValue", "23")
    tap("moveDemo")
    want("demoValue", "0")
    assert len(gaps("getList")) == 269
    options = gaps("getCosts")
    assert len(options) == 12
    assert [
        (int(x["retired"]), int(x["review"]), int(x["total"]))
        for x in (options[0], options[1], options[-1])
    ] == [(0, 0, 265), (0, 4, 269), (23, 37, 279)]
    assert [q["episode"] for q in gaps("getChanges")] == ["26", "54", "79", "99"]
    assert download("getSource") == (HERE / "examples/hands.csv").read_bytes()
    click_cost("max")
    want("total", "279")
    assert len(gaps("getChanges")) == 60
    loc("goto").fill("72")
    tap("go")
    tap("pin")
    want("total", "278")
    loc("spans").locator("summary").click()
    assert "[30, 60)" in val("ranges")
    tap("lang")
    want("total", "278")
    assert loc("pin").get_attribute("aria-pressed") == "true"
    layout("pinned")
    tap("unpin")
    click_cost("max")
    want("total", "279")
    click_cost("0")
    for _ in range(5):
        tap("plus")
    want("total", "273")
    result = json.loads(download("getSummary"))
    assert (result["plan"]["retired"], result["plan"]["next"]) == (4, 6)
    click_cost("next")
    want("total", "274")
    tap("lang")
    for mode, start in [
        ("both", "108"),
        ("left", "155"),
        ("right", "206"),
        ("any", "265"),
    ]:
        loc("channel").select_option(mode)
        want("aligned", start)
    for w, s in [(15, "615"), (45, "157"), (60, "100"), (30, "269")]:
        p.locator('[data-w="' + str(w) + '"]').click()
        want("total", s)
    loc("width").fill("2.1")
    assert not loc("output").is_visible()
    loc("width").fill("1000")
    want("total", "0")
    assert loc("getList").is_disabled()
    loc("width").fill("30")
    loc("view").select_option("none")
    assert "87" in val("stepTitle")
    loc("view").select_option("gain")
    loc("goto").fill("no")
    tap("go")
    assert val("navError")
    loc("paste").fill("episode,frames,bad_from,bad_until\n1,5,0,7")
    tap("run")
    loc("cancel").wait_for(state="hidden")
    assert val("message") and "2" in val("message")
    want("total", "269")
    tap("reset")
    tap("fillExample")
    tap("run")
    loc("inputInfo").wait_for(state="visible")
    want("total", "8")
    click_cost("max")
    want("total", "9")
    tap("reset")
    loc("file").set_input_files(str(fixture / "withheld.csv"))
    loc("inputInfo").wait_for(state="visible")
    want("total", "6")
    click_cost("max")
    want("total", "7")
    assert "617384065" in val("stepTitle")
    layout("private")
    tap("lang")
    sanitized = download("getSummary")
    assert (
        b"735190487" not in sanitized
        and b"617384065" not in sanitized
        and b"withheld" not in sanitized
        and b"file:" not in sanitized
    )
    own = download("getList")
    assert b"735190487" in own
    clean = download("save")
    assert clean == path.read_bytes(), (len(clean), path.stat().st_size)
    assert b"735190487" not in clean and b"617384065" not in clean
    tap("reset")
    want("total", "269")
    loc("tableFormat").select_option("column")
    loc("ownWidth").fill("2")
    loc("file").set_input_files(str(fixture / "repeat.parquet"))
    loc("cancel").wait_for(state="hidden")
    assert val("message")
    want("total", "269")
    layout("failure")
    loc("file").set_input_files(str(fixture / "zstd.parquet"))
    loc("inputInfo").wait_for(state="visible")
    want("total", "3")
    tap("reset")
    loc("tableFormat").select_option("hands")
    loc("ownWidth").fill("2")
    loc("file").set_input_files(str(fixture / "plain_hands.parquet"))
    loc("inputInfo").wait_for(state="visible")
    want("total", "3")
    tap("reset")
    if original is not None:
        loc("tableFormat").select_option("hands")
        loc("file").set_input_files(str(original))
        loc("inputInfo").wait_for(state="visible")
        want("total", "269")
        assert "16,183" in val("inputInfo")
        assert download("getSource") == (HERE / "examples/hands.csv").read_bytes()
        click_cost("max")
        want("total", "279")
        tap("reset")
        loc("tableFormat").select_option("hands")
        loc("localStrength").select_option("direct")
        loc("file").set_input_files(str(original))
        loc("inputInfo").wait_for(state="visible")
        want("total", "58")
        click_cost("max")
        want("total", "65")
        assert json.loads(download("getSummary"))["requireAllJoints"]
    assert not unexpected and not errors, (unexpected, errors)
    with tempfile.TemporaryDirectory() as d:
        copy = Path(d) / "demo.html"
        copy.write_bytes(clean)
        p.goto(copy.as_uri())
        want("total", "269")
        assert not errors and not unexpected, (errors, unexpected)
        assert download("save") == clean
    for anchor, number in (("direct", "65"), ("five", "273"), ("step-72", "279")):
        p.goto("about:blank")
        p.goto(path.as_uri() + "#" + anchor)
        want("total", number)
        if anchor == "step-72":
            assert "72" in val("stepTitle")
    assert not errors and not unexpected, (errors, unexpected)
    assert not ctx.cookies() and not p.evaluate(
        "localStorage.length+sessionStorage.length"
    )
    ctx.close()
    return dict(
        layouts=layouts,
        downloads=len(saved),
        offline=True,
        errors=errors,
        network=unexpected,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("fixture", type=Path)
    parser.add_argument(
        "--original",
        type=Path,
        help="Optional sole table from the credited public sample, matching the pinned version",
    )
    parser.add_argument(
        "--engines", nargs="+", default=["chromium", "firefox", "webkit"]
    )
    opts = parser.parse_args()
    with sync_playwright() as pw:
        for key in opts.engines:
            b = (
                pw.chromium.launch(channel="chrome")
                if key == "chrome"
                else getattr(pw, key).launch()
            )
            for ui in ["zh", "en"]:
                print(key, ui, run(b, ui, opts.fixture, opts.original), flush=True)
            b.close()


if __name__ == "__main__":
    main()
