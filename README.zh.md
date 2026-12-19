# Robot Data Planner 机器人数据检查与配单

**下载视频前比对表头，交接时核对帧数，训练前查找连续零值。** 支持部分 LeRobot v3.0 数据。本机检查不用登录，不上传文件。

[直接使用](https://tryu-ai.github.io/robot-data-planner/#tools-zh) · [English](README.md) · [配单与补采](#配单与补采)

**[第 74 步，帧号怎么回到了 0？](https://tryu-ai.github.io/robot-data-planner/overlap/zh/)** 选 53067，起点没换，填充标记全是零。两个目录取出的 33 个动作窗口却没有一个相同。换成 52984 再试。[拿自己的数据查](overlap/window/START.md)

**[三段训练数据，怎么从 10 批变成了 35 批？](overlap/README.zh.md)** 一版 DROID 数据里，训练编号 52973 把验证编号 53014 的关节和动作序列从头到尾读了一遍，共 632 帧。[离线查编号](https://tryu-ai.github.io/robot-data-planner/overlap/droid-split.zip) · [扫描其他数据集](overlap/episode_overlap.py)

[**多复制一份，怎么还省了内存？**](https://tryu-ai.github.io/robot-data-planner/ram/copy/zh/) 在[提问者的一组训练对照](https://github.com/NVIDIA/Isaac-GR00T/issues/847#issuecomment-7763080638)里，主机内存峰值从 61.5 降到 36.8 GiB。换成重叠片段试试，结论会反过来。[保存前查一遍](https://tryu-ai.github.io/robot-data-planner/ram/copy/zh/#mine) · [已有 .pt，选两份看差别](https://tryu-ai.github.io/robot-data-planner/ram/copy/frame10/?lang=zh#check)

[**95 帧，怎么占了 960 帧的内存？**](https://tryu-ai.github.io/robot-data-planner/ram/zh/) 用[一个 Python 文件](ram/framehold.py)对照两个 NumPy 或 PyTorch 队列，检查哪一批数据还被引用，估算复制的代价。[本机试用](https://tryu-ai.github.io/robot-data-planner/ram/zh/#local) · [方法和数据](ram/README.zh.md)

[**只挪一帧，多出两秒。**](https://tryu-ai.github.io/robot-data-planner/windows/zh/) 106 步公开数据，按固定网格切出 265 段。原片全保留能取到 269 段，[替换 23 段可以取到 279 段](https://tryu-ai.github.io/robot-data-planner/windows/zh/#step-72)。[重审量对照](windows/examples/review.csv) · [条件与证据](windows/README.zh.md)。

[**切出来的视频从哪帧开始？**](https://tryu-ai.github.io/robot-data-planner/receipt/cut/zh/) · 同样多了两帧，一段多在开头，一段多在末尾。[查我的 MP4](https://tryu-ai.github.io/robot-data-planner/receipt/cut/zh/#check) · [批量复核](receipt/cut/README.zh.md)

[**三分钟练习**](https://tryu-ai.github.io/robot-data-planner/receipt/locate/lab/zh/) · 两份文件各八行，为什么还能取错轨迹？附可打印的练习、答案和两组小样本。[复验公开报告中的 807 号](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#id-807)。

**[轨迹编号 3 在哪个文件？](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#before-3)** 377 份帧表没变。[上游更正一份索引](https://huggingface.co/datasets/lerobot/libero/commit/a1aaacb7f6cd6ee5fb43120f673cebb0cfea7dd4)后，按指定路径逐条能查到的轨迹从 3 条变成 1,693 条。[切换版本](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#after-3) · [复算过程](receipt/locate/study/README.md)

[![同一批帧表，两种索引。按编号查文件和行号。](receipt/locate/cover-zh.png)](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#before-3)

| 手里有什么 | 可以回答的问题 | 打开工具 |
| --- | --- | --- |
| 逐帧标志、缺口表或兼容的 Parquet | 保留原有合格片段，最多还能多切几段？ | [换个起点](https://tryu-ai.github.io/robot-data-planner/windows/zh/) · [用自己的表](https://tryu-ai.github.io/robot-data-planner/windows/zh/#mine) · [命令行](windows/README.zh.md) |
| 导出脚本或剪辑软件 | 帧数和首尾都对，中间有没有掉帧？ | [测两条 30 帧/秒路线](https://tryu-ai.github.io/robot-data-planner/receipt/cut/zh/#test) · [命令行](receipt/cut/README.zh.md#测一次自己的导出流程) |
| 一份原片和一份 MP4 切片 | 从哪一帧开始，长度和显示时间对得上吗？ | [网页对照](https://tryu-ai.github.io/robot-data-planner/receipt/cut/zh/#check) · [逐帧解码](receipt/cut/README.zh.md) |
| 轨迹编号、一个或多个帧表 | 在哪个文件，哪几行？索引指向能否对上？ | [查 LIBERO](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/) · [查本地文件](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#own) · [命令行](receipt/locate/README.zh.md) |
| 一份 `meta/info.json` | 128 份公开参考里，哪些表头的指定字段一致？其他的差在哪里？ | [找候选](https://tryu-ai.github.io/robot-data-planner/merge/zh/#find) · [对比最多 24 份](merge/README.zh.md) |
| `meta/` 目录，可再选 `data/` | 编号、长度和位置能否对上？每份文件的行数与索引是否相符？ | [查自己的数据](https://tryu-ai.github.io/robot-data-planner/receipt/zh/#own) · [命令行](receipt/README.zh.md) |
| 表头和帧文件 | 哪个通道连续读数为零？最长区间内同名动作的值变过吗？ | [公开复算](https://tryu-ai.github.io/robot-data-planner/motion/zh/) · [较大的文件](motion/README.zh.md) |

## 三种容易漏过的问题

**两路的时间看起来都对。** 在[自行导出的 51 条公开仿真轨迹](https://tryu-ai.github.io/robot-data-planner/receipt/cut/zh/#study)中，102 段切片全部从零开始，时间步长相同。其中 23 条轨迹的两路画面都提前了一帧。结果只描述这次导出。

**总数都对，文件却对不上。** [虚构练习](https://tryu-ai.github.io/robot-data-planner/receipt/zh/#files)里，表头、索引、文件行数之和都是 400。一份文件少了 40 行，另一份多了 40 行。逐份核对能定位到文件，还能保存不含原始记录的说明。[公开快照中的实际情况](receipt/study/README.md)

**整条轨迹中有过非零读数。** 在一份公开叠衣物数据中，左臂第 6 关节有 39 条轨迹连续至少 300 帧读数为零。只查整条全零能找到 21 条。[看另外 18 条](https://tryu-ai.github.io/robot-data-planner/motion/zh/)和[一条看似很准的筛选规则如何在另一批数据中失效](motion/study/README.md)。轨迹范围由 [r/ROS 原帖](https://www.reddit.com/r/ROS/comments/1yhnwlz/a_dropped_encoder_got_recorded_as_00_instead_of/)指出。计数无法判断设备出了什么问题。

## 怎么用

点击上面的任一例子，或下载整个仓库、解压后打开 `index.html`。也可以从各工具页面单独保存自包含的离线网页。访问托管页、打开外链或主动查公开仓库会产生网络请求。本机检查不会上传、修改文件或跟踪使用行为。请选择可信且读取期间不变的副本。浏览器的文件夹授权提示可能使用“上传”一词。

有 Node.js 20+ 时可在仓库根目录执行。

```sh
node receipt/check.cjs path/to/dataset/meta
node receipt/check.cjs path/to/dataset/meta path/to/dataset/data
```

第二条命令额外读取帧文件的标记和末尾元数据。退出码 0 表示所查计数相符，1 需要复核，2 未完成。总数相同无法证明帧顺序或内容唯一。[范围与测试](receipt/README.zh.md)

如果遇到计数不符，欢迎在 [Issues](https://github.com/tryu-ai/robot-data-planner/issues) 提供能复现的**微型虚构例子**、期望数字和实测数字。请勿贴原件、原始日志或敏感资料。

## 配单与补采

[15 秒练习](https://tryu-ai.github.io/robot-data-planner/#zh) · [直接配单](https://tryu-ai.github.io/robot-data-planner/#plan-zh) · [看 71,907 条公开轨迹](https://tryu-ai.github.io/robot-data-planner/#study-zh) · [试采账本](https://tryu-ai.github.io/robot-data-planner/terms/index.html#zh)

假设有 80 条分别过检的轨迹，每个场地、每个采集员都不能超过交付量的 40%。两条限制分开算都能交 66 条。[这张库存表](tiny.csv)同时满足两条限制时，**一条都交不了**。因为所有记录都来自场地 S3 或采集员 C1，两者的总额度最多只有 80%。挑对组合补采 10 条，就能交满 50 条。

在发报价前，可以分三步算。

1. **最多能承诺多少。** 交付总量变化，两种上限同步变化。导出现货最大交付量和一份取货清单。
2. **给定数量能不能交。** 按订单总量重算上限，尽量多用库存。假设可以自由安排补采，算至少要新增多少条。
3. **给定报价怎么买。** 输入每个组合独立可供的数量和单价，重新分配库存并求最低总价。可能多买几条反而便宜。配不齐会显示差额，不导出未完成的采购清单。

**按通过的小时数结算？** [试采账本](terms/README.zh.md)能在同一批录制上对比新旧验收规则，算直接收支与首次回款前的资金缺口。另用 [50,592 条公开判断](terms/STUDY.md)看换规则的影响。

## 65,000 条的假设订单

[NVIDIA 对 DROID 的公开转换版](https://huggingface.co/datasets/nvidia/Cosmos3-DROID/tree/5c11a20accb11497270a5247a7f1e66ad04c956c)包含 71,907 条轨迹。假设全部都能用，每个来源文件夹最多占最终交付量的 20%，同一记录日期最多占 1%。

两条限制分别单算，结果为 65,102 和 70,402。同时满足时最多交 63,422。要交 65,000 条，新的配额能容纳 63,828 条旧库存，多了 406 条。**只需补采 1,172 条。**

| 新增的 1,172 条放在哪里 | 最多能交 |
| --- | ---: |
| 参照组，保持原状 | 63,422 |
| S12，新两天各加 586 | 63,422 |
| S08，同一天加 1,172 | 64,285 |
| S08，新两天各加 586 | 65,000 |

[四条虚构报价](quotes.csv)中，最便宜的每条只要 1 个计价单位。最低价组合从这一行采购 0 条。其余按 3、4、5 的单价分别买 650、260、262 条，合计 4,300 个计价单位。[逐行分配清单](purchase.csv)可以核对。

库存来自公开元数据。来源是目录代号，无法据此认定真实场地或个人。任务成功和失败都算，未判断质量。上限、单量、价格和新增量都是演示假设，65,000 目标在看到库存结果后选取。40 组计数条件中只有 6 组出现联合限制额外损失。[全部结果](sweep.csv)同时包含失败子集、成功子集及按帧的敏感性分析。

## 使用自己的数字

下载 [index.html](index.html) 后用浏览器离线打开即可。页面无需登录，计算期间不会上传内容。访问托管页面会有正常的托管服务访问记录。只用获准处理的汇总数据，先换成没有业务意义的代号。导出清单也含数量和代号，请妥善保管。

| 库存 CSV 表头 | 示例 | 无报价时允许如何补采 |
| --- | --- | --- |
| `origin,day,units` | `S1,D4,30` | 现有来源在新日期采集，仅受两条上限约束 |
| `site,collector,units` | `S1,C4,30` | 现有场地与现有采集员间任意组合 |

[来源与日期模板](example.csv) · [场地与采集员模板](tiny.csv)

每行代表互不重叠且等权的单位。代号为对应大写字母加 1 到 6 位数字。`S1` 和 `S01` 是两个不同代号。一个组合只能有一行，数量为正整数。UTF-8，不加引号或空格。上限为 1 MB、30,000 行数据、两列合计 1,800 个分组、总量十亿。百分比范围为 0.01 到 100，最多两位小数。目标为正整数，至多十亿。

| 报价 CSV 表头 | 示例 | 含义 |
| --- | --- | --- |
| `origin,day,limit,ticks` | `S1,N2,80,5` | S1 在新日期 N2 最多新增 80 条，单价 5 |
| `site,collector,limit,ticks` | `S1,C3,50,3` | S1 和 C3 合作最多新增 50 条，单价 3 |

[来源与日期报价](quotes.csv) · [场地与采集员报价](tiny-quotes.csv)

报价可以加入新的来源、场地或采集员。日期一律用 `N` 开头代表未来的新日期，同一天统一编号。每行报价可独立下单，允许购买任意不超限的整数条，**同一组合的多行会叠加**。不能把重叠库存或互斥报价填成多行。统一价格单位，例如分。单价为 1 到 999,999 的整数，每行限量为 1 到十亿的整数，最多 1,000 条报价、64 KB。连同库存最多 1,800 个分组。使用库存的新增费用按零算。

## 命令行

只依赖 Node。命令依次传入库存文件、第一列上限百分比、第二列上限百分比、目标数量、模式。详见 [English](README.md)。

```sh
node plan.cjs tiny.csv 40 40 50
node plan.cjs example.csv 20 1 65000 --stock
node plan.cjs example.csv 20 1 65000 --plan
node plan.cjs example.csv 20 1 65000 --quotes quotes.csv
node plan.cjs example.csv 20 1 65000 --buy quotes.csv
```

`--stock` 导出现货最大量，`--plan` 导出最低补采量方案，`--quotes` 显示能否买齐和最低总价，`--buy` 导出最低总价方案。退出码 0 表示原库存能满足确切订单，1 表示原库存不足，即使成功生成补采单也返回 1。2 表示输入、计算或导出失败。用报价时请另查 `fulfilled`。

仅考虑两项上限。没有模拟最低起订量、固定开销、产能共享、合格率、排期、重复、授权、学习效果或真实验收。该工具不会下单。真实业务需要另行核对以上条件。

论文或课程可引用[软件](CITATION.cff)、使用的提交版本和原始数据。复算记录覆盖 [3,936 次表头比较](merge/study/README.md)、[128 份候选参考](merge/study/find/README.md)、[索引计数](receipt/study/README.md)和[逐帧核对](motion/study/README.md)。

[复现和方法](STUDY.md) · [原始分析计划](plan.md) · [后续分析](followup.md) · [代码许可](LICENSE) · [来源](NOTICE) · [数据转换版许可](LICENSE.OpenMDW-1.1)

如有不同验收规则，欢迎在 [Issues](https://github.com/tryu-ai/robot-data-planner/issues) 提供一个**虚构小例子**、预期结果和它会改变的决定。请勿公开真实合同、业务表格、人员信息或报价。项目使用 AI 辅助开发。
