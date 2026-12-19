# The first 73 actions agree

[Step through a DROID sample](https://tryu-ai.github.io/robot-data-planner/overlap/) · [Check an open dataset](START.md) · [中文](README.zh.md)

Select **53067**. Start at frame 0. Both reads return episode 53067, frame 0, with the same task number. All 93 padding flags are off. At step 74 one read gives you frame 73. The other goes back to frame 0. The next 20 actions, including this one, differ.

Here's the small change that does it. In one directory I put the table named by the episode index, file 047. In a second I also put file 086. Both contain the label 53067. Its first global index in 047 is 15,282,513. In 086 it is 15,282,586. Subtract the two and you get 73. The [reader pairs each global index with one position](https://github.com/huggingface/lerobot/blob/v0.7.1/src/lerobot/datasets/dataset_reader.py#L197-L202). A later entry wins a tie. [It looks up the rest of the window separately](https://github.com/huggingface/lerobot/blob/v0.7.1/src/lerobot/datasets/dataset_reader.py#L501-L515).

## Does it change what the loader returns?

I compared two float32 fields, `action.cartesian` and `observation.state.cartesian`, with seven values per step in each. For 53067 the complete extra sequence in 086 matches the indexed values of **53108** in both fields. That comparison says nothing about the camera stream or the instructions.

| Explicit selection | Starts tested | Different starting labels¹ | Any padding | Different action windows | First changed action |
|---|---:|---:|---:|---:|---|
| 53067 | 33 | 0 | 0 | 33 | start 0, step 74 |
| 53069 | 28 | 0 | 0 | 17 | start 11, step 93 |
| 52984 | 55 | 0 | 0 | 0 | none |
| 52978 and 52984 | 174 | 55 | 55 | 55 | 52984, start 0, step 1 |

¹ Episode, frame or task number. Frame numbers start at 0. Steps start at 1. State-window counts match action-window counts in each case.

Try the last two rows in that order. Selecting 52984 alone loads 508 rows for a 148-frame episode. All 55 windows still agree. Add 52978 and every start in 52984 now returns a fully padded window. Which *other* episodes you select matters. A [policy that checks padding](https://github.com/huggingface/lerobot/blob/v0.7.1/src/lerobot/policies/praxis/modeling_praxis.py#L1026-L1046) can reject those 55. That test alone would miss the first two examples.

The test used LeRobot 0.7.1, [EpisodeAwareSampler](https://github.com/huggingface/lerobot/blob/v0.7.1/src/lerobot/datasets/sampler.py), shuffled with seed 1000, and a PyTorch DataLoader with batches of eight. We requested offsets 0 through 92 at 15 Hz and dropped the final 93 starts in each episode. The last frame is intentionally unused. The four selections give 290 starts counting repeated cases separately. For each start the loader agreed with an independent dictionary lookup in each directory. A local streaming read of both tables, restricted to `frame_index < length - 93`, matched the indexed-only reference for all four selections. This test used reduced numerical tables and placeholder task strings. No policy training or quality measurement.

## Try your data first

[Download two Python files, tests and instructions](https://tryu-ai.github.io/robot-data-planner/overlap/window/window-check.zip). Saving the HTML page also saves a copy of the zip inside it. You can download the same zip from the page offline. Put the two Python files beside your script. With a standard map-style v3 dataset already open, before wrapping it, run

```python
from window_check import inspect_windows
print(inspect_windows(dataset, width=93))
```

Use this width only with the matching offsets and cut above. For other samplers use `from loaded_rows import inspect_loaded` and print `inspect_loaded(dataset)` to compare the visible rows alone. Compare `identity_sha256` between runs or machines with the **same** episode list. The digest covers the ID columns and their order. The same digest can still hide different actions.

A flagged window needs a closer look. Keep the old directory. Open the same selection in a separate root with just the files referenced by the episode index. Compare the named step and actual values. The [local check](START.md) reads integer columns, so a duplicate with identical values can also trigger it.

## Repeat the small test

From the repository root, use a new path for `scratch`. Python 3.12, NumPy, PyArrow and HTTPX suffice for the first comparison. The download reads [37,518,696 bytes in Parquet ranges](ranges.json) plus `meta/info.json`. The fetcher writes reduced tables, with no video or prompt columns.

```sh
cd overlap/window
python fetch_example.py scratch
cmp scratch/ranges.json ranges.json
python replay.py scratch
```

For the loader test, use a working LeRobot 0.7.1 environment with the [versions in this run](reader.json). Run from the same directory. Leave Python assertions enabled.

```sh
python replay.py scratch --reader > mine.json
cmp mine.json reader.json
python -m unittest -q test_loaded_rows test_window_check
```

The version strings are part of the result. If your environment differs, compare `cases` separately. [Reader measurements and digests](reader.json) include per-window counts of changed steps and the first changed window's hashes.

### Does it flag clean tables?

I ran the same check on [PushT](https://huggingface.co/datasets/lerobot/pusht), [ALOHA transfer](https://huggingface.co/datasets/lerobot/aloha_sim_transfer_cube_human) and [ALOHA insertion](https://huggingface.co/datasets/lerobot/aloha_sim_insertion_human). The three complete samplers had 7,147, 15,350 and 20,350 starts. The check matched all three totals and flagged zero windows. I also tried an explicit list of every episode and an out-of-order list of three per dataset. [Nine results](controls.json) · [Pinned files and digests](control-files.json).

The optional fetch below saves about 6.1 MB of metadata and tables. The second run is offline. A warning about falling back to the local directory is expected. No video files are needed.

```sh
python controls.py small --fetch > files.json
cmp files.json control-files.json
python controls.py small > local.json
cmp local.json controls.json
```

## What the page can count

[Reports #9](https://huggingface.co/datasets/lerobot/droid_1.0.1/discussions/9) and [#11](https://huggingface.co/datasets/lerobot/droid_1.0.1/discussions/11) drew attention to extra files. This page asks which requested rows would meet them. The reference uses the 86 tables named by the episode index. The other directory may have any subset of files 086–155 in addition. Files are read in numeric order and later duplicate keys win for explicit selections. With `episodes=None`, this reader uses positions directly. A directory that only fetched the indexed files has no such overlaps.

The [preset selection](https://github.com/huggingface/lerobot/blob/v0.7.1/examples/praxis/select_droid_episodes.py) keeps 71,506 episodes with nonempty task text and at least 102 frames. Using the [93-step setup](https://github.com/huggingface/lerobot/blob/v0.7.1/src/lerobot/policies/praxis/configuration_praxis.py#L395-L423) and *all* extra files gives these [calculated counts](counts.json).

| Requested range before clamping | Starts |
|---|---:|
| All requested keys clear | 8,158,508 |
| First lookup moved, with padding | 3,941,381 |
| First lookup moved, without padding | 473,738 |
| First lookup unchanged, a later one moved | **321,486** |
| Total | 12,895,113 |

These are possible starting positions. Only the four small selections above were checked for numerical differences. The page assumes the list reached the reader. Pasting the full formatted list into one argument can exceed the [Linux per-argument limit](https://man7.org/linux/man-pages/man2/execve.2.html) of 32 pages. The first 256 entries give zero overlaps.

The [pinned revision](https://huggingface.co/datasets/lerobot/droid_1.0.1/tree/71da9dcba338f53889907ac5762a2ebc6c2e55ff) supplies the numerical examples. [Four revisions](versions.json) share the relevant row order, IDs, spans and selection flags. File contents and available action fields can differ. For a different conversion or ordering, check your own loaded rows.

### Optional full rebuild

The first command below fetches about 2.88 GB of byte ranges. Leave space for local projections. The second reads task columns for presence bits. The last comparison needs about 230 MB more. Use fresh output paths.

```sh
python ../study/project.py numeric
python pack_rows.py numeric verify.json --fetch-presence
cmp verify.json packed.json
python count_rows.py numeric > sweep.json
cmp sweep.json counts.json
python versions.py numeric > snapshots.json
cmp snapshots.json versions.json
```

`count_rows.py` places each extra row in an array, then slides a window. The page merges intervals. Check their agreement with Node 20+ and verify both standalone pages. The last line requires Playwright with Chrome, Firefox and WebKit installed. Omit `--chrome` for Playwright's Chromium.

```sh
node --test test_lookup.cjs
python bundle.py --check
python build.py --check
python browser.py --chrome
```

[DROID](https://droid-dataset.github.io/) · [Source and attribution](NOTICE) · [Train vs validation overlap](../README.md)
