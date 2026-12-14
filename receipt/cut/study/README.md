# A regular clock can start on the wrong picture

[Try the two cuts](https://tryu-ai.github.io/robot-data-planner/receipt/cut/) · [Check a file](https://tryu-ai.github.io/robot-data-planner/receipt/cut/#check) · [中文](../README.zh.md) · [Method](study-plan.md) · [Recalculate](report.py)

We asked for 51 simulated robot episodes in two views. All 102 output video clocks started at zero with equal 100 ms steps. For 23 episodes, **both cameras started on the last frame of the previous interval**. The clocks alone could not distinguish these clips from the 28 correct pairs.

This is an observation about **exports we made**, with a particular command on four files. It says nothing about the overall rate in other files or whether a model used a wrong frame. The source videos themselves were left intact.

## One episode you can trace by hand

[Episode 3](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#after-3) in the [pinned revision](https://huggingface.co/datasets/lerobot/libero/tree/a1aaacb7f6cd6ee5fb43120f673cebb0cfea7dd4) starts at 84.3 s in each first camera file. Count from zero.

| Value | Source frames, inclusive | Count |
| --- | --- | ---: |
| Requested | 843–1127 | 285 |
| Decoded from our export | 842–1127 | 286 |
| Keeping the first 285 | 842–1126 | 285 |
| Taking clip indices 1–285 | 843–1127 | 285 |

After the third line the length is right, and **every position is still shifted**. The fourth line matches the requested sequence. This arithmetic applies to this example. A general rule of throwing away all extra frames at the start fails in the synthetic tests below.

## What we actually ran

The initial report and a much larger field example belong to [tron-ann, Isaac-GR00T #828](https://github.com/NVIDIA/Isaac-GR00T/issues/828). We took the time arguments and stream-copy settings from [the pinned conversion function](https://github.com/NVIDIA/Isaac-GR00T/blob/83485ee431d67abd90f3d7032e917df368bef05f/scripts/lerobot_conversion/convert_v3_to_v2.py#L285-L350). For this example the relevant settings are

```sh
ffmpeg -ss 84.300000 -i source.mp4 -t 28.500000 -c copy -avoid_negative_ts 1 -n clip.mp4
```

The sweep also sets one decode thread, local MOV input, no autorotation, no interactive input, strict error handling and no overwriting. It formats both time arguments to six decimals. See [sweep.py](sweep.py) for the exact invocation. We did not run the full dataset converter, a downstream video loader, training, inference or a physical robot.

With input-side seeking, a demuxer can seek to an earlier point. During stream copy, leading material can survive. The amount of trailing material also depends on the coded frame order and cut. See the FFmpeg documentation on [input seeking](https://ffmpeg.org/ffmpeg.html#Main-options) and [per-frame hashes](https://ffmpeg.org/ffmpeg-formats.html#framehash). Raw decoded frames, presentation order and timestamp spacing are three different checks.

### Fixed public sample

We chose the lexically first and last MP4 of each camera in [lerobot/libero at a1aaacb](https://huggingface.co/datasets/lerobot/libero/tree/a1aaacb7f6cd6ee5fb43120f673cebb0cfea7dd4), then included every episode pointing at those files. The selection covers IDs 0–35 and 1678–1692. These are **51 paired observations** from four nonrandom, correlated files. There is no estimated population percentage or independence assumption. These are simulated videos. The [metadata fix in this revision](https://huggingface.co/datasets/lerobot/libero/commit/a1aaacb7f6cd6ee5fb43120f673cebb0cfea7dd4) concerns a separate problem with row locations.

| Pair of files | Frames per source | Episode pairs | On target | One frame early |
| --- | ---: | ---: | ---: | ---: |
| Each view, chunk 000, file 000 | 10,109 | 36 | 20 | 16 |
| Each view, chunk 000, file 036 | 1,799 | 15 | 8 | 7 |

Each AV1 source was on a 10 fps grid. Each had keyframes every two frames in this sample. For both views the early IDs were 3, 7, 8, 11, 12, 14, 18, 19, 21, 22, 24, 26, 27, 28, 32, 34, 1679, 1680, 1681, 1682, 1687, 1689 and 1690. The other pairs were exact. We saw no inter-camera difference in these offsets.

We compared each decoded YUV420P frame by SHA-256 and searched the decoded source in presentation order. In 10 cuts the **first picture alone** matched several places. The entire clip had exactly one decoded match in all 102. We also computed a separate packet-level position map. [Per-camera results](cameras.csv) · [Selected files and SHA-256 values](sources.json).

### Controlled synthetic sweep

There were 12 different encodes of a 120-frame signal at 30 fps. For each we requested 30 frames starting at every index from 0 to 59. A visible eight-bit counter recovers each source index separately from the timestamps. The synthetic trials intentionally sample many non-keyframe boundaries. The distribution of settings is a test design, not an estimate of real-world frequency.

| Output of 720 stream copies | Cuts | Consequence |
| --- | ---: | --- |
| Whole target and nothing else | 104 | Correct length and sequence |
| Extra before the target only | 316 | Taking the first 30 starts early |
| Extra at both ends | 285 | Trimming all excess from either one end shifts the result |
| Extra after the target only | 15 | The first image is right, the file is too long |

119 first images matched. The complete sequence matched in 104. 420 clocks had the requested origin and grid. The 300 clips with a trailing excess are counterexamples to inferring a leading offset from the length difference. B-frame reordering is relevant to this set of encodes. We did not isolate a universal codec effect.

| Encoder | Requested GOP | Max B setting | Exact / cuts |
| --- | --- | --- | ---: |
| libx264 | 1, 2, 12, 30, 60 | 0 | 98 / 300 |
| libx264 | 12, 30, 60 | 2 | 0 / 180 |
| libx265 | 12, 30 | 2 | 0 / 120 |
| libsvtav1 | 16, 32 | Encoder default | 6 / 120 |

An additional 60 positive controls decoded by frame index and used a lossless H.264 encode for the GOP-30, zero-B source. All 60 matched. [Synthetic results](synthetic.csv) contain 720 rows labeled `copy` and 60 labeled `control`. A and B in the web demo are separately designed examples. The earlier exploratory scout and deliberately wrong anchor test also stay outside the sweep.

### Independent checks and follow-up

The browser's [MP4 reader](../src/track.js) and the [decoded checker](../check_cut.py) were tested on re-created copies. The reader compares contiguous encoded samples in decode order, then reconstructs presentation order using the sample table. [All 54,532 positions](positions.csv) across 822 copies agreed with the visible counters or the unique decoded runs. A file with a different codec configuration or ambiguous run can be inconclusive. We do not claim general MP4 decoder equivalence.

After the sweep we tested an optional [reference builder](../rebuild_cut.py). The 160 exact copies were left alone. On 46 camera exports, 10,186 requested frames were re-encoded and checked against the source pixels, order and clock. Their total size grew from 32,653,707 to 140,001,511 bytes (4.29×). On 616 synthetic exports the corresponding totals were 18,480 frames and 30,611,611 to 117,744,475 bytes (3.85×). This cost is relative to the **selected input clips**. [Reference ledger](references.csv).

These are post-hoc checks on the same data. The new copies use libx264 at CRF 0. Codec, chroma-location signaling and other metadata can differ. Neither decoded equality nor a regular clock proves matching sensor times, camera calibration, action alignment or equivalent behavior in a player. No public-source media are redistributed. See [use limits](../README.md#references).

## Reproduce

From the `receipt/cut` directory, Python 3.10+ is sufficient to recalculate the archived totals. Use a fresh output path each time. No download occurs unless you explicitly add `--hub`.

```sh
python3 -BI study/report.py
```

For the videos, use recent FFmpeg with ffprobe, libx264, libx265, libsvtav1, AV1 decoding and the lavfi test filters. The recorded tool versions are in [environment.json](environment.json). The cross-check uses Node 22+ for the local JS module. It recreates each selected copy and runs the decoded CLI. It writes the position table to standard output. Compare the archive in the same environment. Encoder versions, threading and hardware can affect encoded bytes and results. Diagnostic failures should be inspected.

```sh
python3 -B study/sweep.py --one --out quick
python3 -BI study/crosscheck.py --one --synthetic quick --rebuild
python3 -B study/sweep.py --jobs 2 --out generated
python3 -BI study/crosscheck.py --jobs 2 --synthetic generated
```

For a camera replay, use a recent PyArrow (tested with 26.0.1) and curl. Check the [dataset card](https://huggingface.co/datasets/lerobot/libero/tree/a1aaacb7f6cd6ee5fb43120f673cebb0cfea7dd4) and confirm the files suit your use first. `--hub` retrieves exactly five source objects with pinned sizes and digests, about 76.45 MB total. If you already have them, omit `--hub` and supply the local folder with names from [fixture_ids.py](fixture_ids.py). Keep the data and scratch space private.

```sh
python3 -BI study/fixture_ids.py --hub inputs
python3 -B study/sweep.py --public inputs --jobs 2 --out public
python3 -BI study/crosscheck.py --public public --inputs inputs --synthetic generated --jobs 2
```

Use `--rebuild` on the last command to also verify temporary reference copies. Allow at least 1.5 GiB free. The command verifies the sequences and summarizes file sizes. Byte counts may change with encoder versions.

[The design](study-plan.md) and [local checkpoint](plan.sha256) record the choices made after reading the public report and before the two sweeps. This was a local record, without third-party time attestation. The second hash refers to the raw [pinned converter source](https://raw.githubusercontent.com/NVIDIA/Isaac-GR00T/83485ee431d67abd90f3d7032e917df368bef05f/scripts/lerobot_conversion/convert_v3_to_v2.py) we read. The post-hoc reference check, JS comparison and teaching cases were added later. [Credits](../NOTICE).
