# 这批轨迹有多少帧？

[直接试算](https://tryu-ai.github.io/robot-data-planner/receipt/zh/) · [选自己的目录](https://tryu-ai.github.io/robot-data-planner/receipt/zh/#own) · [样本、方法与反例](study/README.md) · [English](README.md)

交接 LeRobot v3.0 数据时，收发双方可以用[同一份离线网页](zh/index.html)核对表头和轨迹索引。选本机 `meta` 目录，找到需要核对的文件与行号，预览一段给对方的复核说明或一份 JSON。无需安装、登录或上传。工具不修改原件。

**知道有多少帧，还要查它们在哪？** [按轨迹编号定位文件和行号](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#own)。[试两条等长轨迹互换指向](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#swap)，每个文件的行数都对，仍可能读错文件。[公开更正前后对照](locate/README.zh.md)

[![六行索引，四个不同编号。按行加得到 630 帧，同号取首是 400 帧，取末是 430 帧。均为虚构示例。](cover-zh.png)](https://tryu-ai.github.io/robot-data-planner/receipt/zh/)

## 手边没有数据也能试

1. [同号不同长](https://tryu-ai.github.io/robot-data-planner/receipt/zh/#mixed)的表头写着 400 帧。六行索引中，两个编号各出现两次。分别点「逐行相加」「同号取首」「同号取末」，看看结果。
2. 点「看交界两行」。读完第一份索引已经达到声明总数，后面又多出 230 帧。最值得问对方的是，这两份索引是否应同时出现在该版本里。某种数法恰好对上总数，依然不足以决定保留哪条记录。
3. [总数刚好相同](https://tryu-ai.github.io/robot-data-planner/receipt/zh/#balanced)有 4 个编号，逐行相加也是 400 帧。**30 个重叠位置掩盖了 30 个缺失位置**。再试[对照组](https://tryu-ai.github.io/robot-data-planner/receipt/zh/#clean)。

## 收到真实文件时

第一步选名为 `meta` 的文件夹，保留原有目录结构。

```text
dataset/
  meta/                          ← 选这个目录
    info.json
    episodes/
      chunk-000/
        file-000.parquet
        file-001.parquet
```

浏览器可能把目录授权称为“上传”。访问托管页、下载网页和打开外链会产生普通网络请求。计算过程不连接外部服务。需要断网时先下载「离线版」，断网后在桌面浏览器中打开，使用有权核对、可信、没有链接、读取期间不再变动的副本。扩展程序、云盘和系统同步由各自设置控制。

网页先筛选浏览器提供的文件清单，读取表头，每次将一份轨迹索引文件读入内存，只解码检查所需的整数列。这一步不读 `data/`、`videos/`、`stats.json` 和 `tasks.parquet` 的内容。点「清除输入与结果」可中止检查、清除页面显示，不能删除已经保存的文件或保证物理内存擦除。切换语言保留结果，切换示例会替换当前输入。

- **计数相符**表示支持的检查通过。缺少可选分片指向会单独标出。所选目录本身仍可能不完整。
- **需要复核**时先看文件序号和行号。P1 指按照分区号、文件号的数值顺序排在第一位的文件。显示行号从 1 开始，轨迹和帧编号从 0 开始。工具不改文件或自动去重。
- **检查未完成**时不会展示部分判定。请确认格式、权限和文件完整性。不要为得到通过结果删掉读不出的分片。

点「预览汇总单」可选复核说明或 JSON。两者均不含本机路径、逐行数据、轨迹编号、任务名、动作值或表头原文。汇总数仍可能透露规模，发给别人前请自行确认。页面没有代发功能。

## 每份文件也都对得上吗？

试试[分片对不上](https://tryu-ai.github.io/robot-data-planner/receipt/zh/#files)。表头、索引逐行相加、两份文件合计都是 400。索引要求每份 200 行，文件分别报告 160 和 240 行。

完成 `meta` 检查后，可选同一版数据里的 `data` 目录。浏览器不能确认两个目录来自同一位置。对每个 `data/chunk-NNN/file-NNN.parquet`，程序只请求开头 4 字节、末尾 8 字节和尾部声明的元数据。工具将尾部报告的行数和索引中**引用该文件的每一行长度之和**逐份比较。重叠和重复指向均保留，分别统计多报和少报的数量，避免相互抵消。

- 找不到的文件按应有行数计入少报。索引未引用的文件按全部行数计入多报。具体文件号只在本机显示。组合汇总 `lerobot-delivery-counts/1` 保留原索引小结 `index`，不含路径。判断整体结果请看最外面的 `result`。
- 至多 8,192 份标准分片，每份最大 4 TiB，尾部元数据最大 8 MiB，请求总量不超过 512 MiB。非空行组应有标量整数编号列的元数据。不支持外部列文件。网页此步限时 3 分钟，命令行全程 2 分钟。此步未完成时网页会标出只保留索引结果，命令行不输出部分报告。
- 读取字节数仅计算程序请求的区间，底层系统可能读取更多。尾部行数相同也无法确认内容。测试中有帧号重复、计数相符的例子。若动作和状态通道适用，可[逐帧检查编号顺序和连续零值](../motion/README.zh.md)。[独立复算](../motion/study/README.md)记录了两份真实差异。

## 四种数法

| 选项 | 计算方法 | 仍需确认 |
| --- | --- | --- |
| 逐行相加 | 加总每行的 `length` | 不同行可声称覆盖同一位置 |
| 同号取首 | 每个编号取排序后首次出现的行 | 其他行可能有效 |
| 同号取末 | 每个编号取排序后最后出现的行 | 出现得靠后不代表版本更新 |
| 按位置去重 | 取所有左闭右开区间的并集，包括范围外位置 | 编号相同仍可能记录了不同内容 |

「重叠位置」和「额外引用」分开算。同一位置被三行占用时，计一个重叠位置、两次额外引用。同号行的长度、范围或数据文件指向不同，计作冲突。仅当按上述顺序读完开头若干整份索引，编号从零连续、跨度与长度相符、位置从零连续抵达声明总数、已提供的自身分片指向无冲突，且后面还有完整文件时，才提示交界。这个顺序用于复核，不能替代具体训练程序的实际加载顺序。

## 范围和限制

- 仅支持[表头读取器](../merge/src/header.js)接受的部分 LeRobot v3.0。`info.json` 需为完整 UTF-8，最多 256 KiB，具有结构化特征描述及正整数计数。
- 索引最多 2,048 份，每份最多 32 MiB，总计最多 256 MiB。行数和声明轨迹数均不超过 120,000。路径按 `chunk-NNN/file-NNN.parquet` 命名，编号至少补足三位，最大 999999。整数位置值最多 10¹²。读取限时两分钟。
- 需要标量 INT32 或 INT64 列 `episode_index`、`length`、`dataset_from_index`、`dataset_to_index`、`data/chunk_index` 和 `data/file_index`。`meta/episodes/chunk_index`、`meta/episodes/file_index` 可同时缺失，缺失时跳过对应的分片指向检查。缺少必需字段、无效区间、整数合计不安全或任何必需文件读取失败都会停止。
- 支持未压缩、Snappy 及部分单帧 Zstandard 压缩的 Parquet 页，不支持外部列文件。更多限制见[读取代码](src/reader.js)。只用于可信文件。
- 不能用本页判断真机动作、内容独立性、视频完整性、时间同步、可训练性、授权或应付金额。[公开研究](study/README.md)中对底层动作和状态的核对是单独做的实验。

## 命令行

保留完整项目目录以复用 `../merge/src/header.js`，进入本目录。使用 Node.js 20 或更新版本，无需安装依赖。

```sh
node check.cjs path/to/meta
node check.cjs path/to/meta path/to/data
node --test tests/check.cjs
python3 build.py --check
```

命令行的标准输出是 JSON。退出码 0 表示检查项相符，1 表示有差异，2 表示未能完成。需要 Python 造例、浏览器测试或重建第三方组件时，见[英文复验步骤](README.md#terminal-and-verification)。[许可说明](NOTICE)列出了第三方依赖。

需要更全面检查统计量、时间、视频和底层数据时，参阅 [lerobot-dataset-lint](https://github.com/easyrider11/lerobot-dataset-lint) 的 M003、E003 等规则。下载视频前可以先用[表头对比](../merge/README.zh.md)。格式背景见 [LeRobot v3 官方说明](https://huggingface.co/docs/lerobot/lerobot-dataset-v3)。

如果某条规则漏掉了情况，欢迎在[项目讨论记录](https://github.com/tryu-ai/robot-data-planner/issues)里放一组**虚构数字**，说明预期总数和不同的计数规则。请保留好真实数据、客户资料和截图里的路径。
