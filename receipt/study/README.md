# Four index conflicts, two pairs of matching files

[Check an index locally](https://tryu-ai.github.io/robot-data-planner/receipt/) · [中文演示](https://tryu-ai.github.io/robot-data-planner/receipt/zh/) · [What runs in your browser](../README.md) · [Aggregate results](counts.json)

**Follow-up.** We checked file footers for 147 small snapshots from the two groups below. Two passed the index checks but had additional data rows. [See the separate analysis, read sizes and independent replication](../../motion/study/README.md#when-the-index-agrees-but-the-files-differ). Try the [two-file example](https://tryu-ai.github.io/robot-data-planner/receipt/#files).

**A correct total can hide conflicting recordings.** One public LeRobot snapshot declared 10 episodes and 7,022 frames. Its first index part accounted for all ten IDs and every position from 0 through 7,021. A second part contained five of the same IDs with other lengths.

| Reading of that snapshot | Frames |
| --- | ---: |
| Header | 7,022 |
| Sum all 15 row lengths | 10,607 |
| Keep the first row of each ID | 7,022 |
| Keep the last row of each ID | 7,218 |
| Count each claimed frame position once | 7,022 |

We checked the two underlying data files separately. All 15 runs had the expected episode ID, local frame order and global positions for their own part. At **all 3,585 shared positions**, the action or state vector differed. The overlap of numbers did not prove duplicated recordings. Never remove a file on this basis. Preserve the originals and ask for the intended revision and file list.

The web page uses [invented numbers](https://tryu-ai.github.io/robot-data-planner/receipt/#mixed) for this lesson. It never opens frame data. The other [example with exactly matching totals](https://tryu-ai.github.io/robot-data-planner/receipt/#balanced) is also invented. It shows why counting IDs and summing lengths alone can miss problems.

## Index review

One row in the table below is one cohort. Units in the first six numeric columns are repository revisions. Complete here means only that the file listing fit the specified page limit. Each revision was reviewed separately, even if its files matched another revision.

| Cohort | Selected | Complete | Counts conflict | Part pointer only | Aligned | Unresolved | Index parts | Index rows |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Earlier references | 87 | 82 | 2 | 2 | 78 | 5 | 732 | 10,002 |
| Earlier queries | 63 | 63 | 2 | 2 | 59 | 0 | 859 | 9,406 |
| Later check, disjoint publisher accounts | 13 | 13 | 0 | 0 | 13 | 0 | 28 | 789 |

Among the first 150 selections, 145 complete listings had 1,591 index parts and **19,408 rows**. The four count conflicts had repeated IDs, inconsistent length sums and shared positions. Four others had 214 rows in total whose self-references differed from the containing part numbers. These are distinct findings. No inference about a particular trainer, the need to pay, authorship, intent or physical data quality follows. Different repositories need not be independent. This is a narrow convenience sample.

We started with a [local design record](plan.md) ([checksum](plan.sha256)) about duplicate screenings. We used 128 references and 84 supported queries from [the earlier fixed comparison](https://github.com/tryu-ai/robot-data-planner/tree/1407411a73f1381d93ffcdf385ed31e7395219ca/merge/study/find). We kept v3.0 headers with `robot_type` beginning with `so` ignoring case, action shape `[6]`, an `observation.state` feature and at most 2,000 declared episodes. The 150 included headers declared 20,883 episodes. Five incomplete listings left 18,883 declared by the 145 complete ones. No replacements. The design was written locally before fetching these trees and index values. There is no outside registration.

The **index product** followed a discrepancy noticed during the original study. We wrote down how to check the 10-episode example before reading its underlying data. We used PyArrow to project the selected numeric columns and DuckDB to inspect the separate files. The JavaScript reader matched the recorded index values from PyArrow. A separate count using per-position occupancy arrays matched all 24 numeric fields on all 145 complete inputs. The published replay checks the aggregate outcomes with the shipping CLI and, optionally, reconstructs the ordered sequence comparisons with a second implementation.

### A lead for file handoff

In all four count conflicts, a strict prefix of whole parts already matched the complete declared episode and frame ranges in order. The remaining parts still had rows. This pattern was noticed **after** inspection. The [follow-up record](boundary.md) and [checksum](boundary.sha256) describe the separate history check and later sample. A qualifying prefix must start at ID and position zero, advance without breaks, have matching lengths and contain no mismatching available part references.

- The first such boundaries appeared after 1 of 2, 6 of 12, 1 of 35 and 2 of 46 parts. Rotating the whole order once or reversing it yielded zero matches across 145 inputs. Holding the exact observed leading files and their order fixed, that particular prefix occurs in 1 of every 2, 665,280, 35 and 2,070 permutations respectively. These are combinatorial counts for those fixed sequences. Files are deliberately ordered, other matches may exist, and these are **not** significance tests.
- At two boundaries, every trailing metadata part matched the path and SHA-256 of a prior revision with different declared totals. At least one leading path had changed contents. The two trailing sets had 6 and 44 parts. Each earlier revision was two entries back in the inspected history. In another case 16 earlier listings exceeded our page limit, including 14 initially unavailable requests that were retried at the same revisions. In the last case the only earlier header returned 404. Both are unresolved.
- This is a clue for a conversation about which files belong together. It does not identify the cause, imply that the remaining files are obsolete, or establish that the first version is the right one. History was a manual follow-up. The offline replay covers the boundary checks but does not fetch or reconstruct author histories.

For the later check we took the first 300 search results for `so101` by most recent modification, 14 December 2026 at 19:27 UTC. We excluded 2 restricted listings and 133 without the selected permissive tags, then 149 earlier or repeated publisher accounts. Of 16 candidates, 1 header returned 404 and 2 were out of scope. All 13 remaining revisions had complete listings and readable indexes. They produced **no further conflicts**. The later sample is small and was drawn soon after the earlier study. It is separate by account, with no guarantee of independence or meaningful temporal drift.

## What did a more elaborate overlap screen buy?

[An earlier SO-101 project](https://github.com/jinnymo/so101-pi05-base/blob/73167f4dba88633aeec95ba7a3b3881916fa9aaa/docs/02-dataset-construction.md#7-deduplicate-by-action-fingerprint) describes a screen using length and rounded per-axis means. We tried a related test on different sources. This experiment cannot verify that project's results.

We excluded the four count disagreements from the trajectory comparison and retained the four pointer-only cases. **141 revisions, 18,303 episodes**. For each pair of revisions we counted the multiset intersection of their keys, including at most the smaller multiplicity on each side. The same episode may thus contribute to more than one pair.

| Key | Revisions | Within reference pairs | Cross-cohort pairs | Within query pairs | Episode matches summed across pairs |
| --- | ---: | ---: | ---: | ---: | ---: |
| Length | 141 | 1,311 | 1,895 | 675 | 49,027 |
| Add six action means rounded to one decimal | 141 | 1 | 1 | 0 | 150 |
| Also use each axis minimum and maximum | 141 | 1 | 1 | 0 | 150 |
| Also use the same state summaries | 140 | 1 | 1 | 0 | 150 |

One state had 24 components and was excluded only from the last row. Summary checks use Python rounding to one decimal for each scalar. Equal summaries can result from reversing a sequence. The included control tests that case, a strict prefix and unequal multiplicities.

We inspected **all** candidates from the rounded-mean screen using ordered, finite numeric action and state values. Lengths, episode ordering, local frame indices, global positions, axis labels and fps were checked separately. One reference pair matched on 50 runs and 11,939 frames. One cross-cohort pair matched on 100 runs and 38,687 frames. There were no action-only matches. The original verification hashed the ordered arrays with their dimensions. The replay compares tuples directly. A screen can miss similar or transformed demonstrations before this stage. We did not search every possible pair by raw values.

**Both pairs already had byte-identical headers and identical data-file multisets.** This screen found zero extra pairs beyond the simpler exact file test. The 145 inputs had 2,046 data file references. The 144 with videos had 5,027 video references. We compared advertised file sizes and LFS SHA-256 values, including multiplicity. Two pairs shared 101 data-file references totaling 2,716,133 bytes. The same pairs had 202 matching video references totaling 420,198,615 bytes. No video bytes were fetched or decoded. Numeric identity alone cannot prove footage identity, uniqueness, ownership or intent.

## Reproduce with public files

The browser does not use this study code. To run it separately, use Python 3.12+ and Node.js 20+ from this directory. Review the sources first. The optional fetcher requires explicit opt-in, accesses public Hub and storage hosts without credentials and can take tens of minutes. Use a dedicated cache. If a source has changed, is unavailable, or does not match, it stops rather than substituting another revision. Do not bypass access limits. The snapshot date was 14 December 2026 UTC.

```sh
python3 prepare.py cache-dir --public
python3 replay.py cache-dir
```

The optional numerical comparison uses PyArrow (tested with 26.0.1) and 103 distinct data objects totaling 3,086,735 bytes, including the separate example. Reuse the same cache.

```sh
python3 prepare.py cache-dir --public --with-data
python3 replay.py cache-dir --deep
```

- [sample.json](sample.json) gives source tags and normalized tree checksums. A null checksum indicates an incomplete listing. Resolve tags using [the reference manifest](../../merge/study/sources.json) and [the query manifest](../../merge/study/find/queries.json). [extra.json](extra.json) gives the later search rank tag, public ID, revision, header hash, decision and normalized tree checksum. Only included snapshots are fetched.
- The first 145 complete listings reference 1,490 distinct index files totaling 130,983,012 bytes. The additional 13 reference 28 files totaling 3,769,134 bytes. Cache objects are reused. Checksum inputs contain kind, byte length, LFS SHA-256 and canonical data or index path. Video paths are omitted. See [normalization](sample.py) and [bounded requests](prepare.py).
- [counts.json](counts.json) contains aggregates. [replay.py](replay.py) reconstructs the file inventories and invokes [the CLI](../check.cjs) on each supplied folder. [compare.py](compare.py) verifies the optional sequence comparisons. Raw files, individual trajectory fingerprints, task contents and per-source defect labels are not included.
- The file checks and the examples are independent work. See [LeRobot v3](https://huggingface.co/docs/lerobot/lerobot-dataset-v3) and the pinned upstream [part discovery](https://github.com/huggingface/lerobot/blob/aa0428e97b1cb2e31e4a5215d93f6972fab59cee/src/lerobot/datasets/io_utils.py#L69-L75) and [episode metadata reader](https://github.com/huggingface/lerobot/blob/aa0428e97b1cb2e31e4a5215d93f6972fab59cee/src/lerobot/datasets/io_utils.py#L194-L200). Upstream sorts paths. Our explicit numeric file order can differ from lexical order for larger part numbers. No experiment here established a downstream loader failure.
