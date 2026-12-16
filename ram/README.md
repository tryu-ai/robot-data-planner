# FrameHold

**[How can 95 frames hold 960?](https://tryu-ai.github.io/robot-data-planner/ram/)** A CPU storage probe for NumPy and PyTorch queues. Run it beside a live buffer and a second set of references. Check how much storage they share before making copies.

[中文](README.zh.md) · [Open the trace viewer](https://tryu-ai.github.io/robot-data-planner/ram/#local) · [Single Python file](framehold.py) · [Reproduce the example](study/)

**[How can an extra copy save memory?](https://tryu-ai.github.io/robot-data-planner/ram/copy/)** Peak host memory fell from 61.5 to 36.8 GiB in [one user’s training comparison](https://github.com/NVIDIA/Isaac-GR00T/issues/847#issuecomment-7763080638). Try overlapping windows to see when copying costs more. [Check a PyTorch save plan](https://tryu-ai.github.io/robot-data-planner/ram/copy/#mine) · [One Python file](copy/saveplan.py)

[![One of the 95 queued frames keeps all 192 frames of the oldest batch within reach](cover.png)](https://tryu-ai.github.io/robot-data-planner/ram/)

## Try it in a minute

Save [framehold.py](framehold.py) beside your script. Python 3.10+ with your existing NumPy or PyTorch is enough. `python framehold.py` runs a small NumPy example.

```python
import numpy as np
from framehold import measure

batch = np.zeros((192, 128, 192, 3), np.uint8)
print(measure([batch[7]]))
print(measure([batch[7]], [batch[8]]))
```

One 72 KiB view can hold a 13.5 MiB batch. Suppose the only references left will be those explicitly listed in A and B. If A gets one fresh dense copy of each entry, what changes after the old A references have been dropped?

| A | B | Currently held by A | Shared with B | Projected change to union |
| --- | --- | ---: | ---: | ---: |
| Frame 7 | Empty | 13.5 MiB | 0 | −13,752 KiB |
| Frame 7 | Frame 8 | 13.5 MiB | 13.5 MiB | +72 KiB |

The example keeps `batch` in a variable so you can repeat the comparison. That variable is an **unlisted owner**. Treat the estimates as counterfactuals over the listed sets. A contiguous view can still retain a parent. `np.ascontiguousarray` may return the exact same array.

## Record a trace

In one worker, choose a stable point between changes to its queues. Supply iterables of already live frames. A can be the shuffle queue. B can include pending frames, retained results of completed futures, cached frames and the last output. Pass the frames themselves, flattening nested containers. Avoid triggering new work for the probe. A call temporarily keeps up to 100,000 supplied entries alive by default.

```python
with open("trace.csv", "w", newline="") as log:
    for step, (queue, rest) in enumerate(snapshots):
        if step % 100 == 0:
            measure(queue, rest).write(log, step=step)
```

Use a separate file per worker. [Open the viewer](https://tryu-ai.github.io/robot-data-planner/ram/#local) and choose a CSV. Try [views.csv](study/views.csv) and [copied.csv](study/copied.csv) first. The viewer accepts the probe's exact header, unsigned safe decimal integers, increasing steps, up to 25,000 rows and 4 MiB. Use **Save offline** to keep a clean, self-contained HTML file. It contains the demo and the probe even after opening your own trace. The saved page does not embed the trace.

### What gets counted

- `a_logical` sums visible bytes per occurrence. Repeats and broadcasts can make this larger than storage.
- `a_held` and `b_held` are unions of known backing byte ranges in one CPU address space. The probe merges partial overlaps between tensor and array storage. `shared` includes all bytes visible to both groups via their backing ranges, even if their logical pixels differ.
- `combined = a_held + b_held − shared`. `a_only = a_held − shared`. `copy_delta = a_logical − a_only`. A positive sign means that copying A would add bytes under the listed assumptions. An incomplete reading returns `None` for that estimate. The [study](study/) also measures a distinct intervention, separating frames on load.
- The probe reads metadata. It uses addresses during the call, returns numbers only and leaves frame contents unchanged. The CSV contains steps, item counts, skip counts and byte totals. These totals may still be sensitive. External links and loading the hosted page use the network. Opening traces, comparisons and exports work locally.

### Where to be careful

The probe follows plain NumPy arrays back to a contiguous owning array or a supported CPU tensor. It uses the storage range for plain strided CPU PyTorch tensors. It skips unknown owners, memory maps seen directly, object arrays, custom subclasses, quantized or sparse tensors and GPU data. An empty view may retain its owner.

An external allocation can extend beyond a reported storage. For example, `torch.from_numpy(big[1])` can retain the entire parent while exposing only one frame's range. Measure before converting when possible. Other owners, non-frame data, separate worker processes, decoder state, allocator caches and temporary copies may dominate process memory. **Do not sum readings across workers to infer physical memory.** Check output hashes and ordering, throughput, peak and resident memory before changing a pipeline. Copies also change aliasing behavior.

## Verify

From this directory, run the following checks. Torch cases are optional. The browser tests require Playwright and its Chromium, Firefox and WebKit binaries. Use `--channel chrome` to use installed Chrome for the Chromium checks.

```sh
python -m unittest discover -v
python study/replay.py --full
node --test tests/account.cjs
python build.py --check
python tests/browser.py
```

[Apache-2.0](../LICENSE) · [Notice](NOTICE) · [Robot Data Planner](../README.md)
