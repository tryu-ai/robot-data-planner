# 第 74 步，帧号回到了 0

[逐步看这 93 步](https://tryu-ai.github.io/robot-data-planner/overlap/zh/) · [检查手头的数据](START.md) · [English](README.md)

选 **53067**，从第 0 帧出发。两次读到的轨迹号、起点帧号、任务号全一样，93 个位置都没有填充标记。前 73 步的动作也对得上。再往前走一步，一边取到第 73 帧，另一边回到了第 0 帧。连这一步算上，后 20 步动作全变了。

两次只换了目录。按轨迹索引，53067 要读 047 号表。我在另一个目录多放了 086。两张表都写着 53067，第一行的全局行号分别是 15,282,513 和 15,282,586。相差正好 73。[读取器用全局行号查位置](https://github.com/huggingface/lerobot/blob/v0.7.1/src/lerobot/datasets/dataset_reader.py#L197-L202)，遇到同号就用后读到的那行。[取完起点还要再查一整段](https://github.com/huggingface/lerobot/blob/v0.7.1/src/lerobot/datasets/dataset_reader.py#L501-L515)，所以只看起点发现不了这次变化。

## 送到取批这一步，动作真会变吗？

比较了 `action.cartesian` 和 `observation.state.cartesian` 两列，每列每步七个 float32 数。086 里标着 53067 的这两列，整段逐行都能在 047 的 **53108** 号里找到完全相同的值。视频和任务文字没拿来比。

| 指定轨迹 | 起点数 | 起点标签变了¹ | 有填充 | 动作有差异的窗口 | 第一次出现动作差异 |
|---|---:|---:|---:|---:|---|
| 53067 | 33 | 0 | 0 | 33 | 起点帧 0，第 74 步 |
| 53069 | 28 | 0 | 0 | 17 | 起点帧 11，第 93 步 |
| 52984 | 55 | 0 | 0 | 0 | 无 |
| 52978 和 52984 | 174 | 55 | 55 | 55 | 52984 起点帧 0，第 1 步 |

¹ 轨迹号、帧号、任务号至少一项变了。帧从 0 起，步从 1 起。这四组里，状态窗口有差异的个数和动作相同。

最后两行值得连着试。单选 52984，索引写着 148 帧，底表读进了 508 行，但 55 个窗口全都一样。再选上 52978，原来那 55 个窗口就全部填充了。[如果策略检查传入的填充标记](https://github.com/huggingface/lerobot/blob/v0.7.1/src/lerobot/policies/praxis/modeling_praxis.py#L1026-L1046)，能挡住后面这 55 个。前两组的标记依然全是零。

实测用了 LeRobot 0.7.1、[EpisodeAwareSampler](https://github.com/huggingface/lerobot/blob/v0.7.1/src/lerobot/datasets/sampler.py) 和 PyTorch DataLoader。每批 8 个，打乱种子 1000，15 Hz，从起点连取偏移 0 到 92。每段末尾去掉 93 个起点，最后一帧有意空着。四组选法共验了 290 个起点，重复选到的分开算。两个目录里，取批结果都和直接按表查到的相同。另把两张表一起放着，改用本地流式顺序读，保留 `frame_index < length - 93` 的起点，四组结果都回到只用 047 的参照。这里用精简数表和占位的任务名，实验到取批为止。

## 自己的数据怎么查

[下载两份 Python 脚本、测试和说明](https://tryu-ai.github.io/robot-data-planner/overlap/window/window-check.zip)。网页上点“存到本机”，这份压缩包也会随网页一起保存。在离线机器打开网页就能直接取出。把两个脚本放在训练程序旁边。标准 LeRobot v3 数据集打开后，还没套其他包装前，运行下面两行。

```python
from window_check import inspect_windows
print(inspect_windows(dataset, width=93))
```

这个宽度只适用于上面那组偏移和去尾设置。别的采样方式可以先用 `from loaded_rows import inspect_loaded`，再 `print(inspect_loaded(dataset))` 检查底表。两台机器选了同一份清单时，可以比 `identity_sha256`。摘要只含编号和行序，即使相同，动作值也可能不同。

有提示就保留旧缓存，另开一个目录，只放索引列出来的文件，选相同的编号，去比报告指向的具体一步。[本地检查](START.md)只看整数列。重复的行即使动作完全相同也可能触发提示。

## 复跑四组例子

从仓库根目录开始，给 `scratch` 用一个尚不存在的路径。第一轮只需 Python 3.12、NumPy、PyArrow 和 HTTPX。读取 [37,518,696 字节的分段数据](ranges.json)和 `meta/info.json`。留下的数表没有视频列或指令文本。

```sh
cd overlap/window
python fetch_example.py scratch
cmp scratch/ranges.json ranges.json
python replay.py scratch
```

要把官方读取器也跑一遍，先准备能正常使用的 LeRobot 0.7.1 环境，依赖版本在[实测结果](reader.json)末尾。仍在同一个目录运行，保留 Python 断言。

```sh
python replay.py scratch --reader > mine.json
cmp mine.json reader.json
python -m unittest -q test_loaded_rows test_window_check
```

结果里带版本号。环境不同可以单独比较 `cases`。这里也列出了每个有差异的窗口里变了几步，以及第一处出现差异的窗口摘要。

### 换三份数据，会不会误报？

另用 [PushT](https://huggingface.co/datasets/lerobot/pusht)、[双臂搬方块](https://huggingface.co/datasets/lerobot/aloha_sim_transfer_cube_human)和[双臂插接](https://huggingface.co/datasets/lerobot/aloha_sim_insertion_human)对照。完整读取时，实际采样器分别给出 7,147、15,350、20,350 个起点。检查器跟它一致，三个例子都没标出待查窗口。又分别试了显式指定全部编号、打乱选三段。[九组记录](controls.json) · [固定版本和文件摘要](control-files.json)。

可选的下载步骤会保存约 6.1 MB 的元数据和数表。第二步在离线环境用本地目录，可能会看到相应的回退提醒。全程不需要视频。

```sh
python controls.py small --fetch > files.json
cmp files.json control-files.json
python controls.py small > local.json
cmp local.json controls.json
```

## 网页上的大数从哪来？

此前的[讨论 9](https://huggingface.co/datasets/lerobot/droid_1.0.1/discussions/9)和[讨论 11](https://huggingface.co/datasets/lerobot/droid_1.0.1/discussions/11)已提到多出的文件。我想知道，手里的清单实际会查到哪些行。网页把索引指向的 86 张表当参照。另一边可以额外有 086 到 155 的任意组合。按文件号顺序读，显式给清单时同号取最后一行。`episodes=None` 走直接按位置取的路径。只下载索引涉及的文件也碰不到这里的重叠。

[预设的选法](https://github.com/huggingface/lerobot/blob/v0.7.1/examples/praxis/select_droid_episodes.py)保留有非空任务文字、长度至少 102 的 71,506 条轨迹。按[连续 93 步的设置](https://github.com/huggingface/lerobot/blob/v0.7.1/src/lerobot/policies/praxis/configuration_praxis.py#L395-L423)，假如目录里额外的表全在，按**原请求范围，还没把越界行改到边界前**分类，[逐行计算](counts.json)得到下面几个数。

| 情形 | 可选起点数 |
|---|---:|
| 请求范围没碰到额外行 | 8,158,508 |
| 起点换了行，有填充 | 3,941,381 |
| 起点换了行，无填充 | 473,738 |
| 只有后面换了行 | **321,486** |
| 合计 | 12,895,113 |

这些数只算行号。真正比过动作的是开头四组。网页假设读取器已经拿到清单。若把完整清单塞进一个命令行参数，还可能超过 [Linux 单个参数 32 页的限制](https://man7.org/linux/man-pages/man2/execve.2.html)。只取前 256 个编号，这次重叠为零。

实测动作来自[这个固定版本](https://huggingface.co/datasets/lerobot/droid_1.0.1/tree/71da9dcba338f53889907ac5762a2ebc6c2e55ff)。[四个快照](versions.json)的相关行序、编号、轨迹跨度和筛选标记相同。具体列、动作值可能不同。换了转换版本或读入顺序，直接查自己的底表更可靠。

### 可选的全表复算

第一行分段读入约 2.88 GB，另需本地存储空间。第二行读取任务列，仅保留是否非空。跨版本比较另需约 230 MB。输出路径请用新的。

```sh
python ../study/project.py numeric
python pack_rows.py numeric verify.json --fetch-presence
cmp verify.json packed.json
python count_rows.py numeric > sweep.json
cmp sweep.json counts.json
python versions.py numeric > snapshots.json
cmp snapshots.json versions.json
```

`count_rows.py` 按全局号逐行填表，再移动窗口。网页直接合并区间。下面用 Node 20 或更新版本对比两种算法，检查离线包和网页。最后一行需要 Playwright、Chrome、Firefox 与 WebKit。去掉 `--chrome` 可换成 Playwright 的 Chromium。

```sh
node --test test_lookup.cjs
python bundle.py --check
python build.py --check
python browser.py --chrome
```

[DROID](https://droid-dataset.github.io/) · [数据和代码来源](NOTICE) · [训练与验证集有没有重复动作](../README.zh.md)
