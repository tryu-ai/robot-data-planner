# Cut Check

**Where does a copied MP4 clip actually start?** Compare a source and an export on your device. Get a frame map in your browser, then use the optional batch tools to verify decoded frames and build checked references.

[Try A and B](https://tryu-ai.github.io/robot-data-planner/receipt/cut/) · [Test an export](https://tryu-ai.github.io/robot-data-planner/receipt/cut/#test) · [Check my files](https://tryu-ai.github.io/robot-data-planner/receipt/cut/#check) · [Download examples and scripts](https://tryu-ai.github.io/robot-data-planner/receipt/cut/#files) · [中文](README.zh.md) · [Results](study/)

[![Two 32-frame exports. A starts at frame 28. B ends with frames 60 and 63. The target is 30 through 59.](cover.png)](https://tryu-ai.github.io/robot-data-planner/receipt/cut/)

Use this after splitting a long recording, for example when exporting episode videos. Frame numbers here are **zero-based, in presentation order**. Keep the intended interval from your annotation or episode table.

| You ask for 30–59 | Clip A | Clip B |
| --- | --- | --- |
| Output length | 32 | 32 |
| Source indices in the clip | 28–59 | 30–59, then 60 and 63 |
| Target inside the clip, inclusive | 2–31 | 0–29 |
| Presentation clock | Starts at zero, regular | Starts about 66 ms late, irregular |

[Inspect A](https://tryu-ai.github.io/robot-data-planner/receipt/cut/#a) · [Inspect B](https://tryu-ai.github.io/robot-data-planner/receipt/cut/#b). The built-in examples use real stream-copy outputs from two encodes of the same digital counter. You can decode the files or regenerate them. The diagrams show the counter for each matched position. Avoid deleting compressed packets by hand.

## Pick the check you need

1. **Find a position.** Open [the local checker](https://tryu-ai.github.io/robot-data-planner/receipt/cut/#check). Choose the source and clip. Enter the intended start and length if known. Leave them blank to locate a clip. Download the position map as CSV or a numeric JSON report. The offline HTML includes only the built-in examples and code.
2. **Compare decoded pixels.** Download the kit and run the following commands from the extracted folder, or use the `examples/` paths below from this repository. Use Python 3.10+ and recent FFmpeg with ffprobe (tested with 8.1). Read trusted local files only.
3. **Check many episodes.** Provide a local list or generate one from [LeRobot metadata](#lerobot). Then [preview any reference copies](#references) before opting into a new output folder.

```sh
python3 -BI check_cut.py examples/A-source.mp4 examples/A-clip.mp4 --start 30 --frames 30 --fps 30 --json
python3 -BI check_cut.py --manifest examples/pairs.csv
```

The examples intentionally exit **1**. A reports `extra_head` and B reports `extra_tail` with a timing warning. To use the download kit, remove `examples/` from the commands.

| Exit for `check_cut.py` | Meaning |
| --- | --- |
| 0 | Every requested decoded sequence is unique, complete and on the same regular clock. Selected color tags agree. Any supplied rate agrees. |
| 1 | Review at least one row. Inspect missing frames, ambiguity, timing, color tags or changed pixels. |
| 2 | Invalid arguments or at least one input could not be checked. Inspect the row number and reason. |

`expected_at` is the unique start of the **entire intended interval** inside the clip. A null result means no unique complete match. `offset_frames` can be based on just one frame if a whole clip does not occur contiguously. Read `first_source_basis` with it. For example B has a gap after its target. `clock_equal` requires regular presentation steps, equal rates and zero origins. One frame alone cannot establish a rate. A lossy transcode can change pixels without shifting the sequence. A mismatch alone cannot identify the cause.

## Test a transcode

**Is a 30 fps file still the same 30 frames?** [Try both exports](https://tryu-ai.github.io/robot-data-planner/receipt/cut/#test). Going through 25 fps with FFmpeg’s fps filter and back to 30 fps left the count, endpoints and clock intact. In this example, five pictures were replaced by repeats.

Use [A-source.mp4](examples/A-source.mp4) instead of production data. Keep the whole 16∶9 picture and export seconds 1–2 at 30 fps. Drop the result on the test tab, or use the last command below to check it in a pipeline. For the full four seconds use `--start 0 --frames 120`.

```sh
python3 -BI check_card.py examples/export-1.mp4
python3 -BI check_card.py examples/export-2.mp4 --json
python3 -BI check_card.py my-test-export.mp4 --start 30 --frames 30 --json
```

The first command returns 0 and the second returns 1. With `--json`, read `frame_ids` and `clock_30fps` separately. Exit 1 includes any different ID, missing or extra frame, or a clock that does not show regular steps from zero. One frame cannot establish cadence. Exit 2 includes unreadable IDs and unsupported inputs. If a card is unreadable, its ID is null and both `missing` and `first_difference` are null.

Only for this counter. Use trusted MP4s, width 256–1920, up to 240 pictures and 32 MiB. The web version needs WebCodecs and an unfragmented avc1 H.264 file with one video track. The CLI also accepts some HEVC, AV1, VP9 and MPEG-4 encodes. It checks the number and presentation clock. Matching IDs do not certify pixel identity or alignment on other content. [Reproduce the case and read the test results](tests/#cards).

## LeRobot

For standard local v3.0 sources and v2.1 exports, [make_manifest.py](make_manifest.py) reads each camera's own `videos/<key>/chunk_index`, `file_index`, `from_timestamp` and `to_timestamp` from the source episode table. It checks the time span against `length`, uses the declared fps and pairs files by the **unchanged** episode ID. No model or robotics package is required. Only this step needs PyArrow.

```sh
python3 -BI make_manifest.py --root datasets --source demo_v30 --converted demo --episodes 0-3,7
python3 -BI check_cut.py --manifest datasets/pairs.csv --json
```

The example expects `datasets/demo_v30/meta/info.json` and `datasets/demo/meta/info.json` plus standard video folders. Adjust the names. Use `--camera observation.images.image` to select one key, or omit it for all. Ranges are inclusive. Omit `--episodes` only when the whole dataset fits 1,000 pairs. The CSV is created exclusively. For a second selection use `--output another.csv`. Use plain local copies, simple ASCII subdirectory names and no symlinks. Off-grid boundaries beyond 0.001 frame, missing media, duplicated selected IDs and inconsistent frame counts stop generation.

The metadata supplies the intended interval. Wrong metadata can point to a valid but unintended interval. Check it separately. See [Episode Finder](../locate/) for a separate row-location check. For another layout, create a CSV like this, with an optional final `fps` column.

```csv
source,clip,start,frames,fps
original/cam1.mp4,export/episode_000003.mp4,843,285,10
```

Keep all media underneath the CSV directory. Use relative paths with forward slashes, no parent segments and no symlinks. Group rows by source to reuse the last decoded reference. The CSV limit is 1 MiB and 1,000 pairs. Output row numbers start at one, excluding the header. **The CSV contains your paths. Keep it private.**

## References

The browser and checker are read-only. [rebuild_cut.py](rebuild_cut.py) has a separate opt-in mode for a **new** directory. It can produce inspection copies where extra frames precede or follow a single intact target. It cannot infer missing frames.

```sh
python3 -BI rebuild_cut.py --manifest examples/pairs.csv
python3 -BI rebuild_cut.py --manifest examples/pairs.csv --write-to review
python3 -BI check_cut.py examples/A-source.mp4 review/row-0001.mp4 --start 30 --frames 30 --fps 30
```

- The first command previews eligibility. The second requires libx264 in FFmpeg and a local filesystem with hard links. It refuses an existing output directory. The last command should exit 0 on A's verified copy.
- For each row, a complete target must occur exactly once in both source and clip. Only eligible extras proceed. This version requires a regular source clock starting at zero, at least two target frames, one video track, no other streams, even dimensions, 8-bit `yuv420p`, compatible color tags and additional display checks.
- The script [trims decoded frames](https://ffmpeg.org/ffmpeg-filters.html#trim) from the clip, assigns the source rate, encodes H.264 at CRF 0, then checks the **entire decoded output** and clock again. Only verified files become `row-0001.mp4` and so on. No source files are replaced. Review every line of JSON. Rows can be `candidate`, `already_exact`, `verified_copy` or `no_copy`. Exit 1 indicates a partial or blocked run. Exit 2 indicates setup or input failure.
- The combined limit for verified output is 512 MiB by default. Adjust with `--limit-mib`, from 1 to 8192. Temporary space is also needed. For 46 simulated exports the references totaled **4.29× the original clip bytes**. Codec, chroma location, other metadata and player compatibility can change. Use the outputs as references. They contain your original scene and may be sensitive.

## Evidence and limits

In [a fixed sample of 51 simulated episodes](study/), all 102 video clocks looked regular. For 23 episodes **both** of our exports started one frame early. Separately, in a synthetic sweep of 720 stream copies, 300 had extra frames at the tail, sometimes also at the head. The study gives the exact command, rows, checks, positive controls and limitations. Credit to [tron-ann for the original issue](https://github.com/NVIDIA/Isaac-GR00T/issues/828). These results describe our exports only.

| Method | What it checks | When to stop |
| --- | --- | --- |
| [Browser](src/track.js) | Matches every coded video byte of a unique contiguous run, then uses sample timing to reconstruct display positions. | Inconclusive for changed configurations, ambiguous runs, unsupported edits or repackaged streams with different bytes. No pixel decoding. |
| [Python](check_cut.py) | Decodes the sole video stream to unscaled raw planes and compares ordered frame hashes. Reports timing and selected color tags separately. | Repeated sequences can be ambiguous. Lossy encodes, changed size, pixel format or decoder differences can break exact matching. |

The stream-copy browser checker handles a subset of non-fragmented, self-contained MP4s with one video track, constant decode intervals and AVC, HEVC or AV1 sample entries. Reordered presentations are checked separately. Maximum 64 GiB per file, 400,000 samples, 24 MiB movie index, 32 MiB per sample and 512 MiB of coded video in the clip. A candidate limit and byte budget can stop the search. The CLI also accepts some VP9 and MPEG-4 files, 400,000 decoded frames, supported native pixel formats and bounded decode time.

No uploads, persistent history, analytics or third-party scripts. A hosted page request still reaches the site host. Save the offline page before choosing sensitive files if needed. Exported reports omit filenames and frames but reveal measurements. None of these tools inspect audio, sensor exposure, action labels, physical synchronization or training quality.

## Verify locally

```sh
python3 -BI build.py --check
python3 -BI tests/test_cli.py
node --test tests/track.test.cjs
python3 -BI study/report.py
```

Use recent Node (tested with 26). An optional offline browser test needs the Playwright Python package and an installed browser. Run `python3 -BI tests/browser.py --browser chromium`. `python3 -BI tests/generate.py new-examples` regenerates the teaching video files and decoded IDs in a new folder. `python3 -BI build.py` rebuilds both self-contained pages. See [the study protocol](study/) for full reproductions.

[Apache 2.0](../../LICENSE) · [Credits](NOTICE) · [Robot Data Planner](../../README.md)
