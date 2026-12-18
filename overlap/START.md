# DROID · 52973 / 53014

Extract this folder, keep the two files `droid_split.py` and `matches.json` together, and try the examples with Python 3.10 or newer. No installation, login, upload or model required.

解压后把 `droid_split.py` 和 `matches.json` 放在一起。Python 3.10 及以上可用，不联网，不装依赖。

```sh
python droid_split.py
python droid_split.py --lang zh
python droid_split.py --last 19132
python droid_split.py --every 5
python -m unittest -q test_droid.py
```

To check your own split, create an `ids.json` file. 用自己的编号时，新建 `ids.json`。

```json
{"train":[52973,74294,95616],"validation":[53014,74335,95657]}
```

```sh
python droid_split.py --split ids.json
python droid_split.py --split ids.json --lang zh
```

Only for [lerobot/droid_1.0.1 at 71da9dcba3](https://huggingface.co/datasets/lerobot/droid_1.0.1/tree/71da9dcba338f53889907ac5762a2ebc6c2e55ff). With a supplied split, status 1 means an entire motion sequence appears on both sides under at least one of the two file choices. Status 2 means the check could not finish. The second row adds a task ID requirement. Always check which files your loader opens. No video comparison or score estimate.

只针对上面这个版本。给了自己的编号后，返回 1 表示至少一种读法下出现整段关节和动作重合，返回 2 表示未完成检查。第二行还要求任务编号相同。看结果前请确认训练时打开了哪些文件。没有查视频或测评分数。

[Methods, limitations and a separate local scanner for other datasets](https://github.com/tryu-ai/robot-data-planner/tree/main/overlap) · [复算方法与本机扫描工具](https://github.com/tryu-ai/robot-data-planner/blob/main/overlap/README.zh.md)
