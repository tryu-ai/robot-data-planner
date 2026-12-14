# SPDX-License-Identifier: Apache-2.0
"""Exercise both offline pages. All inputs are invented by fixtures.py --suite."""

import argparse
import json
from pathlib import Path
import subprocess
import tempfile

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]

GOOD = ("clean", "pages", "long", "noself")
REVIEW = ("span", "alias", "pointer", "mixed", "zstd", "none", "balanced", "many")
BAD = (
    "incomplete",
    "invalid",
    "floating",
    "empty",
    "version",
    "broken",
    "brokenlast",
    "gzip",
)
CASES = GOOD + REVIEW + BAD


def cli(fixtures):
    reports = {}
    for name in CASES:
        path = fixtures / name / "meta"
        assert path.is_dir(), "Run fixtures.py --suite first"
        p = subprocess.run(
            ["node", str(ROOT / "check.cjs"), str(path)],
            capture_output=True,
            timeout=20,
        )
        code = 0 if name in GOOD else 1 if name in REVIEW else 2
        assert p.returncode == code, (name, p.returncode, code)
        assert all(
            s not in p.stdout + p.stderr
            for s in (
                b"toy_axis",
                b"private-",
                b"unrelated-fixture-data",
                b".parquet",
                str(path).encode(),
            )
        )
        if name in BAD:
            assert not p.stdout and p.stderr
            reports[name] = None
        else:
            assert not p.stderr
            reports[name] = json.loads(p.stdout)
            assert reports[name]["source"] == "input"
    assert reports["none"] == reports["zstd"] == reports["mixed"]
    assert reports["pointer"]["review"] == ["pointer"]
    assert reports["noself"]["counts"]["absentPartPointers"] == 4
    assert reports["many"]["counts"]["missingPositions"] == 300
    return reports


def aborted(route):
    route.abort()


def wait_for_result(page):
    page.locator('#origin:text-matches("本机|Local"), #error:visible').first.wait_for(
        timeout=11000
    )


def view(page, width):
    page.set_viewport_size(dict(width=width, height=830))
    assert page.evaluate("document.documentElement.scrollWidth<=window.innerWidth"), (
        width
    )
    assert not page.evaluate(
        """[...document.querySelectorAll('button,section,h1,h2,#value,#metrics,#board,td')].filter(n=>n.scrollWidth>n.clientWidth+2&&n.clientWidth>0).map(n=>n.id||n.tagName)"""
    ), width


def check(browser, fixtures, lang, reports):
    root = ROOT / lang / "index.html"
    faults = []
    p = browser.new_page(viewport=dict(width=1210, height=850))
    p.set_default_timeout(4200)
    p.on("pageerror", lambda e: faults.append(type(e).__name__))
    p.on(
        "request",
        lambda r: (
            faults.append("external request")
            if r.url.startswith(("http:", "https:"))
            else None
        ),
    )
    p.route("https://**", aborted)
    p.route("http://**", aborted)
    p.add_init_script(
        script="""{
      const raw=Blob.prototype.arrayBuffer;
      window.readNames=[];
      Blob.prototype.arrayBuffer=function(){
        if(this instanceof File)window.readNames.push(this.name);
        return raw.apply(this,arguments);
      };
    }"""
    )
    p.goto(root.as_uri())
    assert p.locator("#value").inner_text().startswith("630")
    assert p.locator("#directory").evaluate("e=>'webkitdirectory' in e")
    for width in [320, 390, 720, 768, 1024, 1440]:
        view(p, width)
    p.locator("#metrics button").nth(1).click()
    assert p.locator("#value").inner_text().startswith("400")
    assert p.locator("#tracks .mutedPart").count() == 2
    p.locator("#metrics button").nth(2).click()
    assert p.locator("#value").inner_text().startswith("430")
    p.locator("#metrics button").nth(3).click()
    assert p.locator("#value").inner_text().startswith("400")
    p.locator("#preview").click()
    assert "630" in p.locator("#json").text_content()
    p.locator("#asData").click()
    assert json.loads(p.locator("#json").text_content())["source"] == "invented"
    p.keyboard.press("Escape")
    p.locator("#dialog").wait_for(state="hidden")
    p.locator('[data-case="balanced"]').click()
    assert p.locator("#tracks .ribbon .hole").count() == 1
    assert p.locator("#tracks .ribbon .shared").count() == 1
    assert p.locator("#tracks .unit").count() == 4
    p.locator('[data-case="clean"]').click()
    assert p.locator("#board.clean").is_visible()
    assert p.locator("#rows tr").count() == 4
    p.locator("#locale").click()
    assert p.locator("html").get_attribute("lang") == ("en" if lang else "zh-Hans")
    p.locator("#locale").click()
    for name in (
        "mixed",
        "pages",
        "pointer",
        "clean",
        "long",
        "noself",
        "many",
        "alias",
        "span",
        "balanced",
        "none",
        "zstd",
        *BAD,
    ):
        p.evaluate("window.readNames=[]")
        p.locator("#directory").set_input_files(fixtures / name / "meta")
        wait_for_result(p)
        assert not p.locator("#directory").input_value()
        names = p.evaluate("window.readNames")
        assert names and all(s == "info.json" or s.startswith("file-") for s in names)
        assert len(names) == len(set(names))
        if name in BAD:
            assert (
                p.locator("#error").is_visible() and p.locator("#board").is_hidden()
            ), name
            assert (
                p.locator("#details").is_hidden()
                and not p.locator("#json").text_content()
            )
            continue
        assert p.locator("#error").is_hidden(), (
            name,
            p.locator("#error").text_content(),
        )
        assert (p.locator("#board.clean").count() == 1) == (name in GOOD)
        if name in ("mixed", "long", "many"):
            for w in (320, 390, 845, 1330):
                view(p, w)
        p.locator("#preview").click()
        note = p.locator("#json").text_content()
        assert not any(
            term in note for term in ("toy_axis", "private-", ".parquet", "file-000")
        )
        if name == "mixed":
            assert all(x in note for x in ("630", "400", "430", "230"))
            with p.expect_download() as d:
                p.locator("#save").click()
            with tempfile.TemporaryDirectory() as temp:
                doc = Path(temp) / "counts.txt"
                d.value.save_as(doc)
                assert d.value.suggested_filename == "index-counts.txt"
                assert doc.read_text(encoding="utf-8").strip() == note.strip()
        p.locator("#asData").click()
        raw = p.locator("#json").text_content()
        assert json.loads(raw) == reports[name], name
        if name == "mixed":
            assert len(names) == 3
            with p.expect_download() as d:
                p.locator("#save").click()
            with tempfile.TemporaryDirectory() as temp:
                doc = Path(temp) / "counts.json"
                d.value.save_as(doc)
                assert d.value.suggested_filename == "index-counts.json"
                assert json.loads(doc.read_bytes()) == reports[name]
        p.locator("#close").click()
        if name == "pages":
            assert p.locator("#page").inner_text() == "1 / 5"
            for _ in range(4):
                p.locator("#next").click()
            assert p.locator("#rows tr").count() == 1
            assert p.locator("#next").is_disabled()
            p.locator("#prev").click()
            assert p.locator("#page").inner_text() == "4 / 5"
        if name == "mixed":
            p.locator("#jump").click()
            assert p.locator("#rows tr").count() == 2
            assert p.locator("#paths code").count() == 2
            assert "P1" in p.locator("#rows tr").nth(0).inner_text()
            assert "P2" in p.locator("#rows tr").nth(1).inner_text()
            p.locator("#backRows").click()
            p.locator("#showAll").click()
            assert p.locator("#rows tr").count() == 6
            if not p.locator("#partList").evaluate("e=>e.open"):
                p.locator("#partList summary").click()
            assert p.locator("#paths code").count() == 2
            p.locator("#clear").click()
            for key in [
                "paths",
                "rows",
                "verdict",
                "short",
                "json",
                "progress",
                "meaning",
                "metrics",
                "origin",
            ]:
                assert not p.locator("#" + key).text_content()
    p.evaluate("window.readNames=[]")
    p.locator("#directory").set_input_files(fixtures / "mixed")
    p.locator("#error").wait_for()
    assert not p.evaluate("window.readNames")
    p.locator("#clear").click()
    assert p.locator("#empty").is_visible()
    # Stop a pending worker before any read and ensure stale values cannot reappear.
    p.evaluate(
        "void(window.Worker=class {postMessage(){} terminate(){window.stopped=true;}})"
    )
    p.locator("#directory").set_input_files(fixtures / "mixed" / "meta")
    p.locator("#cancel").click()
    assert not p.evaluate("window.readNames") and p.evaluate("window.stopped")
    p.evaluate("void(window.Worker=class {constructor(){throw new Error('stopped')}})")
    p.locator("#directory").set_input_files(fixtures / "mixed" / "meta")
    assert p.locator("#error").is_visible() and p.locator("#board").is_hidden()
    p.reload()
    for fragment in ["#balanced", "#clean", "#own", "#mixed"]:
        p.goto(root.as_uri() + fragment)
        if fragment == "#own":
            p.locator("#board").wait_for(state="hidden")
        else:
            p.locator(
                '[data-case="' + fragment[1:] + '"][aria-pressed="true"]'
            ).wait_for()
    assert not faults, faults
    p.close()


def main():
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument("suite", type=Path)
    a.add_argument("--browsers", nargs="+", default=["chromium", "firefox", "webkit"])
    a.add_argument(
        "--chrome",
        action="store_true",
        help="Use installed Chrome in place of Chromium.",
    )
    args = a.parse_args()
    fixtures = args.suite.resolve()
    expected = cli(fixtures)
    with sync_playwright() as p:
        for engine in args.browsers:
            options = (
                {"channel": "chrome"} if engine == "chromium" and args.chrome else {}
            )
            browser = getattr(p, engine).launch(**options)
            for folder in ["", "zh"]:
                check(browser, fixtures, folder, expected)
                print(
                    engine,
                    browser.version,
                    folder or "en",
                    len(expected),
                    "folder cases passed",
                    flush=True,
                )
            browser.close()


if __name__ == "__main__":
    main()
