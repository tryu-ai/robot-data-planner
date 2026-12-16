# 95 帧，怎么占了 960 帧的内存？

[动手回放](https://tryu-ai.github.io/robot-data-planner/ram/zh/) · [测自己的队列](https://tryu-ai.github.io/robot-data-planner/ram/zh/#local) · [Python 源码](framehold.py) · [复验步骤](study/) · [English](README.md)

[**多复制一份，怎么还省了内存？**](https://tryu-ai.github.io/robot-data-planner/ram/copy/zh/) 在[提问者的一组训练对照](https://github.com/NVIDIA/Isaac-GR00T/issues/847#issuecomment-7763080638)里，主机内存峰值从 61.5 降到 36.8 GiB。换成重叠片段试试，结论会反过来。[保存前查一遍](https://tryu-ai.github.io/robot-data-planner/ram/copy/zh/#mine) · [单文件工具](copy/saveplan.py)

[![最早一批只剩一帧，整批 192 帧的存储仍被引用。](cover-zh.png)](https://tryu-ai.github.io/robot-data-planner/ram/zh/)

训练时，队列里的视频帧看上去很小，进程内存却很高。FrameHold 可以查两组数组或张量引用的 CPU 存储，看看谁还留着同一批数据，估计单独复制一组会发生什么。

## 一分钟试用

把 [framehold.py](framehold.py) 存在脚本旁，用现有 Python 3.10 以上环境里的 NumPy 或 PyTorch。装有 NumPy 时，直接运行 `python framehold.py` 就能看到下方的两组结果。

```python
import numpy as np
from framehold import measure

batch = np.zeros((192, 128, 192, 3), np.uint8)
print(measure([batch[7]]))
print(measure([batch[7]], [batch[8]]))
```

一帧像素只有 72 KiB，所在批次占 13.5 MiB。假定之后只有列出的 A 和 B 持有数据，给 A 每个条目单独做紧凑副本，释放原引用。

| A | B | A 引用 | 两组共用 | 预计合计占用变化 |
| --- | --- | ---: | ---: | ---: |
| 帧 7 | 空 | 13.5 MiB | 0 | 少 13,752 KiB |
| 帧 7 | 帧 8 | 13.5 MiB | 13.5 MiB | 多 72 KiB |

例子里的 `batch` 变量本身还留着整批。这里问的是只剩列出的引用时会怎样。连续切片也会保留父数组，`np.ascontiguousarray` 可能直接返回原数组。

## 在自己的流程采样

选同一工作进程内两个队列稳定的时刻。A 放要查的帧，B 放待处理的帧、仍被保留的已完成任务结果、缓存和刚取出的帧。把嵌套容器摊平成已有数组或张量的两个可迭代对象。采样期间避免触发新解码、等待任务或复制图像。每次调用会临时保留传入的引用，默认两组合计最多 100,000 项。

```python
with open("trace.csv", "w", newline="") as log:
    for step, (queue, rest) in enumerate(snapshots):
        if step % 100 == 0:
            measure(queue, rest).write(log, step=step)
```

每个进程写独立文件。[在浏览器打开日志](https://tryu-ai.github.io/robot-data-planner/ram/zh/#local)。可以先测试[切片版](study/views.csv)和[逐帧复制版](study/copied.csv)。文件使用原始表头，各列是十进制非负安全整数，步数严格递增，最多 25,000 条记录，最大 4 MiB。

- **逻辑量**逐条相加，重复项和广播都计入。
- **引用存储**按进程内可见的底层存储地址区间去重。两组共用的部分只算一次。即使切片看到的像素不同，底层也可能完全重叠。
- **只复制 A 后的变化量**等于 A 的逻辑量减去 A 独占的存储。正数表示增加。出现不支持的项时暂停估算。演示里的“逐帧复制”则在整批读入时一次拆开，可以在[复验记录](study/)中对比两种操作。
- 探针用地址判断是否重叠，调用结束仅保留数字。CSV 包含步数、条目数、跳过数和字节数。统计数本身也可能敏感。打开托管页面和外部链接会联网，文件计算在本页完成。点“保存离线版”能带走示例和脚本，不会嵌入读过的本地日志。

## 适用边界

探针可以沿普通 NumPy 数组找到连续的自有存储或受支持的 CPU 张量，也能读普通稠密 CPU 张量的存储区间。直接出现的内存映射、未知外部缓冲、对象数组、自定义子类、稀疏或量化张量和 GPU 数据会跳过。长度为零的视图也可能留住整个父数组。

`torch.from_numpy(big[1])` 可能只暴露一帧的区间，实际仍保留父数组。能在转换前测原数组时优先这样做。其他持有者、不同进程、对象开销、解码器内部状态、分配器缓存和临时副本都影响真实占用。不要把所有进程的读数直接当物理内存相加。改代码前实测像素、顺序、吞吐、常驻内存与峰值。共享可写数据的逻辑也可能随复制改变。

[运行检查](README.md#verify) · [Apache-2.0](../LICENSE) · [说明](NOTICE) · [返回工具箱](../README.zh.md)
