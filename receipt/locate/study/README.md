# One index changed. The 377 frame files stayed the same.

[Check ID 3 before](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#before-3) · [Check it after](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#after-3) · [中文](../README.zh.md) · [CLI](../README.md)

**Which file holds episode 3?** In a [March revision](https://huggingface.co/datasets/lerobot/libero/tree/1595a93b43aa055e55c127a4f0b4a99bb8035447) of `lerobot/libero`, the episode index lists file 000. That file holds IDs 0, 1 and 2. The first 285 rows of file 001 hold ID 3. Choose the [June revision](https://huggingface.co/datasets/lerobot/libero/tree/a1aaacb7f6cd6ee5fb43120f673cebb0cfea7dd4) and the index now lists file 001. The rows stayed in place.

[CarolinePascal corrected the upstream episode index on June 8, 2026](https://huggingface.co/datasets/lerobot/libero/commit/a1aaacb7f6cd6ee5fb43120f673cebb0cfea7dd4). We compared the parent and child. Both list 457 files. The only changed file object is `meta/episodes/chunk-000/file-000.parquet`, from 84,386 to 87,332 bytes. We confirmed the listed SHA-256 for each of the 377 complete frame files against the downloaded bytes. We did not download the videos.

**Credit and scope.** [arieli13 previously reported the file pointer issue](https://huggingface.co/datasets/HuggingFaceVLA/libero/discussions/5) in the separate `HuggingFaceVLA/libero` conversion. [A corrected report in LIBERO issue 148](https://github.com/Lifelong-Robot-Learning/LIBERO/issues/148) describes a reader problem and an incomplete local copy. We did not use its local counts as observations. [mintyfresh27 reported ID 807 in August and Rick0525 reported the 1,690 mismatches](https://huggingface.co/datasets/HuggingFaceVLA/libero/discussions/10) for HuggingFaceVLA/libero. We also rechecked ID 807 across all three revisions. The 143 rows occupy offsets 626 through 768 inclusive in file 211. See the [four-step lesson](https://tryu-ai.github.io/robot-data-planner/receipt/locate/lab/) for the smaller example and the [actual lookup](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#id-807). Our contribution is a check of the pinned revisions, a reproducible map and an offline reader for other copies. These measurements do not describe every LIBERO release or every way of loading it.

## Three reads of the same IDs

Each revision lists 1,693 episodes and 273,465 frame rows. We decoded every `index`, `episode_index` and `frame_index`. All three columns and every per-file row count matched across the three versions. The two repositories package imagery differently. Identical IDs say nothing about action, image or video equality.

| Conversion and revision | Each ID in its one listed file | Search the union of all listed files | Search all 377 files |
| --- | ---: | ---: | ---: |
| [HuggingFaceVLA/libero · 8695891](https://huggingface.co/datasets/HuggingFaceVLA/libero/tree/86958911c0f959db2bbbdb107eb3e17c5f9c798e) | 3 | 175 | 1,693 |
| [lerobot/libero · 1595a93](https://huggingface.co/datasets/lerobot/libero/tree/1595a93b43aa055e55c127a4f0b4a99bb8035447) | 3 | 175 | 1,693 |
| [lerobot/libero · a1aaacb](https://huggingface.co/datasets/lerobot/libero/tree/a1aaacb7f6cd6ee5fb43120f673cebb0cfea7dd4) | 1,693 | 1,693 | 1,693 |

These are deterministic lookups, with the same requested IDs and three definitions of the files searched. On each of the two earlier mappings, only IDs 0, 1 and 2 match in isolation. The 69 files listed across all IDs contain IDs 0–174 and 47,369 rows. The other 308 files are unreferenced. A grouped search can recover an ID in a file listed by a different episode. **The other 1,690 IDs have rows.** All spans are complete and in order by the tested conventions.

[LeRobot v0.7.1 resolves an episode path from chunk and file numbers](https://github.com/huggingface/lerobot/blob/v0.7.1/src/lerobot/datasets/dataset_metadata.py#L339-L363). [The reader collects selected paths](https://github.com/huggingface/lerobot/blob/v0.7.1/src/lerobot/datasets/dataset_reader.py#L279-L295), and [the download path uses that set when episodes are specified](https://github.com/huggingface/lerobot/blob/v0.7.1/src/lerobot/datasets/lerobot_dataset.py#L770-L805). We inspected those paths in source. We did not run training, model a warm cache or assert that the three columns above are end-to-end loader success counts.

### File planning can cost more or less

In `HuggingFaceVLA/libero` the listed file for ID 3 is 100,742,116 bytes. The file holding the rows is 96,480,526 bytes. For IDs 0 through 9 the same one listed file covers only three IDs. Getting all ten requires four files totaling 346,926,636 bytes. More bytes can be necessary for coverage. In `lerobot/libero` file 001 is 59,740 bytes, but its videos are separate. Transferring the smaller file alone cannot provide camera frames.

## Independent readers

1. Check the header and the complete episode index. Require one row for each zero-based ID, adjacent half-open global spans, matching lengths and the published totals. Keep the declared data chunk and file numbers.
2. In file number order, confirm actual rows have global indices `0..273464`. For every row verify that the observed ID owns that global position in the index and `frame_index` equals its offset from the start of that episode. All these episodes lie wholly in one frame file.
3. Independently group consecutive ID runs with the same JavaScript implementation as the browser. Compare the listed file, observed file and row ranges for every episode with the PyArrow result. For the inline conversion the JavaScript replay used an in-memory adapter over verified slices, supplying a synthetic `PAR1` prefix. That prefix was not verified over the network. For the two separate-video revisions we used full frame files and also tested local folders in three browsers.
4. Count each located ID once per read definition above. A missing input, changed digest, row mismatch or decoding failure stops the reference replay. Missing bytes are never evidence of a missing recording.

With the CSV columns in [the reader](../src/locations.js), CRLF endings and no BOM, both readers produced the following SHA-256 digests over all 1,693 rows. The first two maps have the same path and offset values even though the two repositories have different frame files.

| Revisions | Location CSV SHA-256 |
| --- | --- |
| 8695891 and 1595a93 | `89a533dffd07eed2920e6a4fdac7902f063c54376dcbdfb75d85f998cc68ed52` |
| a1aaacb | `4c883c979e83b82eac2ed4d334548c2e5e8141a78b5085218ee768e11be9dc6d` |

## Recheck one ID or the whole snapshot

Use Python 3.12+ with PyArrow 26.0.1 in an isolated environment. Run from this directory. With local copies use the dataset root containing `meta` and `data`. No video files are required. No output files are created.

```sh
python -I replay.py --root /path/to/inline-copy --version inline --episode 3
python -I replay.py --root /path/to/march-copy --version before --all
python -I replay.py --root /path/to/june-copy --version after --all
```

**Optional network check.** Use `--hub` instead of `--root PATH` to fetch pinned public files with a recent `curl`. This contacts Hugging Face and its file hosts. No token, model, dataset script or training environment is needed. The first command reads two file ranges per frame file for the two relevant files, plus the header and episode index. The other commands fetch complete small frame files. `--all` can take several minutes and make hundreds of requests. Prefer existing local copies when available. When requests are limited, stop and retry later.

```sh
python -I replay.py --hub --version inline --episode 3
python -I replay.py --hub --version before --episode 3
python -I replay.py --hub --version after --episode 3
```

| Revision | ID 3 file(s) checked | ID 3 payload bytes | All-file payload bytes |
| --- | --- | ---: | ---: |
| 8695891 | 000, 001 | 1,013,327 | 5,804,159 |
| 1595a93 | 000, 001 | 209,890 | 20,351,818 |
| a1aaacb | 001 | 150,040 | 20,354,764 |

Payload counts include header and episode index, excluding directory queries, HTTP overhead, redirects, retries and local or remote read amplification. Full-mode totals for each revision count its files independently. The two `lerobot/libero` snapshots share their frame bytes. In this study we fetched that set once. The one-ID mode counts all runs found in its checked files and then reports the selected ID separately. Other files are outside its scope.

### Inspect the evidence

- [map.json](map.json) corresponds to `8695891`. `files` is indexed by file number and stores row count, size and the Hub’s LFS SHA-256. `locations` is indexed by episode ID and stores length, listed file, observed file and first row within that file.
- [proof.csv](proof.csv) records sizes, full hashes from the listing, and SHA-256 over each read range. The footer includes the length and trailing marker. The adjacent ID columns occupy `[ids_start, ids_stop)`. Footer ranges totaled 2,761,142 bytes and ID ranges totaled 2,058,039 across 34,925,150,020 bytes of frame files. We confirmed the fetched ranges and the full episode index. **We cannot attest to unread bytes of the inline-image conversion.**
- [versions.json](versions.json) describes `lerobot/libero`. `files` follows the same convention, with hashes verified from complete files. `previous` and `fixed` give the two listed file numbers by ID. The app shares offsets across these pinned versions because we checked the three actual ID columns and boundaries independently. No assumption of shared offsets applies to other files.
- [replay.py](replay.py) re-reads the pinned files and checks the supplied results. [JavaScript tests](../tests/public.cjs) run offline. They verify the three lookups and CSV digests against the small derived tables. [Try the equal-count example](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#swap) to see why equal totals in every file are insufficient in general.

The comparison of the two `lerobot/libero` revisions was added after observing the first repository's issue and the two current episode indexes. It is a historical regression check. Revisions and conversions of the same material are dependent. No prevalence claims, fault attribution, removal advice or performance claims follow.
