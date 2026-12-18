"""Offline acceptance tests for Frame 10. Requires Playwright and its browsers.

python test_page.py frame10.html --examples samples
Optional flags: --channel chrome, --axe path/to/axe.min.js
"""

import argparse
import hashlib
import io
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import zipfile

from playwright.sync_api import sync_playwright, expect
from package import pack
from test_blocks import BAD, GOOD, fixture

BASE = Path(__file__).resolve().parent
STUDY = json.loads((BASE / "measured.json").read_text(encoding="utf8"))
PHOTOS = (BASE / "frames.gray").read_bytes()


def digest(value):
    return hashlib.sha256(value).hexdigest()


def responsive(page):
    sizes = page.evaluate("""() => {
        const query = q => [...document.querySelectorAll(q)];
        const elems = query('button, h1, code, tr, td, th, #board, .frames, p, summary, .meter, .ptBox, .proof');
        return [
          document.documentElement.scrollWidth - innerWidth,
          elems.filter(el=>el.clientWidth>0 && el.scrollWidth - el.clientWidth > 2)
             .map(el=>[el.tagName,el.id,el.className,el.scrollWidth-el.clientWidth])
        ];
    }""")
    assert sizes == [0, []], sizes


def audit(page):
    issues = page.evaluate("""async()=> (await axe.run(document)).violations.map(v =>
        [v.id,v.nodes.map(n=>n.target).slice(0,4)])""")
    assert not issues, issues


def tray(page, name, fname):
    with page.expect_download() as downloads:
        page.locator("#" + name).click()
    download = downloads.value
    assert download.suggested_filename == fname
    return download.path().read_bytes()


def check_bytes(page):
    assert (BASE / "ptbytes.py").read_bytes() == tray(
        page, "diskDownload", "ptbytes.py"
    )
    blob = tray(page, "kit", "frame10.zip")
    assert blob == pack()
    with zipfile.ZipFile(io.BytesIO(blob)) as archive:
        assert not archive.testzip() and len(archive.infolist()) == 10
        for line in archive.read("frame10/SHA256SUMS").decode().splitlines():
            expected, fname = line.split("  ")
            assert digest(archive.read("frame10/" + fname)) == expected
            assert (BASE / fname).read_bytes() == archive.read("frame10/" + fname)


def compare_results(page):
    rows = page.evaluate("""async() => {
      const click = q => document.querySelector(q).click();
      const hex = async data => [...new Uint8Array(await crypto.subtle.digest('SHA-256',data))]
         .map(n=>n.toString(16).padStart(2,'0')).join('');
      const canvases = Array.from(document.querySelectorAll("#frames canvas"));
      const imageBytes = c=>c.getContext("2d").getImageData(0,0,160,90).data.filter((_,i)=>i%4===0);
      const signature = () => Promise.all(canvases.map(c=>c.hidden ? null : hex(imageBytes(c))));
      click('#prior');
      const original = await signature();
      click('#later');
      const modified = await signature();
      click('#inside');
      const cases = [];
      const text = id => document.getElementById(id).textContent;
      for (let j=0;j<17;j++) {
         if(j===0) click('#control');
         else click('[data-frame="'+j+'"]');
         for(let i=0;i<3;i++) {
            click('[data-mode="'+i+'"]');
            const fields = [...document.querySelectorAll("#table .active td")].map(td=>td.textContent);
            const saved = await signature();
            cases.push({i,j,fields,saved,
              changed:text("allBytes"),pixels:text("pixels"),
              prior:text("oldHash"),after:text("newHash"),
              breakdown:text("breakdown"),
              absent:document.querySelectorAll(".frames .missing").length});
         }
      }
      return {original, modified, cases};
    }""")
    imgs = [digest(PHOTOS[x : x + 14400]) for x in range(0, len(PHOTOS), 14400)]
    zero = digest(bytes(14400))
    assert rows["original"] == imgs
    assert rows["modified"] == [None, *imgs[1:]]
    assert len(rows["cases"]) == 51
    for item in rows["cases"]:
        i, j = item["i"], item["j"]
        mode = STUDY["outputs"][i]
        record = mode["results"][j + 1]
        assert item["prior"] == mode["results"][0]["sha256"]
        assert item["after"] == record["sha256"]
        assert item["changed"] == f"{record['bytes']:,}"
        assert item["pixels"] == f"{record['values']:,}"
        assert item["fields"] == [
            f"{x:,}"
            for x in (mode["file"], mode["length"], record["bytes"], record["values"])
        ]
        assert item["absent"] == (15 if i else 0)
        expected = [
            None if i and k != 10 else zero if k == j else img
            for k, img in enumerate(imgs, 1)
        ]
        assert item["saved"] == expected
        if record["bytes"]:
            assert f"{record['payload']:,}" in item["breakdown"]
        if i == 0 and j == 1:
            assert all(x in item["breakdown"] for x in ("13", "16", "CRC"))


def local(page, en, examples, with_axe):
    q = page.locator
    q("#localLink").click()
    expect(q("#ptSample")).to_be_visible()
    expect(q("#ptPick")).to_be_in_viewport()
    q("#ptSample").click()
    expect(q("#ptNote")).to_contain_text("10.pt")
    expect(q("#ptWhy")).to_contain_text("460,800")
    expect(q("#ptKeep")).to_have_value("28800")
    assert q("#ptMarks .up").count() == q("#ptMarks .match").count() == 1
    q("#ptMore summary").click()
    expect(q("#ptData")).to_contain_text("432,000")
    responsive(page)
    if with_axe:
        audit(page)
    if not examples:
        return
    files = [
        {
            "name": name,
            "mimeType": "application/octet-stream",
            "buffer": (examples / mode / "change-01/10.pt").read_bytes(),
        }
        for name, mode in (("hide-this-name.pt", "view"), ("good.pt", "copy"))
    ]
    files.append(
        {
            "name": "odd-format.pt",
            "mimeType": "application/octet-stream",
            "buffer": b"hello",
        }
    )
    q("#ptFiles").set_input_files(files)
    expect(q("#ptNote")).to_contain_text("skipped 1" if en else "跳过 1 份")
    assert "hide-this-name" not in q("#ptView").text_content()
    q("#ptShape").fill("90 × 160")
    q("#ptPrecision").select_option("2")
    expect(q("#ptWhy")).to_contain_text("16×")
    q("#ptRef").select_option("2")
    assert q("#ptMarks .reference").count() == q("#ptMarks .up").count() == 1
    q("#ptNames").check()
    expect(q("#ptView")).to_contain_text("hide-this-name.pt")
    q("#language").click()
    expect(q("#ptWhy")).to_contain_text("16×")
    q("#ptNames").uncheck()
    assert "hide-this-name" not in q("#ptView").text_content()
    q("#ptMore").evaluate("el=>el.open=true")
    responsive(page)
    if with_axe:
        audit(page)
    q("#ptClear").click()
    assert not q("#ptView").is_visible() and q("#ptFiles").input_value() == ""
    assert "hide-this-name" not in q("body").inner_text()
    q("#language").click()


def reuse(page, with_axe):
    q = page.locator

    def pick(rows):
        file_list = [
            {
                "name": f"not-for-sharing-{i}." + ("pt" if i % 2 == 0 else "pth"),
                "mimeType": "application/octet-stream",
                "buffer": fixture(sizes) if sizes is not None else b"not a zip",
            }
            for i, sizes in enumerate(rows)
        ]
        q("#ptFiles").set_input_files(file_list)
        expect(q("#ptRef")).to_be_visible()

    def note():
        q("#ptPass > summary").click()
        q("#ptPrint > summary").click()
        assert q("#ptKeep").input_value() == GOOD
        q("#ptSelect").click()
        assert (
            q("#ptKeep").evaluate("e=>e.value.slice(e.selectionStart,e.selectionEnd)")
            == GOOD
        )
        data = tray(page, "ptSave", "frame10-check.txt").decode("utf-8")
        assert data == q("#ptText").text_content()
        assert "not-for-sharing" not in data and data.splitlines().count(GOOD) == 1
        assert "python ptbytes.py features --blocks " + GOOD in data
        assert ".pt" in data and ".pth" in data
        responsive(page)
        if with_axe:
            audit(page)

    pick([(8, 16, 0, 8)])
    q("#ptNames").check()
    assert "not-for-sharing" in q("#ptView").text_content()
    note()
    pick([(16, 8, 8), (16, 16), (8, 0, 16, 8), (128,), (0,), None])
    assert not q("#ptPass").is_visible()
    q("#ptRef").select_option("digits")
    expect(q("#ptSpec")).to_be_focused()
    q("#ptSpec").fill("16+8+8+0")
    assert q("#ptMarks i").count() == 6
    for cls, number in {
        "up": 1,
        "changed": 2,
        "match": 1,
        "noCount": 1,
        "down": 1,
        "reference": 0,
    }.items():
        assert q("#ptMarks ." + cls).count() == number
    q("#ptNames").check()
    note()
    q("#ptNames").uncheck()
    q("#language").click()
    expect(q("#ptKeep")).to_have_value(GOOD)
    assert "not-for-sharing" not in q("#ptText").text_content()
    q("#language").click()
    q("#ptRef").select_option("3")
    assert q("#ptMarks .reference").count() == 1 and q("#ptMarks .changed").count() == 2
    note()
    q("#ptRef").select_option("digits")
    for bad in BAD:
        q("#ptSpec").fill(bad)
        assert not q("#ptPass").is_visible()
        assert q("#ptSave").get_attribute("href") is None
        assert q("#ptText").text_content() == "" and not q("#ptMarks i").count()
    q("#ptSpec").fill("0")
    assert q("#ptMarks .match").count() == 1
    q("#ptSpec").fill("0+" * 1023 + "0")
    expect(q("#ptKeep")).to_have_value("0+" * 1023 + "0")
    q("#ptSpec").fill("1000+" * 819 + "0")
    assert len(q("#ptKeep").input_value()) == 4096
    q("#ptPass > summary").click()
    q("#ptPrint > summary").click()
    responsive(page)
    if with_axe:
        audit(page)
    q("#ptClear").click()
    assert q("#ptSpec").input_value() == "" and q("#ptKeep").input_value() == ""
    assert (
        q("#ptText").text_content() == "" and q("#ptSave").get_attribute("href") is None
    )

    pick([(16,)])
    q("#ptShape").fill("1")
    q("#ptPrecision").select_option("2")
    assert not q("#ptPass").is_visible()
    q("#ptRef").select_option("digits")
    q("#ptSpec").fill("16")
    assert q("#ptMarks .match").count() == 1
    q("#ptRef").select_option("")
    assert q("#ptMarks .up").count() == 1
    assert not q("#ptPass").is_visible()
    q("#ptClear").click()


def check(browser, url, width, en, args):
    errors = []
    page = browser.new_page(
        offline=True,
        viewport={"width": width, "height": 806},
        reduced_motion="reduce",
        color_scheme="dark",
    )
    page.on("pageerror", lambda e: errors.append(str(e)[:110]))
    page.on(
        "request",
        lambda r: (
            errors.append("network") if r.url.startswith(("http:", "https:")) else None
        ),
    )
    page.on(
        "console", lambda m: errors.append(m.text[:80]) if m.type == "error" else None
    )
    page.set_default_timeout(6000)
    page.goto(url + ("?lang=en" if en else ""))
    q = page.locator
    is_small = width == 320
    with_axe = args.axe and is_small
    expect(q("html")).to_have_attribute("data-verified", "54")
    expect(q("html")).to_have_attribute("lang", "en" if en else "zh-Hans")
    assert not q("#proof").is_visible()
    expect(q("#different")).to_be_in_viewport()
    responsive(page)
    if with_axe:
        page.add_script_tag(path=str(args.axe))
        audit(page)
    q("#prior").click()
    assert not q(".frames canvas[hidden]").count()
    q("[data-frame='1']").focus()
    page.keyboard.press("ArrowRight")
    assert page.evaluate("document.activeElement.dataset.frame==='2'")
    page.keyboard.press("ArrowDown")
    page.keyboard.press("Enter")
    assert q("[data-frame='6']").get_attribute("aria-pressed") == "true"
    q("#control").click()
    q("#same").press("Enter")
    assert q("#allBytes").inner_text() == q("#pixels").inner_text() == "0"
    q("#reset").click()
    assert not q("#after").is_visible()
    q("#same").click()
    assert q("#allBytes").inner_text() == "28,522" and q("#pixels").inner_text() == "0"
    assert q("#inside").get_attribute("aria-pressed") == "true"
    assert q("#table .active").count() == 1
    responsive(page)
    q("#hashes summary").click()
    if with_axe:
        audit(page)
    if is_small:
        compare_results(page)
    q("[data-frame='10']").click()
    q("[data-mode='1']").click()
    assert (
        q("#pixels").inner_text() == "14,400"
        and q("#allBytes").inner_text() == "28,495"
    )
    q("#language").click()
    assert q("#pixels").inner_text() == "14,400"
    q("#language").click()
    q("#reset").click()
    q("#show").click()
    q("#why summary").click()
    q("#repeat summary").click()
    responsive(page)
    local(page, en, args.examples, with_axe)
    if is_small:
        reuse(page, with_axe)
        check_bytes(page)
    assert not errors, errors[:4]
    page.close()


def recovery(browser, path):
    with TemporaryDirectory() as d:
        text = path.read_text(encoding="utf8")
        needle = STUDY["outputs"][1]["results"][-1]["sha256"]
        edited = text.replace(needle, "0" * 64, 1)
        assert edited != text
        bad = Path(d) / "broken.html"
        bad.write_text(edited, encoding="utf8")
        page = browser.new_page(offline=True)
        errors = []
        page.on("pageerror", lambda ex: errors.append(str(ex)[:100]))
        page.goto(bad.as_uri())
        expect(page.locator("html")).to_have_attribute("data-verified", "data")
        expect(page.locator("#issue")).to_be_visible()
        expect(page.locator("#same")).to_be_disabled()
        expect(page.locator("#ptSample")).to_be_disabled()
        expect(page.locator("#proof")).to_be_hidden()
        page.add_init_script(
            "Object.defineProperty(globalThis, 'DecompressionStream', {value:undefined})"
        )
        page.goto(path.as_uri() + "?lang=en#check")
        expect(page.locator("html")).to_have_attribute("data-verified", "browser")
        expect(page.locator("#ptPick")).to_be_visible()
        assert page.locator("#kit").is_enabled()
        assert not errors, errors[:4]
        page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("page", type=Path)
    parser.add_argument("--examples", type=Path)
    parser.add_argument("--axe", type=Path)
    parser.add_argument("--channel")
    parser.add_argument("--only", choices=["chromium", "firefox", "webkit"])
    parser.add_argument("--widths", type=int, nargs="+", default=[320, 390, 842, 1280])
    args = parser.parse_args()
    path = args.page.resolve()
    with sync_playwright() as p:
        for engine in (p.chromium, p.webkit, p.firefox):
            if args.only and args.only != engine.name:
                continue
            launch = (
                {"channel": args.channel}
                if engine.name == "chromium" and args.channel
                else {}
            )
            browser = engine.launch(**launch)
            for width in args.widths:
                for en in (False, True):
                    check(browser, path.as_uri(), width, en, args)
                    print(engine.name, width, "en" if en else "zh", "pass", flush=True)
            recovery(browser, path)
            print(engine.name, "failure controls pass", flush=True)
            browser.close()
