# 两张表，各八行。文件指对了吗？

[**打开练习**](https://tryu-ai.github.io/robot-data-planner/receipt/locate/lab/zh/) · [English](README.md) · [查本地文件](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#own) · [复验 807 号](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#id-807)

[![两个文件各八行，两条一样长的轨迹互换了指向。](zh/cover.png)](https://tryu-ai.github.io/robot-data-planner/receipt/locate/lab/zh/)

要单独提取一条轨迹。文件行数都对，可以直接按索引取吗？用两张表试一次，再换一份有公开记录的真实数据。无需账号、显卡、视频或机器人。

## 给课堂

1. 在[练习页下方](https://tryu-ai.github.io/robot-data-planner/receipt/locate/lab/zh/#tools)打开练习单，打印后沿虚线折叠，先讨论该发哪份文件。练习和答案分开打印，各一张 A4。已在 Chrome 默认缩放下验证。
2. 展开下半页，说出准确文件和行号，把另一份文件拿走再问一次。哪些判断只对手头的副本成立？
3. 复核 [807 号的公开记录](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#id-807)。记下版本、索引和实际位置。再换到另一份数据转换的[更正前](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#before-807)和[更正后](https://tryu-ai.github.io/robot-data-planner/receipt/locate/zh/#after-807)。同一条轨迹的行有没有移过？

四步都在本机完成。没有账号、埋点、自动联网查询或答题留存。主动点开外部链接或扫描二维码时会访问对应网站。给没有网络的环境准备[完整源码包](https://github.com/tryu-ai/robot-data-planner/archive/refs/heads/main.zip)，解压后打开 `receipt/locate/lab/zh/index.html`，保留目录结构以使用本机定位工具和语言切换。

## 给维护者

点击“下载 A 和 B”，解压后打开“本机查文件”，用数据集根目录模式分别选 A 和 B。别选共同的上层目录。也可以把这两组数据作为自己程序的回归测试。它们只有轨迹索引不同。两个帧表和 `info.json` 的字节相同。文件是为定位测试专门合成的，不能直接用来训练。

| 检查项 | A | B |
| --- | --- | --- |
| 两文件实际行数 | 8 和 8 | 8 和 8 |
| 各文件按索引加总 | 8 和 8 | 8 和 8 |
| 指向不一致的编号 | 1、2 | 无 |
| 1 号实际位置 | 000 的 5 至 7 行 | 000 的 5 至 7 行 |
| 2 号实际位置 | 001 的 0 至 2 行 | 001 的 0 至 2 行 |

表中从 0 开始计数，两端都算。[命令行](../README.zh.md)的 `row_stop` 是第一条不含的行号，1 号导出时会是 `row_start=5` 和 `row_stop=8`。将 A 和 B 解压到当前目录，用 Node 20 或更新版本复算。

```sh
node ../find.cjs ./A 1,2
node ../find.cjs ./B 1,2
node ../find.cjs --example 807
```

## 证据来源

[arieli13 的报告](https://huggingface.co/datasets/HuggingFaceVLA/libero/discussions/5)给了初始线索。[mintyfresh27 和 Rick0525](https://huggingface.co/datasets/HuggingFaceVLA/libero/discussions/10)已报告 807 号和 1,690 条指向不符。[CarolinePascal 更正了另一个仓库的索引](https://huggingface.co/datasets/lerobot/libero/commit/a1aaacb7f6cd6ee5fb43120f673cebb0cfea7dd4)。我们对照了三个固定版本，并用[三种规则复验查找范围](../study/README.md)。范围只限所查版本和整数编号。仅靠这些结果无法判断整套基准、视频、训练或模型效果。

[构建和测试](README.md#rebuild-and-test) · [来源与许可](NOTICE)
