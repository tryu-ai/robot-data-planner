# SPDX-License-Identifier: Apache-2.0
"""Browser smoke tests. Every public request is intercepted. No external service is needed."""

from argparse import ArgumentParser
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import re

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def create(*, fps=30, token="unit"):
    features = {
        k: dict(dtype="int64", shape=[1], names=None)
        for k in ("frame_index", "timestamp", "index", "episode_index", "task_index")
    }
    features["action"] = dict(dtype="float32", shape=[2], names=[token, "elbow"])
    return json.dumps(
        dict(
            features=features,
            codebase_version="v3.0",
            robot_type="private-robot",
            fps=fps,
            total_frames=80,
            total_episodes=3,
        )
    )


def upload(data):
    return dict(
        name="private-info.json", mimeType="application/json", buffer=data.encode()
    )


def check_size(p):
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1")


def run(browser, zh, offline):
    ctx = browser.new_context(accept_downloads=True, service_workers="block")
    page = ctx.new_page()
    page.set_default_timeout(5800)
    occurred = []
    errors = []
    pending = []

    def route_handler(route):
        req = route.request
        if not req.url.startswith(("http://", "https://")):
            route.continue_()
            return
        occurred.append(req)
        if not req.url.startswith("https://huggingface.co/datasets/"):
            route.abort()
            return
        if "/delayed/" in req.url:
            pending.append(route)
            return
        status = 429 if "/limited/" in req.url else 200
        head = {"Access-Control-Allow-Origin": "*", "Content-Type": "application/json"}
        route.fulfill(
            status=status, body=create(fps=25 if "/c/" in req.url else 30), headers=head
        )

    ctx.route("**/*", route_handler)
    ctx.add_cookies(
        [dict(url="https://huggingface.co", name="dummy", value="must-not-leave")]
    )
    page.on("pageerror", lambda e: errors.append(str(e)))
    path = ROOT / ("zh" if zh else "") / ("offline.html" if offline else "index.html")
    page.goto(path.as_uri())
    click = page.click
    visible = page.is_visible
    content = page.inner_text

    def wait(css):
        page.wait_for_selector(css, state="visible")

    wait("#headline")
    assert visible("#webMode") != offline and visible("#download") != offline
    assert ("相机" if zh else "Camera") in content("#headline")
    assert "1,042" in content("#lesson") and "892" in content("#lesson")
    for width in (320, 390, 720, 1024, 1440):
        page.set_viewport_size(dict(width=width, height=825))
        check_size(page)
    click('#presets [data-variant="2"]')
    assert "elbow" in content("#compare")
    click(".joint")
    assert page.get_attribute("#verdict", "data-state") == "ok" and "crf" in content(
        "#compare"
    )
    click("#swap")
    assert page.input_value("#left") == "1"
    click("#locale")
    assert page.get_attribute("html", "lang") == ("en" if zh else "zh-Hans")
    assert page.input_value("#left") == "1" and "crf" in content("#compare")
    click("#locale")
    click("#localMode")
    assert not visible("#results") and not occurred
    special = "private-action <b>not markup</b>"
    page.set_input_files("#files", [upload(create()), upload(create(token=special))])
    wait("#roster")
    assert page.locator(".member").count() == 2
    assert special in content("#compare") and not page.locator("#compare b").count()
    page.locator(".member input").first.fill("private-alias")
    click("#locale")
    assert "private-alias" in content("#roster")
    click("#locale")
    page.set_viewport_size(dict(width=320, height=760))
    check_size(page)
    click("#report")
    wait("#dump")
    dump = content("#dump")
    assert "private-" not in dump and "elbow" not in dump
    report = json.loads(dump)
    assert report["compared"][0]["reasons"] == ["axes"] and report["inputOrder"] == [
        "A",
        "B",
    ]
    assert report["synthetic"] is False
    with page.expect_download() as _download:
        click("#save")
    dl = _download.value
    assert dl.suggested_filename == "metadata-check.json"
    with TemporaryDirectory() as tmp:
        out = Path(tmp) / "report.json"
        dl.save_as(out)
        assert json.loads(out.read_bytes()) == report
        dl.delete()
    click("#close")
    page.set_input_files("#files", [upload(create(fps=20)), upload('{"incomplete":')])
    wait("#problem")
    assert page.locator(".member").count() == 2 and not occurred
    # The whole failed batch was discarded. Try again by pasting only the third file.
    click("#pastebox summary")
    page.fill("#json", create(fps=20))
    click("#add")
    wait(".member:nth-child(3)")
    assert not visible("#problem") and page.input_value("#json") == ""
    page.select_option("#right", "2")
    assert "fps" in content("#compare")
    page.locator(".member button").first.click()
    assert page.locator(".member").count() == 2 and "private-alias" not in content(
        "#roster"
    )
    legacy = json.dumps({"codebase_version": "v2.1"})
    page.set_input_files("#files", upload(legacy))
    wait(".member:nth-child(3)")
    page.select_option("#left", "2")
    assert page.get_attribute("#verdict", "data-state") == "old" and "v2.1" in content(
        "#marks"
    )
    click("#clear")
    assert not visible("#results") and "private-action" not in content("body")
    page.evaluate(
        """text=>{
        const dt = new DataTransfer();
        for (const id of [1,2]) dt.items.add(new File([text],"info.json",{type:"application/json"}));
        document.dispatchEvent(new DragEvent("drop",{dataTransfer:dt,bubbles:true,cancelable:true}));
        }""",
        create(),
    )
    wait("#roster")
    assert page.get_attribute("#verdict", "data-state") == "ok"
    assert not occurred
    page.set_input_files("#files", [upload(create())] * 23)
    wait("#problem")
    assert page.locator(".member").count() == 2
    check_size(page)
    if offline:
        raw = path.read_text(encoding="utf-8")
        assert "connect-src 'none'" in raw and not re.search(
            r"\b(fetch|XMLHttpRequest)\b", raw
        )
        click("#clear")
        assert not occurred
    else:
        check_web(page, occurred, pending)
    assert not errors, errors
    ctx.close()


def check_web(p, requests, pending):
    click = p.click
    click("#webMode")
    click("#fill")
    assert p.input_value("#repos").count("@") == 3
    p.fill("#repos", "invalid-host.example/toy?param=secret")
    click("#go")
    p.wait_for_selector("#problem")
    assert not requests
    p.fill("#repos", "org/a\norg/b\norg/c")
    click("#go")
    p.wait_for_selector("#results:visible, #problem:visible")
    assert p.is_visible("#results"), p.inner_text("#problem")
    assert len(requests) == 3
    assert "1 / 3" in p.inner_text("#summary")
    assert not p.is_visible("#outdated")
    for n, request in enumerate(requests):
        assert (
            request.url
            == f"https://huggingface.co/datasets/org/{'abc'[n]}/raw/main/meta/info.json"
        )
        assert request.method == "GET" and request.post_data is None
        headers = request.all_headers()
        assert not set(headers) & {"cookie", "authorization", "referer"}
        assert "private-" not in str(headers)
    p.select_option("#right", "2")
    assert "fps" in p.inner_text("#compare")
    p.fill("#repos", "org/a\norg/limited")
    assert p.is_visible("#outdated")
    click("#go")
    p.wait_for_selector("#problem")
    assert len(requests) == 5
    assert "1 / 3" in p.inner_text("#summary") and p.is_visible("#outdated")
    p.fill("#repos", "org/delayed\norg/b")
    with p.expect_request("**/delayed/**"):
        click("#go")
    click("#stop")
    for route in pending:
        route.abort()
    assert not p.is_visible("#pending") and "1 / 3" in p.inner_text("#summary")
    click("#localMode")
    assert p.locator(".member").count() == 2
    click("#clear")
    click("#webMode")
    assert p.input_value("#repos") == "" and not p.is_visible("#results")
    assert len(requests) == 6
    check_size(p)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument(
        "--chrome",
        action="store_true",
        help="Use Google Chrome instead of the Playwright build of Chromium.",
    )
    args = parser.parse_args()
    with sync_playwright() as w:
        for engine in (w.chromium, w.firefox, w.webkit):
            options = (
                {"channel": "chrome"}
                if args.chrome and engine.name == "chromium"
                else {}
            )
            browser = engine.launch(**options)
            try:
                for offline in (False, True):
                    for zh in (False, True):
                        run(browser, zh, offline)
                        print(
                            engine.name,
                            "zh" if zh else "en",
                            "offline" if offline else "web",
                            "ok",
                            flush=True,
                        )
            finally:
                browser.close()


if __name__ == "__main__":
    main()
