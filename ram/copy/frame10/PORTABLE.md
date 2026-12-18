# A copy for your next batch

Open `index.html`. Try an answer or expand **Check my .pt files**. After the comparison, save the offline page. Open that single `frame10.html` on another computer. All 54 archives are still there, along with the local checker and a smaller ZIP of just the experiment scripts, frames and records.

打开 `index.html`，猜一次或点“查自己的 .pt”。对照后保存整页，把一个 `frame10.html` 带到另一台电脑，直接打开就能重做和检查下一批。另存的 `frame10.zip` 是 Python 实验材料。要沿用本次比较的分块大小，请单独留下参照数字。网页保留下载时选择的语言。文件名、输入、作答和检查结果均不会写入副本。

## Comparing two files

Open `index.html#check`. Pick two files in one operation. If the storage totals match but the block sizes differ, you might see 60 + 132 B beside 64 + 128 B. In a bigger batch the top panel shows a pair of examples. The full breakdown is below. The first and last files are not automatically good or bad. Select a known reference to compare each file against it. Matching counts do not check tensor shapes or values.

打开 `index.html#check`，一次选两份文件。两份总量相同，分块也可能有差别，比如 60 + 132 B 和 64 + 128 B。批量选取时，上面先举两份对照。展开明细能看每份。知道哪份正常就选它作参照。存储大小对得上，仍要回到原程序核形状和内容。

## Rebuild

The original single page is `frame10.html`. Follow [BUILD.md](BUILD.md) for its CPU experiment. To add the download buttons, from this directory run the following command with Python 3.10+.

```sh
python portable.py frame10.html check.html
```

The result should match `index.html` byte for byte. Only this outer page has the two download links. It contains a fixed snapshot of the original page. Switching languages changes just the default language in the copy. The renderer reads no user files other than the standalone page you provide and its own CSS. The browser does not copy its live document.

To test with Python Playwright, install its three browsers and run the following commands. Use `--channel chrome` with the last three commands to run installed Chrome instead of Chromium. Add `--axe path/to/axe.min.js` to the page test for the optional accessibility checks.

```sh
python test_blocks.py
python test_pairs.py index.html
python test_page.py index.html
python test_portable.py frame10.html index.html
```

Everything in this folder except the local output of your commands ships under [Apache 2.0](LICENSE). See [NOTICE](NOTICE).
