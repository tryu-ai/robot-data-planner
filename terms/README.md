# Trial Ledger

[Open the calculator](https://tryu-ai.github.io/robot-data-planner/terms/#en) · [Study review changes](https://tryu-ai.github.io/robot-data-planner/terms/#study-en) · [中文](README.zh.md) · [Plan new collection](../README.md)

**Can a profitable pilot run out of cash before the first receipt?** Try the six-day example. Toggle the acceptance rule. Move the payment delay from 14 days to 2. Which problem disappears?

![A hypothetical robot data order with a positive contribution and a cash gap](preview.png)

## Run it privately

Open [index.html](index.html) locally. No external scripts, storage or requests during calculation. The hosted version has normal web hosting logs. To work offline, save the HTML from the repository. Share only invented examples in public.

The [example](example.csv) is fictional. One currency throughout. Six days of 60 paid team hours each. Revenue of 40 per accepted hour, labor 20 and other listed cost 4 per paid hour, upfront expense 600 and 5,000 cash available. Paid time is 360 hours. Recorded time is 324. Rule A accepts 252 hours and B accepts 198. They agree to accept 171. **81 hours drop out and 27 re-enter**. The difference in eligible revenue is −2,160.

| Six days | A | B |
| --- | ---: | ---: |
| Direct costs | 9,240 | 9,240 |
| Revenue | 10,080 | 7,920 |
| Contribution | +840 | −1,320 |
| Price per accepted hour to cover costs | 36.67 | 46.67 |
| First shortfall at 14 days | Day 4 | Day 4 |
| Maximum additional cash needed at 14 days | 4,240 | 4,240 |
| Maximum delay covered by the buffer, up to 365 days | 2 | 2 |

This illustrates the difference between paid attendance, recorded time and accepted hours. That distinction is also described in [a report interviewing operators](https://www.jiemian.com/article/15322425.html). No real order, wage recommendation or industry conversion rate is assumed.

## CSV

```csv
day,paid_min,recorded_min,old_min,new_min,both_min
1,600,540,420,330,280
```

One row per disjoint batch. Day is relative, 1–3,650. Group all rows of a day before paying or collecting. Count paid attendance, unique recorded time, A-accepted time, B-accepted time and time accepted by both **on the same intervals**, in whole minutes. If using one rule, repeat its accepted value for the last three columns. If using two, measure their actual intersection. Both rules apply to the same recordings. The union must fit within recorded minutes, and recorded within paid minutes. Deduplicate concurrent cameras and repeated intervals first.

The same table with all five `_min` suffixes changed to `_sec` uses **whole seconds**. See [seconds.csv](seconds.csv). The [browser reducer](cuts.js) also reads [cuts.csv](cuts.csv) directly. Use the header `day,batch,paid_s,recorded_s,rule,start_s,end_s`. Every batch is one timeline. Use an alias B1 through B999999 and repeat its day and lengths consistently. Mark accepted segments A or B, including the start and excluding the end, within the recording. The reducer merges overlaps for each rule and computes the actual intersection. A batch with nothing accepted has one `none,0,0` row. Every other batch needs an A or B row. Exporting the resulting stock of seconds discards batch aliases and cut points.

UTF-8, exact unquoted header and nonnegative whole numbers, paid time positive. Up to 500 kB, 5,000 rows and ten million paid minutes or 90 million paid seconds. One nonnegative rate per field for the whole schedule. Accepted price must be positive. Rates at most 100,000 per hour. Upfront cost and available cash at most 100,000,000 each. Use at most two decimals. The app can export [daily outflows and receipts](timeline.csv) or print a one-page review.

## What the calculation means

- Pay setup on day 0. Each workday pay all labor and other listed costs before collecting any receipts due that day. Revenue for a day is received in full after the common delay, from 0 to 365 calendar days. Include all waiting, review and invoice time. A contract with a single end-of-project payment or variable milestones needs a different schedule.
- Contribution is eligible revenue minus the listed direct costs across all work. It excludes any unlisted overhead, taxes, interest, cancellation, defaults and disputes. Zero is break-even. Estimated project balance starts at zero. Available cash adds the specified buffer.
- Peak cash needed is the greatest cumulative deficit before a day's receipts, including setup. A shortfall is the amount beyond the buffer. Exactly zero available is allowed. The latest covered delay asks only whether cash is sufficient. A money-losing project can pass that test. With nonnegative receipts, postponing collection never improves the minimum balance.
- Multiply integer minor units by whole minutes or seconds. Retain sixtieths or 3,600ths of a minor unit until display. Positive and negative ties display away from zero. Price to cover direct costs rounds up to the next minor unit. With positive cost and zero accepted minutes there is no finite break-even price. No guarantee of net income, contracting terms or available credit.

## Separate public study

[What changes when the review rule changes?](STUDY.md) For one series of 50,592 model-generated judgments, using a score threshold instead of a keep flag changes the hypothetical sign of contribution for 91 of 954 eligible groups at a 60% break-even point. In a separate illustration using the same held-out work, increasing the pilot from five to ten corrects 19 decisions but reverses 15 correct ones. These are dataset-level calculations on weak labels. No real customers, financial outcomes or human approval labels.

```sh
node --test tests/check.cjs
python -m unittest discover -s tests
python build.py --check
python tests/browser.py
```

[Source and license](NOTICE) · [Apache 2.0](../LICENSE). Developed with AI assistance.
