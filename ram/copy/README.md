# How can an extra copy save memory?

[Try the two switches](https://tryu-ai.github.io/robot-data-planner/ram/copy/) · [中文](README.zh.md) · [Measure a queue](../README.md) · [Check a save plan](https://tryu-ai.github.io/robot-data-planner/ram/copy/#mine) · [Get saveplan.py](saveplan.py)

[![One 72 KiB frame keeps a batch of 192 frames alive. Try keeping another view.](cover.png)](https://tryu-ai.github.io/robot-data-planner/ram/copy/)

A single view can keep an entire array alive. Copy the last surviving view and the original allocation can be freed. Keep a second view and the copy costs extra memory. The same storage decision matters when saving part of a PyTorch tensor.

[Black out frame 1. Does the file for frame 10 change?](https://tryu-ai.github.io/robot-data-planner/ram/copy/frame10/?lang=en) If you have your own files, [compare two of them](https://tryu-ai.github.io/robot-data-planner/ram/copy/frame10/?lang=en#check). Even when both use 192 B of storage, you can tell 60 + 132 B from 64 + 128 B. Only the ZIP directory is checked, on your device. [Reproduce](frame10/PORTABLE.md)

## The field report

In a [training discussion](https://github.com/NVIDIA/Isaac-GR00T/issues/847#issuecomment-7755654312) we shared a small replay, a counter and a suggested comparison. The [person who reported the problem](https://github.com/NVIDIA/Isaac-GR00T/issues/847#issuecomment-7763080638) adapted the counter and ran both conditions on their fork. Peak host memory was **61.5 GiB with the original storage and 36.8 GiB with a copy per frame**. The workers initially used more memory in the copy condition. [See the four checkpoints](https://tryu-ai.github.io/robot-data-planner/ram/copy/#field).

One run per condition, 400 steps, 3 workers, batch size 32, 848 × 480 frames. Host peaks in GiB and per-worker ranges in GB follow the reporter’s units. The two durations (663 s and 632 s) are insufficient to establish a speed difference. [Field data](study/field.json) is a transcription of that comparison. The experiments below use independent synthetic inputs.

## Check a save before writing

Save [one file](saveplan.py) next to your script. Use Python 3.10+ with your existing PyTorch installation. The function examines metadata on your own CPU tensors. It never opens a checkpoint, writes a file or reads tensor values.

```python
import torch
from saveplan import plan

x = torch.zeros(128, 1024, dtype=torch.float32)
files = [[row] for row in x]        # 128 separate torch.save calls
report = plan(files)
print(report)
print(report.files[0].review_indices)   # zero-based positions in file 1
print(report.to_json())                  # optional, aggregate numbers only
```

Use a list or tuple **per planned file**. Include every tensor occurrence, even repeated references. For example, `plan([list(x)])` models one file with all rows. `plan([[x[31]]])` models just one row. The [offline comparison](https://tryu-ai.github.io/robot-data-planner/ram/copy/#mine) takes only the JSON line. You can also open [index.html](index.html) locally and disconnect. “Save offline” exports a clean copy of the page. “Save result” exports your counts and file numbers separately.

| Plan | What counts |
| --- | --- |
| As planned | Each distinct Torch storage in each file, at full size |
| One file, views | Every original storage once across the entire plan |
| Copy each entry | One independent contiguous clone per occurrence in its original file |
| Smaller per storage | Within each file, use the smaller of a shared storage and the sum of dense copies from it |

The two clone estimates assume separate `x.clone(memory_format=torch.contiguous_format)` calls. For the selective case, review all positions in `review_indices` as a group. The viewer numbers files from 1. The JSON lists counts and byte sizes in input order. Raw sizes can still be sensitive. Keep your report local.

### Why a file can need two different decisions

```python
a, b = torch.arange(1024), torch.arange(2)
xs = [a[:2], b[:], b[:], b[:]]
r = plan([xs])
print(r.files[0])  # 8208 bytes as planned, 64 if copied, 32 if selective
```

Copying `a[:2]` can release 8,192 bytes in exchange for 16. The three views of `b` together already cost 16 bytes. Cloning them costs 48. The recorded positions are `(0,)`. In the browser’s mixed example the other two files are `[a[:1]]` and `[b]`.

**Check the consumer before changing a save.** A copy may change aliasing, layout and behavior after reload. A single file changes read granularity. Separate saves of slices can include bytes outside the selected slice. File overhead, compression, load time, temporary memory and filesystem blocks are separate concerns. This tool does not optimize packing, prove privacy or change your objects.

The supported case is a flat collection of ordinary strided CPU tensors in the default PyTorch zip format. No modules, tensor subclasses, custom attributes, sparse, quantized or distributed tensors, mixed dtypes at a shared address, or custom serialization. See the dtype list in [saveplan.py](saveplan.py). Maximum 10,000 files and 100,000 entries. Repeated wrappers around one NumPy buffer can become distinct Torch storages. Test your installed version with a small example.

## What changed in the experiments?

| Synthetic CPU workload | Original storage | Contiguous request | Independent copies |
| --- | ---: | ---: | ---: |
| One frame per batch, 12 batches | 162 MiB | 162 MiB | 864 KiB |
| Same, another list keeps the next frame | 162 MiB | 162 MiB | 162.84375 MiB |
| All overlapping windows of 8, stride 1 | 6.75 MiB | 6.75 MiB | 48.09375 MiB |

These are deduplicated retained storage sizes. Median end-minus-start RSS for the first case was 162.203125 MiB and 27.375 MiB for views and copies. Allocation behavior varies. [27 fresh processes](study/ram.csv) · [Method](study/design.md) · [NumPy on views](https://numpy.org/doc/stable/user/basics.copies.html).

| PyTorch 2.15.0, 128 rows | Tensor payload in bytes | Serialized bytes |
| --- | ---: | ---: |
| 128 saves of views | 67,108,864 | 67,310,720 |
| 128 saves of dense clones | 524,288 | 726,144 |
| One save of the original views | 524,288 | 533,673 |

Each row is already contiguous. The payload ratio is 128. Compare total bytes separately. With **57 overlapping eight-row windows in one file**, cloning instead takes 1,867,776 bytes of payload versus 262,144 for views. The effect depends on grouping and format. A single row as .npy took 4,224 bytes. See [PyTorch serialization semantics](https://docs.pytorch.org/docs/stable/notes/serialization.html) and [a user report](https://discuss.pytorch.org/t/195893).

## Reproduce

From `ram/copy` in the checkout. Build and verify the tables with Python's standard library. The queue replay also needs NumPy, psutil and a Unix-like system. The export experiment needs NumPy and PyTorch. Browser checks use Playwright, Chromium, Firefox and WebKit.

```sh
python build.py --check
python tests/records.py
node --test tests/core.cjs
python tests/test_saveplan.py
python tests/browser.py
python study/ram.py out-ram
python study/export.py out-files
```

Run the export separately for each installation. The [2.8.0](study/export-2.8.0.csv), [2.9.0](study/export-2.9.0.csv) and [2.15.0](study/export-2.15.0.csv) sets cover 81 conditions and 1,926 in-memory save and load pairs in total. Each call saves a tuple and the experiment reads back its own bytes only. It checks tensor order, shape, dtype, values bit by bit, and the storage payload estimate. The three installations are a compatibility check. Other libraries and Python versions also differ.

The design checksum is a local record, with no independent timestamp. Original software and examples are under [Apache 2.0](../../LICENSE). External measurements remain attributed to their reporter.
