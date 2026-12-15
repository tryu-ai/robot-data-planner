# Reproducing Cut Check

## Cards

[Try the export test](https://tryu-ai.github.io/robot-data-planner/receipt/cut/#test) · [测转码](https://tryu-ai.github.io/robot-data-planner/receipt/cut/zh/#test) · [Primary case table](cards.csv) · [Generator and verifier](cards.py)

**One second, two routes.** Start with the included [A-source.mp4](../examples/A-source.mp4). One route keeps 30 fps directly. The other runs FFmpeg’s fps filter at 25 fps and then at 30 fps. Both return 30 pictures with the same starting and ending ID. A header that says 30 fps cannot tell you which five pictures have been replaced.

| Route, tested with FFmpeg 8.1 | Output IDs at positions 0–7 | Missing | Repeated |
| --- | --- | --- | --- |
| `fps=30` | 30, 31, 32, 33, 34, 35, 36, 37 | none | none |
| `fps=25,fps=30` | 30, 31, 32, 32, 34, 35, 36, 37 | 33, 39, 45, 51, 57 | 32, 38, 44, 50, 56 |

Run from `receipt/cut`. Choose a fresh folder name. The last command intentionally exits 1.

```sh
python3 -BI tests/exports.py local-exports
python3 -BI check_card.py local-exports/export-1.mp4
python3 -BI check_card.py local-exports/export-2.mp4 --json
```

The second route is a controlled round trip using duplicate/drop rate conversion. The changes are an expected consequence of that filter choice. This example does not establish a defect in FFmpeg or in any editor. Interpolation, fractional rates and different rounding policies may yield other pictures. No claim here concerns the prevalence of such settings in real projects.

## Can the reader tell the difference?

For this separate calibration test, a generator chose 144 windows and known edits. The readers were fixed before drawing the first random seed. Development examples included a clean run and a manually repeated neighbor. The demonstration above was added later. The generator supplies only an opaque media file, a start ID and an intended length to the reader. The scorer checks returned IDs against how the file was made.

| Generator condition | Cases per seed | Expected status |
| --- | ---: | --- |
| Intact window | 24 | match |
| Neighbor substituted once, length unchanged | 24 | different |
| Adjacent pair swapped | 24 | different |
| Last card removed | 12 | different |
| One extra at the end | 12 | different |
| IDs correct at 25 fps | 12 | timing |
| Header covered in one frame | 12 | unreadable |
| Header taken from the next picture in one frame | 12 | unreadable |
| FFmpeg testsrc2, no cards | 12 | unreadable |

One run includes both source encodes, window lengths from 12 to 54, bilinear scaling to a width of 256, 512 or 1024, and libx264 with CRF 18, 30 or 36. The keyframe interval is drawn from 12, 24, 30 and 60. Conditions are sampled rather than exhaustively crossed. Each generator output and the requested interval are determined before decoding.

The command line reader uses FFmpeg and FFprobe. The web reader uses the browser’s WebCodecs implementation with the MP4 sample table. Each resizes to 512 × 288, reads eight low-bit-first header cells, then requires the indicated digits to agree in 105 cells. Each cell samples a five-point cross. Values between 127 and 176 in the header are treated as ambiguous. The digit tolerance is 36% of the measured light/dark contrast. See [Python](../check_card.py) and [JavaScript](../src/pattern.js) for boundary conditions. They share this design. Agreement is a portability check.

**Results.** On the primary seed each reader reported 24 matches, 72 ID differences, 12 timing differences and 36 unreadable cases. The 4,939 positions included 4,554 readable cards. All outputs agreed with the expected IDs or unknown positions, status, missing, repeated and out-of-range IDs, first difference and timing. No altered or unreadable export was called a match. A second draw after integration gave the same case totals and no mismatches. The two draws share a generator and signal. The same examples run in four environments count once.

The first browser test harness mistakenly used the app's file input, which clears the selection after reading it. It returned 144 unavailable results per browser. A separate input fixed the harness without changing the reading algorithm. The full set was replayed against the built page. The table reports valid runs only.

```sh
python3 -BI tests/cards.py
python3 -BI tests/cards.py --seed 6512454984414123861
# Optional. Requires Playwright for Python and a local browser with WebCodecs and AVC.
python3 -BI tests/cards.py --engine chrome
python3 -BI tests/cards.py --engine firefox
python3 -BI tests/cards.py --engine webkit
```

Tested on Python 3.14.6, FFmpeg 8.1, Chrome 159.0.8154.59, Playwright Firefox 162.0 and WebKit 27.2. The script uses a temporary directory. A fresh encoder build may change media hashes. Unsupported codecs, clock layouts or environments can return unavailable. The [primary table](cards.csv) includes the original MP4 hashes and one verdict per reader. `checked_fields_equal` is 1 only for cases with zero differences across the four runs.

| Seed | SHA-256 of expected inputs and edits | SHA-256 of each reader’s canonical reports |
| --- | --- | --- |
| `1005161636832630282` | `91bdaeefdc9268134419e9f7e72f63a1854fc93013a22846f775732c7e201ee1` | `19da01d237762d95cfb6fa64cd6bd2377e6a9ce4795ab104193983509ff57f1a` |
| `6512454984414123861` | `a6a378be8ac6c885885d0c8b31f836e92239e4db499634f75d357545bddde65d` | `d86f6894cca8b5f6c2be4889b404202931cbed5e01010549bc7d4aeb75e6e282` |

**Limits.** These are synthetic regression cases for a narrow test signal. A crop, overlay, heavy compression, unsupported codec or time remapping can defeat the reader. The pattern has no cryptographic protection. We do not inspect every pixel. The script does not determine whether ordinary footage is aligned, or whether captured actions were synchronized. Use the receipt, the source material and a separate time reference to investigate those questions.

## 中文说明

在 `receipt/cut` 目录按上面的命令生成导出和测试集。第一条路径直接转成 30 帧/秒，第二条先转成 25 再转回 30。两份首尾、帧数和时间网格都相同。在 FFmpeg 8.1 的这个例子里，第二份少了 5 个编号，各由前一帧代替。发生这种变化符合所选滤镜的行为。不同帧率、补帧和舍入方法可能有不同结果。

另做两批随机合成测试，每批 144 份。逐批看，24 份正常、72 份顺序或数量改变、12 份只变时间，36 份应报告无法读出。命令行和三个浏览器构建的有效复验与生成记录一致。首轮浏览器测试误用了页面原有的文件输入框，选项被页面清空，三组各 144 份都无结果。更换测试入口后复跑，读数规则保持不变。第一批[逐条结果](cards.csv)可下载。两个批次使用同一生成器，仅验证这张测试片，不能据此估计业务视频的检出率。

[Back to Cut Check](../README.md) · [返回中文使用说明](../README.zh.md)
