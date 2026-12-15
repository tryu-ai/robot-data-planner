# Cut Check · 视频切片复核

把长录像切成小段后，第一帧真的对上了吗？在本机选原片和切片，查看每帧来自哪里。也可以批量查解码后的画面，给有多余帧的切片生成参考副本。

[试两段视频](https://tryu-ai.github.io/robot-data-planner/receipt/cut/zh/) · [测转码](https://tryu-ai.github.io/robot-data-planner/receipt/cut/zh/#test) · [查我的 MP4](https://tryu-ai.github.io/robot-data-planner/receipt/cut/zh/#check) · [离线页和脚本](https://tryu-ai.github.io/robot-data-planner/receipt/cut/zh/#files) · [English](README.md)

[![两段都多了两帧。A 的第一个画面是 28，B 的最后两个画面是 60 和 63。](zh/cover.png)](https://tryu-ai.github.io/robot-data-planner/receipt/cut/zh/)

## 一分钟上手

从标注或轨迹表里取出预期起点和帧数。这里按**显示顺序从 0 编号**。不确定目标时也可以留空，先找位置。

| 原片要取 30–59，含两端 | [看 A](https://tryu-ai.github.io/robot-data-planner/receipt/cut/zh/#a) | [看 B](https://tryu-ai.github.io/robot-data-planner/receipt/cut/zh/#b) |
| --- | --- | --- |
| 切出来多少帧 | 32 | 32 |
| 在原片的编号 | 28–59 | 30–59，随后是 60 和 63 |
| 目标在切片中的编号 | 2–31 | 0–29 |
| 显示时间 | 从 0 开始，间隔均匀 | 首帧约 66 毫秒，间隔有变化 |

同一个计数器，换两组编码参数，按相同方式直接复制出片。两份都多了两帧，A 多在头部，B 多在尾部。直接删除视频中的编码帧可能破坏帧间依赖。请从原始资料重新导出，或在下方生成**单独的参考副本**。

1. [网页](https://tryu-ai.github.io/robot-data-planner/receipt/cut/zh/#check)先比对编码样本的全部字节，再按显示时间重排。可下载逐帧位置 CSV 或数值 JSON。网页不解码原始画面。
2. [脚本](check_cut.py)逐帧解码，按原生像素格式对比哈希，分别检查位置、长度、时间网格和部分颜色标记。
3. 从网页下载工具包，解压后在该目录运行下面两条命令。需要 Python 3.10+、新版 FFmpeg 和 ffprobe。只用自己信任的本机文件。在源码目录中运行时，请在文件名前加 `examples/`。

```sh
python3 -BI check_cut.py A-source.mp4 A-clip.mp4 --start 30 --frames 30 --fps 30 --json
python3 -BI check_cut.py --manifest pairs.csv
```

示例刻意返回 1，A 报 `extra_head`，B 报 `extra_tail` 并提示时间轴需要复核。

| 检查器退出码 | 解释 |
| --- | --- |
| 0 | 所有目标序列都完整、唯一，时间从 0 开始、帧率一致且间隔均匀。所查颜色标记和可选指定帧率也通过。 |
| 1 | 至少一行需要复核，如画面改变、位置不唯一、时间不一致或有多余帧。 |
| 2 | 参数有误，或至少一行无法检查。请看行号和原因。 |

`expected_at` 指完整目标在切片里的唯一起点。空值表示找不到唯一的完整区间。看 `offset_frames` 时请同时查 `first_source_basis`。只有 `first_frame_only` 时，仅首张画面提供了定位依据。`clock_equal` 单独核对时间轴，只有一帧无法推断间隔。有损转码可能改变像素，仅凭不相等无法认定错位。

## 测一次自己的导出流程

**导出仍是 30 帧，里面还是原来的 30 帧吗？** [在浏览器里切换两条路线](https://tryu-ai.github.io/robot-data-planner/receipt/cut/zh/#test)。用 FFmpeg 的 fps 滤镜先降到 25，再转回 30，切片首尾、帧数和显示时间全对，这一秒却少了 5 个编号，前一帧各重复了一次。

1. 下载 [A-source.mp4](examples/A-source.mp4) 放进自己的导出流程，无需提供业务素材。
2. 保留完整 16∶9 画面，截取第 1 秒到第 2 秒，导出为每秒 30 帧的 H.264 MP4。
3. 在「测转码」里选结果，或解压工具包，在同一目录运行以下命令。测完整 4 秒时用 `--start 0 --frames 120`。

```sh
python3 -BI check_card.py export-1.mp4
python3 -BI check_card.py export-2.mp4 --json
python3 -BI check_card.py my-test-export.mp4 --start 30 --frames 30 --json
```

直接导出的一份返回 0，经过 25 帧/秒的一份返回 1。返回 1 包括帧数、编号、顺序、从零起算的时间网格有差异，或只有一帧无法确认间隔。返回 2 包括不支持的输入或编号读不出。只要有一帧读不出，`missing` 和 `first_difference` 都留空。报告分别给出 `frame_ids` 和 `clock_30fps`。

只核这张编号片，宽 256 至 1920，最多 240 帧、32 MiB。网页需要支持 H.264 的 WebCodecs，限单视频轨、无分片的 avc1。命令行也接受部分 HEVC、AV1、VP9 和 MPEG-4 编码。编号通过不能证明像素不变或其他素材同步。[复现命令和测试记录](tests/#cards)

## 从 LeRobot 目录生成批量清单

适用于本机标准 v3.0 源目录与 v2.1 导出目录，轨迹编号须保持不变。仅 [make_manifest.py](make_manifest.py) 需要 PyArrow。两边都要有 `meta/info.json`。先从少数轨迹开始，下面的 `0-3,7` 表示 0、1、2、3、7。

```sh
python3 -BI make_manifest.py --root datasets --source demo_v30 --converted demo --episodes 0-3,7
python3 -BI check_cut.py --manifest datasets/pairs.csv --json
```

- `--root` 指两个数据集的共同父目录。子目录名用英文字母、数字、点、下划线和连字符。请使用本地副本，不支持符号链接。用 `--output another.csv` 另存清单。已有同名文件会停止。
- 每路相机单独取 `videos/<key>/` 下的块号、文件号和起止时间，以声明的帧率换算，核对轨迹长度。时间偏离整数帧超过 0.001 帧、重复选中编号、缺片或长度不符会停下。用 `--camera observation.images.image` 只查一个键。
- 每份清单最多 1,000 对、1 MiB。数量合适才省略 `--episodes` 全量生成。起点由索引给出，若索引已经错误，仍可能得到一个看似正确的目标。[另查轨迹的行位置](../locate/README.zh.md)。
- 其他目录可手工按下例创建清单，最后一列 `fps` 可省略。用相对于清单目录的下级路径，正斜线分隔，不含上级目录和符号链接。按原片分组可以省去重复解码。编号从第一条数据算起，不含表头。**清单有相对路径，请勿外传。**

```csv
source,clip,start,frames,fps
original/cam1.mp4,export/episode_000003.mp4,843,285,10
```

## 只为多出帧的片段生成参考副本

[rebuild_cut.py](rebuild_cut.py) 默认仅预览。以下命令从下载包的解压目录运行。

```sh
python3 -BI rebuild_cut.py --manifest pairs.csv
python3 -BI rebuild_cut.py --manifest pairs.csv --write-to review
python3 -BI check_cut.py A-source.mp4 review/row-0001.mp4 --start 30 --frames 30 --fps 30
```

第二条明确指定新目录后才写入，需要带 libx264 的 FFmpeg 和支持硬链接的本机文件系统。原片、切片都保留。第三条复查第一份新副本，应返回 0。

- 要求完整目标在原片和切片中各出现一次。开头、结尾或两端多帧可以考虑。缺帧、多个可能位置、目标中间断开都不补猜。已有正确片段跳过。
- 只支持单视频轨、无其他流、偶数宽高的 8 位 `yuv420p` 等情况。原片须从零起、间隔固定，目标至少两帧。还会检查画幅、颜色和显示相关信息。
- 从切片按解码后的帧号提取，重建原片时间网格，H.264 CRF 0 编码，再逐帧对照原片。核对成功才产生 `row-0001.mp4` 这类文件。程序逐行输出 JSON。`candidate` 表示候选，`already_exact` 表示已吻合，`verified_copy` 表示新副本已复核，`no_copy` 表示没有生成。退出码 1 可能已有部分结果，2 表示准备或输入失败。
- 副本合计上限默认 512 MiB，`--limit-mib` 可设 1 至 8192。另留临时空间。实测的 46 段仿真切片总计 32.65 MB，参考副本总计 140.00 MB，约 **4.29 倍**。编码、色度位置标记、播放兼容性和其他元数据都可能改变。副本含原始场景，不能用于脱敏。

## 结果与边界

[实测记录](study/)给出固定样本、脚本、逐行结果和复验命令。问题线索来自 [tron-ann 的公开报告](https://github.com/NVIDIA/Isaac-GR00T/issues/828)。我们参照[固定版本的切片参数](https://github.com/NVIDIA/Isaac-GR00T/blob/83485ee431d67abd90f3d7032e917df368bef05f/scripts/lerobot_conversion/convert_v3_to_v2.py#L285-L350)做了新导出。

- [公开仿真样本](study/cameras.csv)在每路相机各取首尾两个文件，共 51 条配对轨迹。102 个切片时间都从零开始且步长均匀。23 条轨迹的两路都提前一帧。10 个切片的首帧在原片中重复出现，整段比对后才可唯一定位。结果限这次导出，不能外推发生率或认定源数据损坏。
- [合成样本](study/synthetic.csv)有 720 次复制，其中 104 次恰好，316 次只在开头多帧，285 次两端都多，15 次只在末尾多。另有 60 次按帧解码裁切的对照。网页 A、B 独立于这些统计。
- 网页的原片和切片比对仅支持部分非分片、自包含、单视频轨 MP4，含 H.264、HEVC 和 AV1。每文件上限 64 GiB、40 万个样本，索引上限 24 MiB，单样本上限 32 MiB，切片编码样本总计上限 512 MiB。解码步长变化、过多候选、隐藏样本的编辑列表、重编码或不同封装都可能无法判断。
- 无分析脚本、历史记录或文件上传。访问在线页面时，托管方仍会收到页面请求。可先保存离线页再选择文件。数字报告不含原文件名或图像，但可能暴露位置、时长等指标。没有检查音频、传感器曝光、标注或训练结果。

[源码自测](README.md#verify-locally) · [许可](../../LICENSE) · [署名](NOTICE) · [返回 Robot Data Planner](../../README.zh.md)
