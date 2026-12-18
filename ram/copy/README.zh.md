# 多复制一份，怎么还省了内存？

[试试这两个开关](https://tryu-ai.github.io/robot-data-planner/ram/copy/zh/) · [English](README.md) · [测自己的队列](../README.zh.md) · [检查保存计划](https://tryu-ai.github.io/robot-data-planner/ram/copy/zh/#mine) · [下载 saveplan.py](saveplan.py)

[![只取一帧，它却留住了整批 192 帧。试试再留一帧。](cover-zh.png)](https://tryu-ai.github.io/robot-data-planner/ram/copy/zh/)

一个小切片可以让整批数据一直留在内存里。只剩最后一帧时，把它单独复制出来，原批次就能释放。还有别的视图时，同样的操作反而增加开销。决定怎么存 PyTorch 张量时，也可以先查谁和谁共享存储。

[涂黑第 1 帧，保存的第 10 帧会变吗？](https://tryu-ai.github.io/robot-data-planner/ram/copy/frame10/?lang=zh) 如果手头有自己的文件，[直接选两份](https://tryu-ai.github.io/robot-data-planner/ram/copy/frame10/?lang=zh#check)。即使存储总量相同，60 + 132 B 和 64 + 128 B 也能当场看出差别。只在本机查 ZIP 目录。[复现实验](frame10/PORTABLE.md)

## 先看一次实际训练

在[排查讨论](https://github.com/NVIDIA/Isaac-GR00T/issues/847#issuecomment-7755654312)里，我们给出了一段回放、计数器和对照建议。[原提问者](https://github.com/NVIDIA/Isaac-GR00T/issues/847#issuecomment-7763080638)基于计数器做了扩展，在自己的分支各跑一次。保留原视图时，主机峰值 **61.5 GiB**，逐帧复制后 **36.8 GiB**。复制版开头占用更多，[四个时间点](https://tryu-ai.github.io/robot-data-planner/ram/copy/zh/#field)给出了完整的变化。

两轮训练各 400 步，每批 32 个样本，3 个工作进程，画面 848 × 480。主机峰值用 GiB，工作进程的范围沿用原帖的 GB。耗时 663 秒和 632 秒，各一次不足以判断速度变化。[整理的读数](study/field.json)来自提问者，下面另用合成输入说明原理。

## 写入之前，先查自己的计划

把 [saveplan.py](saveplan.py) 放在脚本旁边。需要 Python 3.10 以上和已经装好的 PyTorch。函数只查看手里的 CPU 张量元数据，不访问张量值，不打开模型文件，也不实际写盘。

```python
import torch
from saveplan import plan

x = torch.zeros(128, 1024, dtype=torch.float32)
files = [[row] for row in x]           # 每行一个文件
report = plan(files)
print(report)
print(report.files[0].review_indices)  # 第 1 份文件里待复查的位置，从 0 开始
print(report.to_json())               # 可选，按文件顺序列出数量和字节数
```

每个内层列表对应一次 `torch.save`。同一张量出现几次就列几次。若希望一次保存所有行，写作 `plan([list(x)])`。只存一行，写作 `plan([[x[31]]])`。把最后一行输出粘到[对照页](https://tryu-ai.github.io/robot-data-planner/ram/copy/zh/#mine)即可。也能直接打开[离线文件](zh/index.html)。“存离线版”只保存干净页面。“保存结果”另存带统计与文件序号的文本。

| 估算 | 怎么算 |
| --- | --- |
| 原计划 | 每个文件内，每块存储按完整大小算一次 |
| 合为一份 | 把输入原样放到同一文件，每块存储只算一次 |
| 逐个复制 | 保持原分组，每个条目各做一份连续副本 |
| 按存储择小 | 对每个文件里的每块存储，分别比较整块大小与所有相关条目的独立副本总量 |

复制按逐个调用 `x.clone(memory_format=torch.contiguous_format)` 估算。检查 `review_indices` 时要一起考虑共享同一块存储的条目。文件序号从 1 开始，Python 的位置下标从 0 开始。统计数字有时也敏感，适合留在本机。

### 同一份文件里，为什么要区别对待？

```python
a, b = torch.arange(1024), torch.arange(2)
xs = [a[:2], b[:], b[:], b[:]]
r = plan([xs])
print(r.files[0])  # 原来 8208 字节，全复制 64 字节，只复制第一项 32 字节
```

复制 `a[:2]` 可以用 16 字节替换原来 8,192 字节的存储。三个 `b` 的视图合计只占 16 字节，复制反而要 48。所以这里的待复查位置是 `(0,)`。页面的混合样例又加了 `[a[:1]]` 和 `[b]` 两个文件。

**修改前先看下游怎么读。** 独立副本可能改变共享、布局和载入后的联动修改。合并文件会改变读取粒度。保存切片时，文件里也可能含有切片范围外的内容。估算不包括文件头、对齐、压缩、载入时间、临时内存或文件系统实际占用，不自动改写任何对象。

支持 PyTorch 默认 zip 格式下的普通稠密 CPU 张量，具体类型见[脚本](saveplan.py)。每次最多 10,000 份文件、100,000 个张量条目。请勿传入模块、张量子类、有额外属性的张量、稀疏或量化张量、分布式对象、同一地址混合类型的对象或自定义序列化。对同一块 NumPy 缓冲区的多次包装可能被当作不同的 PyTorch 存储。请先用小样例核对自己的环境。

## 读数与复验

| NumPy 合成案例 | 保留视图 | 只要求连续 | 逐项复制 |
| --- | ---: | ---: | ---: |
| 12 批，每批一帧 | 162 MiB | 162 MiB | 864 KiB |
| 同样取帧，另一个列表还留着每批的下一帧 | 162 MiB | 162 MiB | 162.84375 MiB |
| 长度为 8 的全部重叠窗口，步长 1 | 6.75 MiB | 6.75 MiB | 48.09375 MiB |

这里合并去重后统计仍被引用的存储。第一组保留视图和复制时，常驻内存增量的中位数分别为 162.203125 与 27.375 MiB，受分配器等因素影响。[27 次独立进程的读数](study/ram.csv) · [实验设计](study/design.md) · [NumPy 文档](https://numpy.org/doc/stable/user/basics.copies.html)

| PyTorch 2.15.0，同一批 128 行 | 张量存储字节 | 序列化总字节 |
| --- | ---: | ---: |
| 逐行保存视图 | 67,108,864 | 67,310,720 |
| 逐行保存紧凑副本 | 524,288 | 726,144 |
| 原视图一起保存 | 524,288 | 533,673 |

逐行存时，张量存储相差 128 倍。每一行原本就是连续的。换成同一文件里的 57 个重叠窗口，逐个克隆要占 1,867,776 字节，保留视图只需 262,144 字节。换格式也会不同，单独保存一行 .npy 实测 4,224 字节。参见 [PyTorch 文档](https://docs.pytorch.org/docs/stable/notes/serialization.html)和[用户遇到的情况](https://discuss.pytorch.org/t/195893)。

在完整仓库的 `ram/copy` 文件夹中运行。构建和核对记录仅需 Python 标准库。队列回放需要 NumPy、psutil 和类 Unix 系统。导出实验需要 NumPy 和 PyTorch。浏览器测试需 Playwright、Chromium、Firefox 和 WebKit。

```sh
python build.py --check
python tests/records.py
node --test tests/core.cjs
python tests/test_saveplan.py
python tests/browser.py
python study/ram.py out-ram
python study/export.py out-files
```

分别在 [2.8.0](study/export-2.8.0.csv)、[2.9.0](study/export-2.9.0.csv)、[2.15.0](study/export-2.15.0.csv) 运行导出实验，81 组条件合计 1,926 次保存和读回。每次保存一个元组，只读回脚本自己刚生成的字节，核对顺序、形状、类型、逐字节内容及存储估算。三套环境中 Python 和其他依赖也有差异，只作兼容性验证。

设计文件的本地校验和没有独立时间戳。自编代码和例子按 [Apache 2.0](../../LICENSE) 发布。外部训练数字归原报告者。
