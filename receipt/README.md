# Do the frame counts add up?

[Try the example](https://tryu-ai.github.io/robot-data-planner/receipt/) · [Check a local folder](https://tryu-ai.github.io/robot-data-planner/receipt/#own) · [Read the evidence](study/README.md) · [中文](README.zh.md)

A handoff check for LeRobot v3.0. Open [one HTML file](index.html), select a local `meta` folder and see which index rows to reconcile. No installation or account. The checker never edits your files. Review a plain-language question or a JSON report before saving it.

**Know the counts but still need to find a row?** [Search by stored episode ID](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#own). [Try two equal-length episodes with swapped pointers](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#swap). Even a per-file count can miss the difference. [Compare the upstream revisions](locate/README.md)

[![One delivery and three different totals. Six invented index rows give 630 frames summed, 400 by first ID occurrence and 430 by last.](cover.png)](https://tryu-ai.github.io/robot-data-planner/receipt/)

## Try this without a dataset

1. The [first example](https://tryu-ai.github.io/robot-data-planner/receipt/#mixed) reports 400 frames. Two parts list six rows for four IDs. Switch between **Sum all rows**, **First row per ID** and **Last row per ID**. Which result agrees with the header?
2. Choose **View adjacent rows**. An entire part already accounts for all the declared IDs and frame positions. A later part adds 230 more. Ask which files belong to this revision. A matching total cannot decide that for you.
3. In [Matching totals](https://tryu-ai.github.io/robot-data-planner/receipt/#balanced), four IDs and 400 frames look right. **30 shared positions hide 30 missing ones.** Try [a clean control](https://tryu-ai.github.io/robot-data-planner/receipt/#clean).

## Use your own trusted copy

First select **the folder named `meta`**, with its original structure. A browser can call this an upload. The hosted page and any links you open make normal web requests. The check itself uses no external service. For disconnected use, download **Offline HTML**, disconnect, open it on a desktop and select a local folder. Do not use untrusted files. Browser extensions, cloud drives and system indexing are outside the page's control.

```text
dataset/
  meta/                          ← select this
    info.json
    episodes/
      chunk-000/
        file-000.parquet
        file-001.parquet
```

The page filters the folder's file list and reads only the header and episode index files. A complete selected index file is read into memory at a time. Only numeric position and reference columns are decoded for the audit. This step reads no `data/`, `videos/`, `stats.json` or `tasks.parquet` content. **Clear input and results** removes the in-page view and stops the worker. It cannot erase files you saved or guarantee physical memory erasure. Changing the language keeps the current result. Opening another example replaces it.

- **Aligned** means the supported index checks agree. A missing optional reference is disclosed separately. The supplied folder itself could be incomplete.
- **Review** flags differences. Start with the file numbers and one-based row positions. P1 is the first index part in numeric chunk and file order. Episode numbers and frame positions are zero-based. Parts are never removed, ranked or rewritten.
- **Incomplete** gives no partial verdict. Check the version and format. Do not drop files to get a pass.

Both export formats contain counts and check outcomes. They exclude paths, episode IDs, raw examples, task labels, header strings and action values. Counts can still reveal scale. Always inspect before sharing. The program sends nothing to anyone.

### Do the files themselves agree?

Try [Part mismatch](https://tryu-ai.github.io/robot-data-planner/receipt/#files). The header, sum of index lengths and sum of file counts are all 400. The two index references call for 200 rows each. One file reports 160 and the other 240.

After checking `meta`, select the matching `data` directory. Use the same snapshot. The browser cannot establish the two folders have the same parent. For every `data/chunk-NNN/file-NNN.parquet`, this step reads the four-byte marker, last eight bytes and the declared footer. It compares the reported row count with the sum of **every** index length referencing that file. Unreferenced, missing and mismatched parts are shown separately. Neither duplicated index rows nor overlapping spans are removed. Surplus and shortfall are added separately so they cannot cancel out.

- A missing file contributes all expected rows to the shortfall. An unreferenced file contributes all reported rows to the surplus. Each discrepancy is shown locally with the part number. The combined JSON `lerobot-delivery-counts/1` contains counts, including the original `index` result, and excludes per-part paths. Use the top-level `result` for the combined check.
- Up to 8,192 standard parts of up to 4 TiB each, 8 MiB of footer metadata each, 512 MiB requested in total. Regular nonempty row groups must have scalar integral ID column metadata. No external column files. Three minutes for this stage in the browser. The complete CLI check has a two-minute limit. On error the browser can still show a clearly separate index result. The CLI produces no partial report.
- Read bytes count the requested slices only. File providers may read more. Markers and footers cannot validate column values or prove the files belong together. A test with repeated frame indices passes this count check by design. For supported action and state vectors, [check stored order and exact zero runs](../motion/README.md). See the [separate frame study](../motion/study/README.md) for two real discrepancies.

### What four numbers mean

| Rule | Counts | What remains uncertain |
| --- | --- | --- |
| Sum all rows | Every `length` | Multiple rows can claim a position. |
| First per ID | First occurrence in numeric part order and stored row order | Other occurrences may be valid. |
| Last per ID | Last occurrence in that order | Order does not establish recency. |
| Distinct positions | The union of half-open `[dataset_from_index, dataset_to_index)` spans, including outside positions | Equal positions need not carry the same action, recording or video. |

We separately count positions used at least twice and references beyond the first. A position used three times counts as one shared position and two extra references. A repeated ID is marked conflicting if length, span or data chunk/file reference differs. The boundary hint requires a strictly shorter sequence of whole initial parts with consecutive IDs from zero, matching lengths, contiguous spans from zero through the declared frame count and no conflicting supplied self-references. It can never prove which revision is intended. This ordering is an explicit review convention, independent of how a particular loader orders files.

### Scope

- A subset of LeRobot v3.0 accepted by this project's [header reader](../merge/src/header.js). Positive integer counts, a structured feature header, UTF-8 up to 256 KiB. Axis names or a matching robot label alone cannot establish compatibility.
- At most 2,048 parts, 32 MiB each, 256 MiB total and 120,000 rows and declared episodes. Canonical `chunk-NNN/file-NNN.parquet` naming, padded to at least three digits, through 999999. Nonnegative index values up to 10¹². Unsafe integer totals stop the check. The two-minute wall limit starts with the worker.
- Expect scalar INT32/INT64 `episode_index`, `length`, `dataset_from_index`, `dataset_to_index`, `data/chunk_index` and `data/file_index`. Both `meta/episodes/chunk_index` and `meta/episodes/file_index` may be absent together. Missing both skips only their location check. Invalid lengths, empty spans, unsupported compression or failure to read any selected part stop the whole check.
- Uncompressed, Snappy and a subset of single-frame Zstandard pages. No external column files. Other [resource, header and encoding limits](src/reader.js) apply. This is a reader for trusted local inputs, with no guarantee against malicious files or concurrent changes. Use a stable ordinary directory without links.
- The checker cannot verify the physical recordings, unique demonstrations, actual frames, timestamps, completeness, legal rights, training outcome or price. The underlying file check in the [study](study/README.md) was a separate experiment.

## Terminal and verification

From this directory, with Node.js 20+ installed, use the whole repository so `../merge/src/header.js` is present. No install step.

```sh
node check.cjs path/to/meta
node check.cjs path/to/meta path/to/data
node --test tests/check.cjs
python3 build.py --check
```

The CLI emits the counts JSON on standard output. Exit 0 means aligned, 1 means review, 2 means incomplete. A nonzero status must not be treated as a successful validation. With Python 3.12+, PyArrow and, optionally, Playwright with browsers available, use fresh paths for the invented fixtures.

```sh
python3 tests/fixtures.py practice
node check.cjs practice/meta
# The invented conflict above deliberately exits 1.
python3 tests/fixtures.py suite --suite
python3 tests/browser.py suite
python3 tests/parts.py files-suite --generate
python3 tests/parts.py files-suite
```

Browser tests use two languages and 20 folder cases. Pass `--chrome` for installed Chrome in place of Chromium. To verify the checked-in reader from reviewed npm archives, place the exact files named by [dependencies.json](vendor/dependencies.json) in a separate folder. The verifier does no network or package installation.

```sh
python3 vendor/rebuild.py path/to/archives
```

For a developer re-creating the archives, `npm pack hyparquet@1.35.1 fzstd@0.1.1 esbuild-wasm@0.28.2 --ignore-scripts` uses the configured registry. `columns.js` includes the reader and codecs only. [Notices](NOTICE) · [hyparquet and Snappy MIT](vendor/HYPARQUET-MIT.txt) · [fzstd MIT](vendor/FZSTD-MIT.txt) · [Apache 2.0](../LICENSE).

## Related work and feedback

For broader checks on statistics, time, video and frame data see [lerobot-dataset-lint](https://github.com/easyrider11/lerobot-dataset-lint), including M003 and E003. For a comparison before downloading videos use [the header checker](../merge/README.md). See [LeRobot's v3 documentation](https://huggingface.co/docs/lerobot/lerobot-dataset-v3) for the storage model.

If a rule missed something, a tiny **invented** example with your expected count and the rule that differed is enough. Please keep production files, private identifiers, screenshots of local paths and customer data out of public [issues](https://github.com/tryu-ai/robot-data-planner/issues).
