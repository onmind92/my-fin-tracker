# Can context improve expense anomaly detection?

The [follow-up study](ml/README.md) tests Isolation Forest and Local Outlier Factor on fresh seeds and varies the injection rate.

This offline benchmark asks whether time of day and time since the previous purchase help three statistical methods identify injected anomalies at a common validation alert budget. It uses only Python's standard library. The command accepts no input dataset, never connects to the tracker and cannot write to a ledger.

## Reproduce from the repository root

Use CPython 3.12 or 3.14. On Windows use the full interpreter path if Python is missing from PATH.

```bash
python -m unittest -v research.test_research
python -m research
```

The second command regenerates the outputs below under `research/output/`. Choose another directory with `--output PATH`. Use an empty directory for independent runs. The command replaces files with matching names. CI compares the generated summary with [the published report](results.md), including hashes of both CSV files for every seed.

| File | Meaning |
| --- | --- |
| `<seed>/expenses.csv` | Ordinal ID, split, synthetic owner, UTC timestamp, category and integer kopecks |
| `<seed>/labels.csv` | Same ID and normal, spike, night or repeat label |
| `<seed>/metrics.json` | Protocol version, seed, injection rate, budget, row counts, digests, thresholds and test metrics |
| `results.md` | Per-seed sample sizes, aggregate test results and CSV fingerprints |
| `average-precision.svg` | Paired scores on each seed, regenerated and checked against the committed chart in CI |

Use the seed and row ID together as a join key for auditing. Neither the ordinal ID, split name nor label is an input feature. All rows are expenses in RUB. This deliberately narrow dataset has no income, transfers, personal identifiers or account balances.

## Fixed protocol v1

The pilot used seeds 11, 23, 37, 53 and 71. It revealed a simulator artifact. Ordinary transactions had minute resolution while copies had second resolution. The final generator uses second resolution throughout and varies the copied purchase and delay. The pilot is excluded from all reported results.

The five evaluation seeds are **101, 103, 107, 109 and 113**. Each simulation spans 300 days starting on 2025-01-01. It follows eight fictional owners over time. Separate pseudo-random streams generate ordinary spending and interventions for each split.

| Period | Days | Use |
| --- | ---: | --- |
| Train | 1–180 | Fit location and spread estimates on ordinary expenses |
| Validation | 181–240 | Select one threshold per method and feature set using unlabeled scores |
| Test | 241–300 | Freeze thresholds and measure outcomes against hidden labels |

The [generator](synthetic.py) samples 2–5 expenses per owner per day, with owner and category scales, a weekend effect for entertainment and occasional high ordinary spending. Five percent of timestamps use the whole day. The rest fall between 07:00 and 22:00 UTC. These choices represent hypotheses about spending and have no empirical calibration.

In validation and test, round 2% of the number of expenses to the nearest integer and choose that many distinct owner-days uniformly without replacement. Replace one event on each selected day. Cycle through the following classes in random owner-day order so their counts differ by at most one.

- **Spike** multiplies an expense by a factor drawn uniformly from 1.8 to 4.
- **Night** moves an expense into 00:00–03:59 UTC and changes its minute.
- **Repeat** replaces a later expense with a copy of the preceding purchase after 15–300 seconds, capped at the end of the day. Only the copy is labeled.

Re-sort by timestamp after injection. The labels describe the intervention. High ordinary amounts, short intervals and genuine night purchases can overlap injected examples. No labels indicate fraud.

## Features and scoring

The [scoring module](baselines.py) fits all references on the training prefix. The **amount** condition scores the natural logarithm of positive kopecks against a separate reference for each owner and category. Logarithms turn a multiplicative increase into an additive difference. All benchmark owners and categories have a training history.

The **context** condition takes the maximum of three one-sided scores. The additional channels share their respective training references across owners.

1. The amount score above.
2. Circular distance in minutes from a fixed 14:30 UTC center. For absolute minute difference `d` use `min(d, 1440 − d)`. This avoids a jump at midnight.
3. Negative `log(1 + seconds since the previous expense by this owner)`. A smaller gap yields a higher value. Omit this channel for the owner's first observation.

History passes forward from training to validation to test. Each observation updates only its owner's last timestamp after its gap is computed. Earlier test events may inform later ones. References and thresholds stay fixed. Calendar assumptions here are specific to a synthetic UTC population.

For each channel, score a value `x` as follows.

| Method | Score | Interpretation |
| --- | --- | --- |
| Z | `(x − mean) / population SD` | Distance above the training mean |
| IQR | `(x − Q3) / (Q3 − Q1)` | Number of interquartile ranges above the upper quartile, using inclusive quartiles |
| MAD | `(x − median) / (1.4826 × median(abs(x − median)))` | Distance from the median in scaled median absolute deviations |

The MAD factor puts a Gaussian reference on approximately the standard deviation scale. No Gaussian distribution is assumed for calibration. A zero spread assigns zero to values at or below the center and positive infinity above it. The fixed experiment has nonconstant references. The maximum can favor a channel with heavier tails. Per-class recall makes that trade-off visible.

## Evaluation rules

Sort validation scores from highest to lowest. Use the zero-based element at `floor(0.02 × n)` as the threshold. Alert only for a strictly greater score. Ties can reduce the validation alert count. Test alert counts can drift. The 2% budget is a design choice held constant across methods. It does not use validation labels.

[Evaluation](evaluation.py) counts true positives (TP), false positives (FP), false negatives (FN) and true negatives (TN). Compute each metric per seed before averaging.

- Precision = TP / (TP + FP). What fraction of alerts were injected?
- Recall = TP / (TP + FN). What fraction of interventions were flagged?
- F1 = 2TP / (2TP + FP + FN). This combines precision and recall at the chosen threshold.
- False positive rate = FP / (FP + TN). Per-class recall restricts the denominator to one intervention type.
- Average precision (AP) sums precision times the increase in recall over descending distinct scores, admitting ties together. It evaluates ranking across thresholds. Report the sample standard deviation over five seeds alongside mean AP.

A zero denominator yields an undefined metric (`null` in JSON). The fixed report expects positives and alerts in every run. Compare against test prevalence for ranking context. An always-normal rule would reach about 98% accuracy while finding zero injected events.

## Findings and failure cases

The five final runs produced 42,146 expenses in total. The test periods contained 8,370 expenses, including 167 interventions. The protocol and seeds were committed in `0a194fe` before the final evaluation. The [report](results.md) is generated from the same runs as the chart.

Adding context improved AP in all 15 paired comparisons. Z-score had the highest mean AP with context (0.323, sample SD 0.041). Its amount-only mean was 0.134. The simulator explicitly changes timing in two of the three interventions, so a temporal advantage is plausible by construction.

The following counts pool test events across seeds. The main report averages each metric across seeds, so ratios of these pooled counts can differ from the reported means.

| Z-score features | True alerts | False alerts | Missed interventions | Correct rejections |
| --- | ---: | ---: | ---: | ---: |
| Amount | 31 | 157 | 136 | 8,046 |
| Context | 67 | 110 | 100 | 8,093 |

Two limitations matter for an application. First, 110 of the 177 contextual alerts were ordinary expenses. Second, Z-score recall for spikes fell from 0.527 to 0.247 while repeat recall rose from zero to 0.527. The same alert budget must now cover extremes in three channels. A larger maximum score on one channel can push a previously flagged amount below the new cutoff. A future comparison could test separate channel budgets on development seeds before evaluating on fresh histories.

## Limits and authorship

Results apply to this simulator and known owners with clean training histories. The data contain no cold starts or long-term changes in behavior. The five runs vary randomness within one simulator. Their dispersion does not quantify uncertainty for real populations. Future model development should use separate development seeds and reserve a fresh evaluation set if decisions are informed by these results.

The project owner requested a reproducible synthetic study. An AI assistant designed this protocol, wrote the generator, statistical baselines, evaluation, tests and documentation, and executed the experiments. Independent reproduction or implementation by the owner is not claimed.
