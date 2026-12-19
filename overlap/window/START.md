# Which rows will this sampler ask for?

Copy `loaded_rows.py` and `window_check.py` together next to your training script. Run the check after opening a LeRobot v3 dataset and before wrapping it. Use a stable, read-only snapshot.

```python
from window_check import inspect_windows

audit = inspect_windows(dataset, width=93)
print(audit)
if audit.first:
    print("First row to verify", audit.first.requested_index)
```

Set `width` to the number of consecutive frames starting at the sampled frame. The calculation assumes offsets 0 through width − 1, no first-frame cut and `drop_n_last_frames=width`. For other samplers use `from loaded_rows import inspect_loaded` and call `inspect_loaded(dataset)` to check just the loaded table.

- `rows` compares the complete visible ID columns with episode metadata. Two operators can compare the digest even when the row counts agree. Different row order changes the digest.
- `review` counts requested windows that touch an unresolved, conflicting or duplicate key **before** clamping. `after_start_only` counts the subset whose first lookup appears correct. Frames start at 0. Steps start at 1. The final frame is deliberately left out by this sampler.
- `first` is the earliest case by episode number and start frame. Key totals include selected episodes too short for any starts and the unused last frame. Identical duplicate labels can hide different values. A flag asks you to check the payload. It cannot establish that values differ.
- `audit.ok` requires a consistent loaded table, at least one start and no flagged window. `rows.ok` may be false even with zero flagged windows. Extra rows can be loaded yet never queried for this selection. Compare with a fresh root containing the files listed by the episode index before changing the old cache.

Tested on Python 3.12, LeRobot 0.7.1, datasets 5.2.0, PyArrow 26.0.1 and NumPy 2.5.5. The check needs an already open standard map-style reader with complete v3 episode metadata in ascending order, contiguous spans and integer columns `index`, `episode_index` and `frame_index`. It uses the reader’s absolute-to-relative mapping for explicit selections. With no selection it checks direct positions. It does not call `dataset[i]` or read images or actions. Unsupported inputs can raise `Unsupported`. No support for sparse temporal offsets, missing metadata, streaming or wrappers.

The check makes two passes over the columns and allocates a byte per selected frame plus batch, episode and reader buffers. The default `max_frames=100_000_000` bounds the bitmap. Consider the machine's free memory before increasing it. No uploads or network connections. The printed summary includes numeric IDs and a digest, so review before sharing.

```sh
python -m unittest -q test_loaded_rows test_window_check
```

## 起点没问题，后面会不会取错？

把两个 .py 文件一起放到训练脚本旁边。在标准 LeRobot v3 数据集已经打开、还没套其他包装时，运行上面的三行。用只读快照，检查时别同时写数据。

- `width=93` 表示从起点连续读 93 帧，开头不裁，每段末尾去掉 93 个起点。若配置不同，只有连续偏移和去尾数相等时才可直接换宽度。其他情况可先用 `loaded_rows.inspect_loaded(dataset)` 检查底表。
- `rows` 对照整份可见底表的轨迹号、帧号和全局行号。两台机器即使行数相同，也能对比摘要。顺序变化会改变摘要。
- `review` 统计请求行号中命中缺项、冲突或重复的窗口，尚未把越界位置改到边界。`after_start_only` 只数起点没问题、后面才出问题的窗口。`first` 按轨迹号和起点帧排序。帧从 0 起，步从 1 起。键总数包含太短的轨迹和最后一帧。
- `audit.ok` 要求底表通过、至少有一个起点、没有待查窗口。底表多行时，当前窗口仍可能一个都没碰上。重复行里的动作可能一样。程序不读内容，不能断言数值变了。先换一个干净目录，只放索引指向的表，对比实际动作，保留旧缓存。

依赖版本见上文。要求完整的 v3 轨迹元数据，连续的全局跨度，整数列和标准的行号读取器。流式、非连续时间偏移、多库混合或包装后的采样器不适用。程序只检查本地表，读两遍数字列。除每帧一个字节外，另需分批、轨迹和读取器缓冲空间。默认限制一亿帧。输出含编号和摘要，分享前请自查。

[Experiment / 实验](https://github.com/tryu-ai/robot-data-planner/tree/main/overlap/window) · Apache 2.0
