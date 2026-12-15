# 多切几段？ Clip Yield

[挪一帧试试](https://tryu-ai.github.io/robot-data-planner/windows/zh/) · [计算自己的表](https://tryu-ai.github.io/robot-data-planner/windows/zh/#mine) · [English](README.md) · [计算方法与复算](study/README.md)

**每一帧都有有效标志，连续两秒能切出几段？已经审核过的旧片该保留多少？** 支持失效区间、逐帧 CSV 和部分 Parquet 帧表。可以下载离线网页，无需账号和上传。只生成候选清单，不剪视频、不改原文件。

[![第 0 帧缺手部三维标志，起点后移 1 帧可以取出完整两秒。](cover-zh.png)](https://tryu-ai.github.io/robot-data-planner/windows/zh/)

## 先看三个决定

- [第 26 步](https://tryu-ai.github.io/robot-data-planner/windows/zh/)只有第 0 帧不满足条件。从 1 开始，取到第 30 帧，正好连续 30 帧。这一步有 23 种合格起点，但任意两段都会重叠，最多只能取一段。
- [保留全部旧片](https://tryu-ai.github.io/robot-data-planner/windows/zh/#planner)，能从 265 段补到 269 段。[允许替换 5 段](https://tryu-ai.github.io/robot-data-planner/windows/zh/#five)，实际换 4 段，到 273 段。下一档至少要换 6 段。
- [第 72 步](https://tryu-ai.github.io/robot-data-planner/windows/zh/#step-72)要换 5 段才能多得 1 段。点“保护这步原片”，全批上限会从 279 降到 278，所需重审从 37 降到 31。

[不动旧片时的四个新增片段](examples/keep-all.csv) · [取到最多时的变更清单](examples/maximum.csv) · [所有重审档位](examples/review.csv)

## 一次换一个条件

样本取自 Arete Robotics 已公开的 6 段素材、106 个步骤，每秒 15 帧。按每帧至少一只手有三维标志，可左右交替，合格帧占 10,443 / 10,827。把完整的 30 帧窗口沿时间轴滑动，能用的起点是 6,655 / 7,753。若要同一只手贯穿一个窗口，[独立计算](study/counts.csv)得到 6,308 个合格起点。起点之间会重叠，不能直接结算成时长。

| 假设条件 | 固定切法合格 | 不放弃合格旧片时最多 | 放开替换后最多 |
| --- | ---: | ---: | ---: |
| 每帧任一只手，可换手 | 265 | 269 | 279 |
| 每帧有左手 | 155 | 173 | 187 |
| 每帧有右手 | 206 | 219 | 228 |
| 每帧双手都有 | 108 | 128 | 137 |
| [任一只手有效，且该手当帧 21 个关节均标为三角测量](https://tryu-ai.github.io/robot-data-planner/windows/zh/#direct) | 51 | 58 | 65 |

最后一条是刻意设严的对照条件。原始有效标志允许部分关节短暂补点，有些任务也允许手离开画面。这里没有检测视频、验证坐标准确性、动作完整性、使用授权或训练收益。六段录像不能代表整个行业。

## 准备自己的表

帧号从 0 开始，区间含起点、不含终点。每个步骤的固定切法从 0 开始，每次前进一个完整片长。末尾不够长就跳过。步骤之间不能拼接，同一帧不能重复使用。旧片指这种固定切法里连续满足条件的完整段。其他人工选片和不同长度的原片需要另外建模。

**方式一，给缺口。** [下例](examples/spans.csv)的 10 号共 53 帧，只有第 0 帧不合格。11 号排除第 10 至 24 帧。12 号缺中间两帧。13 号没有缺口。多个缺口可分行填写，重叠只算一次。未知区间应标为缺口或单独核实。

```csv
episode,frames,bad_from,bad_until
10,53,0,1
11,207,10,25
12,60,29,31
13,60,,
```

**方式二，给逐帧标志。** 使用 [CSV 样表](examples/flags.csv)，表头为 `episode_index,frame_index,usable`。逐步从 0 连续编号，合格填 1，其他填 0。CSV 采用 UTF-8，逗号或制表符分隔。填普通十进制整数，不加引号或多余的前导零。

**方式三，直接选一份可信的 Parquet 帧表。** 须有 `episode_index`、`frame_index`。手部模式需要 `observation.hands.valid`，每帧两位，先左后右。严格选项还需要 Arete 格式的 `observation.hands.kp3d_status`，每帧 42 个值，左手在前。1 表示当帧三角测量、2 表示补点、0 表示未知。自选标志列支持单个布尔或 0/1 值，包括长度为一的列表。要先确认 0 和 1 哪个代表合格。程序不能自己判断列的含义。

文件选择后立即在本机读取。缺口和逐帧模式没有默认帧率，自己输入目标帧长。单表最多 20 万行、1 万个步骤。严格关节模式最多 5 万帧。CSV 文件不超过 8 MiB。Parquet 只支持部分编码和布局，读取元数据及所选列。仅凭单文件无法发现末尾缺行或漏掉整步，建议先做[交接核对](../receipt/README.zh.md)。帧表编号不是源视频时间戳。[核对导出片段](../receipt/cut/README.zh.md)另有工具。

## 哪些输出可用于排片

| 输出 | 用法 |
| --- | --- |
| 新清单 `clips` | 按步骤和区间列最终结果。`keep` 保留，`add` 补进空余区间，`recut` 在重新安排的区间内切新片 |
| 变更表 `changes` | 还包括拟撤换的 `retire` 行，仅供复审，不能直接当成训练清单 |
| 对比重审量 `review` | 每一行是独立方案。`retired` 是拟撤换数，`review` 是需复审的全部新片数，`extra` 是净增数。首行为固定切法，随后从不动旧片开始按替换量增加 |
| 数字摘要 `report` | 浏览器导出的 JSON 省略编号、路径和自选字段名。命令行报告会列出保护的步骤编号 |
| 缺口表 `gaps` | 归并后的失效区间。含步骤编号，可在其他片长下重算 |

导出文件可能含敏感编号，数字也可能泄露产量。请只分享允许披露的内容。下载的离线页面始终保留公开示例。

## 命令行

在本目录使用 Node.js 22 及以上版本，无需安装其他包。输出到标准输出。完整的参数、测试和读取限制见 [English](README.md)。

```sh
node plan.cjs --sample --budget 5
node plan.cjs --sample --direct --budget max
node plan.cjs --sample --budget max --pin 72 --format clips
node plan.cjs examples/spans.csv --width 30 --format changes
node plan.cjs examples/flags.csv --width 2 --format review
node tests/core.cjs
python3 -I study/recount.py
```

算法按每个连续合格区间计算。相对固定切法，一个区间最多能多放一段。想多放这段，就必须移动区间内原有的全部合格段。因为只要有一段固定不动，左右两边各只剩一个不足片长的边角。按每多一段所需替换的旧片数从小到大安排，即可在上限内取到最多段。每次增加的价值相同、替换代价相同才适用。[独立动态规划与证明](study/README.md)可复查。

[代码许可 Apache 2.0](../LICENSE)。示例标志、分组及测算改编自 Arete Robotics 的 [Stereo Hands Sample](https://huggingface.co/datasets/arete-robotics/stereo-hands-sample/tree/33ab9703587b8575290472b21429f6e4f54284bf)，视频来源为 Humanola Inc. 的 [Humanola Egocentric Hand-Pose Dataset, Sample Delivery](https://huggingface.co/datasets/humanola-inc/egocentric-sample)，对应 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。[改动与署名](NOTICE)。不含影像、坐标和任务标签。
