# Two files. Eight rows each.

[**Try the four steps in your browser**](https://tryu-ai.github.io/robot-data-planner/receipt/locate/lab/) · [中文](README.zh.md) · [Check a local copy](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#own) · [Find ID 807](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#id-807)

[![Both files contain the expected eight rows. Two IDs are in the opposite file.](cover.png)](https://tryu-ai.github.io/robot-data-planner/receipt/locate/lab/)

You need one episode before a split. The counts agree. **Does the index actually point to the right file?** Use this exercise in a data lab or as a regression test for a reader. No account, model, robot or video needed.

## In a classroom

1. Select **Worksheet** on the [lesson page](https://tryu-ai.github.io/robot-data-planner/receipt/locate/lab/#tools). Print it, fold at the dashed line and ask which file to send. The answer key prints separately. Each sheet fits one A4 page at default scale in Chrome.
2. Reveal the IDs. Ask for a file, a range and a reason. Repeat with one file withheld. An absent ID in a partial copy has a narrower meaning.
3. Open [the reported example](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#id-807). Write down the revision, listed file and actual rows. Switch to the separate [lerobot/libero conversion](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#before-807) and [its corrected revision](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#after-807). Which rows moved?

All four steps run locally. No telemetry, form submission, network lookup or persistent storage. Opening an outside link or scanning a print QR connects to the corresponding site. For an offline session, extract the [project ZIP](https://github.com/tryu-ai/robot-data-planner/archive/refs/heads/main.zip) and open `receipt/locate/lab/index.html`. Keep the surrounding folders so the local finder and language switch work.

## Use the two inputs to test your own reader

On the page, choose **Download A + B**. Unzip `episode-pair.zip`. Open **Check files locally** and select **A** as the dataset root, then **B** separately. Both include the same two Parquet frame files and `info.json`. Only the episode index differs. These are synthetic inputs for pointer tests. They are intentionally too small and incomplete for training.

| Question | A | B |
| --- | --- | --- |
| Per-file row counts | 8 and 8 | 8 and 8 |
| Index predictions for files 000 and 001 | 8 and 8 | 8 and 8 |
| IDs with a file mismatch | 1, 2 | none |
| Actual rows of ID 1 | 000, rows 5–7 | 000, rows 5–7 |
| Actual rows of ID 2 | 001, rows 0–2 | 001, rows 0–2 |

Rows in this table are zero-based and inclusive. The [CLI](../README.md) exports `row_stop` as the first excluded row, so ID 1 has `row_start=5` and `row_stop=8`. From this directory, with Node 20+ and the two folders extracted here, run

```sh
node ../find.cjs ./A 1,2
node ../find.cjs ./B 1,2
node ../find.cjs --example 807
```

## Evidence and limits

[arieli13 reported an index problem](https://huggingface.co/datasets/HuggingFaceVLA/libero/discussions/5). [mintyfresh27 gave the ID 807 case and Rick0525 reported 1,690 file mismatches](https://huggingface.co/datasets/HuggingFaceVLA/libero/discussions/10). We reproduced the lookup on three fixed revisions and wrote a [replay with counts under three file-selection rules](../study/README.md). [CarolinePascal corrected an index in the separate lerobot/libero repository](https://huggingface.co/datasets/lerobot/libero/commit/a1aaacb7f6cd6ee5fb43120f673cebb0cfea7dd4). These checks concern integer IDs and file locations. They cannot establish that data are missing elsewhere, that videos match or that a model will train well.

## Rebuild and test

The committed pages are ready to open. Rebuild from the project checkout with Python 3.10+. The standard-library build checks the pinned lookup and includes the sample ZIP. Optional tests need separate dependencies.

```sh
python3 -I build.py --check
# With PyArrow 26.0.1 and Node 20+
python3 -I tests/data.py
# With Playwright for Python, Chrome, Playwright Firefox and WebKit
python3 -I tests/browser.py
```

The browser tests exercise wrong answers, retries, printing controls, sample downloads, both root folders and all three links for 807. To regenerate the link cards with local fonts use `python3 -I tests/cover.py`. [Source and license notes](NOTICE).
