# Episode Finder

[Find an episode](https://tryu-ai.github.io/robot-data-planner/receipt/locate/) · [Check my files](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#own) · [Reproduce the study](study/README.md) · [中文](README.zh.md)

Enter a LIBERO episode ID to find its actual Parquet file, zero-based rows and expected download size. Or search your own LeRobot v3.0 copy offline. No account, Python environment or upload is needed for the browser.

[![Same 377 frame files. In lerobot/libero, 3 of 1,693 IDs resolved individually in the March revision. After the index correction, all 1,693 did.](cover.png)](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#before-3)

**[Two files, eight rows each](https://tryu-ai.github.io/robot-data-planner/receipt/locate/lab/)** · [Classroom kit](lab/README.md). Can you tell whether the file pointers are right? Try a pair of tiny Parquet folders and [check ID 807](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#id-807) from [mintyfresh27 and Rick0525’s report](https://huggingface.co/datasets/HuggingFaceVLA/libero/discussions/10). Their thread already quantified the 1,690 mismatches.

## Try ID 3

1. In [lerobot/libero before the fix](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#before-3), the listed file ends after IDs 0, 1 and 2. ID 3 starts at row 0 in `file-001.parquet` and occupies 285 rows.
2. [Change revision](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#after-3). The file and rows are identical. The listed path now matches. [CarolinePascal fixed the index upstream](https://huggingface.co/datasets/lerobot/libero/commit/a1aaacb7f6cd6ee5fb43120f673cebb0cfea7dd4). We checked all 377 frame files and every ID in both revisions.
3. [Switch to the separate HuggingFaceVLA conversion](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#id-3). Here the same row range is in a 96.48 MB file with images included. The `lerobot` file is 59.7 kB, with videos stored separately. Check which repository and revision you use.
4. Enter `3,4,5` in the file planner. The three episodes share **one** file. Preview a location CSV or inspect the Python snippet before running it. For up to 6 files and 64 IDs at a time it can download the pinned files, verify full SHA-256 hashes and read the ID columns. Running that code contacts Hugging Face, caches entire selected frame files and requires `huggingface_hub` and `pyarrow`. The browser runs none of it.

To recheck the location for less bandwidth, [read only the ID ranges in the inline conversion](study/README.md). A complete frame file can contain other episodes. This is a file plan, not a complete training subset. No images, videos or actions are verified.

**Follow those 285 rows into the video.** [Time the export of episode 3](https://tryu-ai.github.io/robot-data-planner/receipt/cut/#study). We requested source frames 843–1127. Our stream copy started at 842. This separate cut check concerns a new export from the corrected revision. [Verify a local MP4](../cut/).

## Check your own copy

[Open My files](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#own) or save [index.html](index.html) and open it offline. Select a trusted local snapshot. For an example with no file selection, [try the two swapped pointers](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#swap). Both files have exactly eight rows. The two three-row episodes are listed in the opposite files. The parent [count checker](../README.md) intentionally counts both files as aligned. Reading stored IDs reveals the difference.

| What you have | Select | What you learn |
| --- | --- | --- |
| A dataset root with `meta/` and `data/` | Choose dataset folder | Compare the declared file and expected span with every matching run in the supplied files. |
| A partial or full `data/` folder | Choose data folder | Locate runs by the three stored integer columns. Earlier or later pieces may be absent. |
| One frame Parquet file | Choose one frame file | See IDs and physical row positions in this file. The result uses `selected_file` to avoid guessing a path. |

Paths in folder mode follow `data/chunk-000/file-000.parquet`. Dataset mode also expects `meta/info.json` and `meta/episodes/chunk-000/file-000.parquet`, allowing additional numbered parts. Select the directory itself, including the original subdirectories. A browser may call folder access an upload. It lists file names, then the page requests the header and complete episode index files if comparing a dataset. For frame files, the reader requests only Parquet markers, the footer and compressed ranges for `index`, `episode_index` and `frame_index`. File offsets count from 0. No rewriting, training, video reads or automatic removal.

The page sends no data. Normal requests occur when opening the hosted page, saving its offline copy or following external links. The language switch preserves the current result. Selecting a new input, returning to LIBERO or clearing the view drops the previous result and terminates any active worker. This cannot erase saved downloads, control browser extensions or guarantee physical memory erasure.

**CSV contains IDs, row positions and normalized paths.** Inspect it before sharing. It omits absolute paths, original single-file names, task text and action values. Each row describes a single run. `row_stop` is exclusive. If a listed ID has no observed run, its observed fields are empty. `consecutive` tests the increase of global and local IDs inside the run. It cannot establish that the run starts at frame zero without inspecting `first_frame_index`.

| Status | Interpretation |
| --- | --- |
| `same` | The listed file, expected length and global and local ID sequences agree in the selection. |
| `different` | A single full matching run occurs in another supplied file. The listed file was supplied and lacks this ID. |
| `elsewhere` | A full matching run is visible elsewhere but the listed file was not supplied. Its contents remain unknown. |
| `notInFile` / `unseen` | No run observed. For the first status the listed file was supplied. For the second it was unavailable. |
| `order` / `several` | Check length, order and starting IDs, or inspect every separate run. |
| `extra` / `observed` | The ID does not appear in the supplied index, or the scan had no index to compare. |

These statuses describe observations in the selected files. A complete recording, task match, correct action or full snapshot requires separate evidence. The tool does not repair or combine runs.

## Terminal

Node.js 20+ from this directory. No npm installation, account or network access. Use a regular trusted copy without symlinks.

```sh
node find.cjs --example 3
node find.cjs --before 3
node find.cjs --after 3
node find.cjs /path/to/dataset
node find.cjs /path/to/dataset 0,3-5
node find.cjs --data /path/to/dataset/data --csv
```

Use no selection for a JSON summary. IDs or `--csv` print CSV to standard output. The terminal does not write files. Status 0 means the scan completed and may contain differences. Status 2 indicates an invalid selection or incomplete scan. In dataset mode an inconsistent index stops the comparison. Check it with [the count checker](../README.md), or use `--data` to look up locations without interpreting that index.

## Supported scope and tests

Standard LeRobot v3.0 paths. Non-null, nonnegative INT32 or INT64 IDs up to 10¹². Uncompressed, Snappy and Zstd columns within the decoder limits. Up to 8,192 data files, 1.5 million rows per file, 25 million rows total, 120,000 IDs and 240,000 runs. Limits also apply to index files, footer sizes, compressed and decoded columns, read requests and worker time. The reader can reject valid but unsupported layouts. Treat failures as incomplete checks. Cloud drives may materialize files regardless of byte ranges.

```sh
python -I build.py --check
node --test tests/public.cjs
python -I tests/fixtures.py /new/test-folder
node tests/reader.cjs /new/test-folder
python -I tests/example.py --check
python -I tests/browser.py /new/test-folder
```

Fixture generation uses PyArrow 26.0.1. Browser tests require Python Playwright, Chrome, Firefox and WebKit. The app shares [the parent's bundled reader](../vendor/entry.mjs) and [header checks](../../merge/README.md). [Notices](NOTICE) · [Apache 2.0](../../LICENSE) · [Original report by arieli13](https://huggingface.co/datasets/HuggingFaceVLA/libero/discussions/5).
