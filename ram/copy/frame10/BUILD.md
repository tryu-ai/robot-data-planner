# Rebuild the offline page

Open `frame10.html` directly. The button at the top right switches between English and Chinese. Try changing frame 1, changing frame 10, and leaving the entire sequence alone. The comparison uses a fixed, already verified set of synthetic archives. To check local files, use the first foldout. The local reader only checks the ZIP directory.

## Recreate the page

From this folder with Python 3.10+ and CPU-capable PyTorch installed, run these commands. Choose a new output file and empty destination name.

```sh
python verify.py --page another.html
python experiment.py --write samples
python where.py samples
```

`verify.py` starts with `frames.gray`, checks PyTorch output against `measured.json` and calls `where.py` to locate all differing bytes. It only writes the page after those checks pass. The page stores each baseline followed by XOR differences from that baseline. It uses DEFLATE compression, base64 and native browser APIs. After opening the page, every recovered archive is checked against its own SHA-256 and all pixel and byte differences are recounted before any answers are enabled. A matching set of synthetic archives is required for a rebuild. A different Python, PyTorch or compression library can change the output. The included results used PyTorch 2.8.0, 2.9.0 and 2.15.0 on CPU.

To exercise the UI offline with Playwright and its installed browsers, use

```sh
python test_blocks.py
python test_page.py frame10.html --examples samples --widths 320 390 842 1280
```

`test_blocks.py` needs only the standard library. Its small ZIP fixtures exercise the directory layout and cannot be loaded as tensors. At width 320 the browser test also picks a reference, saves the note with filenames shown, compares another batch without its original, and checks invalid or oversize input and clearing.

To use an installed Chrome add `--channel chrome`. An optional local copy of axe-core can be supplied with `--axe path/to/axe.min.js`. No browser modules are needed to open the page itself.

## 离线重做

浏览器直接打开 `frame10.html`。改第一帧、改第十帧和保持原样，各试一次。想查自己的文件，展开第一项，选自己用 `torch.save` 写的普通文件。只会检查 ZIP 目录。文件大小相符，也得在原程序复核张量形状、数值和存储共享关系。

本目录用 Python 3.10+ 和能在 CPU 运行的 PyTorch。第一条命令在临时目录重跑全部实验，核对文件摘要和每一个差异的位置，再构建新网页。第二、三条留下一份样本，分项统计字节差异。运行环境会影响 ZIP 文件头和网页压缩结果。网页会先解压，再逐个复原并核对全部 54 份内置文件。输入图像自制。`README.md` 注明了每种保存条件和两个检查命令。

原始大小示例

- 整批存储 460,800 B，归档 462,214 B。
- 单帧存储 28,800 B，归档 30,214 B。
- 同样的第十帧，改动第一帧后两份整批归档相差 28,522 个字节。28,493 个在图像存储区内，13 个在序列化编号里，16 个在 ZIP 的 CRC 校验字段。读回的第十帧没有像素变化。
