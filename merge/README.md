# Can these LeRobot datasets merge?

[Try a camera mismatch](https://tryu-ai.github.io/robot-data-planner/merge/) · [Try three public IDs](https://tryu-ai.github.io/robot-data-planner/merge/#public) · [Save offline HTML](https://tryu-ai.github.io/robot-data-planner/merge/offline.html) · [中文](README.zh.md)

**Received a LeRobot v3.0 folder?** [Check frame counts and file boundaries locally](https://tryu-ai.github.io/robot-data-planner/receipt/). See why a delivery can have three totals. Locate the rows and save a review note without raw records. [Offline page and CLI](../receipt/README.md) · [145 complete snapshots and 13 more](../receipt/study/README.md)

Two recordings can describe the same robot, frame rate and six-dimensional action while disagreeing about which joint is in column three. Before pulling videos, compare only their `meta/info.json` files. Find groups that match one LeRobot metadata check, then inspect the differences.

**Only one file?** [Search 128 public headers offline](https://tryu-ai.github.io/robot-data-planner/merge/#find). A limited SO-101 experiment. Try a real dataset in one click or use your own header. No account or upload.

[![Two six-dimensional actions with elbow and pitch labels reversed in the synthetic example](cover.png)](https://tryu-ai.github.io/robot-data-planner/merge/#axes)

**This tool neither merges nor edits data.** It models three checks in one pinned revision on raw metadata. A match cannot establish that files will load, data have the same meaning, or rights permit reuse. It does not download episodes, videos or models.

## Try it in under a minute

1. [Start with the fabricated swap](https://tryu-ai.github.io/robot-data-planner/merge/#axes). In A and C, `action.names[2]` and `[3]` disagree. Inspect the controls, units and actual values. Changing labels alone cannot move the recorded values.
2. [Compare A with B](https://tryu-ai.github.io/robot-data-planner/merge/#encoder). The difference in `video.crf` is ignored by this revision. A byte comparison or strict feature comparison would reject the pair.
3. [Load the public example](https://tryu-ai.github.io/robot-data-planner/merge/#public). Review the three pinned IDs and click **Read public headers**. Nothing is requested from the Hub until you click. All three report `aloha`, 50 fps and action shape `[14]`. At the sampled commits the first two pass this check. Select C on the right and the top camera switches from video to image. This is a representation difference, not a quality ranking. If the service is unavailable, use the built-in samples or local files.

## Start with one header

[Open the finder](https://tryu-ai.github.io/robot-data-planner/merge/#find). The default example is `lerobot/so101_sim_blue_cube`. Excluding that entry leaves 127 references. Of those, 67 share the robot label, 59 also share fps, action shape and names, and 13 pass the full header check. Another 25 only coincide after removing the association between camera keys and descriptors. They fail the actual test. Never rename cameras on this evidence. Real and simulated setups can share a format.

Select a local `meta/info.json` or paste one object to compare against all 128 records in the browser. Inputs with warnings are skipped. Identical file digests are separated and tell you nothing about trajectory duplication. The TXT includes only the other matching public IDs and revisions. A shortlist may reveal your setup. Keep it private. Lookup requires browser Web Crypto. Opening links contacts external sites.

```sh
node find.cjs batch-a/meta/info.json > candidates.txt
```

Node.js 20+ prints the same list on stdout and counts on stderr. Exit codes for `find.cjs` are 0 for hits, 1 for no hits and 2 for unchecked inputs. To verify public candidates, paste 2–12 lines into Public repos and review the destinations before requesting data.

[Replay 12,768 header decisions](study/find/README.md). Among two additional groups of 60 previously unseen publishing accounts each, 15 SO101 download selections and only four recent general LeRobot selections found a match. These are small selected samples. A miss does not imply no relevant data exists.

## Use your own data

**Locally** — Save [offline.html](offline.html), disconnect, and open the saved file in a current browser. Add 2–24 UTF-8 `info.json` files, at most 256 KiB each. Add same-name files one by one, giving them local aliases. Use the paste box for a single JSON object. A rejected batch adds nothing. Letters change after removal. Select a group to inspect two members, or use the left and right selectors for any pair. Groups of one can be compared with the current selection.

**Public repositories** — In the online version, enter 2–12 public dataset IDs as `owner/dataset`, optionally with `@` and a 40-character lowercase commit, or paste dataset homepage URLs. Unpinned IDs use `main`. Changing the input does not run another check. Click the read button to refresh. A failure keeps the previous comparison visible and marked. For gated or private sources use files you already have permission to examine locally.

**Reports** — Preview a JSON summary before saving. Position 0 maps to A, 1 to B, etc. Reports contain positions, counts, group membership, categories, warnings and the rule revision. They exclude entered names, raw values, repository IDs and metadata field paths. The counts and grouping can still be sensitive. A report alone cannot recreate a comparison. Keep your own source mapping and revisions privately.

## Command line for batch checks

From this directory with Node.js 20+ and no packages, use `check.cjs` with `src/header.js`.

```sh
node check.cjs batch-a/meta/info.json batch-b/meta/info.json
node check.cjs --json batch-a/meta/info.json batch-b/meta/info.json > report.json
```

Text uses positions starting at 1. JSON uses positions starting at 0. The optional `--details` flag outputs field paths and raw values in JSON **for private debugging**. It can expose sensitive information in terminal or CI logs. Do not post those logs.

| Exit | Meaning |
| --- | --- |
| 0 | All headers match, no listed warnings |
| 1 | One or more checked pairs differ, all versions in scope |
| 2 | Input error, unsupported version, or matching headers with warnings |

Malformed input writes an error to stderr and may produce no JSON. Unsupported versions never count as matches. With mixed versions, inspect the supported pairs separately. An exit of 0 is not permission to train, actuate hardware or accept a delivery.

## Boundaries

- Modeled on [validate_all_metadata](https://github.com/huggingface/lerobot/blob/aa0428e97b1cb2e31e4a5215d93f6972fab59cee/src/lerobot/datasets/aggregate.py#L123-L157) at `aa0428e`. Compare `fps`, `robot_type` and normalized `features` from the supplied raw dictionaries. [Feature normalization](https://github.com/huggingface/lerobot/blob/aa0428e97b1cb2e31e4a5215d93f6972fab59cee/src/lerobot/datasets/feature_utils.py#L123-L171) reconciles three depth flags. [Six encoding fields](https://github.com/huggingface/lerobot/blob/aa0428e97b1cb2e31e4a5215d93f6972fab59cee/src/lerobot/configs/video.py#L51-L56) under `info` are ignored. Codec and pixel format can still matter.
- Supports a bounded subset of v3.0. Expects a positive frame rate, a string or null robot type, nonempty features, string dtypes and positive integer shapes. Up to 192 features, 16 dimensions per shape and 32 JSON container levels. Rejects duplicate keys, unsafe magnitudes and malformed text. Compares parsed values. The display keeps the first 128 changes per kind of table and abbreviates long values. See [parser](src/header.js) for details.
- Does not run the upstream loader, migration, re-encoding, aggregation, training or a robot. Review older data on copies using the [porting guide](https://huggingface.co/docs/lerobot/en/porting_datasets_v3). Verify calibration, direction and units, camera mounting, timestamps, missing streams, duplicates, task definitions and licenses. Test actual episodes on copies with the intended [dataset tools](https://huggingface.co/docs/lerobot/using_dataset_tools).
- In one [public sample](study/README.md), 1,042 pairs shared robot label, fps, action shape and nonempty action labels. Only 135 passed this raw metadata check. One robot label dominates, and each dataset appears in many pairs. Those are sample counts, not an estimate of real-world failures.

## Privacy and verification

Visiting a hosted page, following links and downloading files make ordinary web requests. Samples and local comparison require none after loading. The public tab sends only the requested paths to `https://huggingface.co/datasets/…/raw/…/meta/info.json` with no cookies, authorization or referrer. The service still sees network and browser request information, including IP and origin. Use only public IDs. Do not paste tokens. The offline file omits the public loader and blocks network connections by the app. Neither version includes trackers or persistent app storage. Clearing inputs clears both tabs, not browser caches or downloaded files. Consider extensions, input methods, screenshots and shared screens.

```sh
python3 build.py --check
node --test tests/check.cjs tests/find.cjs
```

Rebuild with `python3 build.py`. Optional UI tests use Python Playwright with Chromium, Firefox and WebKit. Run `python3 tests/browser.py` and `python3 tests/finder.py`, or pass `--chrome` for installed Chrome. The test intercepts public requests. See [study](study/README.md) for separate data replay instructions.

Found a difference? A tiny invented pair and a version are enough for an issue. Please keep private data, repository names and real robot logs out of reports.

[Apache-2.0](../LICENSE) · [Notice](NOTICE) · [Back to the planner](../README.md). Independent of Hugging Face and LeRobot.
