"""Offline browser checks. python browser.py [--chrome]"""

from __future__ import annotations
import argparse
import csv
import io
import json
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from contextlib import contextmanager
from threading import Thread
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SIZES = [
    320,
    350,
    360,
    375,
    390,
    412,
    540,
    590,
    591,
    680,
    760,
    850,
    851,
    880,
    1024,
    1051,
    1152,
    1366,
    1680,
]


class Static(BaseHTTPRequestHandler):
    def do_GET(self):
        choices = {
            "/": ROOT / "index.html",
            "/index.html": ROOT / "index.html",
            "/zh/": ROOT / "zh/index.html",
            "/zh/index.html": ROOT / "zh/index.html",
        }
        if self.path not in choices:
            return self.send_error(404)
        payload = choices[self.path].read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, *items):
        pass


@contextmanager
def host():
    with ThreadingHTTPServer(("127.0.0.1", 0), Static) as httpd:
        worker = Thread(target=httpd.serve_forever, daemon=True)
        worker.start()
        try:
            yield "http://127.0.0.1:" + str(httpd.server_port) + "/"
        finally:
            httpd.shutdown()
            worker.join()


def value(p, ident):
    return p.locator("#" + ident).inner_text().strip()


def check_width(p):
    # A field can scroll, its neighbours and the whole page must fit.
    return p.evaluate("""()=>{
    const off = [...document.querySelectorAll('button:not([hidden]),a,svg#chart,select,input,textarea,td,.stats>div,.tick,.answer,main,aside,#verdict,nav')].filter(x=>{
        const b=x.getBoundingClientRect()
        return b.width>1 && (b.left < -1||b.right>innerWidth+1||(x.tagName==='BUTTON'&&x.scrollWidth>x.clientWidth+2))
    })
    return [document.documentElement.scrollWidth-innerWidth,...off.map(x=>x.id||x.innerText.slice(0,20))]
    }""")


def csv_rows(p, id):
    with p.expect_download() as dl:
        p.locator("#" + id).click()
    f = dl.value
    assert f.suggested_filename.endswith(".csv")
    data = f.path().read_bytes()
    assert b"\r\n" in data
    rows = list(csv.DictReader(io.StringIO(data.decode("ascii"))))
    assert all(
        all(not str(v).startswith(("=", "+", "-", "@")) for v in d.values())
        for d in rows
    )
    return rows


def run(b, engine, cn, live, base):
    ctx = b.new_context(service_workers="block", accept_downloads=True, locale="en-US")
    p = ctx.new_page()
    p.set_default_timeout(7000)
    requests = []
    unexpected = []
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on(
        "console",
        lambda line: errors.append(line.text) if line.type == "error" else None,
    )
    suffix = "zh/" if cn else ""
    source = ROOT / suffix / "index.html"
    url = base + suffix if live else source.as_uri()

    def respond(route):
        uri = route.request.url
        requests.append(uri)
        if live and uri in (url, url + "index.html"):
            route.continue_()
        elif not live and uri == url:
            route.continue_()
        else:
            unexpected.append(uri)
            route.abort()

    ctx.route("**/*", respond)
    p.goto(url)
    p.evaluate("document.fonts.ready")

    def get(k):
        return value(p, k)

    def click(q):
        p.locator(q).click()

    def markers():
        return [
            int(s.replace(",", "")) for s in p.locator("#totals b").all_inner_texts()
        ]

    stats = dict(language="zh" if cn else "en", engine=engine, local=not live)
    assert not errors and markers() == [33, 33, 33, 0], errors
    assert (
        "74" in get("stepNumber")
        and "086" in get("observed")
        and "047" in get("expect")
    )
    if live:
        with p.expect_download() as dl:
            click("#offline")
        assert dl.value.path().read_bytes() == source.read_bytes()
    else:
        assert p.locator("#offline").is_hidden()
    with p.expect_download() as kit:
        click("#kit")
    assert kit.value.suggested_filename == "window-check.zip"
    data = kit.value.path().read_bytes()
    assert data == (ROOT / "window" / "window-check.zip").read_bytes()
    stats["kit_bytes"] = len(data)
    p.evaluate("scrollTo(0,0)")
    positions = []
    for width in SIZES:
        p.set_viewport_size({"width": width, "height": 844})
        p.evaluate("document.fonts.ready")
        assert check_width(p) == [0], (engine, cn, width, check_width(p))
        positions.append(round(p.locator("#where").bounding_box()["y"]))
    stats["widths"] = len(positions)
    stats["max_plot_top"] = max(positions)
    p.set_viewport_size({"width": 390, "height": 844})
    click("#jump")
    assert "73" in get("stepNumber") and "047" in get("observed")
    click("#jump")
    assert "74" in get("stepNumber")
    p.locator("#cursor").focus()
    p.keyboard.press("Home")
    assert p.locator("#cursor").input_value() == "1"
    p.keyboard.press("End")
    assert p.locator("#cursor").input_value() == "93"
    p.keyboard.press("ArrowLeft")
    assert p.locator("#cursor").input_value() == "92"
    p.locator("#cursor").click(position={"x": 1, "y": 40})
    assert int(p.locator("#cursor").input_value()) <= 3
    click("#jump")
    rows = csv_rows(p, "download")
    assert (
        len(rows) == 93
        and rows[73]["requested_index"] == "15282586"
        and rows[73]["actual_frame"] == "0"
    )
    assert sum(int(r["requested_has_extra"]) for r in rows) == 20
    click('[data-ids="53069"]')
    assert markers() == [28, 17, 17, 0] and p.locator("#start").input_value() == "11"
    assert p.locator("#cursor").input_value() == "93"
    click('[data-store="index"]')
    assert markers() == [28, 0, 0, 0] and p.locator("#start").input_value() == "11"
    assert p.locator("#cursor").input_value() == "93" and "047" in get("observed")
    click('[data-store="full"]')
    assert p.locator("#start").input_value() == "11" and "086" in get("observed")
    click("#prevStart")
    assert "10" in get("startLabel") and p.locator("#jump").is_disabled()
    click("#nextStart")
    assert not p.locator("#jump").is_disabled()
    click('[data-ids="52984"]')
    assert markers() == [55, 0, 0, 0]
    click('[data-ids="52978, 52984"]')
    assert markers() == [174, 55, 0, 55]
    assert "52984" in get("where") and "52978" in get("observed")
    assert check_width(p) == [0]
    rows = csv_rows(p, "download")
    assert {(i["pad"], i["actual_frame"], i["actual_episode"]) for i in rows} == {
        ("1", "211", "52978")
    }
    rows = csv_rows(p, "allRows")
    assert len(rows) == 2 and rows[1]["fully_padded"] == "55"
    click('[data-store="mixed"]')
    p.fill("#files", "087")
    click("#extras button")
    assert markers() == [174, 0, 0, 0]
    p.fill("#files", "085")
    click("#extras button")
    assert p.locator("#fileErr").is_visible() and p.locator("#outcomes").is_hidden()
    p.fill("#files", "086 087")
    click("#extras button")
    assert markers() == [174, 55, 0, 55]
    click('[data-store="full"]')
    for msg in ("-1", "1 1", "1,", "[3,5", "99999", "9e3", "<input>"):
        p.fill("#ids", msg)
        click("#run")
        assert p.locator("#error").is_visible() and p.locator("#viewer").is_hidden()
    p.fill("#ids", "41")
    p.locator("#ids").press("Enter")
    assert (
        markers() == [0, 0, 0, 0]
        and p.locator("#empty").is_visible()
        and p.locator("#download").is_disabled()
    )
    p.fill("#ids", "[41, 53067, 53069]")
    click("#run")
    assert markers() == [61, 50, 50, 0]
    assert len(csv_rows(p, "allRows")) == 3
    p.select_option("#which", "recipe")
    assert markers() == [12895113, 4736605, 321486, 3941381]
    click("#browseLabel")
    click("#hitsOnly")
    click("#next")
    click("#back")
    p.fill("#filter", "53067")
    click("#rlist button")
    assert "53067" in get("where") and "74" in get("stepNumber")
    for width in [320, 375, 591, 851, 1280]:
        p.set_viewport_size({"width": width, "height": 850})
        assert check_width(p) == [0], (engine, width, check_width(p))
    p.select_option("#which", "all")
    assert markers() == [18894774, 8471857, 60, 7787075]
    p.select_option("#which", "implicit")
    assert markers() == [18894774, 0, 0, 0]
    p.select_option("#which", "tiny")
    assert markers() == [47700, 0, 0, 0]
    click("#erase")
    assert p.locator("#outcomes").is_hidden() and not p.locator("#ids").input_value()
    assert not p.locator("#rlist").inner_text()
    click('[data-ids="53067"]')
    assert markers() == [33, 33, 33, 0]
    assert p.url == url
    assert p.evaluate("localStorage.length+sessionStorage.length") == 0
    assert not errors and not unexpected, (errors, unexpected)
    stats.update(external=0, client_errors=0, returned=markers())
    ctx.close()
    return stats


def main(chrome):
    with host() as base, sync_playwright() as pw:
        for engine in ("chromium", "firefox", "webkit"):
            browser = getattr(pw, engine).launch(
                **({"channel": "chrome"} if engine == "chromium" and chrome else {})
            )
            for cn in [True, False]:
                for served in [False, True]:
                    print(
                        json.dumps(run(browser, engine, cn, served, base)), flush=True
                    )
            browser.close()


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument(
        "--chrome", action="store_true", help="Use installed Google Chrome for Chromium"
    )
    main(a.parse_args().chrome)
