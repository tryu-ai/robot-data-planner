# 这条轨迹在哪个文件？

[查 LIBERO 编号](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/) · [查自己的文件](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#own) · [复算与证据](study/README.md) · [English](README.md)

输入轨迹编号，得到它在指定版本的 Parquet 文件、行号和取数清单。也可以断网查自己的 LeRobot v3.0 文件。浏览器端无需登录或安装 Python，文件留在本机。

[![帧表没变。更正索引前，按索引逐条查指定文件能找到 3 条，更正后能找到 1,693 条。](cover-zh.png)](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#before-3)

**[两份文件，各八行](https://tryu-ai.github.io/robot-data-planner/receipt/locate/lab/zh/)** · [课堂材料](lab/README.zh.md)。怎么判断轨迹指向对不对？下载两组模拟数据，复验 [807 号](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#id-807)。[mintyfresh27 和 Rick0525](https://huggingface.co/datasets/HuggingFaceVLA/libero/discussions/10) 已给出 807 号的复现和 1,690 条指向不符的统计。

## 先查编号 3

[打开 lerobot/libero 的 3 月版](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#before-3)。按索引读 `file-000.parquet`，只能看到 0、1、2 号。3 号的 285 行在 `file-001.parquet` 的第 0 到 284 行。

[换到 6 月版](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#after-3)。这 285 行的位置没变，索引现在也指到正确的文件。[维护者 CarolinePascal 已在上游更正](https://huggingface.co/datasets/lerobot/libero/commit/a1aaacb7f6cd6ee5fb43120f673cebb0cfea7dd4)。我们逐份核对了两个版本的 377 份帧表和每行的三个编号。

| 指定版本 | 每条只查索引所指文件 | 把索引所指文件合起来查 | 按实际编号查所有分片 |
| --- | ---: | ---: | ---: |
| [HuggingFaceVLA/libero · 8695891](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#id-3) | 3 | 175 | 1,693 |
| [lerobot/libero · 1595a93](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#before-3) | 3 | 175 | 1,693 |
| [lerobot/libero · a1aaacb](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#after-3) | 1,693 | 1,693 | 1,693 |

每格都是在指定读取规则下能找到的轨迹数。前两版的索引只引用了 69 份文件，合起来覆盖 0 到 174 号。单独查找时，只有 0、1、2 号的文件指向相符。**其余 1,690 条都有记录。** 完整下载和其他加载方式可能得到不同结果。这些数字只适用于列出的转换版本，不能拿来判断整个 LIBERO 基准或训练效果。

线索来自 [arieli13 在 HuggingFaceVLA/libero 的公开报告](https://huggingface.co/datasets/HuggingFaceVLA/libero/discussions/5)。两个仓库名称相似，文件内容和体积不同。3 号所在的帧表在前者约 96.48 MB，含图片。在 `lerobot/libero` 约 59.7 kB，视频单独存放。只取后者的帧表拿不到相机画面。

**批量取数。** 填 `3,4,5`，三条只需要一份帧表。也可填 `0-9`，两端都算。可预览并保存 CSV。一次不超过 6 份文件和 64 个编号时，可查看 Python 代码。只有你自己运行代码才会从 Hugging Face 下载并缓存整个帧表，核对 SHA-256，然后读取编号列。需要 `huggingface_hub` 和 `pyarrow`。这份清单不含完整的训练环境、元数据和单独存放的视频。

**这 285 行对应的视频从哪一帧开始？** [检查 3 号轨迹的两路视频](https://tryu-ai.github.io/robot-data-planner/receipt/cut/zh/#study)。用更正版本重新导出，目标是 843–1127 帧，这次直接复制从 842 开始。这是单独的切片问题。[复核自己的 MP4](../cut/README.zh.md)。

## 拿自己的副本查

在线选择[查自己的文件](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#own)，或保存[单文件页面](zh/index.html)后断网打开。只选择可信的副本。也可以[试两条轨迹互换指向的模拟数据](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#swap)。两份文件分别都是 8 行，即便[逐份核对行数](../README.zh.md)也会通过，读取编号才能找出两处差异。

| 有什么 | 选什么 | 能确认什么 |
| --- | --- | --- |
| 同版 `meta/` 和 `data/` | 数据集根目录 | 对照每条的文件指向、起点、长度和实际编号 |
| 全部或部分 `data/` | 只选 data 目录 | 在手上这些分片里定位。没有索引时不判断完整性 |
| 独立的帧表 | 只选一个帧表 | 该文件内的轨迹和行号。导出时用 `selected_file` 代替原文件名 |

文件夹方式要求 `data/chunk-000/file-000.parquet` 这类标准路径。根目录方式还要有 `meta/info.json` 和 `meta/episodes/chunk-000/file-000.parquet`，可以有多个编号分片。若索引本身有冲突，先[复核总数和区间](../README.zh.md)，或只选帧表看实际编号。

浏览器会列出所选文件名，有的系统把选择目录称为“上传”。本页只在本机处理。根目录方式会读表头和完整轨迹索引。对帧表只请求文件标记、页脚和三列编号的压缩区间。页面不改动文件，不读取视频。打开在线页面、下载离线版或点击外链会产生普通网页请求。切换语言保留结果，切换输入或清除时停止本次读取并清空页面中的结果。云盘同步、浏览器扩展、已保存的下载和物理内存清理由系统决定。

### 看懂导出记录

编号和行号从 0 开始。`row_stop` 是结束位置的下一行。一个编号分成多段时，每段单列一行。没有观察到的行号留空。`consecutive` 只表示连续片段内的编号递增情况。`first_frame_index` 表示起始帧编号。CSV 包含编号、位置和规范化分片名，可能透露数据规模，分享前请检查。

| 状态 | 解释 |
| --- | --- |
| `same` | 所选文件内，位置、长度和三个编号都对上 |
| `different` | 指定文件里没有这个编号，在另一份已选文件里找到完整对应的一段 |
| `elsewhere` | 在另一份文件里看到相符记录，但没选入指定文件，无法判断其内容 |
| `notInFile` / `unseen` | 均未找到该编号。前者选入了指定文件，后者没有 |
| `order` / `several` | 起点、顺序或长度须复核，或同一编号出现多段 |
| `extra` / `observed` | 索引里未列出这个编号，或本次只查数据没有索引 |

多个版本混在一起、只下载了一部分或文件被人为拆分，都可能影响结果。先保留原件，确认版本和边界。未验证动作、物理质量、图像、视频及训练表现。

### 命令行

在本目录用 Node.js 20 以上版本运行，无需 npm 安装。选择不含符号链接的普通本机副本。命令行不联网，不写文件。

```sh
node find.cjs --example 3
node find.cjs --before 3
node find.cjs --after 3
node find.cjs /path/to/dataset
node find.cjs /path/to/dataset 0,3-5
node find.cjs --data /path/to/dataset/data --csv
```

无编号时输出 JSON 汇总。给定编号或加 `--csv` 时输出 CSV。返回值 0 代表检查完成，仍需看是否有差异。2 代表选择无效或未查完。帧表上限 8,192 个文件、单份 150 万行、合计 2,500 万行。支持非负、无空值的普通 INT32、INT64 编号和未压缩、Snappy 或 Zstd 编码。索引、列大小、内存、用时等也有限制，详见[完整范围与测试](README.md)。

[复算三个版本](study/README.md) · [授权与致谢](NOTICE) · [Apache 2.0](../../LICENSE)
