# What survives two delivery caps?

This is a study of counts, then an illustrative purchasing problem. No buyer is claimed. A real supplier [describes per-home and per-collector concentration limits](https://about.avala.ai/coverage). That public example motivates studying two caps. It does not establish our percentages, axes, prices, willingness to pay or the prevalence of these rules.

## Stock and protocol

We used [NVIDIA Cosmos3-DROID, pinned revision](https://huggingface.co/datasets/nvidia/Cosmos3-DROID/tree/5c11a20accb11497270a5247a7f1e66ad04c956c), based on [Khazatsky et al., DROID](https://arxiv.org/abs/2403.12945). This conversion [reports different totals](https://huggingface.co/datasets/nvidia/Cosmos3-DROID/blob/5c11a20accb11497270a5247a7f1e66ad04c956c/README.md) from RLDS and the paper. The population is defined by the pinned metadata alone.

[The local plan](plan.md) came after inspection of the data card and one successful shard, before aggregation across the six shards. [Its hash](plan.sha256) is a consistency check without independent timestamp. The 65,000 example is [exploratory](followup.md). Prices were added later as a software example.

[Extraction](extract.py) reads episode IDs, indices and lengths. Two info files and six episode metadata shards are pinned by [byte count and hash](sources.json). Indices cover the expected intervals without repetitions, episode keys are unique across outcomes and lengths positive. Frame and episode sums match both published splits. No video or action arrays required.

Take the first path component as origin and the calendar string in the path as day. Replace each with a sorted code. A day spans all origins sharing that date string, without time zone conversion. A folder is a grouping label. It does not verify site, country, operator, scene, session or collection rights. The 13 labels and 257 dates give [575 occupied cells](inventory.csv). Success and failure describe task outcome. For this exercise **all** 57,639 successes and 14,268 failures are treated as eligible.

## Prespecified result

Treat episodes as indivisible equal units. A source can account for at most 20% and a date at most 1% of the final selection. Fractions are rounded down.

| Calculation | Episodes | Why |
| --- | ---: | --- |
| Stock | 71,907 | All records assumed eligible |
| Day alone | 70,402 | Other cap set to 100% |
| Source alone | 65,102 | Other cap set to 100% |
| Caps frozen at original volume | 65,554 | Fails its own final limits |
| Both on selected quantity | **63,422** | [One feasible solution](stock-only.csv) |

The restrictions leave out 8,485 episodes, about 11.8% of stock. The interaction beyond the smaller separate maximum is 1,680 episodes, 2.34% of stock. This exceeds the 1% threshold set in the plan. Dividing the 22,412,712 frames by 15 frames per second gives 415.050 hours. Treating frames as fully divisible across episodes, the maximum is 19,697,173 frames or 364.762 hours. The latter is an optimistic duration bound, separate from the episode analysis.

| Unit | Outcome | Both at 20% and 1% | Gap beyond smaller separate maximum | Positive gaps out of 40 | Gaps ≥ 1% of stock | One-pass selections violating final caps |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Episodes | Both | 63,422 | 1,680 | 6 | 5 | 28 |
| Episodes | Success | 48,065 | 1,356 | 7 | 7 | 31 |
| Episodes | Failure | 12,658 | 0 | 3 | 3 | 30 |
| Frames | Both | 19,697,173 | 1,041,884 | 6 | 3 | 32 |
| Frames | Success | 15,794,962 | 978,493 | 5 | 4 | 32 |
| Frames | Failure | 3,203,667 | 0 | 3 | 3 | 30 |

All [240 settings](sweep.csv) count the same population under different assumptions. They are not independent samples. In 34 of 40 all-episode settings the tighter separate maximum worked. Failure episodes show **zero** extra loss at the primary caps. This is a census calculation under chosen rules and does not estimate frequency in actual orders. No confidence intervals or claims of buyer savings follow.

## Proof of capacity

For a proposed final count `k` and percentages in basis points `p,q` use `f(k)=floor(k p / 10000)`, `g(k)=floor(k q / 10000)`. Build an integral network from source to origin nodes with capacity f, across observed cells with their stock as capacity, and then from date nodes to sink with capacity g. The exact count is possible if the maximum flow `F(k)` reaches k. Discard excess flow if necessary.

Do not binary search for feasibility. At exactly 50% across two sources, 8 can be possible while 7 fails because of rounding. Every cut with a source gates, b date gates and c units in the remaining cells gives a necessary condition for every possible size x.

```text
x ≤ a f(x) + b g(x) + c
```

Start at total stock. If the flow is insufficient, smaller sizes cannot exceed this flow because capacities are nondecreasing. Also, if `10000 − ap − bq > 0`, any feasible size is at most `floor(10000 c / (10000 − ap − bq))`. Descend past any sizes still failing that cut. Recompute the flow. The first feasible size is optimal. [Code](flow.js) verifies the selected cells, both marginals and the cut capacity. The primary [trail](study.json) is short.

| Candidate | Origin limit | Day limit | a | b | c | Flow | Next |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 71,907 | 14,381 | 719 | 1 | 5 | 47,578 | 65,554 | 63,435 |
| 63,435 | 12,687 | 634 | 1 | 6 | 46,934 | 63,425 | 63,422 |
| 63,422 | 12,684 | 634 | 1 | 6 | 46,934 | 63,422 | 63,422 |

## What to collect next

At the fixed target T, stock can contribute min(T,F(T)). At 65,000, source S12 provides at most 13,000. Other sources on D080, D200, D202, D218 and D219 give at most 3,250. Everything outside this row and these columns holds only 47,578. The sum is 63,828. [The order](with-top-up.csv) attains it. Adding 586 from S08 on each of two fresh days gives exactly 65,000. This beats the simple subtraction by 406. A single day cannot handle more than 650 additions.

For a flexible date plan, existing origins need enough aggregate spare capacity. New days must allow at least one unit each. Fill origin slack across as many fresh days as needed. In the site/collector variant, unused capacity must suffice on both axes and any pairing between existing groups must be available. These assumptions make the count lower bound attainable. [The planner](order.js) checks the proposed allocation. A failure here can sometimes be resolved by introducing new groups as offers.

### Bounded offers

The [price example](quotes.csv) uses independent offers. [The algorithm](offers.js) adds positive integer price edges and zero incremental cost stock edges to the fixed-size network. It finds shortest augmenting paths with residual reversals and node potentials, then sends blocking flow at the current marginal price. All residual arcs must have nonnegative reduced cost at exit. This excludes any cost-improving circulation for the same flow. It verifies capacity, totals and cost with integer arithmetic. No purchasable order is exported on shortfall or if the guard of 5,000 price phases is exceeded.

An independent price bound is easy here. From the same cut, at least 1,172 units have to come from outside S12 and the five old dates. At most 650 of these have price 3, at most 260 price 4 and the rest cost at least 5. The [allocation](purchase.csv) spends exactly `650×3 + 260×4 + 262×5 = 4,300` and none on the cheapest row.

The [tests](tests/check.cjs) include another example with one stock unit S1/C1 and an order of two under 50% caps. One S2/C2 unit costs 10. An S1/C2 unit and S2/C1 unit together cost 2. The cheaper option leaves stock idle. Price and purchase count are different objectives.

## Reproduction

For the offline page use a browser. For the numerical study use Node and the bundled counts. The optional exact cross-check needs Python and NumPy. Optional packages for extracting metadata, a solver comparison, preview and clean Chrome tests are pinned in [requirements.txt](requirements.txt). Tested with Node 26 and Python 3.14.

```sh
node --test tests/check.cjs
node study.cjs
python build.py --check
python verify.py
python tests/browser.py
```

`node study.cjs --write` rebuilds all computed tables from `inventory.csv`. `python build.py` regenerates the site. `python tests/cover.py` makes the preview using installed Chrome and Pillow. To recheck the raw inputs, use `python extract.py ../metadata-cache --fetch`. This downloads approximately 378 MiB of metadata via curl, verifies hashes and compares with the published aggregate. Omit `--fetch` to use an existing external cache. Only add `--write` to regenerate the stock table.

[verify.py](verify.py) independently enumerates all 8,192 origin subsets. For a chosen subset and number of date gates, take the largest incident day volumes out of the stock term. For a fixed count of origin and day gates retain the lowest remaining stock. Every candidate has a residue modulo `10000 / gcd(10000,p,q)`. Within one residue each cut gives a linear bound on an integer. Intersect those bounds and compare maxima across residues. All 240 maxima and marginal comparisons agree. It also checks the 65,000 stock bound. Separate small tests exhaust subsets in 1,200 inventories and 1,000 price cases.

### An imperfect comparison

`python solver_comparison.py` runs a different formulation with one integer variable per occupied cell plus a total. Using SciPy 1.18.1 MILP, presolve enabled and relative gap zero, all returned feasible solutions but four reported maxima below the exact result in our run. All four involved frames. Different builds can give different outputs. We use the integer cut proof above as the reference and make no claim about the solver's cause.

| Outcome | Source cap | Date cap | Cut proof | Solver witness |
| --- | ---: | ---: | ---: | ---: |
| Success | 25% | 1% | 16,978,149 | 16,978,148 |
| Failure | 10% | 2% | 1,746,011 | 1,746,003 |
| Failure | 10% | 5% | 1,746,011 | 1,746,003 |
| Failure | 10% | 100% | 1,746,011 | 1,746,003 |

See [NOTICE](NOTICE) for source attribution. No real customer data, training outcome or market price used.
