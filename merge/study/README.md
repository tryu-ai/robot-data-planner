# Do matching action labels imply matching metadata?

[Try the checker](https://tryu-ai.github.io/robot-data-planner/merge/) · [中文工具说明](../README.zh.md) · [Selected sources](sources.json) · [Counts by group and robot label](summary.json) · [Reference results](reference.json)

Snapshot taken 14 December 2026 UTC, 15 December in UTC+8. This is a descriptive check of selected public metadata, with no claim about fault rates, training quality, successful merges or purchased data.

## A practical result

In the last sample, 58 eligible headers from distinct publishing accounts gave 1,653 unordered pairs. **1,042 pairs shared the robot label, fps, action shape and nonempty action labels. Of these, 135 passed a pinned LeRobot metadata check on raw dictionaries.**

- In 892 of the 1,042 pairs the sets of field names starting with `observation.image` differed. That can mean a missing camera, a renamed field or a different setup. A name alone cannot establish a shared viewpoint.
- 150 pairs had exactly the same set of all feature keys. Of those, 15 still differed under the pinned check.
- 38 of the 135 passing pairs had unequal raw `features` dictionaries. Strict equality would exclude those pairs. This comparison is about structured values, not whitespace, key order or file hashes.
- **1,036 of the 1,042 pairs** used the literal robot type `so_follower`. A second label, `so101_follower`, supplied only six. Do not generalize the proportions to a robot family or the Hub. Each file enters many pairs, publishing accounts may be related and copied data are possible.

For a small counterexample, use the [three pinned public headers](https://tryu-ai.github.io/robot-data-planner/merge/#public) in the browser. The page waits for an explicit click. `M007` and `M009` pass. `M015` differs from both, including the top camera's `dtype` of `image` rather than `video`. All three report `aloha`, 50 fps, action shape `[14]` and 50 episodes.

## How the samples were chosen

We used public dataset index responses. All four screens required non-private, non-gated repositories with a `lerobot` tag and a `license:apache-2.0` or `license:mit` tag, compared case insensitively, an ordinary two-part repository ID and a 40-character lowercase hexadecimal revision. License tags are discovery filters. Review the actual terms of each source before using it. We took at most the first 60 eligible items in returned order for each screen, without replacing retrieval failures.

1. **A, official.** [First 150 from the lerobot account by downloads](https://huggingface.co/api/datasets?author=lerobot&limit=150&sort=downloads&direction=-1).
2. **B, community.** [First 80 results for so101 by downloads](https://huggingface.co/api/datasets?search=so101&limit=80&sort=downloads&direction=-1). This search includes results from A.
3. **C, holdout.** [First 300 results for so100 by downloads](https://huggingface.co/api/datasets?search=so100&limit=300&sort=downloads&direction=-1). Exclude every publisher selected in A or B. Keep only the first eligible record for each new account.
4. **D, latest.** [First 400 results for so101 by last modification](https://huggingface.co/api/datasets?search=so101&limit=400&sort=lastModified&direction=-1). Exclude every publisher selected in A, B or C and again keep at most one record per new account. Publisher comparison uses the lowercased account prefix.

We saw the two initial index lists before setting the A and B rules, then read the corresponding `meta/info.json` files. C was added after the first results to reduce concentration by uploader. Only one eligible v3.0 file remained in C. D was an additional search for newer files after seeing C. The C and D selection rules were written before fetching their respective headers. These are convenience samples with sequential design choices. The live index changes, so the reproducible unit is the selected source manifest. It cannot reproduce rejected candidates or serve as an independent public preregistration.

## Denominators

| Group | Selected | Read | v3.0 | In comparison | All pairs | Same robot | + fps | + shape | + nonempty labels | + all keys¹ | Pass² |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 60 | 59 | 59 | 58 | 1,653 | 470 | 311 | 285 | 283 | 90 | 59 |
| B | 46 | 46 | 36 | 36 | 630 | 210 | 139 | 137 | 137 | 25 | 18 |
| C | 60 | 59 | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| D | 60 | 59 | 58 | 58 | 1,653 | 1,235 | 1,235 | 1,042 | 1,042 | 150 | 135 |

¹ Both the nonempty-label and the all-keys columns start from the shape column. The key count does not require named actions. They form a nested sequence in D only because all shape-matched pairs there shared nonempty labels.

² All input pairs were evaluated, independent of descriptive filters. Every passing pair in these samples also had equal nonempty action labels. This need not hold on other data.

A and B used v3.0 headers with a nonempty robot type, fps and an action feature. This includes literal `unknown` labels. Excluding labels flagged as unspecified in A leaves 260 pairs with the same robot, fps and action shape, of which 50 pass. The `aloha` label alone accounts for 253 of those pairs and 46 matches. C and D excluded unspecified types and required positive fps and action shape. All eligible files met the parser limits. C produced no pairs, with 49 readable v2.1 files and nine v2.0. Keep that result in view when considering legacy inventories.

`M006` and `M016` occur in A and B. These groups share one pair. There are **3,936 within-group comparisons** including that duplicate, not 3,936 independent trials. Across the four groups there are 224 selected unique repository revisions, 221 retrieved files totaling 810,762 bytes of uncompressed JSON bodies, 152 v3.0, 60 v2.1 and nine v2.0. `M008`, `X006` and `Y023` returned 404 at collection time. No videos, models or episode data were requested.

## What exactly ran

The [independent JavaScript implementation](../src/header.js) and the [reference replay](reference.py) produced the same answer for all 3,936 comparisons. The upstream pin is [aa0428e97b1cb2e31e4a5215d93f6972fab59cee](https://github.com/huggingface/lerobot/tree/aa0428e97b1cb2e31e4a5215d93f6972fab59cee). These are the checks performed on the raw dictionaries.

- [validate_all_metadata](https://github.com/huggingface/lerobot/blob/aa0428e97b1cb2e31e4a5215d93f6972fab59cee/src/lerobot/datasets/aggregate.py#L123-L157) checks fps, robot type and features.
- [features_equal_for_merge and canonicalize_depth_marker](https://github.com/huggingface/lerobot/blob/aa0428e97b1cb2e31e4a5215d93f6972fab59cee/src/lerobot/datasets/feature_utils.py#L123-L171) normalize the three depth flags, then compare canonical features.
- [is_depth_map and encoder constants](https://github.com/huggingface/lerobot/blob/aa0428e97b1cb2e31e4a5215d93f6972fab59cee/src/lerobot/configs/video.py) define how depth is recognized and which six `video.` keys under `info` are ignored. They are `g`, `crf`, `preset`, `fast_decode`, `extra_options` and `video_backend`. The comparison can still depend on codec, pixel format or data under `video_info`.

The reference passes only the three attributes in simple Python objects. It uses the four named function definitions, the six pinned constant values, standard `deepcopy` and an identity iterator in place of a progress bar. There is no loader, conversion of schemas, file validation, media decoding or end-to-end merge. Another revision or a tool that rewrites features can produce different results. Matching names can hide different units, task labels, joint conventions, clock offsets and camera geometry.

## Replay

First inspect [sources.json](sources.json). Each row contains a local ID, public dataset ID, revision, SHA-256 of the original JSON bytes or an empty string for a historical miss, and one-based ranks in the original index lists. [reference.json](reference.json) stores IDs in manifest order and one bit per unordered pair in nested `i < j` order. `1` means the reference function returned normally and `0` means it raised `ValueError`. No raw input files or upstream code are bundled.

From this directory with Python 3.10+ and Node.js 20+, use a new cache directory **outside your repository**. Respect provider terms and rate limits.

```sh
python3 fetch.py --public "$HOME/robot-header-sample"
node check.cjs "$HOME/robot-header-sample"
```

The first command explicitly contacts huggingface.co for the pinned public files. No tokens or redirects. Your IP and requested paths are visible to the service. It skips verified files and historical misses. A changed or unavailable file prevents a complete replay. No missing value is filled with a substitute. The second command is offline. It checks all hashes, recomputes group membership, compares all outcome bits and checks [summary.json](summary.json). Append `--print` to print calculated counts.

The optional reference step runs Python code from a **trusted and reviewed** local LeRobot checkout at the exact revision above. Inspect the files first. [reference.py](reference.py) requires the pinned SHA-256 for all three source files, selects just the four functions via Python's AST and executes them locally. It does not install or download LeRobot.

```sh
python3 reference.py "$HOME/robot-header-sample" --trusted-source "$HOME/lerobot"
```

A result on these samples cannot bound errors on arbitrary headers. If a pair surprises you, verify with the exact release you plan to use, on independent copies, and report a minimal invented example without private data.
