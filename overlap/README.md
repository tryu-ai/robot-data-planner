# Why did three training episodes take 35 batches instead of 10?

[中文](README.zh.md) · [What was measured](study/README.md) · [Sources](NOTICE)

To see where a 93-step action window first switches files, [step through 53067](https://tryu-ai.github.io/robot-data-planner/overlap/) or [repeat all four tests](window/README.md).

Train on episodes **52973, 74294, 95616**. Hold out **53014, 74335, 95657**. The lists share no IDs.

In a [LeRobot 0.7.1 and PyTorch replay](study/batches.json) of seven numeric columns, the first three episodes took 10 batches of 64. Putting the other 70 Parquet files from the same snapshot in the directory brought that to 35. The extra 1,570 frames repeated the joint positions and actions of all three held-out episodes. Two also repeated the task ID.

![The 632-frame run in file 086 matches validation ID 53014 in file 047.](trace.svg)

The plot averages one action component over short windows. The [check](study/README.md) compares all 14 numbers at every frame.

These three pairs were chosen to show the effect. [Others reported the extra files](https://huggingface.co/datasets/lerobot/droid_1.0.1/discussions/9). This tool lets you check **your own split**.

## I have episode IDs for DROID

[Download the offline check](droid-split.zip) and extract it. Keep [droid_split.py](droid_split.py) and [matches.json](matches.json) together. The two files take about 18 KB. Python 3.10+ with its standard library is enough.

```sh
python droid_split.py
python droid_split.py --split ids.json
```

An example `ids.json`

```json
{"train":[52973,74294,95616],"validation":[53014,74335,95657]}
```

|What has to match for the entire run|Train on indexed files|Additional matches if training reads all files|Total|
|---|---:|---:|---:|
|Joint positions and actions|0|3|3|
|Also require the same task index|0|2|2|

This small table applies only to [lerobot/droid_1.0.1 at 71da9dcba3](https://huggingface.co/datasets/lerobot/droid_1.0.1/tree/71da9dcba338f53889907ac5762a2ebc6c2e55ff). Counts refer to distinct **indexed** validation episodes. A second copy in training counts once. The second row narrows the first. Try `--last 19132` and `--every 5` to see why split choice matters. Use `--examples 0 --json` for counts without ID examples.

## I have a local LeRobot v3 dataset

Keep [episode_overlap.py](episode_overlap.py). It reads a trusted, complete local directory. No videos, model, Hub login, changes to the dataset or network calls.

```sh
python -m pip install numpy pyarrow
python episode_overlap.py --demo
python episode_overlap.py /data/run
python episode_overlap.py /data/run --split ids.json
python episode_overlap.py /data/droid --split ids.json --droid --json
```

1. With only a path, it checks the episode index, ranges and Parquet row counts. Extra files alone warrant a look. The contents may be unrelated to your split.
2. With IDs, it checks frame order and compares two complete numeric sequences. The default fields are `observation.state` and `action`. Use `--droid` for `observation.state.joint_position` and `action.original`, or `--columns STATE ACTION` for other fields.
3. If validation also picks up extra rows, the local scan separately reports which extra validation IDs match training. The two directions can overlap. See `validation_ids_matching_either_way` for the union.

### Found a match?

Check what the loader actually reads. Compare its file list with `indexed_paths` in the local JSON output. Keep the original data. For a numeric replay, point your loader at an isolated copy containing only the indexed data files and corresponding metadata. Check the row count for each selected ID, then run the comparison again. For matches that remain, check provenance before assigning copies to the same side. [The replay](study/batches.py) shows both file lists.

Do **not** renumber episodes by 41. That offset describes movement in this one snapshot. Some task IDs disagree. No video, instruction meaning or policy score was compared.

### Input and exit codes

Pass two nonempty, disjoint arrays of integer IDs. `val` and `test` are accepted in place of `validation`. IDs outside the two lists are ignored in split counts. For both commands, a supplied split with a match returns 1. The local scan also returns 1 for extra files. Exit 2 means the check could not finish. The fixed DROID examples without `--split` and the local `--demo` return 0 on a successful run.

The local scan expects `meta/info.json`, complete `meta/episodes/chunk-*/file-*.parquet` tables, contiguous IDs starting at zero, the standard v3 data path and each run in one file. It requires finite floating-point scalars or vectors of consistent width for each selected field. It follows local cache links. Use only trusted inputs and avoid concurrent writes. Numeric equality is byte-exact after widening to little-endian float64, including the sign of zero. Near matches, excerpts, alternate camera angles and different encodings of the same task can be missed. A zero count covers only the test requested.

Run `python -m unittest -q` in this directory to test both commands, or `python -m unittest -q test_droid.py` without dependencies. [Full replication](study/README.md) is optional.
