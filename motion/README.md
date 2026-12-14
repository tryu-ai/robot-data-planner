# What does an all-zero check miss?

[Replay 1,200 episodes](https://tryu-ai.github.io/robot-data-planner/motion/) · [Check my files](https://tryu-ai.github.io/robot-data-planner/motion/#own) · [Method and replication](study/README.md) · [中文](README.zh.md)

In a public robot folding dataset, 39 episodes contain at least 300 consecutive zeros on left joint 6. An entire-episode zero check finds **21**. The other **18** include a nonzero reading somewhere in the episode. In episode 669, the longest run starts at frame 281 and ends at 1,959. Its length is 1,679 out of 1,960 samples. The same-named action changes during that run.

[![Left joint 6 in 1,200 public episodes at 30 fps. At the 300-sample threshold there are 21 entire and 18 partial zero episodes.](cover.png)](https://tryu-ai.github.io/robot-data-planner/motion/)

The episode ranges came from [this r/ROS report](https://www.reddit.com/r/ROS/comments/1yhnwlz/a_dropped_encoder_got_recorded_as_00_instead_of/). The page uses an independent [frame-level replay](study/README.md) of a [pinned revision](https://huggingface.co/datasets/lerobot/high_quality_folding/tree/c9eb858d4b84e520edecbda84a3534c3c1e78436). Switch the channel or threshold, select **Partial only**, or try the [12-frame counterexample](https://tryu-ai.github.io/robot-data-planner/motion/#order).

**Can the extrema replace the frames?** An endpoint rule flagged 51 episode–channel pairs in the example. Of these, 50 had an uninterrupted nominal second of zeros. On 145 other small datasets, just 5 of 188 flags met the same criterion and 60 qualifying pairs were missed. [See how the samples differ](study/README.md#does-the-shortcut-travel).

## Check your own data

1. Open [the offline-capable checker](https://tryu-ai.github.io/robot-data-planner/motion/#own) on a desktop. For disconnected use, save **Offline HTML**, then open the saved file. Use a trusted and stable local copy.
2. Choose `meta/info.json` and the complete sibling `data` folder from the same LeRobot v3.0 revision. The browser cannot verify their common origin. Videos and the episode index are unnecessary. Files stay local. Hosting, downloads and following links involve normal network requests.
3. Run the check. Choose a channel or inspect all. Channel, episode and frame IDs start at zero. A match counts once per episode and channel. “1 s” means at least `fps` samples in a row, “10 s” means at least `10 × fps`. Whole-episode zeros can be shorter. Ties show the earliest longest run. The orange band is approximate. Use the inclusive frame numbers for review.
4. Preview **Counts JSON** for all channels and thresholds, or **Positions CSV** for all pages of the current filter. CSV includes numeric IDs, ranges and flags. Even aggregates can reveal project scale. Review before sharing. Clearing the page cannot erase saved copies.

A zero is an exact numeric zero, including signed zero. It can represent a valid stationary joint, quantization, padding or a recording issue. Actions may be offsets or targets with different units and timing. Ask what the fields mean and check the original recording. Never discard an example from this check alone. A clean screen says nothing about nonzero freezes, time alignment or training outcomes. For metadata and file counts, use the [handoff check](../receipt/README.md).

## Local CLI

The original four frame tables exceed the browser's per-file limit. For larger inputs, run from this directory in a complete checkout. The CLI uses NumPy and PyArrow. The optional DuckDB check is for research replication. See the [tested versions](requirements.txt).

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python check.py path/to/dataset
.venv/bin/python check.py path/to/dataset --report result.html
```

Run with `--zh` for a Chinese report. Success prints counts JSON to stdout and returns 0. Exit 2 means incomplete. No files are written by the checker unless you request a report. Use a **new** HTML path outside the dataset. Reports embed numeric IDs and positions but no raw action or state values, task names or source paths. Keep that file confidential, even if you switch to an example in it. The browser and CLI never change input files.

## Input contract

- A 256 KiB UTF-8 header at most. LeRobot `v3.0` with positive counts, integer fps up to 1,000 and 1–64 scalar channels. `action` and `observation.state` must be equal-length float32 or float64 vectors, with unique, identical names in identical order. No inline image features or alternate storage backend. The browser also applies the [header reader’s limits](../merge/src/header.js).
- Use `data/chunk-NNN/file-NNN.parquet`, at least three digits, through 999999. No links. Files are processed in numeric order. The global `index` must advance from zero without gaps. `episode_index` starts at zero, increases by one on episode boundaries and `frame_index` restarts at zero. The checker never joins runs across episodes. A file or row-group boundary within an episode does not end a run.
- Reads finite list values and integral IDs in physical order. No external columns, missing values, unsupported encodings or inferred remapping. Five columns are decoded. A browser reads one complete selected part at a time. The CLI projects those columns in batches. Browser, OS and cloud-drive behavior are separate.
- Browser limits include 2,048 parts, 32 MiB per part, 256 MiB in total, 300,000 rows and 2 million values per vector column per part, 30,000 episodes, 5 million frames, 60 million frame–channel pairs and a two-minute worker timeout. Uncompressed, Snappy and some Zstandard files are supported. See [frame.js](src/frame.js).
- CLI limits include 8,192 parts, 256 MiB per part, 4 GiB in total, 5 million rows per part, 100,000 episodes, 20 million frames, 400 million frame–channel pairs and 10 million per episode. Both paths cap stored rows with any zero at 120,000. Check [the CLI](check.py) for additional limits. Use trusted files. This is a review aid, with no guarantee against malicious inputs.

## Development

```sh
node --test tests/check.cjs
python3 build.py --check
# Use a fresh folder for generated examples. Requires NumPy and PyArrow.
python3 tests/examples.py example-folders
# Playwright with Chrome, Firefox and WebKit
python3 tests/browser.py example-folders
```

The tests include file and row-group boundaries, ties, shuffled values, all 4,094 binary sequences of length 1 through 11, truncated files, nulls and mismatched axes. All examples in the fixture generator are invented. Source and dependency credits are in [NOTICE](NOTICE).
