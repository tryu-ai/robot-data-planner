# Clip Yield

[Open the demo](https://tryu-ai.github.io/robot-data-planner/windows/) · [Use your own flags](https://tryu-ai.github.io/robot-data-planner/windows/#mine) · [中文](README.zh.md) · [Reproduce the counts](study/README.md)

**How many continuous clips can you extract without redoing work?** Tell Clip Yield which frames pass, pick a clip length and limit how many passing grid clips can move. Export the chosen intervals and a separate list of changes for review. Works locally with a gap list, frame CSV or one supported Parquet table.

[![One frame over. Two seconds back. Moving a 30-frame selection past one missing hand flag.](cover.png)](https://tryu-ai.github.io/robot-data-planner/windows/)

## Try it in 30 seconds

1. Move one frame in [step 26](https://tryu-ai.github.io/robot-data-planner/windows/). The first 30-frame block fails. Frames 1 through 30 pass. This example comes from Arete Robotics’ Stereo Hands Sample.
2. [Keep all passing clips](https://tryu-ai.github.io/robot-data-planner/windows/#planner). There are 265 on the frame-zero grid and [four additions](examples/keep-all.csv) that move none of them.
3. [Allow five replacements](https://tryu-ai.github.io/robot-data-planner/windows/#five). Four suffice to reach 273. The next gain needs six. [Compare the review workload](examples/review.csv).
4. [See why step 72 is expensive](https://tryu-ai.github.io/robot-data-planner/windows/#step-72). Five replacements buy just one more clip. Pin that step to save the five. The full [maximum change list](examples/maximum.csv) retires 23 and proposes 37 new clips for a net gain of 14.
5. [Tighten the rule](https://tryu-ai.github.io/robot-data-planner/windows/#direct). Require a 3D hand flag plus all 21 joints on that hand marked triangulated on each frame. The maximum falls from 279 to 65. Use criteria that suit your task.

This is a planning tool. It performs no edits or uploads. A passing flag does not prove a complete action, accurate labels, a usable training example or any right to payment. The 106 steps are from just six source recordings. [Assumptions and sensitivity](study/README.md).

## Use your own data

Open [index.html](index.html) locally or click **Download offline** in the browser. One HTML file includes the parser, examples and licenses. No install or account needed. The saved page always opens with the public example.

Choose a width in **frames**. In each step the reference clips are `[0,w)`, `[w,2w)` and so on. The last partial block does not count. All output clips have the same width. No overlaps, padding or crossing steps. A pinned step must keep every passing complete reference block. It can still gain a clip in unused space. Changing the rule or width resets the replacement allowance to zero and pins apply to the new grid.

| Input | Example and convention |
| --- | --- |
| [Gap CSV](examples/spans.csv) | `episode,frames,bad_from,bad_until`. Repeat an ID and its total frame count for multiple gaps. Overlaps are merged. Two blank endpoints on a single row mean every frame passes. |
| [Frame CSV](examples/flags.csv) | `episode_index,frame_index,usable`. Give every frame starting at 0 in order for each step. Set usable to 1 for pass, 0 for fail. |
| Hand flags | One local Parquet with `episode_index`, `frame_index` and `observation.hands.valid`, two binary values in left/right order. For the optional stricter test additionally supply `observation.hands.kp3d_status` in Arete order, 21 values for each hand with 1 meaning triangulated, 2 filled and 0 unknown. |
| Other flags | The same two index columns plus a binary scalar column or singleton list. Declare whether 0 or 1 means pass. Confirm the semantics before use. Numeric scores need an explicit threshold before import. |

All intervals use zero-based **step-local** indices and **exclude** the end. A range `[1,31)` contains exactly 30 frames. Do not use that range as a source-file timestamp. Check original boundaries and time mappings separately. No assumption of a frame rate for your data. Unknowns should be reviewed or marked failed. Only supply trusted local files.

## Command line

From this folder use Node.js 22+ with no package install. Output goes to standard output. Choose fresh filenames when saving a plan.

```sh
node plan.cjs --sample --budget 5
node plan.cjs --sample --budget max --pin 72 --format clips
node plan.cjs examples/spans.csv --width 30 --budget 0 --format changes
node plan.cjs examples/flags.csv --width 2 --format review
node plan.cjs examples/hands.csv --width 30 --budget max
node plan.cjs --sample --direct --budget max
node plan.cjs --help
```

For Parquet, name the flag explicitly. The default hand rule is `any`, which allows hand switches. Alternatives are `left`, `right` and `both`. The strict `--direct` switch applies to the bundled sample and matching Arete hand tables only. The tool cannot infer your column order.

```sh
node plan.cjs table.parquet --width 30 --field observation.hands.valid --rule both
node plan.cjs table.parquet --width 30 --field observation.hands.valid --direct --format gaps
node plan.cjs table.parquet --width 16 --field usable --rule one --format clips
```

### Files you can take away

- `report` gives counts, pin count or IDs (CLI), width and rule. The browser’s counts-only JSON omits IDs, local field names and file paths. Totals may themselves be sensitive.
- `clips` lists final selections in `episode,from,until,action` order. `keep` is unchanged, `add` fits in unused space and `recut` is a new choice inside a changed run.
- `changes` lists additions and recuts alongside `retire` rows for the old intervals they replace. Never treat these combined rows as a training list.
- `review` gives the aligned baseline and every useful replacement threshold after filling gaps, respecting the pins. `review` in the file counts new clips requiring inspection. Each row is a separate scenario. The table omits IDs.
- `gaps` exports the merged failed spans including all-passing steps. Lists and gaps contain step IDs. Keep them local if sensitive.

### Scope

Up to 10,000 IDs from 0 to 2,147,483,647, 10 million slots per step and 100 million overall. CSV uses plain UTF-8 decimal integers with commas or tabs, no quotes, no leading zeros except zero, and at most 200,000 rows. CSV file limit 8 MiB. The browser caps pasted text at 8,388,608 UTF-16 units. Width 1 to 1,000,000. Each clip or change export allows 200,000 rows.

Parquet is a bounded subset. One self-contained table up to 4 GiB, 200,000 rows (50,000 for direct joints), 4 MiB footer, supported uncompressed, Snappy or selected Zstandard pages. Other parser limits apply. The reader requests selected columns and metadata, including the footer. It checks per-step indices but cannot detect a missing final piece, omitted step or a wrong time base. Use the [file and row checker](../receipt/) before counting. [Cut Check](../receipt/cut/) can test whether a produced MP4 actually starts where intended.

## Rebuild and test

The standard-library Python build writes the two HTML files. It reads the local [Parquet reader](../receipt/vendor/entry.mjs) and related code from the full repository. For optional browser checks use PyArrow, Playwright and installed browsers. Pass `--engines chrome firefox webkit` to use installed Chrome in place of Chromium.

```sh
python3 -I build.py --check
python3 -I study/recount.py
node tests/core.cjs
python3 -I tests/fixtures.py new-fixtures
node tests/parquet.cjs new-fixtures
python3 -I tests/browser.py new-fixtures
```

Code under [Apache 2.0](../LICENSE). Sample flags and measurements adapted from [Stereo Hands Sample by Arete Robotics](https://huggingface.co/datasets/arete-robotics/stereo-hands-sample/tree/33ab9703587b8575290472b21429f6e4f54284bf) and [Humanola Inc., Humanola Egocentric Hand-Pose Dataset, Sample Delivery](https://huggingface.co/datasets/humanola-inc/egocentric-sample) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Changes and credits](NOTICE). No source video supplied. For a reproducible counterexample a tiny invented table and your expected intervals are enough. Please omit private data, contacts and local paths.
