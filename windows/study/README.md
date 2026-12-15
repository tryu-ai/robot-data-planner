# How many two-second clips can you keep?

[Change the rule](https://tryu-ai.github.io/robot-data-planner/windows/#planner) · [A step that costs five recuts](https://tryu-ai.github.io/robot-data-planner/windows/#step-72) · [中文](../README.zh.md) · [Local protocol](plan.md)

Of **10,827 frame rows**, 10,443 (96.45%) have a positive 3D flag for at least one hand. Of **7,753 possible start positions** for 30 consecutive frames within a step, 6,655 (85.84%) pass on every frame. The windows overlap. A third question is how many separate clips fit if each frame can be used only once.

| Plan for this sample | Original clips kept | Original clips retired | New clips to inspect | Total |
| --- | ---: | ---: | ---: | ---: |
| Aligned blocks only | 265 | 0 | 0 | 265 |
| Keep all passing blocks and use gaps | 265 | 0 | 4 | 269 |
| [Allow up to five replacements](https://tryu-ai.github.io/robot-data-planner/windows/#five) | 261 | 4 | 12 | 273 |
| Most passing clips with the fewest replacements | 242 | 23 | 37 | 279 |

The extra four require no changes to passing blocks. They still need review. The extra 14 at the maximum are **14 net**. They require 37 new reviews if each new clip must be checked. Nobody relabeled, sold, trained on or certified these proposed clips. These counts measure continuity of recorded flags. A useful action can straddle two pieces. A missing hand may be expected.

## Provenance

This is an independent analysis by tryu-ai. We credit **Arete Robotics, [Stereo Hands Sample, v2](https://huggingface.co/datasets/arete-robotics/stereo-hands-sample/tree/33ab9703587b8575290472b21429f6e4f54284bf)**, and its video source **Humanola Inc., [Humanola Egocentric Hand-Pose Dataset, Sample Delivery](https://huggingface.co/datasets/humanola-inc/egocentric-sample)**. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) applies to the derived masks and measurements. We calculated the masks, assigned six group letters by source order and computed the tables. Credit both providers and indicate changes when sharing derived results. No endorsement. See [NOTICE](../NOTICE).

Read the [data card](https://huggingface.co/datasets/arete-robotics/stereo-hands-sample/blob/33ab9703587b8575290472b21429f6e4f54284bf/README.md) before interpreting any result. The label pipeline estimates 3D hands from stereo images. `observation.hands.valid` marks a hand in 3D. Some joints can be filled across short gaps. `observation.hands.kp3d_status` distinguishes per-frame triangulation (1), a fill (2) and unknown (0). This exercise neither tests position accuracy nor inspects images. The [upstream QC report](https://huggingface.co/datasets/arete-robotics/stereo-hands-sample/blob/33ab9703587b8575290472b21429f6e4f54284bf/qc_report.md) and [ego2lerobot](https://github.com/arete-robotics/ego2lerobot) address capture and label checks. This planner starts with flags the user has chosen.

All 106 published steps across six source clips are included. A step boundary ends the search. Counts use rows in this 15 Hz export. We did not turn them into source-camera time, infer unique physical hours or link overlapping source material across steps. Two seconds is an example of 30 frame slots at 15 Hz. It has no special authority. We assume no padding, overlap or striding within a proposed clip. A training loader with a different convention needs a different calculation.

## Where do the four additions come from?

| Zero-based step | New range, end excluded | Retired |
| ---: | ---: | ---: |
| 26 | [1, 31) | 0 |
| 54 | [94, 124) | 0 |
| 79 | [35, 65) | 0 |
| 99 | [72, 102) | 0 |

- Step 26 has 53 frames. Only frame 0 fails. The original block covers frames 0 through 29. Moving it to 1 through 30 gets one clip. There are 23 qualifying starts here, but any two would overlap.
- Step 72 has 207 frames. The flag fails over [10, 25). The run [25, 207) has room for six clips. Keeping even one of its five passing aligned clips allows only five. Protecting this step caps the batch at 278, with 18 replacements across the other steps. The unrestricted batch requires 23.
- Step 99 loses the most possible starts in absolute terms, 134 out of 174. We chose it after measuring the sample. Of 203 frames, 144 pass, with a longest run of 68. The aligned count is one, keeping that clip permits two and the maximum is three.
- Step 87 is the only step with enough frames and no 30-frame pass. A single missing region can be enough.

[All 106 steps](primary.csv) · [All replacement thresholds](frontier.csv) · [Test different clip lengths](counts.csv)

## Sensitivity

| Per-frame rule or window condition | Passing starts out of 7,753 | Aligned | Keeping aligned clips | Maximum |
| --- | ---: | ---: | ---: | ---: |
| Either hand on every frame, can switch | 6,655 | 265 | 269 | 279 |
| One consistent hand throughout each clip | 6,308 | 253 | 263 | 274 |
| Left required | 3,890 | 155 | 173 | 187 |
| Right required | 5,052 | 206 | 219 | 228 |
| Both hands on every frame | 2,634 | 108 | 128 | 137 |
| [Either hand, all 21 joints status 1 on the counted hand](https://tryu-ai.github.io/robot-data-planner/windows/#direct) | 1,257 | 51 | 58 | 65 |

The consistent-hand condition accepts a window covered throughout by the left hand **or** throughout by the right. The hand can differ across windows. The study calculates this with a separate dynamic program. It cannot be reduced to a single per-frame bit. The planner offers four frame-wise rules. The 21-joint option additionally requires the hand to have all 21 statuses equal to 1 in each counted frame. This deliberately restrictive option tests dependence on the rule. Filled values may still be useful.

| Frames requested | All starts | Passing starts | Aligned passes | Keep all, fill gaps | Maximum |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 10,827 | 10,443 | 10,443 | 10,443 | 10,443 |
| 15 | 9,343 | 8,478 | 611 | 615 | 627 |
| 30 | 7,753 | 6,655 | 265 | 269 | 279 |
| 45 | 6,299 | 5,102 | 151 | 157 | 163 |
| 60 | 5,039 | 3,820 | 92 | 100 | 104 |

The six [source groups](groups.csv) have very different 30-frame start rates. Removing one source at a time leaves a pooled pass rate of 83.78% to 89.78%, with 8 to 13 more non-overlapping clips available over the aligned plan. We keep the raw numerators and denominators. The recordings are a small convenience sample. The windows are highly dependent. There is no population estimate here.

## Why the budget rule is exact

Take a clean run `[a,b)` and a clip width `w`. Write `n = b − a`. It contributes `max(0,n−w+1)` qualifying starts. Its maximum disjoint count is `floor(n/w)` by length, attained by packing from `a`.

Aligned clips start at multiples of `w` measured from frame 0 of the **step**. Inside a clean run the first aligned start is `ceil(a/w)·w`. Starting there loses less than one clip width. Thus the aligned count is either the maximum or one less.

When aligned clips exist, they tile the middle of the run. The two outer slivers each have length less than `w`. Keep any one aligned clip fixed. Each side now contains an integer number of aligned clips plus just one short sliver. Neither side can gain another clip. Improving the run therefore requires replacing **every** aligned clip in it. With no aligned clips the cost is zero. One gain per eligible run, independent runs, equal benefit. Sorting by rising number of replacements maximizes the gains under any budget. Ties use step number and start. Pinning a step removes its paid changes while allowing additions that move nothing. This optimality is specific to the stated grid, unit costs and binary per-frame rule. Variable-length clips, arbitrary original edits, action semantics and unequal costs are outside the model.

**Independent check.** [recount.py](recount.py) scans every possible start. For each prefix and clip count it keeps the largest number of original clips that a solution could retain, either skipping a frame or accepting the whole valid window ending there. It combines step frontiers without using the run argument. [The Node tests](../tests/core.cjs) independently enumerate all feasible subsets on short binary masks and multi-step examples with locks. They also compare the browser code with the dynamic program.

**How much can order alone matter?** With `g` good and `n−g` missing flags in one step there are at most `n−g+1` good runs. The first `w−1` good slots in each can absorb flags without producing any passing starts. The minimum is `max(0,g−(n−g+1)(w−1))` and the maximum is `max(0,g−w+1)`. Conditional on each count, uniformly permuting the flags gives an expected fraction `C(g,w)/C(n,w)` among starts in that step, using zero for no starts. For the primary rule the possible totals are 5,266 to 7,369, with expectation 5,523.36. These are order experiments, never edits to a recording.

## Reproduce

From this directory, Python 3.11+ using the standard library and Node 22+ suffice for the analysis with the bundled flags. The plan digest is a local integrity check with no independent timestamp.

```sh
shasum -a 256 -c plan.sha256
python3 -I recount.py
node ../tests/core.cjs
node ../plan.cjs --sample --width 30 --budget 5
```

For an independent extraction, use PyArrow (tested with 26.0.1) and download these four files from the fixed revision. Keep their relative paths. Use a new directory. No video is needed.

```sh
set -eu
base=https://huggingface.co/datasets/arete-robotics/stereo-hands-sample/resolve/33ab9703587b8575290472b21429f6e4f54284bf
mkdir fresh
mkdir -p fresh/data/chunk-000 fresh/meta/episodes/chunk-000
for f in meta/info.json meta/episodes_info.json data/chunk-000/file-000.parquet meta/episodes/chunk-000/file-000.parquet
do
  curl --fail --location --proto '=https' --proto-redir '=https' "$base/$f" -o "fresh/$f"
done
python3 -I extract.py fresh
node ../plan.cjs fresh/data/chunk-000/file-000.parquet --width 30 --field observation.hands.valid --budget max
```

[extract.py](extract.py) checks SHA-256, the 15 Hz clock, order, fields, IDs, lengths and reported rounded hand coverage. [steps.json](steps.json) stores per-step bit masks (1 left, 2 right, 3 both, 0 neither) for the supplied valid flags and for the additional direct-joint test. This file contains no poses or task labels. You can open that same frame Parquet in the [local browser reader](https://tryu-ai.github.io/robot-data-planner/windows/#mine). The browser counts only the selected rows. Unlike the pinned extraction it cannot detect a missing tail.
