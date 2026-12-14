# A long zero run can hide in an episode that moves

[Explore the case](https://tryu-ai.github.io/robot-data-planner/motion/) · [Use the checker](../README.md) · [中文使用说明](../README.zh.md) · [Counts](case.json) · [Comparison](extension.json)

**Result.** Episode summaries lose ordering. A whole-episode test misses 18 of the 39 reported episodes with long runs of zeros on one channel. A more permissive shortcut looks promising there but misses 60 of 65 qualifying episode–channel pairs in a separate group. These are checks on recorded values. There are no hardware fault labels.

## Credit and sequence of work

[An r/ROS post](https://www.reddit.com/r/ROS/comments/1yhnwlz/a_dropped_encoder_got_recorded_as_00_instead_of/) identified the source, left joint 6 and the ranges 669–678 and 883–911. We did not discover the ranges. We tested them against revision [c9eb858](https://huggingface.co/datasets/lerobot/high_quality_folding/tree/c9eb858d4b84e520edecbda84a3534c3c1e78436) of `lerobot/high_quality_folding`. The original observation might refer to another revision. No inference about a particular operator, device, collector, dataset author or recording system is supported.

1. We read the public account and file inventory, then recorded the [original check](design.md) before opening the case’s Parquet values.
2. We read the episode extrema and recorded [additional thresholds](tail.md) before reading the actual frames. This is when we introduced the endpoint rule below. It was motivated by that first case.
3. We recorded [the comparison design](transfer.md) before checking the separate group’s ordered frames for this question. Earlier studies had already used its index statistics and a few frame files for different questions. This is a convenience comparison, with no claim of blind selection. The local digests are process records, without independent time stamps.
4. Comparing physical file counts, checking duplicate file lists and inspecting timestamps were follow-ups. The first three records state our intent. This report gives the actual checks, including qualifications.

## What we measured

For each episode and same-named action/state channel, count exact zeros in `observation.state` and measure the longest uninterrupted run in original frame order. Retain the first on ties. A match counts once per episode and channel. The primary threshold is `fps` consecutive samples (one nominal second). The displayed 10-second threshold is `10 × fps` samples. Elapsed time between the first and last sample is normally one frame interval less. A stationary reading may be valid. Commands may be relative, scaled, shifted or delayed. We do not require any particular angle convention for the zero check.

The case contains **3,254,196 frames, 1,200 episodes, 16 channels and 30 samples per nominal second**. We checked global and episode-local positions, lengths, vectors, finite values and all 76,800 saved minima and maxima against the decoded data. All extrema agreed. An independent query using DuckDB matched the count of zeros, longest length and earliest start on left joint 6 for all episodes. On this case only, per-episode timestamps differed from `frame_index / 30` by less than 0.00003 seconds.

| Left joint 6, zero-based channel 13 | Reported ranges | Other episodes |
| --- | ---: | ---: |
| Episodes | 39 | 1,161 |
| Frames | 45,701 | 3,208,495 |
| Exact zeros | 44,945 | 653 |
| At least one zero | 39 | 13 |
| At least 30 consecutive zeros | 39 | 4 |
| At least 300 consecutive zeros | 39 | 0 |
| Entirely zero | 21 | 0 |
| At least half of readings zero | 39 | 1 |

The shortest of the 39 longest runs was **729 samples**, with a minimum first-to-last span of about 24.27 seconds among those runs. Actions in all 39 varied within the longest span. The initial whole-episode test captures 21 of 39. Shifting both ranges one index forward captures 20, and shifting backward captures 19. A 300-sample threshold matches exactly these two ranges in this specific revision. This agreement is descriptive and does not validate the threshold elsewhere.

Additional checks limit the interpretation. The recorded action on that channel was never zero, including outside the reported episodes. On the same frame, absolute numeric differences above 0.5 occurred in 45,441 of 45,701 reported positions and **1,600,502 of 3,208,495 other positions**. The mean absolute differences were 41.8704 and 3.9942 in recorded coordinates. No timing adjustment, unit conversion or interpretation as physical error was applied. A half-unit mismatch alone would flag roughly half the comparison positions.

Across **all 19,200 pairs** in the case, 295 have any zero, 70 have a nominal second, 41 have ten nominal seconds, and 23 are entirely zero. The two additional whole-episode matches are on right joint 6. Among 70 one-second matches, 69 have an action change during their longest run. The 70 matches span 46 episodes. One episode can contribute more than one channel.

## Does the shortcut travel?

Define the **endpoint rule** for one pair. A state minimum or maximum must equal zero, and all corresponding actions in that episode must be strictly positive or all strictly negative. We compared the saved extrema with ordered frame values. The app recomputes these extrema from frames for its optional counts.

| Sample and shortcut | Flagged pairs | Flags with a run ≥ fps | Runs missed, one per pair |
| --- | ---: | ---: | ---: |
| Folding, both state endpoints zero | 23 | 23 | 47 |
| Folding, either state endpoint zero | 106 | 57 | 13 |
| Folding, endpoint rule with action condition | 51 | 50 | 20 |
| Folding, state interval includes zero | 13,553 | 70 | 0 |
| Separate, both state endpoints zero | 1 | 1 | 64 |
| Separate, either state endpoint zero | 231 | 11 | 54 |
| Separate, endpoint rule with action condition | 188 | 5 | 60 |
| Separate, state interval includes zero | 37,843 | 65 | 0 |

The last rule must include every true match when extrema are correct, but many flagged intervals merely cross zero. Maxima and minima cannot distinguish six adjacent zeros from six isolated zeros with otherwise identical values. [Test this with 12 samples](https://tryu-ai.github.io/robot-data-planner/motion/#order).

**How the separate group was selected.** Start from the [handoff study's](../../receipt/study/README.md) 145 complete listings plus 13 later listings. Four had conflicting episode counts or IDs, one lacked compatible names, one included inline images and five exceeded the 16 MiB frame-file budget. This left 147 candidate revisions. Two contained additional frame rows, described below. We did not choose a subset of their physical rows to force agreement. The remaining **132 earlier + 13 later = 145** form a different sample from the initial 145 listings. Optional metadata self-reference discrepancies did not disqualify three of them. All 304,632 saved action and state extrema in the retained group agreed with recomputation.

| Group | Datasets | Pairs | ≥ fps | Flags with a run / flags | Missed |
| --- | ---: | ---: | ---: | ---: | ---: |
| Earlier | 132 | 71,424 | 61 | 5 / 84 | 56 |
| Later | 13 | 4,734 | 4 | 0 / 104 | 4 |
| Combined | 145 | 76,158 | 65 | 5 / 188 | 60 |
| Sensitivity, one per identical ordered frame-file digest list | 142 | 74,958 | 65 | 5 / 188 | 60 |

The 145 inputs have 12,693 episodes, six matched scalar channels each and 5,692,840 frames. A single later dataset supplied 104 flags. Even the earlier group alone had just 5 matches in 84 flags. Exact zeros appeared in 3,697 pairs. In 3,240 pairs the longest run was one sample. The 65 one-second matches span 33 datasets. Requiring 30 samples regardless of frame rate gives 64. Requiring ten nominal seconds gives just one. Among the 65, the corresponding action changes in all 65 episodes, across zero positions in 62 and within the longest run in 61. Of 822 constant-state pairs, 821 were constant at a nonzero value and 424 also had constant actions. Eight channels were constant within every episode in their dataset, with none zero for the entire dataset.

These are mostly small public SO-family datasets. Selection, normalization, padding, quantization, control conventions and task durations can all change the counts. Snapshots and positions can be dependent. We cannot infer prevalence, data loss, generalization to other robots, monetary harm or cause. The two groups are intentionally kept separate.

## When the index agrees but the files differ

Of the 147 small revisions, 144 passed all supported index-only checks and three had index self-reference flags. Adding per-file counts surfaced **two more**. No videos were needed. We used a separate full read to check the differences.

- A header and index declared 5 episodes and 4,413 frames. The referenced table had 5,299 rows, with 886 rows in a sixth episode.
- The index referenced 14 files with 83,988 rows. The directory contained a fifteenth file with 1,706 rows. All 1,706 global positions also occurred in another part. Each cross-file pair had different recorded state vectors and different action vectors. The episode IDs differed in 28 pairs, and local frame numbers differed in 880. An unreferenced file might be a historical artifact. A loader that follows only references may never read it.

We keep these summaries aggregate. No recommendation to remove extra rows follows from this observation. Confirm the intended revision and file list. Try the [two-file exercise](https://tryu-ai.github.io/robot-data-planner/receipt/#files) or the [two-stage checker](../../receipt/README.md).

For 1,864 frame-file occurrences across these 147 revisions, the optional footer read requested 12,904,941 of 271,802,008 bytes, about **4.75%**. For the four folding frame tables it requested 20,657 of 200,883,389 bytes. Count 12 marker/length bytes plus each declared footer length. This excludes the separately read header and episode indexes. This measures application-level range sizes, without measuring physical I/O, cloud traffic, time savings or training quality. Full ordered-value checks require column reads.

## Reproduce

All commands below run from the repository's `motion` folder. Use a recent Python with NumPy and PyArrow as in [requirements.txt](../requirements.txt). DuckDB 2.0.1 was used for the optional independent check. Tests used Python 3.14.6 and Node 26. Use fresh, trusted directories, away from your own data. Review source terms before downloading. The research scripts never run dataset code or request videos.

**Folding case.** If you already have exactly the [six pinned files](official.json) in `folding`, omit `--download`. Otherwise this flag allows anonymous HTTPS requests for the header, episode file and four frame tables, about 205 MB. Hashes, sizes and the case summary are checked before reporting success.

```sh
python3 -I study/replay.py folding --download
python3 -I study/replay.py folding
python3 -I study/crosscheck.py folding
python3 -I check.py folding --report folding-review.html
```

The first replay checks the committed numeric [episode summaries](rows.json) as well as [case.json](case.json). The optional [second implementation](crosscheck.py) uses SQL row numbers and an independent reader. The local HTML report defaults to all channels. Select channel 13 and ten seconds for the featured comparison.

**Optional extension.** Public repositories can disappear. The full comparison makes many requests. Skip this if you just want the checker. First prepare the [episode study](../../receipt/study/README.md) if you have not already done so. `--public` authorizes those metadata reads, including about 135 MB of index files plus headers and manifests. Then `--extension --download` can request 1,762 distinct pinned frame blobs totaling 268,715,932 bytes. They correspond to the 1,864 path occurrences above. Cached inputs are checked and reused. Requests are spaced, and unavailable inputs stop the run. Retry later with the same directory after a transient failure. No replacement snapshots are selected.

```sh
python3 ../receipt/study/prepare.py public-inputs --public
python3 -I study/replay.py public-inputs --extension --download
python3 -I study/replay.py public-inputs --extension
python3 -I study/crosscheck.py public-inputs --extension
```

The commands without `--download` in this directory are offline. See [all comparison counts](extension.json), [the displayed subset](comparison.json) and [the independent counts](independent.json). Files used in the study are subject to their source terms. The only per-episode derived rows distributed are for the Apache-2.0 folding case. [Credits](../NOTICE)

### Reading the output

In `rows.json`, each numeric row is one episode and channel with at least one exact zero. Fields are episode ID, channel number, episode length, number of zeros, longest run, its first start, binary action variation over the episode, endpoint rule flag, binary action variation during the longest run, and binary action variation across all zero positions. `leads`, `spans` and `unchanging` count episode-level endpoint flags, intervals containing zero and constant readings per channel. The study JSON uses `exclusive` for the endpoint rule and `1s` for the nominal one-second criterion. The optional reference study recomputes all summary fields from the pinned frames. It does not use local user reports.

### Related tools

See the [LeRobot dataset format](https://huggingface.co/docs/lerobot/lerobot-dataset-v3) and [dataset quality walkthrough](https://huggingface.co/blog/harpreetsahota/a-practical-guide-to-lerobot-dataset-quality-metri). Broader checking projects include [lerobot-lint](https://github.com/mannasdev/lerobot-lint) and [lerobot-dataset-lint](https://github.com/easyrider11/lerobot-dataset-lint). This page concentrates on one measurable distinction between a range and a run. Use the check appropriate to the question.
