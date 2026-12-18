"""Give a reader the original standalone experiment, without the current DOM."""

from base64 import b64encode
from hashlib import sha256
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent


def replace_once(s, old, new):
    if s.count(old) != 1:
        raise ValueError(f"Expected one {old[:42]!r}")
    return s.replace(old, new)


def labels(zh, en):
    return f'<span data-zh="{zh}" data-en="{en}">{zh}</span>'


def carry(element, in_check):
    label = (
        labels("下载离线检查页", "Save the offline checker")
        if in_check
        else labels("保存整页", "Save this experiment")
    )
    help_text = (
        labels(
            "换台电脑打开就能查。下载的网页不含文件名和结果。",
            "Open the HTML file on another computer. It leaves out file names and results.",
        )
        if in_check
        else labels(
            "一个 HTML 文件。断网打开就能重做，也能查自己的 .pt。",
            "One HTML file. Repeat the experiment or check .pt files offline.",
        )
    )
    return (
        f'<div class="carry"><a id="{element}" download="frame10.html" hidden>'
        f'<span aria-hidden="true">↓</span> {label}</a><p>{help_text}</p></div>'
    )


def with_language(plain, language):
    if language == "zh":
        return plain
    if language != "en":
        raise ValueError("Expected en or zh")
    return replace_once(
        plain,
        'let en = new URLSearchParams(location.search).get("lang") === "en";',
        'let en = new URLSearchParams(location.search).get("lang") !== "zh";',
    )


def render(plain):
    if not plain.startswith("<!doctype html>") or "carryPage" in plain:
        raise ValueError("Use the standalone page, not the distribution page.")
    words = [with_language(plain, lang) for lang in ("zh", "en")]
    zh, en = (s.encode("utf-8") for s in words)
    # Only a short, fixed ASCII fragment changes. Ship the clean page once.
    if len(zh) != len(en):
        raise ValueError("Unexpected locale length")
    first = next(i for i, t in enumerate(zip(zh, en)) if t[0] != t[1])
    last = len(zh) - next(
        i for i, t in enumerate(zip(zh[::-1], en[::-1])) if t[0] != t[1]
    )
    if not 0 < last - first < 32:
        raise ValueError("Unexpected locale offset")
    payload = b64encode(zh).decode("ascii")
    start = (first // 3) * 4
    end = ((last + 2) // 3) * 4
    # No DOM snapshots, URLs, file inputs or free-form fields enter the download.
    english = b64encode(en).decode("ascii")
    assert payload[:start] + english[start:end] + payload[end:] == english
    shim = f"""
    const original = "{payload}";
    const zipless = en
      ? original.slice(0, {start}) + "{english[start:end]}" + original.slice({end})
      : original;
    const direct = "data:text/html;charset=utf-8;base64," + zipless;
    for (const id of ["carryPage", "carryCheck"]) {{
      $(id).href = direct;
      $(id).hidden = false;
    }}"""
    s = replace_once(
        plain,
        '    put("language", t("English", "中文"));',
        '    put("language", t("English", "中文"));' + shim,
    )
    s = replace_once(
        s,
        '  </details>\n </section>\n <section id="extras">',
        "  </details>\n  "
        + carry("carryPage", False)
        + '\n </section>\n <section id="extras">',
    )
    s = replace_once(
        s,
        '<p class="ptEnd fine">',
        carry("carryCheck", True) + '\n<p class="ptEnd fine">',
    )
    s = s.replace("把实验带走", "自己用 Python 复跑").replace(
        "Take the experiment with you", "Reproduce it in Python"
    )
    s = replace_once(
        s,
        "</style>",
        (HERE / "portable.css").read_text(encoding="utf-8") + "\n</style>",
    )
    return s.replace("文件在另一台机器上？", "用命令行查").replace(
        "Files on another machine?", "Check from a terminal"
    )


if __name__ == "__main__":
    if not __debug__ or len(sys.argv) != 3:
        raise SystemExit("python portable.py frame10.html index.html")
    source = Path(sys.argv[1]).read_text(encoding="utf-8")
    html = render(source).encode("utf-8")
    with Path(sys.argv[2]).open("xb") as f:
        f.write(html)
    print("Distribution page", len(html), sha256(html).hexdigest())
