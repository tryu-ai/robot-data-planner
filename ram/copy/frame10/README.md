# 第十帧 · Frame 10

把 16 张自制灰度图放进同一个批次。只改一张，再把第十张用同一个文件名保存下来。文件变了多少？读回的第十张又变了多少？

## 本地复现

在解压后的目录运行 `python verify.py`，一次性对比 54 份记录。需要 Python 3.10+ 和 PyTorch。只看结果即可，不必保留样本。下面是拆开的步骤。

```sh
python -B experiment.py
python -B experiment.py --write samples
python where.py samples
python ptbytes.py samples/view/change-01/10.pt --each 90x160x2
python ptbytes.py samples/copy/change-01/10.pt --each 90x160x2
```

前两条需要 CPU 版 PyTorch。只想看结果运行第一条即可。第二条另存 54 份合成样本，需指定不存在的目录，逻辑总量 9,407,556 字节。第三条逐项核对 ZIP 中图像数据、序列化编号和 CRC 校验字段的变化，要求与本包的 SHA-256 记录完全相同。换过 PyTorch 构建的读者可先比第一条的输出。最后三条只需 Python 3.10 以上。最后两条比较单帧预期和实际存储。前一份看见整批 460,800 字节，退出码 1。复制后 28,800 字节，退出码 0。

原始输入在 frames.gray。按 16 × 90 × 160 且每个像素一个无符号字节读取。所有值都大于零，实验把选中的一帧全部改成黑色。`original` 是第一次保存，`repeat` 保持输入不动再保存一次，`change-01` 到 `change-16` 分别改一张。三个版本都与 measured.json 核对。第十帧是 Python 下标 9。

`view` 用半精度批次的一帧再转半精度，`copy` 在这一步指定 copy=True，`cast` 从单精度那一批取一帧再转半精度。程序只加载自己刚生成的归档。只对这里的连续 CPU 张量、默认序列化和具体输入给出结果。存储区以外的字节也可能变化。其它环境的头部、文件名和序列化方式会影响大小与摘要。

每个 result 的 `bytes` 是前后整个文件对应位置不同的字节数，`payload` 只数存储区，`values` 是读回的第十张中不同的值的个数。检查自己的文件时只读 ZIP 目录，不去解析对象。看到一块很大的存储不代表一定多存了别的图片。请在自己生成文件的代码中复查。

## Reproduce locally

Run `python verify.py` inside the extracted directory to repeat all 54 saves, compare hashes and locate every changed byte. Use Python 3.10+ with a CPU-capable PyTorch build. For individual steps, use the commands in the first code block above.

Each source frame is a 90 × 160 array of grayscale bytes. The 16 frames share a batch. We save frame 10 (index 9) to the same filename twice and then change just one input frame per run. The control leaves all pixels alone. All source values are positive, so the replacement is black.

Run the first command above for the measurements. The second also writes the 54 synthetic files to a new folder. Both require PyTorch. Use only archives you just created. Run the third command to locate changed bytes in image data, serialization IDs and ZIP CRC fields. It expects the exact recorded file digests. The last two commands inspect storage sizes using the standard library and need no PyTorch. The expected exit codes are 1 for the view and 0 for the copy. A storage mismatch is a reason to check the writer. It cannot identify what is in someone’s file.

The three modes use a half-precision input, an explicit copy, and a conversion from float32. In measured.json, `bytes` counts changed byte positions across the entire archive, `payload` counts only storage changes, and `values` counts changed pixel values in the frame returned by PyTorch. Exact hashes apply to these inputs, filenames and builds. Other serializers can produce different headers or preserve different relationships.

## 不发文件，怎么对照下一批？ · Pass on the counts

例如一份正常文件里有两块存储，分别是 8,192 和 401,408 字节。在网页上单选这份，或从一批文件里选它当参照。展开“下次照着查”，记下 `8192+401408`。下一批选好后，在“按什么比较”中选“填入字节数”，粘贴这一行。也可以只用 Python 标准库。

```sh
python ptbytes.py good.pt --show-blocks
python ptbytes.py features --blocks 8192+401408
```

第一条打印自己文件的数字，第二条用例子里的两个数，检查 `features` 目录第一层的所有 `.pt` 和 `.pth`，后缀大小写不分。按数字查时不会排除原参照。如果参照文件本身也在目录里，改用 `--like good.pt` 可以把它排除。遇到两块各 204,800 字节，总量虽然一样，仍会报差异。`--each 409600` 只看合计，无法辨别。退出码 0 表示大小相符，1 为差异，2 为没查完或输入不合用。

字节数用普通十进制整数，行内只用英文加号隔开。0 和重复的大小都要留。上限是 1,024 项、4,096 字符，合计不超过 2^53 − 1。单独一行没有文件名和张量值，大小仍可能透露维度。可选的纯文本记录还会写上文件序号、检查结果、首个差异和命令，保存前可以逐字查看。每次换一批都要重新选择标准。请先确认参照合适。分块相同的两个文件，形状、键名、数值和共享关系仍可能不同。

Pick a known good file, or choose one as a reference in a batch. Open “Check another batch later” and keep the line of numbers. When you select new files, choose “Enter byte counts” and paste that line. Or use the two commands above. The first prints sizes from your own file. Replace `8192+401408` in the second with your numbers. The folder check includes every `.pt` and `.pth` directly inside `features`, case insensitive. Use `--like good.pt` instead to compare to an actual reference file and exclude it.

Two blocks of 204,800 bytes each have the same total as this example. `--each 409600` passes both arrangements. `--blocks` distinguishes them. A match returns 0, a difference 1, an incomplete check or invalid input 2. Only use trusted archives.

Keep zeros and repeats. Order does not matter. Use unpadded decimal counts with + between blocks. The limit is 1,024 entries, 4,096 characters and a total of 2^53 − 1 bytes. A line has no filename or tensor values but sizes can disclose dimensions. Preview the optional note before sharing. It includes positions, counts, the first difference if any and a command. Pick a fresh reference for each batch. Identical block sizes say nothing about keys, shapes, values or sharing.

## 这道题怎么来的 · Origins

[PyTorch 论坛里的一次求助][forum]比较了同形状、同类型的两个文件。[Pillar 的报告][pillar]提到了按批导出的特征。这里换成 16 张自制灰度图，一张一张涂黑，逐字节比对前后两次保存。共享存储的机制见 [PyTorch 的序列化说明][view]。

[Two files with the same shape and type][forum] and [a batch of saved features][pillar] motivated this experiment. We test with our own images and change one input at a time. The [PyTorch serialization notes][view] explain why a saved view can retain its entire storage.

[forum]: https://discuss.pytorch.org/t/large-disk-usage-for-some-torch-tensors-200mb-vs-4mb-with-same-shape-and-dtype/195893
[pillar]: https://github.com/YalaLab/pillar-pretrain/issues/12
[view]: https://docs.pytorch.org/docs/stable/notes/serialization.html#saving-and-loading-tensors-preserves-views
