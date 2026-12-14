# 只查整条全零，会漏掉多少？

[看公开案例](https://tryu-ai.github.io/robot-data-planner/motion/zh/) · [查自己的数据](https://tryu-ai.github.io/robot-data-planner/motion/zh/#own) · [复算方法和完整数字](study/README.md) · [English](README.md)

一份公开的叠衣物数据中，左臂第 6 关节有 39 条轨迹连续至少 300 帧读数为零。只查整条全零能找到 **21 条**，其余 **18 条**中都有非零读数。以第 669 号轨迹为例，全长 1,960 帧，最长连续零值从第 281 帧到第 1,959 帧，共 1,679 帧，这段时间内同名动作的数值发生过变化。

[![1,200 条轨迹，每秒 30 帧。39 条轨迹达到连续 300 帧的门槛，其中 21 条整条为零，18 条部分为零。](cover-zh.png)](https://tryu-ai.github.io/robot-data-planner/motion/zh/)

轨迹范围来自 [r/ROS 社区原帖](https://www.reddit.com/r/ROS/comments/1yhnwlz/a_dropped_encoder_got_recorded_as_00_instead_of/)。我们在[固定版本](https://huggingface.co/datasets/lerobot/high_quality_folding/tree/c9eb858d4b84e520edecbda84a3534c3c1e78436)上逐帧复算。试着切换通道、门槛，点击「只看部分为零」，或打开[两条只有顺序不同的虚构记录](https://tryu-ai.github.io/robot-data-planner/motion/zh/#order)。

**只读最大值和最小值行不行？** 设一条初筛规则，某条轨迹上该通道的状态最小值或最大值恰好为零，同名动作则全为正或全为负。再核对是否有至少标称一秒的连续零值。最初的案例里有 51 组被选中，50 组符合，另漏 20 组。另一批 145 份小数据里选出 188 组，只有 5 组符合，漏掉 60 组。两批样本的选法、机器人、任务和数值分布不同。[看原始计数和分组结果](study/README.md#does-the-shortcut-travel)。

## 怎么用

1. 电脑上打开[网页](https://tryu-ai.github.io/robot-data-planner/motion/zh/#own)。也可以先点「离线版」，断网后打开保存的 HTML。请选择可信、读取期间不会变化的本机副本。
2. 选择同一份数据中的 `meta/info.json` 和完整的 `data` 目录。浏览器无法确认二者来自同一目录。无需视频、轨迹索引或模型。本机检查不上传数据。访问托管页、下载和打开外链会产生普通网络请求。
3. 选择通道和连续零值门槛。每组轨迹与通道计一次。秒数按表头帧率折算，例如 30 fps 时「1 秒起」指连续至少 30 帧，「10 秒起」指连续至少 300 帧。整条为零的短轨迹可能达不到这两个门槛。轨迹、通道和帧编号从 0 开始。橙色条只示意最长的连续区间，并列取最早的一段。以首尾帧号为准，含首尾。
4. 「汇总 JSON」列出所有通道的四档统计。「位置 CSV」包含当前筛选下所有页的数字编号、区间和标记。汇总数也可能透露规模。先预览，确认可以分享再转发。清空页面无法擦除保存的副本。

零指精确数值零，含正负零。静止、量化、补齐与记录异常都可能造成零值。动作可以是增量或目标，同名不保证同单位、同一时刻或一一对应。请先核对通道含义、采集过程和原件，勿直接删数据。没有零值无法排除非零卡顿、时间偏差或训练问题。核对索引与文件行数请用[交付检查](../receipt/README.zh.md)。

## 大文件与命令行

公开案例的四份帧表中有三份超过浏览器的单文件限制。可在完整仓库的 `motion` 目录运行本机命令行。默认只输出汇总，不生成报告。可选 `--report` 需要指向数据目录外的新文件。

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python check.py path/to/dataset
.venv/bin/python check.py path/to/dataset --zh --report result.html
```

退出码 0 表示完成，2 表示未完成。可选本地报告内嵌了数字编号和帧位置，不含动作、状态原值、任务名和原始路径。即使切到公开示例，报告文件仍保存这些编号和位置，务必妥善保管。程序不修改原件。

## 适用范围

- 支持部分 LeRobot v3.0，表头为不超过 256 KiB 的 UTF-8 JSON。整数帧率 1–1,000。`action` 和 `observation.state` 各有 1–64 个浮点数通道，名称必须唯一、相同且同序。不支持内嵌图像或其他存储后端。
- 帧表路径为 `data/chunk-NNN/file-NNN.parquet`。按分区号、文件号和实际存放顺序读。`index` 从 0 连续递增，`episode_index` 从 0 开始逐条加一，每条轨迹的 `frame_index` 从 0 重新计数。可以跨文件、跨行组延续，禁止跨轨迹拼接。只解码这五列。
- 浏览器每次读取一整份分片，最多 2,048 份、每份 32 MiB、合计 256 MiB，每份最多 30 万行，每个向量列每份最多 200 万个标量。至多 3 万条轨迹、500 万帧、6,000 万组帧与通道。两分钟超时，支持未压缩、Snappy 和部分 Zstandard。[其他限制](src/frame.js)。
- 命令行按批解码，至多 8,192 份、每份 256 MiB、合计 4 GiB。每份最多 500 万行，至多 10 万条轨迹、2,000 万帧、4 亿组帧与通道，每条轨迹最多 1,000 万组帧与通道。两种实现均至多保留 12 万组出现过零值的轨迹与通道。其他限制见[源码](check.py)。

[测试命令](README.md#development) · [来源和许可](NOTICE)
