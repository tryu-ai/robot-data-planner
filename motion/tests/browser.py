# SPDX-License-Identifier: Apache-2.0
"""Use a fresh test folder populated by examples.py. Opens local files only."""

import json
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parents[1]


def check(page):
    return page.evaluate("""()=>{
     const overflow=[...document.querySelectorAll('body *:not(pre)')].filter(
       x=>x.clientWidth&&x.scrollWidth>x.clientWidth+2&&!x.closest('.sr')&&!x.matches('input,select'));
     return [document.documentElement.scrollWidth-innerWidth,overflow.map(x=>x.id||x.tagName).slice(0,10)];
    }""")


def main(folder):
    expected = json.loads((folder / "expected.json").read_bytes())
    with sync_playwright() as pw:
        for name in ("chromium", "firefox", "webkit"):
            browser = getattr(pw, name).launch(
                **({"channel": "chrome"} if name == "chromium" else {})
            )
            page = browser.new_page()
            page.set_default_timeout(6000)
            seen = []
            page.on("pageerror", lambda e: seen.append(str(e)[:90]))
            page.on(
                "request",
                lambda r: (
                    seen.append("request")
                    if r.url.startswith(("http:", "https:"))
                    else None
                ),
            )
            page.route("https://**", lambda r: r.abort())
            page.route("http://**", lambda r: r.abort())

            def el(q):
                return page.locator("#" + q)

            def view():
                for w in (320, 390, 640, 768, 1120, 1360):
                    page.set_viewport_size(dict(width=w, height=810))
                    dx, items = check(page)
                    assert dx <= 0 and not items, (name, w, dx, items)

            def compare(key):
                el("preview").click()
                assert json.loads(el("data").text_content()) == expected[key]
                el("asRows").click()
                text = el("data").text_content()
                assert "example-axis" not in text and "episode_index," in text
                if key == "ok":
                    assert "0,0,7,5,4,1,4,1,3,3,0,0" in text
                with page.expect_download() as d:
                    el("save").click()
                assert d.value.path().read_bytes() == text.encode()
                el("close").click()

            for zh in [False, True]:
                page.goto((HERE / ("zh" if zh else "") / "index.html").as_uri())
                assert (
                    el("match").text_content() == "39"
                    and el("partial").text_content() == "18"
                ), seen
                assert "281" in el("list").text_content()
                view()
                el("left").click()
                assert el("range").text_content().endswith("/ 18")
                el("next").click()
                assert el("range").text_content().startswith("7")
                el("prev").click()
                el("long").click()
                page.locator("[data-level=whole]").click()
                assert el("left").is_disabled() and el("match").text_content() == "21"
                el("axis").select_option("-1")
                for q, n in zip(("frame", "second", "ten", "whole"), (295, 70, 41, 23)):
                    page.locator("[data-level=" + q + "]").click()
                    assert el("match").text_content() == str(n)
                el("locale").click()
                el("amount").press("End")
                assert el("need").text_content() == "7"
                el("open").click()
                view()
                for root in sorted(p for p in folder.iterdir() if p.is_dir()):
                    key = root.name
                    el("head").set_input_files(root / "meta/info.json")
                    el("parts").set_input_files(root / "data")
                    el("run").click()
                    page.locator("#scope:visible,#error:visible").first.wait_for()
                    if key in expected:
                        assert el("scope").is_visible(), (
                            key,
                            el("error").text_content(),
                            seen,
                        )
                        assert el("match").text_content() == (
                            "2" if key == "ok" else "0"
                        )
                        view()
                        compare(key)
                        el("clear").click()
                        assert el("match").text_content() == "39"
                        el("open").click()
                    else:
                        assert el("error").is_visible() and el("scope").is_hidden(), key
                page.locator("#own .reset").click()
                page.goto((HERE / "index.html").as_uri() + "#own")
                assert el("own").is_visible()
                page.goto((folder / "report.html").resolve().as_uri())
                assert el("localBanner").is_visible()
                compare("ok")
            assert not seen, seen[:5]
            print(
                name,
                browser.version,
                "controls, limits, exports, local reports, both languages OK",
                flush=True,
            )
            browser.close()


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())
