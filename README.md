# Robot Data Planner

**Check a LeRobot v3.0 dataset before downloading videos, accepting a delivery or starting a training run.** The examples open in a browser. Local checks need no account or upload.

[Open the tools](https://tryu-ai.github.io/robot-data-planner/#tools-en) · [中文](README.zh.md) · [Collection planner](#planning-a-collection)

**[Why does step 74 go back to frame 0?](https://tryu-ai.github.io/robot-data-planner/overlap/)** Pick 53067. Same starting labels, no padding, yet all 33 action windows differ between two directories. Try 52984 next. [Check your own data](overlap/window/START.md)

**[Why did three training episodes take 35 batches instead of 10?](overlap/README.md)** On a fixed DROID snapshot, training ID 52973 picked up all 632 frames of validation ID 53014 in two motion fields. [Check your IDs offline](https://tryu-ai.github.io/robot-data-planner/overlap/droid-split.zip) · [Scan another dataset](overlap/episode_overlap.py)

**[How can an extra copy save memory?](https://tryu-ai.github.io/robot-data-planner/ram/copy/)** Peak host memory fell from 61.5 to 36.8 GiB in [one user’s training comparison](https://github.com/NVIDIA/Isaac-GR00T/issues/847#issuecomment-7763080638). Try overlapping windows to see when copying costs more. [Check a PyTorch save plan](https://tryu-ai.github.io/robot-data-planner/ram/copy/#mine) · [Already saved? Compare two .pt files](https://tryu-ai.github.io/robot-data-planner/ram/copy/frame10/?lang=en#check)

**[How can 95 frames hold 960?](https://tryu-ai.github.io/robot-data-planner/ram/)** A NumPy or PyTorch queue can hold whole video batches through a few views. [Check two groups of frames](https://tryu-ai.github.io/robot-data-planner/ram/#local) with [one Python file](ram/framehold.py). [Reproduce the run](ram/study/).

**[One frame over, two seconds back.](https://tryu-ai.github.io/robot-data-planner/windows/)** In a public 106-step sample, a 30-frame grid gives 265 passing clips. Keep them all to reach 269 or [replace 23 to reach 279](https://tryu-ai.github.io/robot-data-planner/windows/#step-72). [Review loads](windows/examples/review.csv) · [Source and sensitivity](windows/study/).

[**Where does your MP4 cut start?**](https://tryu-ai.github.io/robot-data-planner/receipt/cut/) · Two clips are both two frames too long. A starts early. B ends late. [Check your files](https://tryu-ai.github.io/robot-data-planner/receipt/cut/#check) or [run a local batch](receipt/cut/README.md#lerobot).

[**Try the three-minute exercise**](https://tryu-ai.github.io/robot-data-planner/receipt/locate/lab/) · Two files can each have the right row count while pointing to the wrong episodes. Includes a printable lesson and two tiny Parquet samples. [See the public case](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#id-807).

**[Which file holds episode 3?](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#before-3)** The same 377 frame files. After [one upstream index change](https://huggingface.co/datasets/lerobot/libero/commit/a1aaacb7f6cd6ee5fb43120f673cebb0cfea7dd4), the number of episodes found in their listed files went from 3 to 1,693. [Switch revisions](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#after-3) · [Reproduce it](receipt/locate/study/README.md)

[![Same 377 frame files. One index changed. Look up any ID.](receipt/locate/cover.png)](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#before-3)

| What do you have? | What can you learn? | Go straight to it |
| --- | --- | --- |
| Frame flags, gaps or a supported Parquet file | How many continuous clips fit without redoing reviewed work? | [Move one frame](https://tryu-ai.github.io/robot-data-planner/windows/) · [Use your table](https://tryu-ai.github.io/robot-data-planner/windows/#mine) · [CLI](windows/) |
| An export pipeline or editor | Can it lose pictures even with the right count, start and end? | [Test two 30 fps routes](https://tryu-ai.github.io/robot-data-planner/receipt/cut/#test) · [CLI](receipt/cut/#test-a-transcode) |
| A source MP4 and an episode clip | Which source frames made the cut? Does timing agree? | [Compare](https://tryu-ai.github.io/robot-data-planner/receipt/cut/#check) · [Verify decoded frames](receipt/cut/) |
| An episode ID or frame files | Which file and rows hold that ID? Does the listed path agree? | [Look up LIBERO](https://tryu-ai.github.io/robot-data-planner/receipt/locate/) · [Check my copy](https://tryu-ai.github.io/robot-data-planner/receipt/locate/#own) · [CLI](receipt/locate/README.md) |
| One `meta/info.json` | Which of 128 public references match the fields checked? Why do the rest differ? | [Find candidates](https://tryu-ai.github.io/robot-data-planner/merge/#find) · [Compare up to 24](merge/README.md) |
| A `meta/` directory, optionally `data/` | Do IDs, lengths and positions agree? Do frame files report the rows the index says they contain? | [Check my files](https://tryu-ai.github.io/robot-data-planner/receipt/#own) · [CLI](receipt/README.md) |
| A header and frame tables | Where do readings stay at exactly zero? Did the same-named action change in the longest run? | [Replay the public case](https://tryu-ai.github.io/robot-data-planner/motion/) · [CLI for larger files](motion/README.md#local-cli) |

## Three ways a quick check can miss something

**Both video clocks look right.** In [our export of 51 simulated episodes](receipt/cut/study/), all 102 camera clips started at time zero with regular spacing. Both views started one picture early for 23 episodes. This measures one export on a fixed sample.

**The total matches.** In [this invented example](https://tryu-ai.github.io/robot-data-planner/receipt/#files), the header says 400 frames. The index agrees. Even the sum of the file counts agrees. One file is 40 rows short, the other 40 over. The delivery check compares each file and can save a review note without the raw records. [What happened in public snapshots](receipt/study/README.md)

**A reading was nonzero at least once.** In a public folding dataset, 39 episodes have at least 300 consecutive zeros on left joint 6. Checking only for entirely zero episodes finds 21. [See the other 18](https://tryu-ai.github.io/robot-data-planner/motion/) and [why an apparently good shortcut failed on a separate sample](motion/study/README.md). Credit to [the original r/ROS post](https://www.reddit.com/r/ROS/comments/1yhnwlz/a_dropped_encoder_got_recorded_as_00_instead_of/) for pointing out the episode ranges. No physical cause is inferred.

### Quick start

Open any example above, or download the repository, extract it and open `index.html`. The main page links to the bundled offline tools. For an individual checker, save its standalone HTML from the tool’s page. Serving pages, following links or choosing public lookups makes network requests. The local checkers do not transmit recordings, alter files or track usage. Use a stable trusted copy. The browser may describe folder permission as an upload.

With Node.js 20+ available, check a local copy from the repository root.

```sh
node receipt/check.cjs path/to/dataset/meta
node receipt/check.cjs path/to/dataset/meta path/to/dataset/data
```

The second command reads the episode indexes plus frame-file markers and footers. Exit codes are 0 for counts aligned within scope, 1 for review and 2 for incomplete. Equal counts cannot establish frame order or unique contents. [More limits and tests](receipt/README.md)

If you find a discrepancy, please share only a **small invented example** in [Issues](https://github.com/tryu-ai/robot-data-planner/issues) with expected and observed counts. Keep originals, logs and sensitive details off public threads.

## Planning a collection

[15-second puzzle](https://tryu-ai.github.io/robot-data-planner/#en) · [Plan an order](https://tryu-ai.github.io/robot-data-planner/#plan-en) · [Explore 71,907 episodes](https://tryu-ai.github.io/robot-data-planner/#study-en) · [Trial Ledger](https://tryu-ai.github.io/robot-data-planner/terms/index.html#en)

**Paid by the accepted hour?** Compare two rules on the same recordings. Check costs and the cash gap before the first receipt in the [offline ledger](terms/README.md). Explore how the choice of rule changes eligibility across [50,592 public judgments](terms/STUDY.md).

![Eighty individually eligible clips and two share caps](preview.png)

Take 80 individually eligible clips. Limit each site and each collector to 40% of the final batch. Each condition alone allows 66. Together they allow **zero**. In [this tiny stock table](tiny.csv) every record comes from S3 or C1. Their combined allowance covers at most 80% of any positive batch. Ten strategically placed clips can make a batch of 50 possible.

Use the [single HTML file](index.html) offline or run the CLI. No account, dependencies, video, keys or server needed for planning. No telemetry. Use only authorized aggregates and made-up aliases. A hosted visit has normal hosting logs. The app sends no file contents and makes no further requests during calculation.

## Before promising a batch

1. **Offer a quantity.** Find the maximum deliverable from existing stock under two share caps on the final selection. Export a feasible allocation.
2. **Price a specific order.** Check the exact requested quantity. See how much old stock can contribute at that size. Calculate the minimum additional eligible units under flexible capture assumptions.
3. **Buy within actual limits.** Give a price and a capacity for each offered combination. Re-optimize the entire order, including existing stock. Download a minimum-cost allocation or see the shortfall. Buying *more* can be cheaper if it avoids an expensive combination.

For example, the [DROID conversion](https://huggingface.co/datasets/nvidia/Cosmos3-DROID/tree/5c11a20accb11497270a5247a7f1e66ad04c956c) contains 71,907 episodes. Assume all are eligible. Give a source folder at most 20% and a recorded day at most 1%. Maximum now is 63,422. For a 65,000 order the caps increase. Now 63,828 old episodes can count, so the minimum purchase is **1,172**. The target was chosen after seeing stock results. These terms, orders, prices and additions are invented.

| Add 1,172 eligible episodes | Largest batch |
| --- | ---: |
| No addition, for reference | 63,422 |
| S12 over two fresh days | 63,422 |
| S08 on one fresh day | 64,285 |
| S08 over two fresh days | 65,000 |

The [four demo offers](quotes.csv) include one at a unit price of 1. The cheapest plan [buys none from that row](purchase.csv). It uses 650 at 3, 260 at 4 and 262 at 5. Total 4,300 price ticks. No real purchase or market price implied.

## Bring a CSV

Use [example.csv](example.csv) or [tiny.csv](tiny.csv). Count only individually eligible, independent, equally weighted records. A single header determines the planning model.

| Stock header | Example | New units without price quotes |
| --- | --- | --- |
| `origin,day,units` | `S1,D4,30` | Existing origins on fresh days, with no throughput limit beyond the caps |
| `site,collector,units` | `S1,C4,30` | Any existing site paired with any existing collector |

Use uppercase aliases with 1–6 digits, one row per pair, positive integer counts, UTF-8, no quotes or spaces. Up to 1 MB, 30,000 cells, 1,800 combined groups and a billion total units. IDs are literal. `S1` and `S01` differ. Choose percentages from 0.01 to 100 with at most two decimals. Select a positive integer target up to a billion.

For prices, use [quotes.csv](quotes.csv) or [tiny-quotes.csv](tiny-quotes.csv).

| Header | Example | Meaning |
| --- | --- | --- |
| `origin,day,limit,ticks` | `S1,N2,80,5` | Up to 80 more from S1 on new day N2 at 5 per unit |
| `site,collector,limit,ticks` | `S1,C3,50,3` | Up to 50 more from the S1 and C3 pair at 3 per unit |

Quotes can introduce new origins, sites or collectors. Match aliases consistently. `N1` etc. denote new days only. Each row is independent, divisible into whole units and additive, **even for identical pairs**. Do not list duplicated supply or overlapping alternatives. Use a single integer price unit, e.g. cents. Prices 1 through 999,999. Row limits 1 through a billion. Up to 1,000 rows and 64 kB, within the same 1,800-group limit including stock. Stock costs zero extra.

## CLI

Tested with Node 26. Use `node plan.cjs STOCK FIRST_PERCENT SECOND_PERCENT TARGET [MODE]`.

```sh
node plan.cjs tiny.csv 40 40 50
node plan.cjs example.csv 20 1 65000 --stock
node plan.cjs example.csv 20 1 65000 --plan
node plan.cjs example.csv 20 1 65000 --quotes quotes.csv
node plan.cjs example.csv 20 1 65000 --buy quotes.csv
node plan.cjs example.csv 20 1 65000 --proof
```

- Default gives a JSON summary. `--stock` exports the stock-only maximum. `--proof` outputs its cut trail. `--plan` exports a flexible minimum-volume top-up if possible.
- `--quotes FILE` checks the order with offers and prints JSON. `--buy FILE` exports a feasible lowest-cost allocation. `line` counts from 2 in the corresponding input. Unfillable plans fail closed.
- Status is based on **original stock** in every mode. 0 means it fills the exact order. 1 means more units are needed, including when a valid plan is printed. 2 means an input, computation or requested export failed. With `--quotes` inspect `fulfilled` before quoting a price.

[Study, independent checks and reproduction](STUDY.md) · [Original plan](plan.md) · [Exploratory follow-up](followup.md) · [All 240 settings](sweep.csv)

## Limits and feedback

Two caps only. The output does not test quality, rights, yield, learning value, identity, lead time or buyer acceptance. No minimum order, shared budgets, tiered discounts, setup cost, supply uncertainty, overlapping categories or whole-clip hours. Always recheck inputs and feasibility against actual terms. The app never places orders.

If real delivery rules break these assumptions, a tiny **invented** counterexample, expected result and the decision it changes would be useful in [Issues](https://github.com/tryu-ai/robot-data-planner/issues). Please keep business data, prices, personal identifiers and contracts out of public reports.

For papers and courses, cite [the software](CITATION.cff), the exact revision used and the original datasets. Reproduction notes cover [3,936 header comparisons](merge/study/README.md), [the 128-reference finder](merge/study/find/README.md), [index counts](receipt/study/README.md) and [ordered frames](motion/study/README.md).

Original code and docs under [Apache 2.0](LICENSE). Source credit, modifications and separate terms in [NOTICE](NOTICE) and [OpenMDW 1.1](LICENSE.OpenMDW-1.1). Developed with AI assistance.
