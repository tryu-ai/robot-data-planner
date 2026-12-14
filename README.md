# Can It Ship?

**How many robot demonstrations can you actually deliver, and what is the cheapest way to fill the remaining order?**

[Play for 15 seconds](https://tryu-ai.github.io/robot-data-planner/#en) · [Plan an order](https://tryu-ai.github.io/robot-data-planner/#plan-en) · [See the study](https://tryu-ai.github.io/robot-data-planner/#study-en) · [Trial Ledger](https://tryu-ai.github.io/robot-data-planner/terms/index.html#en) · [中文](README.zh.md)

**Received a LeRobot v3.0 folder?** [Check frame counts and file boundaries locally](https://tryu-ai.github.io/robot-data-planner/receipt/). See why a delivery can have three totals. Locate the rows and save a review note without raw records. [Offline page and CLI](receipt/README.md) · [145 complete snapshots and 13 more](receipt/study/README.md)

**Have just one SO-101 dataset?** [Find public candidates from one header, offline](https://tryu-ai.github.io/robot-data-planner/merge/#find). Try a real example with 13 other header matches and 25 separate camera leads. See the [128 public references and two new samples](merge/study/find/README.md).

**Working with LeRobot v3.0?** [Compare headers before pulling videos](https://tryu-ai.github.io/robot-data-planner/merge/). Group up to 24 local files or check public repos on request. See the [offline tool and CLI](merge/README.md) and a [replay of 3,936 metadata comparisons](merge/study/README.md).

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

Original code and docs under [Apache 2.0](LICENSE). Source credit, modifications and separate terms in [NOTICE](NOTICE) and [OpenMDW 1.1](LICENSE.OpenMDW-1.1). Developed with AI assistance.
