# 三段训练数据，怎么从 10 批变成了 35 批？

[English](README.md) · [逐项复算](study/README.md) · [数据来源](NOTICE)

要查一段 93 步的动作从哪一步开始重复读行，可以[逐帧看 53067](https://tryu-ai.github.io/robot-data-planner/overlap/zh/)，也可以[复跑四组选法](window/README.zh.md)。

训练挑 **52973、74294、95616**。验证挑 **53014、74335、95657**。没有一个编号重复。

用 LeRobot 0.7.1 和 PyTorch [实际取了一遍数据](study/batches.json)。只放索引列出的文件，每批 64 帧，训练侧刚好 10 批。同一版本目录里的另外 70 个文件放回去，变成 35 批。多出来的 1,570 帧，正好把三段验证动作从头到尾做了一遍。其中两段连任务编号也一样。

![086 号文件多出的 632 帧，和 047 号文件里的 53014 号动作重合。](trace.svg)

上面一行是训练，下面是验证。图上只画了一个动作分量在短窗口内的均值。[核对时](study/README.zh.md)逐帧比较了全部 14 个数。

这三对特意选过，便于把问题看清。用的是原来的七列数字，任务名换成了占位符，没有读视频。[多出文件这件事已经有人报告过](https://huggingface.co/datasets/lerobot/droid_1.0.1/discussions/9)。你可以换成自己的编号，看这次切分会不会碰上。

## 手里只有 DROID 编号

[下载离线包](droid-split.zip)，解压后把 [droid_split.py](droid_split.py) 和 [matches.json](matches.json) 放在同一目录。两个文件合计约 18 KB。电脑装了 Python 3.10 或更新版本就能跑，无需下载数据或安装依赖。

```sh
python droid_split.py --lang zh
python droid_split.py --split ids.json --lang zh
```

`ids.json` 可以这样写。

```json
{"train":[52973,74294,95616],"validation":[53014,74335,95657]}
```

|整段逐帧比较的内容|训练只读索引文件|训练读整个目录后新增|合计|
|---|---:|---:|---:|
|七维关节位置和七维原始动作|0|3|3|
|在上一行基础上再要求任务编号相同|0|2|2|

这份小表只适用于 [lerobot/droid_1.0.1 的 71da9dcba3 版本](https://huggingface.co/datasets/lerobot/droid_1.0.1/tree/71da9dcba338f53889907ac5762a2ebc6c2e55ff)。分母固定为索引内的验证片段。训练侧找到几份副本都只记一次。第二行的条件更严，两行不要相加。用 `--last 19132` 留出最后一段编号，再试试 `--every 5` 每五段留一段。两种切法的结果相差很多。

## 本地有自己的 LeRobot v3 数据

只需 [episode_overlap.py](episode_overlap.py)。先试八行的小例子，再指向可信、完整的本地目录。工具不联网，不上传，不改动数据。

```sh
python -m pip install numpy pyarrow
python episode_overlap.py --demo --lang zh
python episode_overlap.py /data/run --lang zh
python episode_overlap.py /data/run --split ids.json --lang zh
python episode_overlap.py /data/droid --split ids.json --droid --json
```

1. 只给目录就查索引、区间和各文件的行数。多出来的表值得看一眼，光数行还说不准训练和验证有没有重合。
2. 给编号就会核对帧序，比较两列完整的数值序列。默认检查 `observation.state` 和 `action`。`--droid` 对应 `observation.state.joint_position` 和 `action.original`，也能用 `--columns 状态列名 动作列名` 自选。
3. 如果验证也读进目录里多出来的表，工具会单列其中能在训练侧找回的验证编号。两项可能重叠。JSON 的 `validation_ids_matching_either_way` 给出去重后的编号数。

## 找到重合，怎么处理？

先看看训练程序到底打开了哪些文件。用 `--json` 导出结果，拿里面的 `indexed_paths` 对照。保留原目录，另建一个只放索引指向的数据文件和相应元数据的副本，把同一份切分交给读取器。逐个核对它取出的行数，再跑一次比较。[这次实测用的程序](study/batches.py)可以参考。仍然匹配的片段要回看来源，确认是副本再放到同一侧。

请别给所有编号加 41。这个偏移只在这版数据的两组运动列上核实过。部分任务编号对不上。没有比较图像、指令含义或模型精度。

## 使用范围

两个列表都要非空、各自去重、互不重复，且只写整数。`validation` 也可以写成 `val` 或 `test`。不在名单内的编号不参与切分计数。只看数量可加 `--json --examples 0`。传入真实切分发现重合会返回 1，本机扫描碰到多余文件也返回 1。返回 2 表示未完成检查。固定版本的小表示例和本机 `--demo` 正常完成时均返回 0。

本机扫描要求 `meta/info.json`、完整的 `meta/episodes/chunk-*/file-*.parquet`、从零连续编号、标准 v3 数据路径和每段位于同一文件内。支持缓存链接。检查期间请勿同时写入。选取的两列须为有限浮点数或各自等宽的浮点向量，扩展为小端 float64 后逐字节比较，区分正负零。相近动作、只重复一部分、换镜头或换编码等情形未必能发现。

本目录运行 `python -m unittest -q` 可测试两条命令。只测小表可用 `python -m unittest -q test_droid.py`。
