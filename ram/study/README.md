# When the last view leaves

A small controlled example about reachable CPU storage. [Watch it](https://tryu-ai.github.io/robot-data-planner/ram/) · [中文](https://tryu-ai.github.io/robot-data-planner/ram/zh/) · [Two-group probe](../README.md)

## One step can change the answer

One camera, RGB uint8, 192 × 128 pixels, 72 KiB per frame. A batch contains 192 frames. Each view into a batch holds the parent storage. Every row below starts with 95 entries in the queue after one output.

| Output step | A queued by batch, oldest first | A storage | B storage | Shared | Union | Change if only A gets copies now |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 674 | 1, 2, 14, 77, 1 | 67.5 | 27 | 27 | 67.5 | −33.82 |
| 679 | 1, 2, 14, 73, 5 | 67.5 | 13.5 | 13.5 | 67.5 | −47.32 |
| 693 | 0, 2, 14, 62, 17 | 54 | 27 | 13.5 | 67.5 | −33.82 |
| 694 | 0, 2, 14, 61, 18 | 54 | 27 | 27 | 54 | −33.82 |

MiB, rounded. Queue A keeps one frame of batch 01 through step 692. The last one moves into the output at 693. Clearing A's link to that batch does nothing to combined storage until B lets go of the output at 694.

- **A** is the shuffle queue immediately after removing a frame.
- **B** lists all entries in the latest batch plus the current output. A future retaining the decoded result can keep a full batch around even if only a few slots are pending. B includes the output even if it duplicates a frame of the newest batch. The probe unions backing ranges.
- **Copy A now** is an arithmetic counterfactual. The final union would be `a_logical + b_held`. At step 679 that is 20.18 MiB. Of 1,152 steps, the final union under this operation would be lower in 975 and higher in 177.
- **Copy on load** is a separate measured run. Make a fresh array for every frame when its entire batch is decoded. At step 679 A holds 6.68 MiB, B holds 13.5 MiB and they share five frames. The union is 19.83 MiB. Copying A again would add 360 KiB.

These columns describe the listed references. They omit all other references, in-flight work, worker replication, decoders, object overhead and temporary copies. There is no training, GPU or RSS measurement. A large gap can justify a small controlled test. It cannot establish why a specific training process ran out of memory.

## Reproduce on CPU

Use ordinary Python with assertions enabled, from the parent `ram` directory. With NumPy alone, the replay allocates empty arrays and never reads their contents. Each step checks backing bytes against counts derived independently from frame IDs.

```sh
python study/replay.py --full --output study/rerun
cmp study/rerun/views.csv study/views.csv
cmp study/rerun/copied.csv study/copied.csv
cmp study/rerun/moves.json study/moves.json
cmp study/rerun/synthetic.json study/synthetic.json
```

To exercise actual video decoding, use a local FFmpeg with libx264 and a compatible CPU PyTorch / TorchCodec setup. Generate your own clip.

```sh
ffmpeg -y -v error -f lavfi -i "testsrc2=size=192x128:rate=30" \
  -frames:v 192 -vcodec libx264 -g 12 -preset fast -pix_fmt yuv420p \
  -map_metadata -1 study/rerun/input.mp4
python study/replay.py --full --video study/rerun/input.mp4 --output study/rerun/video
cmp study/rerun/video/views.csv study/views.csv
cmp study/rerun/video/copied.csv study/copied.csv
```

The generator used FFmpeg 8.1. Input SHA-256 was `50ddffaea193a6da406796af3b68b11aa9bb0c688de6e03a2b9cf277f590fba5`. Encoder builds can produce different bytes and pixel hashes. Compare the paired runs on the same file first. The script checks that the two runs serve identical pixel bytes in order for each configuration. Each new batch decodes the first N frames of the same clip into a fresh allocation. Different batches therefore reuse pixel content. Integer IDs check the schedule independently of the pixel digest.

| Python | NumPy | PyTorch | TorchCodec | Observations |
| --- | --- | --- | --- | ---: |
| 3.12 | 1.26.4 | 2.9.0 | 0.8.0 | 27,648 |
| 3.13 | 2.2.6 | 2.10.0 | 0.10.0 | 27,648 |

Each environment ran 12 configurations × 2 modes × 1,152 steps. The two environments produced identical [decoded summaries](decoded.json), [move sequence](moves.json), [view readings](views.csv) and [copied readings](copied.csv). [Synthetic summaries](synthetic.json) omit pixel hashes. Each CSV covers the main configuration. These are paired repetitions of fixed schedules.

The queue fills to a quarter of its capacity before the first output. At step `s` its target before removal is `min(cap, cap // 4 + s − 1)`. Choose a uniform slot with NumPy's default generator, swap in the last slot and remove the last entry. The default is group 192, capacity 96, seed 7. The full grid uses group/capacity pairs 192/96, 192/24, 48/96, 12/96 and seeds 7, 71, 2026. The browser reads only admission counts and removal positions from `moves.json`. It reconstructs every batch, frame and storage interval count. [Tests](../tests/account.cjs) compare all CSV fields against the Python results at every step.

## Background

The [NumPy indexing guide](https://numpy.org/doc/stable/user/basics.indexing.html) describes how basic slices can keep the source array alive. [PyTorch storage](https://docs.pytorch.org/docs/stable/storage.html) explains how several tensors can refer to a common byte range. See the [probe limitations](../README.md#where-to-be-careful) for external parents and partial overlaps.

The example was motivated by a [video loader discussion](https://github.com/NVIDIA/Isaac-GR00T/issues/847). At [83485ee](https://github.com/NVIDIA/Isaac-GR00T/tree/83485ee431d67abd90f3d7032e917df368bef05f), follow the [batch decode](https://github.com/NVIDIA/Isaac-GR00T/blob/83485ee431d67abd90f3d7032e917df368bef05f/gr00t/utils/video_utils.py#L70-L76), [frame assignment](https://github.com/NVIDIA/Isaac-GR00T/blob/83485ee431d67abd90f3d7032e917df368bef05f/gr00t/data/dataset/lerobot_episode_loader.py#L628-L639) and [queue schedule](https://github.com/NVIDIA/Isaac-GR00T/blob/83485ee431d67abd90f3d7032e917df368bef05f/gr00t/data/dataset/fast_sharded_dataset.py#L163-L194). This independent fixture models one storage relationship and a single camera. It does not reproduce the reporter’s workload.
