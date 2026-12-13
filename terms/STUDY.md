# If the acceptance rule changes, does the decision change?

[Explore the counts](https://tryu-ai.github.io/robot-data-planner/terms/index.html#study-en) · [中文导读](README.zh.md) · [Try an invented six-day order](https://tryu-ai.github.io/robot-data-planner/terms/index.html#en)

A robot data operator might pay for attendance but get paid only for footage a reviewer accepts. [A report interviewing operators](https://www.jiemian.com/article/15322425.html) motivated the question. Here we replay **two hypothetical rules applied to one set of machine judgments**. At an assumed break-even point of 60% of recorded duration, **91 of 954** eligible source datasets cross from positive to negative direct contribution. None cross the other way. These groupings have no known correspondence to invoices, customers or actual collection sites.

A separate question motivated the original [plan](protocol.md). What would happen with different judges? Most of our intended pairings have different sampling counts, and no source dataset has the required five comparable pilot episodes. We show the narrower answer we could obtain, followed by the [extension](extension.md) specified after seeing the coverage and aggregate categorical counts. Text hashes document local files without independently certifying when we wrote them. All results are descriptive.

## Which records count?

We read five journals from the [pinned provenance archive](https://huggingface.co/datasets/mcobzarenco/community_curated_v0/tree/a9f652f4df65eb096ba9f96d325e27a3a089cb06/provenance) of [Community Curated v0](https://huggingface.co/datasets/mcobzarenco/community_curated_v0/blob/a9f652f4df65eb096ba9f96d325e27a3a089cb06/README.md) by mcobzarenco. [NOTICE](NOTICE) describes attribution and changes. Model names below identify logs. We made no model requests and cannot independently verify the models. We use no purported human truth. The worksheet has 75 rows and no filled human verdict or completion fields.

| Journal | Attempts | Failed attempts | Distinct dataset / episode keys | One valid judgment | Unresolved keys |
| --- | ---: | ---: | ---: | ---: | ---: |
| A · pilot Opus 4.8 | 1,976 | 15 | 1,962 | 1,961 | 1 |
| B · pilot Opus 5 | 1,962 | 67 | 1,962 | 1,895 | 67 |
| C · pilot Haiku 4.5 | 1,962 | 82 | 1,962 | 1,880 | 82 |
| F · full Opus 5 | 53,088 | 2,496 | 50,612 | 50,592 | 20 |

Each successful key is unique within its journal. Failed attempts can recur, and do not constitute a rejection. There is no second successful judgment of a key under a repeated configuration to estimate repeatability. All pilots attempted the same 1,962 keys. The full log attempts all 67 unresolved keys from B and none of B's successes. Together B and F account for 52,507 keys, consistent with the card's episode total. Only 52,487 have valid judgments in those two logs. The main analysis uses **F alone**, excluding 20 unresolved keys. The pooled sensitivity analysis adds B.

## Pilot comparison

We require the same dataset and episode index, task string, ordered cameras, number of frames, number of sampled steps, 30 FPS, image limit 512 and prompt hash `9b796de`. Equality of those fields cannot verify identical pixels, frames sampled, prompts in full or model execution. All successful paired keys matched the other inspected fields, but 1,675 out of 1,894 A/B pairs had unequal sample counts. The remaining 219 pairs cover 144 sources and 98,135 frames. Differences may reflect selection. Duration here means number of frames divided by 30 to obtain seconds, with no per-episode rounding.

The entries show **episodes / frames**. We recognize immediate payment for a whole clip only on `keep`, with zero immediate payment for `review` or `discard`. The latter two remain distinct in the matrix.

| A ↓ / B → | Keep | Review | Discard |
| --- | ---: | ---: | ---: |
| Keep | 137 / 61,430 | 6 / 2,695 | 0 / 0 |
| Review | 31 / 13,849 | 12 / 5,422 | 1 / 441 |
| Discard | 19 / 8,477 | 8 / 3,552 | 5 / 2,269 |

A accepts 143 episodes (64,125 frames). B accepts 187 (83,756 frames). The net increase is 19,631 frames. The two directions combined affect 25,021. This is a substantial net change as well as a change in membership. If we ignore sample counts, A accepts 1,322 and B accepts 1,555 of all 1,894, with 76 lost and 309 gained. The latter comparison changes the inputs as well as the journal and is especially difficult to interpret.

| Same 209 episodes across all three pilots | Kept by both | Lost | Gained | Neither | Net frames | Disputed frames |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A → B | 129 / 57,852 | 6 / 2,695 | 48 / 21,437 | 26 / 11,684 | +18,742 | 24,132 |
| C → A | 88 / 39,510 | 22 / 9,858 | 47 / 21,037 | 52 / 23,263 | +11,179 | 30,895 |
| C → B | 99 / 44,411 | 11 / 4,957 | 78 / 34,878 | 21 / 9,422 | +29,921 | 39,835 |

On that common coverage C keeps 110, A keeps 135 and B keeps 177. Pairwise strict coverage for C → A alone extends to 1,879 (1,001 both, 229 lost, 288 gained, 361 neither). C → B alone retains the same 209. [All seven matrices and journal counts](pilots.json) include the comparisons without the common-coverage restriction. No pilot permits the planned group analysis. The following sections do not assume the pilot differences generalize.

## Two rules on the full log

F contains 50,592 valid judgments across 981 datasets and 23,741,626 frames (219.83 hours). Use the categorical keep field, or treat the numeric overall score on that very same judgment as the sole criterion. Sorting episodes into pay or hold by score need not agree with the label.

| Rule | Accepted episodes | Episode share | Accepted hours | Duration share |
| --- | ---: | ---: | ---: | ---: |
| keep | 41,361 | 81.75% | 178.97 | 81.41% |
| score ≥ 5 | 47,800 | 94.48% | 209.02 | 95.08% |
| score ≥ 6 | 45,163 | 89.27% | 197.17 | 89.69% |
| score ≥ 7 | 38,073 | 75.25% | 161.55 | 73.49% |
| score ≥ 8 | 16,898 | 33.40% | 63.81 | 29.03% |
| score ≥ 9 | 82 | 0.16% | 0.45 | 0.20% |

At seven, 38,003 episodes count both ways. 3,358 drop out (1,910,804 frames, 17.69 h) and 70 newly count (29,154 frames, 0.27 h). That is a net loss of 17.42 h, with 17.96 h classified differently. This is a comparison of policies. Nothing here identifies which rule is better. See [all cutoffs](comparisons.csv), with `inOut` meaning kept by the label but below the threshold.

### When does the sign flip?

Use 40 per accepted hour and 24 per paid hour, paid time equal to recorded time. No fixed costs. The sign is positive (P) if accepted duration is greater than 60% of recorded duration, zero (Z) if exactly equal, negative (N) otherwise. We compare integer frame counts by cross multiplication. The calculator's six-day order is a separate illustration with different assumptions.

At 60%, among the 954 sources with five or more valid judgments, 726 remain positive, 136 remain negative and one stays exactly at zero. The 91 that move from positive to negative account for 2,401,087 **recorded** frames (22.23 h). Split by size, 27 of 333 sources with 5–19 judgments and 64 of 621 with 20+ move from positive to negative. For the alternative pooled B + F log, 94 of 981 move from positive to negative, three from positive to zero.

| Break-even share | P → N | N → P |
| --- | ---: | ---: |
| 50% | 91 | 0 |
| 60% | 91 | 0 |
| 70% | 97 | 2 |
| 80% | 102 | 1 |
| 90% | 116 | 3 |

The table uses full-log sources with at least five judgments. [All nine sign pairs](decisions.csv) include the total recorded frames in each cell, exact zeros and sensitivity checks. An observed flip is conditional on the assumptions, selection of public clips and the review policy. A dataset is a grouping only. The 91/954 fraction is not an industry loss rate.

### Does looking at five more help?

Consider the 621 sources in F with at least 20 valid judgments, in order by numeric episode index. Proceed only when strictly positive. Under keep at 60%, the first five predict a positive result for 509. Of those, 15 would have negative contribution over the remaining episodes. We would miss 32 positive groups (28 called negative and 4 called zero). [Trial comparisons](trials.csv) also test the last five, the first ten and the score rule. Each comparison there uses its own remaining episodes.

For a fairer comparison, **fix the evaluation set to the eleventh valid episode onward** for both decisions. With five, 18 decisions to proceed would be nonpositive on that set, and 33 decisions to stop would miss a positive result. With ten, the counts are 15 and 32. The net change from 51 errors to 47 conceals two directions.

| Change at ten | Groups | Recorded hours in their held-out tails |
| --- | ---: | ---: |
| Corrected a go decision | 5 | 3.77 |
| Corrected a stop decision | 14 | 2.64 |
| Introduced a missed positive | 13 | 2.36 |
| Introduced a false go | 2 | 0.41 |

[Held-out table](held.csv) codes the first five, first ten and fixed remainder in that order. Y means positive, N includes zero. Frame totals refer to **all** held-out frames in those groups. These hours measure exposure, without a labor cost or value of the errors. Episode indices need not reflect time, and no independence, randomness or stability is assumed. The example gives no optimal sample size for actual purchases.

## Reproduce

Python 3.11+ with standard library. From this directory, keep the 28,582,139-byte archive outside the repository. The first command fetches the public archive if absent and checks the SHA-256 of the archive and five individual files. It reads only those named members without extracting the archive. The scripts publish only aggregates. Do not attach the archive or raw records to public issues.

```sh
python compute.py ../../cache/j.tar.gz --fetch
python verify.py ../../cache/j.tar.gz
python -m unittest discover -s tests
python build.py --check
node --test tests/check.cjs
```

The default computation compares all output files with the checked-in values. Use `--write` with `compute.py` only to regenerate. [The second check](verify.py) shares the pinned reader but uses a separate SQLite implementation to compare audit counts, pilot matrices and all 80 table rows. For browser checks, install Playwright and Chrome and run `python tests/browser.py`. See [calculator assumptions](README.md) for the separate schedule logic.
