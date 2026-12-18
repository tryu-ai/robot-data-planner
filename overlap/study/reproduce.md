# Reproduce one number, then the full check

The two normal commands in the [quick start](../README.md) work offline. The research scripts below are optional. The download steps read selected columns from a public dataset on Hugging Face. They write to a new scratch directory. Do not run them in your own dataset or with Python assertions disabled.

## Without the dataset

The [lookup table](../matches.json) records 96 indexed motion pairs, 91 pairs under the extra task condition and the interval of extra IDs. Add 41 to an extra ID to get its indexed motion counterpart. For the task condition, bit `(id - 52973) % 8` of byte `(id - 52973) // 8` in the decoded mask must be set. Bit zero is least significant. The [generator](compact.py) checks that every failed bit really has no other indexed match under the stricter definition. Use [droid_split.py](../droid_split.py) for the duplicate cases.

From the directory containing both command-line tools, use a POSIX shell. The first line needs no packages. The next check uses NumPy and compares to both saved outcome tables.

```sh
python -m unittest -q test_droid.py
export TOOL="$PWD"
export S="$TOOL/study"
export PYTHONPATH="$TOOL:$S"
python "$S/validate_compact.py" "$S"
```

## Rebuild from the pinned source

For the numeric pass we used Python 3.14, NumPy 2.5.5, PyArrow 26.0.1, HTTPX 0.29.0 and DuckDB 2.0.1. The SQL step can run in its own environment. Use Python 3.12 for the optional pinned reader below. Allow about 6 GB of downloads and several GB of free working space for all steps together. No cameras are downloaded. Some HTTP requests span small gaps between selected columns. Do not reuse scratch results across revisions.

```sh
mkdir run
cd run
mkdir results
python "$S/read_slices.py"
python "$S/compare.py" --save results
python "$S/confirm.py"
python "$S/evaluate.py" --save results
python "$S/crosscheck.py" motion-71da9dcba3 results/motion.json --save results/crosscheck.json
```

The first pass checks the episode table, frame order, success flags and gripper motion, and aggregates field-equality checks. Its intermediate tables contain episode lengths, flags and hashes. The second pass checks two seven-dimensional fields. The SQL check reuses those digests. The hashes marked `partial_sha256` in [first pass](projections.json) and [second pass](motion-files.json) cover the footer, range coordinates and downloaded ranges. No complete-file hashes were computed for the remote data.

```sh
python "$S/project.py" numeric
python "$S/context.py" numeric --save results/context.json
python "$S/task_keys.py" numeric --save results/task.json
python "$S/compact.py" numeric results/matches.json
cmp "$TOOL/matches.json" results/matches.json
python "$S/validate_compact.py" results
```

This third pass keeps seven numeric data columns and six episode metadata columns. [Direct comparison](context.py) checks aligned values without motion digests. The dictionary check requests the public task table in memory. It saves counts and a checksum, never the strings. Local Parquet digests in [the projection manifest](projection.json) may depend on the writer and compression version.

To check the local tool against the same full projection, expect status 1 because the scan calls for review.

```sh
python "$TOOL/episode_overlap.py" numeric --droid --every 5 --json > results/cli-mod.json || test "$?" = 1
cmp "$S/cli-mod.json" results/cli-mod.json
```

### Optional reader replay

Use an isolated Python 3.12 environment with LeRobot 0.7.1 and the package versions in [batches.json](batches.json). Set `READER` to its Python executable. The scripts use the installed reader, CPU tensors and local data. The first two commands below are a smaller two-ID check. The first downloads selected columns from two files, so it can be used without the full three passes. The local two-ID CLI test maps those IDs to 0 and 1, retaining both vectors unchanged. The last command uses all projected files and the original IDs.

```sh
export HF_HOME="$PWD/local-cache"
python "$S/sample_pair.py" two_real
"$READER" "$S/reader.py" two_real --save results/reader.json
python "$S/real_cli.py"
python "$S/plot.py" two_real results/trace.svg
cmp "$TOOL/trace.svg" results/trace.svg
"$READER" "$S/batches.py" numeric --save results/batches.json
cmp "$S/batches.json" results/batches.json
```

The optional scripts create cache entries, temporary data and summaries in the scratch area. The offset was selected after the gripper comparison. The joint and action columns were evaluated with that offset held fixed. The task check followed the three-pair loader test.
