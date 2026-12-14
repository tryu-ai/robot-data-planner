# SPDX-License-Identifier: Apache-2.0
"""Test the optional footer reader using local invented folders.

First run with --generate (needs PyArrow). Then run again without that flag
using Python with Playwright, Node 20+, Chrome, Firefox and WebKit installed.
"""

import argparse
import json
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parents[1]
# The first two parts are referenced by two index rows each.
SAMPLES = {
    "aligned": [200, 200],
    "cancel": [160, 240],
    "missing": [200],
    "unreferenced": [200, 200, 25],
    "both": [220, 190, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    "bad": [200, 200, 10],
    "wrong": [200],
    "empty": [200, 0],
    "nonunique": [200, 200],
}


def make(folder):
    import pyarrow as pa
    import pyarrow.parquet as pq

    sys.path.insert(0, str(HERE / "tests"))
    import fixtures as f

    for key, parts in SAMPLES.items():
        root = folder / key
        root.mkdir(parents=True, exist_ok=False)
        m = root / "meta"
        ix = m / "episodes/chunk-000"
        ix.mkdir(parents=True)
        (m / "info.json").write_text(json.dumps(f.header()))
        matrix = f.matrix("clean")[0]
        matrix[2][5] = matrix[3][5] = 1
        pq.write_table(
            pa.Table.from_pylist([dict(zip(f.COLUMNS, row)) for row in matrix]),
            ix / "file-000.parquet",
        )
        where = root / "data/chunk-000"
        where.mkdir(parents=True)
        start = 0
        for i, n in enumerate(parts):
            p = where / f"file-{i:03d}.parquet"
            if key == "bad" and i == 2:
                p.write_bytes(b"PAR1" + bytes(1200) + b"PAR1")
                continue
            if key == "nonunique":
                start = 0
            numbers = list(range(start, start + n))
            start += n
            columns = {
                k: pa.array(v, pa.int64())
                for k, v in (
                    ("episode_index", [x // 100 for x in numbers]),
                    ("index", numbers),
                    ("frame_index", [x % 100 for x in numbers]),
                )
            }
            if key == "wrong":
                del columns["index"]
            pq.write_table(pa.table(columns), p, row_group_size=57)


def command(folder):
    expected = {}
    for key, values in SAMPLES.items():
        path = folder / key
        p = subprocess.run(
            ["node", str(HERE / "check.cjs"), str(path / "meta"), str(path / "data")],
            capture_output=True,
            timeout=20,
        )
        assert (
            str(folder).encode() not in p.stderr + p.stdout
            and b".parquet" not in p.stdout
        )
        if key in ("bad", "wrong"):
            assert p.returncode == 2 and not p.stdout
            expected[key] = None
            continue
        # Reused IDs are deliberately invisible to a footer check.
        assert p.returncode == (0 if key in ("aligned", "nonunique") else 1), key
        d = json.loads(p.stdout)
        expected[key] = d
        s = d["parts"]
        assert d["index"]["result"] == "aligned" and s["frameTableRows"] == sum(values)
        assert s["missingParts"] == max(0, 2 - len(values))
        assert s["unreferencedParts"] == max(0, len(values) - 2)
        assert s["differentCounts"] == sum(v != 200 for v in values[:2])
        assert (
            s["reportedSurplusRows"] - s["reportedShortfallRows"] == sum(values) - 400
        )
    assert expected["aligned"] == expected["nonunique"]
    assert expected["cancel"]["parts"]["reportedSurplusRows"] == 40
    unpaired = subprocess.run(
        [
            "node",
            str(HERE / "check.cjs"),
            str(folder / "aligned/meta"),
            str(folder / "missing/data"),
        ],
        capture_output=True,
    )
    assert unpaired.returncode == 2 and not unpaired.stdout
    return expected


def attach(page, path):
    page.locator("#directory").set_input_files(path / "meta")
    page.locator("#attach").wait_for()
    page.locator("#dataFolder").set_input_files(path / "data")
    page.locator("#crossError:visible,#crossResult:visible").first.wait_for()


def verify(page, expected):
    if expected is None:
        assert (
            page.locator("#crossError").is_visible()
            and page.locator("#crossResult").is_hidden()
        )
        return
    assert page.locator("#crossError").is_hidden()
    page.locator("#preview").click()
    text = page.locator("#json").text_content()
    assert "parquet" not in text and "chunk-" not in text
    page.locator("#asData").click()
    assert json.loads(page.locator("#json").text_content()) == expected
    page.locator("#close").click()
    if page.locator("#crossPages").is_visible():
        page.locator("#crossNext").click()
        assert page.locator("#crossRange").text_content().startswith("2")
    page.locator("#remove").click()
    assert not page.locator("#crossRows").text_content()
    page.locator("#preview").click()
    page.locator("#asData").click()
    assert json.loads(page.locator("#json").text_content()) == expected["index"]
    page.locator("#close").click()


def run(folder):
    from playwright.sync_api import sync_playwright

    expected = command(folder)
    with sync_playwright() as pw:
        for engine in ("chromium", "firefox", "webkit"):
            browser = getattr(pw, engine).launch(
                **({"channel": "chrome"} if engine == "chromium" else {})
            )
            page = browser.new_page()
            page.set_default_timeout(7000)
            issues = []
            page.on("pageerror", lambda e: issues.append(str(e)[:50]))
            page.on(
                "request",
                lambda r: (
                    issues.append("network") if r.url.startswith("http") else None
                ),
            )
            page.route("http://**", lambda r: r.abort())
            page.route("https://**", lambda r: r.abort())
            for lang in ["", "zh"]:
                page.goto((HERE / lang / "index.html").as_uri() + "#files")
                assert page.locator(".fileLine").count() == 2
                assert "40" in page.locator("#crossDetail").text_content()
                for key, report in expected.items():
                    attach(page, folder / key)
                    for w in (320, 390, 780, 1360):
                        page.set_viewport_size(dict(width=w, height=850))
                        assert page.evaluate("""document.documentElement.scrollWidth<=window.innerWidth&&
                        ![...document.querySelectorAll('button,section,.fileLine,#cross,#crossStats,#verdict')].some(n=>n.clientWidth>0&&n.scrollWidth>n.clientWidth+2)"""), (
                            key,
                            w,
                        )
                    verify(page, report)
                    page.locator("#clear").click()
            assert not issues, issues
            print(
                engine,
                browser.version,
                len(expected),
                "footer checks × two languages passed",
                flush=True,
            )
            browser.close()


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("folder", type=Path)
    ap.add_argument("--generate", action="store_true")
    args = ap.parse_args()
    (make if args.generate else run)(args.folder.resolve())
