# 这些 LeRobot 数据能合并吗？

[试试相机改名](https://tryu-ai.github.io/robot-data-planner/merge/zh/) · [比较三份公开数据](https://tryu-ai.github.io/robot-data-planner/merge/zh/#public) · [保存离线网页](https://tryu-ai.github.io/robot-data-planner/merge/zh/offline.html) · [English](README.md)

**拿到 LeRobot v3.0 目录了？** [在本机核对帧数和分片](https://tryu-ai.github.io/robot-data-planner/receipt/zh/)。一批数据可能有 3 个不同的总数。定位冲突行，保存不含原始记录的复核说明。[离线网页与命令行](../receipt/README.zh.md) · [145 份完整快照和后续 13 份](../receipt/study/README.md)

两批数据都写着同一型号、30 帧、6 维动作，第三列却可能指向不同的关节。下载视频前，先比较各自的 `meta/info.json`，按元数据检查结果分组，再看每一对差在哪里。

**手上只有一份？** [用一个表头离线找公开候选](https://tryu-ai.github.io/robot-data-planner/merge/zh/#find)。内置 128 份公开记录，偏向 SO-101。无需登录或上传。

[![虚构示例，动作形状同为六维，肘关节和俯仰标签却对调了](cover-zh.png)](https://tryu-ai.github.io/robot-data-planner/merge/zh/#axes)

**这里只模拟固定版本的三项元数据检查。** 工具不会合并或修改文件，不下载轨迹、视频或模型。即使元数据相符，也要核实文件能否加载、动作含义是否相同、许可是否允许使用。

## 先看三个例子

1. [互换动作标签](https://tryu-ai.github.io/robot-data-planner/merge/zh/#axes)。虚构样例 A 和 C 的 `action.names[2]`、`[3]` 对调了。核对控制方式、单位和实际录制的数值。修改标签不会让原始数据换列。
2. [改变压缩参数](https://tryu-ai.github.io/robot-data-planner/merge/zh/#encoder)。A 和 B 的 `video.crf` 不同。对照的 LeRobot 版本忽略这项。若直接要求所有特征字典完全一致，会把这对也排除掉。
3. [试三份公开仓库](https://tryu-ai.github.io/robot-data-planner/merge/zh/#public)。检查预填的固定版本，点击**读取公开元数据**才向 Hugging Face 发出请求。三份都写着 `aloha`、50 帧、动作形状 `[14]`。前两份通过检查。把右侧换成 C，可以看到同一相机字段一边是视频，另一边是图片。这是保存方式的差异，无法据此评价质量。如果网络不通，可以直接试虚构样例或本地文件。

## 一份表头可以做什么

[打开查找](https://tryu-ai.github.io/robot-data-planner/merge/zh/#find)，默认选中 `lerobot/so101_sim_blue_cube`。排除它自己，另 127 份中有 67 份机器人标签相同，59 份连帧率、动作形状和名称也相同，13 份通过完整表头检查。还有 25 份必须忽略相机键和描述的对应关系才一致，检查结果仍为失败。不能自动改名。特别留意仿真和实机可能使用相同格式。

选择本机的一份 `meta/info.json` 或在本地文件栏粘贴内容，在浏览器里比对全部 128 份记录。带警告的输入会被跳过。文件摘要相同者单列，不能据此推断轨迹是否重复。TXT 只含其余相符候选的公开 ID 和固定版本。列表可能透露你的设备特征，请妥善保管。查找无需联网，打开外链才会访问目标站点。需要支持 Web Crypto 的浏览器。

```sh
node find.cjs batch-a/meta/info.json > candidates.txt
```

命令行需要 Node.js 20 以上。标准输出与网页 TXT 一致，统计写入标准错误。退出码 0 表示有候选，1 表示没有，2 表示无法检查。可以复制其中 2 至 12 行到公开仓库栏复核。点击读取前请检查请求目标。

[独立复验 12,768 次表头判断](study/find/README.md)。另选此前未纳入的发布账号各 60 个。SO101 下载量组有 15 个查到相符候选，一般 LeRobot 更新组仅 4 个。小样本无法说明全站命中率，找不到不等于没有可用数据。

## 用于自己的数据

**在本机使用。** 保存 [offline.html](zh/offline.html)，断网后在现代浏览器打开。拖入 2 至 24 份 UTF-8 编码的 `info.json`，单份上限 256 KiB。同名文件可以分次加入并取代号，也可逐份粘贴 JSON。本批任何一份读取失败，整批都不加入。输入次序对应 A、B、C，移除后会重新编号。点分组可看一对文件，用左右下拉框可以任选两份。

**读公开仓库。** 在线版每行填一个 `owner/dataset` 或公开仓库首页地址，至少 2 份，最多 12 份。默认 `main`，可在 ID 后加 `@` 和 40 位小写提交号。修改输入后需再次点击读取。失败时保留上次结果并提示。需要权限的资料请使用有权核验的本地文件。

**预览后保存检查单。** JSON 中 0 对应 A，1 对应 B。只含序号、计数、分组、差异类别、警告和所用规则版本。不会附带文件名、代号、仓库名、字段路径或原始值。计数和分组本身仍可能敏感。自行在内部保留来源与版本对照，单靠检查单无法还原原始比较。

## 批量检查与接入流水线

在本目录用 Node.js 20 或以上版本运行，只依赖 `check.cjs` 和 `src/header.js`，无需安装包或联网。

```sh
node check.cjs batch-a/meta/info.json batch-b/meta/info.json
node check.cjs --json batch-a/meta/info.json batch-b/meta/info.json > report.json
```

普通文字里的序号从 1 开始，JSON 从 0 开始。加 `--details` 会输出带字段路径和原始值的 JSON，**仅供内部排错**。终端、流水线和共享日志都可能保留这些内容。

| 退出码 | 含义 |
| --- | --- |
| 0 | 所有元数据相符，未触发列出的警告 |
| 1 | 各版本在范围内，至少有一对不同 |
| 2 | 输入错误、版本超出范围，或相符但有待核项 |

读取错误输出到标准错误，可能没有 JSON。混入不支持的版本时，仅统计支持版本之间的比较。退出码 0 不能作为采购签收、开始训练或真机运行的依据。

## 边界和复验

- 按 [LeRobot aa0428e](https://github.com/huggingface/lerobot/blob/aa0428e97b1cb2e31e4a5215d93f6972fab59cee/src/lerobot/datasets/aggregate.py#L123-L157) 的规则，比较原始字典中的 `fps`、`robot_type` 和规范化的 `features`。[特征比较](https://github.com/huggingface/lerobot/blob/aa0428e97b1cb2e31e4a5215d93f6972fab59cee/src/lerobot/datasets/feature_utils.py#L123-L171)统一三种深度标记，忽略 `info` 下的[六个编码设置](https://github.com/huggingface/lerobot/blob/aa0428e97b1cb2e31e4a5215d93f6972fab59cee/src/lerobot/configs/video.py#L51-L56)。编码格式、像素格式仍可能影响比较。
- 覆盖 v3.0 的一个子集。要求正数帧率，机器人类型为有效字符串或空值，特征非空且含字符串类型和正整数形状。最多 192 个特征、16 个维度和 32 层 JSON 容器。重复键、超出安全范围的数值和损坏的文本会被拒绝。按解析后的值比较。每张差异表最多显示前 128 项，长值会缩写。详见[解析器](src/header.js)。
- 没有运行上游加载器、迁移、转码、合并、训练或真机测试。旧版数据可对照[迁移文档](https://huggingface.co/docs/lerobot/en/porting_datasets_v3)在副本上检查。分头核对相机标定和视角、关节方向和单位、时间对齐、缺失、去重、任务定义及许可，再用计划采用的[数据工具](https://huggingface.co/docs/lerobot/using_dataset_tools)验证少量实际轨迹。
- 在[一组公开样本](study/README.md)中，1,042 对的机器人标签、帧率、动作形状和非空动作名称都相同，其中 135 对通过了这项检查。绝大多数用的是同一机器人标签，每份数据也参与了多次配对，不能把样本比例推成行业故障率。

访问网站、下载和点外链会联网。样例和本地比较不需要额外联网。在线版按要求读取公开仓库的 `meta/info.json`，不带登录凭证、Cookie 或来源网址。Hugging Face 仍能看到请求目标、IP、来源站点等网络信息。仅填写公开 ID，不要粘贴密钥。离线版没有公开仓库读取代码，并限制页面脚本联网。两版都没有埋点和持久化应用存储。清空会移除本地与公开两栏的输入和结果，浏览器缓存和下载文件仍需另行处理。留意扩展、输入法、截图和共享屏幕。

```sh
python3 build.py --check
node --test tests/check.cjs tests/find.cjs
```

使用 `python3 build.py` 重新生成网页。可选浏览器测试需要 Python Playwright 及 Chromium、Firefox、WebKit，运行 `python3 tests/browser.py` 与 `python3 tests/finder.py`。加 `--chrome` 可改用已安装的 Chrome。测试拦截公开请求。公开样本的复核步骤另见[研究记录](study/README.md)。

如有不同结果，可以用两份最小虚构样例和版本说明问题。请勿提交真实私有数据、内部仓库名或机器人日志。

[Apache-2.0](../LICENSE) · [声明](NOTICE) · [返回配单工具](../README.zh.md)。独立项目，与 Hugging Face 和 LeRobot 无隶属关系。
