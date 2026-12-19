# SPDX-License-Identifier: Apache-2.0
"""Check both local tool directories and the older bookmarked planner routes."""

from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
URL = (ROOT / "index.html").as_uri()


def verify(pw, name):
    b = getattr(pw, name).launch(
        **({"channel": "chrome"} if name == "chromium" else {})
    )
    for lang in ("zh", "en"):
        p = b.new_page(locale="zh-CN" if lang == "zh" else "en-US")
        p.set_default_timeout(5500)
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)[:90]))
        p.on(
            "request",
            lambda r: errors.append("network") if r.url.startswith("http") else None,
        )
        p.route("http://**", lambda r: r.abort())
        p.route("https://**", lambda r: r.abort())
        p.goto(URL)
        expect(p.locator("#desk")).to_be_visible()
        expect(p.locator("#desk h1")).to_contain_text(
            "机器人" if lang == "zh" else "LeRobot"
        )
        p.locator("#locale a:first-child").click()
        expect(p.locator("#desk h1")).to_contain_text(
            "LeRobot" if lang == "zh" else "机器人"
        )
        p.locator("#locale a:first-child").click()
        expect(p.locator("#desk h1")).to_contain_text(
            "机器人" if lang == "zh" else "LeRobot"
        )
        for w in (320, 360, 390, 440, 640, 745, 820, 821, 890, 1150, 1360):
            p.set_viewport_size(dict(width=w, height=840))
            assert p.evaluate("""document.documentElement.scrollWidth<=innerWidth&&
            ![...document.querySelectorAll("header a,header nav,.door,.door a,.deskhead,.demoDoor,.sampleBar,.oldDoor,#footer")].some(x=>x.clientWidth>0&&x.scrollWidth>x.clientWidth+2)"""), (
                lang,
                w,
            )
        for key, folder in [
            ("stepDoor", "overlap"),
            ("firstDoor", "merge"),
            ("secondDoor", "receipt"),
            ("thirdDoor", "motion"),
            ("locateMine", "receipt/locate"),
            ("locateExample", "receipt/locate"),
            ("cutDemo", "receipt/cut"),
            ("cutCheck", "receipt/cut"),
            ("cutTest", "receipt/cut"),
            ("cutStudy", "receipt/cut"),
            ("ramMine", "ram"),
            ("ramDemo", "ram"),
            ("windowMine", "windows"),
            ("windowDemo", "windows"),
            ("windowStrict", "windows"),
        ]:
            p.goto(URL + "#tools-" + lang)
            expected = (
                ROOT / folder / ("zh" if lang == "zh" else "") / "index.html"
            ).as_uri()
            p.locator("#" + key).click()
            p.wait_for_load_state("load")
            assert p.url.split("#")[0] == expected, (key, lang)
            if key == "stepDoor":
                expect(p.locator("#stepNumber")).to_contain_text("74")
                expect(p.locator("#expect")).to_contain_text("047")
                expect(p.locator("#observed")).to_contain_text("086")
            if key == "ramMine":
                assert p.url.endswith("#local")
                expect(p.locator("#py")).to_be_visible()
            if key == "ramDemo":
                expect(p.locator("#held")).to_contain_text("67.5 MiB")
                p.locator("[data-at='694']").click()
                expect(p.locator("#total")).to_contain_text("54 MiB")
            if key == "windowDemo":
                expect(p.locator("#total")).to_have_text("269")
                p.locator("#moveDemo").click()
                expect(p.locator("#demoValue")).to_have_text("1")
            if key == "windowMine":
                assert p.url.endswith("#mine")
                expect(p.locator("#file")).to_be_visible()
            if key == "windowStrict":
                expect(p.locator("#total")).to_have_text("65")
            if key == "cutDemo":
                expect(p.locator("#rangeA")).to_have_text("#028–#057")
            if key == "cutCheck":
                assert p.url.endswith("#check")
                expect(p.locator("#own")).to_be_visible()
            if key == "cutTest":
                assert p.url.endswith("#test")
                expect(p.locator("#test")).to_be_visible()
                expect(p.locator("#getCard")).to_be_visible()
            if key == "cutStudy":
                assert p.url.endswith("#study")
                expect(p.locator("#fact")).to_contain_text("#842")
            if key == "secondDoor":
                expect(p.locator("#pick")).to_be_visible()
            if key == "thirdDoor":
                expect(p.locator("#match")).to_have_text("39")
            if key == "locateMine":
                expect(p.locator("#tryExercise")).to_be_visible()
            if key == "locateExample":
                expect(p.locator("#file")).to_have_text("file-001.parquet")
                expect(p.locator("#version")).to_have_value("before")
            if key == "firstDoor":
                assert p.url.endswith("#find")
        for prefix in ["", "study-", "plan-"]:
            p.goto(URL + "#" + prefix + lang)
            expect(p.locator("#main")).to_be_visible()
            expect(p.locator("#desk")).to_be_hidden()
            p.locator("#brand").click()
            expect(p.locator("#desk")).to_be_visible()
        p.close()
        assert not errors, errors
    print(
        name, b.version, "tool paths, layout, language and bookmarks passed", flush=True
    )
    b.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        for name in ("chromium", "firefox", "webkit"):
            verify(pw, name)
