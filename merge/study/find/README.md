# One file, before downloading another dataset

[Try the offline lookup in your browser](https://tryu-ai.github.io/robot-data-planner/merge/#find) · [中文版](https://tryu-ai.github.io/robot-data-planner/merge/zh/#find) · [All results](counts.json) · [Decision matrix](outcomes.json)

The question is practical. Given a single LeRobot `meta/info.json`, can we suggest another public dataset whose *header* passes the same three comparisons? We tested a fixed reference set against 120 additional repository selections. The SO101 sample just met our narrow release condition. The broader sample failed. We have no evidence that a given match improves training.

## Try one real example

[lerobot/so101_sim_blue_cube at 1351078](https://huggingface.co/datasets/lerobot/so101_sim_blue_cube/tree/13510780bd0bd55b45d10dc6a14f0fb22d9e243f) is the default public example. The frozen header declares 200 episodes at 30 fps with the label `so_follower`. Exclude that entry. Of 127 other records, 67 have the same robot label, 59 also share fps, action shape and names, and **13 pass the full header check**. Another 25 fail but have a camera-related clue. Look at those separately. Simulation can share a header layout with real hardware.

Adding the identical file from disk instead searches all 128 rows, so one identical file digest is displayed separately. The other 13 remain. Changing only whitespace changes a byte digest and could make the same source reappear. No trajectory deduplication is attempted.

## What happened on new inputs

All counts in the first seven rows count queries, one per selected publishing account. A publisher can have related accounts or repackage another source. A missed selection stays in the denominator.

| Query outcome | S · SO101 by downloads | G · recent LeRobot |
| --- | ---: | ---: |
| Selected | 60 | 60 |
| HTTP 404 at collection | 2 | 13 |
| Other version | 19 | 2 |
| Readable v3.0 in scope | 39 | 45 |
| A reference has the same robot label | 35 | 32 |
| Also same fps, action shape and nonempty action labels | 33 | 31 |
| At least one full header match | **15** | **4** |
| Matches in at least two reference accounts | 12 | 3 |
| Full hits outside the `so_follower` query label | 1 of 12 | 0 of 14 |
| Pair decisions against 152 references | 5,928 | 6,840 |
| Pairs passing all three checks | 127 | 20 |
| Pairs surviving the named action screen | 1,639 | 1,832 |

Every one of the 147 passing pairs passed the named action screen here. Selecting by that screen alone would also return **3,324 failing pairs**. Repeated files in a pair table make a pair count very different from the number of people helped.

We wrote down a [local decision rule](plan.md) and its [file checksum](plan.sha256) before reading these test headers. This is a record of our process, with no external timestamp or independent registration. For general use we required at least 20 readable v3.0 inputs per sample and hits on at least a quarter of those in **both** samples. S reached 15/39. G reached just 4/45. For a limited SO101 experiment, 12 of 60 selections needed matches in two or more reference accounts. S reached exactly 12. This is a convenience sample heavily concentrated on one robot label. The thresholds are design choices, not significance tests.

## Freezing the test

1. Use the [previously published sample](https://github.com/tryu-ai/robot-data-planner/tree/61bf67038df9a9adc17a73836c1a54ffdbd13be7/merge/study) with [224 pinned IDs](../sources.json) and 221 retrieved headers. Use its 152 supported v3.0 entries for scoring without expanding the reference set.
2. On **14 December 2026 UTC**, read two ordered public indexes. S uses the [first 1,000 SO101 results by downloads](https://huggingface.co/api/datasets?search=so101&limit=1000&sort=downloads&direction=-1). G uses the [first 1,000 recent LeRobot-tagged results](https://huggingface.co/api/datasets?filter=lerobot&limit=1000&sort=lastModified&direction=-1). The public indexes change over time.
3. Exclude previously represented accounts by lowercased ID prefix, including the earlier retrieval failures. Keep the first 60 eligible new accounts per index in order, one record each. Exclude all S accounts from G. Require public, ungated, a two-part ID, a 40-hex commit, the `lerobot` tag and either `license:apache-2.0` or `license:mit`, ignoring tag case. A tag is only a search filter. Check actual terms separately.
4. Read only `meta/info.json` at the pinned commit. In [queries.json](queries.json), each row lists label, repository, revision, SHA-256 and one-based rank. Historical 404s keep the position with three empty fields. No replacements. All successful source files are digest-pinned. The replay tests these files and the decisions. It cannot reconstruct historical ranks, missing files or account ownership.
5. For each supported query, compare `fps`, `robot_type` and normalized `features` on raw dictionaries using the [pinned rule and limits](../README.md). A row in [outcomes.json](outcomes.json) contains one 0 or 1 per reference in the recorded order. The independent replay uses four digest-checked upstream functions. We checked all **84 × 152 = 12,768** decisions. This does not run a dataset loader, execute a merge or evaluate a policy.

## From scoring to the user interface

The [browser index](catalog.json) displays 128 of the 152 supported references. We withheld 21 with unspecified robots, one with missing action labels, one without an action feature and one without confirmed counts. Of the 128, **68** declare `so_follower`. The browser also declines queries with warnings, including one readable G query. One S query shares its file digest with a reference. Removing such entries and warnings kept the same 15 and 4 queries with a hit, including the same 12 and 3 with two or more publishers. The exact hit counts by pair in the table above use the original 152.

The index contains public source identifiers, revisions, small descriptive facts and SHA-256 digests. One digest compares full normalized signatures. Another checks robot, fps, action shape and names. Raw file hashes flag equal header bytes. Display order follows the frozen source list. An exact structural match cannot establish viewpoint, calibration, action meaning, rights, complete files, task fit or safety of combining data.

**Exploratory camera clue.** After scoring we kept all non-camera fields, sorted the multiset of normalized camera descriptors, including duplicates, and dropped only the association with names `observation.image` and `observation.images.*`. This exposed possible leads for 9 otherwise unmatched S inputs and 23 G inputs. These headers **fail** the actual test. The clue can conceal a swapped camera, different view, clock or entirely different rig. It does not suggest a mapping. It never enters the TXT or CLI shortlist.

## Replay

Run from `merge/` with Python 3.10+ and Node 20+. The first two commands explicitly contact Hugging Face for missing public files in two dedicated directories. They send no local data and skip historical 404s. They verify existing files and stop on mismatches. If a pinned source is no longer available, keep the incomplete result and avoid substituting a newer commit.

```sh
python3 -I study/fetch.py --public references
python3 -I study/fetch.py --public --challenge queries
node study/find/index.cjs references queries
node find.cjs references/M016.json
```

The last two commands are offline. `index.cjs` checks the plan digest, all source digests, selection invariants, every decision, the lookup index and totals. The optional `--write` regenerates derived files and is unnecessary for verification. It never downloads data.

For a second implementation, obtain and inspect a trusted checkout of [LeRobot aa0428e](https://github.com/huggingface/lerobot/tree/aa0428e97b1cb2e31e4a5215d93f6972fab59cee). Review the four functions and [extraction code](../reference.py) before running this optional command. It executes those functions from your local source after checking their three source file digests. No automatic source download.

```sh
python3 -I study/find/verify.py references queries --trusted-source path/to/lerobot
```

If the lists are unavailable, [browser examples](../../README.md) and the local shortlist continue to work from the included index. Please report reproducible mismatches with invented inputs only.
