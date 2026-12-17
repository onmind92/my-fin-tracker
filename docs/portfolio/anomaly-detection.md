# Proposed study · Detecting unusual expenses from past behavior

> Historical proposal from December 2026. For the implemented study, see the [fixed protocol](../../research/ml/protocol.md) and [results](../../research/ml/README.md).

**Status** Design for review, 2026-12-15. No dataset, fitted model, measured scores or empirical conclusions are presented here.

[Engineering audit and delivery plan](engineering-audit.md)

## Research question

For a synthetic user's next expense, does adding recent timing and frequency to personal spending history improve the ranking of unusual events compared with a robust amount baseline, under a fixed alert budget?

A large expense can be normal for one category and exceptional for another. Several ordinary amounts in a short interval can also be unusual. The study distinguishes **amount**, **context** and **burst** anomalies. The target is a known intervention in a simulator. It cannot establish fraud, intent or real-world detection performance.

**Primary hypothesis.** Context features improve average precision over a category-aware median baseline on a mixed stream with temporal anomalies. **Alternative explanation.** Any benefit comes from feature engineering or a shortcut in the simulator. Compare the same estimator with and without context, compare against a simple multifeature rule and test on a changed simulator. A negative result is useful.

## Architecture decision

Keep training and evaluation in an offline Python package in the same repository. Start with the Python standard library, NumPy and scikit-learn, plus Matplotlib for report figures. Pin the interpreter, dependencies and environment. Use the existing React/Recharts UI and Go API for a later read-only demonstration.

```mermaid
flowchart TD
    Config["Versioned config and seeds"] --> Generator["Synthetic event generator"]
    Generator --> Events["Events without labels"]
    Generator --> Truth["Separate labels and episode keys"]
    Events --> Replay["Chronological replay per user"]
    Replay --> Features["Past-only features"]
    Features --> Rules["Statistical controls"]
    Features --> Model["Isolation Forest"]
    Model --> Scores["Scores by event key"]
    Rules --> Scores
    Scores --> Evaluate["Validation selection and locked test evaluation"]
    Truth --> Evaluate
    Evaluate --> Report["Run manifest, metrics, figures and error examples"]
    Report --> Bundle["Reviewed synthetic demo bundle"]
    Bundle -.-> Go["Optional read-only Go endpoint"]
    Go -.-> UI["React demonstration"]
```

| Decision | Reason and limit |
| --- | --- |
| Offline Python CLI | Repeatable runs and a shared evaluation pipeline. Training needs no PostgreSQL connection, credentials or application process. Keep notebooks optional for exploration. |
| Versioned files at the boundary | A small schema and checksums let Go validate precomputed scores. A missing bundle cannot block transaction writes. No Python runtime is needed by the tracker. |
| No online model service initially | A separate service adds operational state, failure modes and a second data-access boundary. Reconsider only when a validated feature requires interactive scoring and an explicit latency target. |
| Later scoring experiment | If needed, implement the winning simple rule in Go with cross-language golden fixtures, or batch-score synthetic fixtures offline when the forest wins. Use the same feature definitions and event order. Measure parity first. |

Proposed layout, to be created after approval

```text
research/
  README.md                 # One-command reproduction and environment
  pyproject.toml            # Plus a resolved dependency lock
  configs/                  # Smoke, main, shifted, development and locked test settings
  src/expense_anomalies/
    generate.py             # Only synthetic inputs
    features.py             # Score before updating history
    detectors.py            # Comparators with a common score direction
    evaluate.py             # Selection, metrics, uncertainty, slices
    report.py               # Tables and figures from run artifacts
    cli.py
  tests/                    # Invariants, leakage, repeatability, tiny hand-worked cases
  reports/                  # English report, data sheet, limitations, AI disclosure
  runs/                     # Ignored bulk output, publish selected compact artifacts
```

Proposed entry point from the research directory in the locked environment

```sh
python -m expense_anomalies.cli run --config configs/main.json --output runs/main
```

The command is a future acceptance criterion. Restrict its inputs to synthetic generator configurations. Do not add a path from application exports, production logs, CSV uploads or personal bank records into this process.

## Data contract and simulator

Use the semantics of [transactions](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/migrations/000001_initial.up.sql#L29-L40) and [recurring rows](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/migrations/000004_recurring_transactions.up.sql#L20-L26). Model **expense rows only** in the first experiment. Never count the two sides of an internal transfer as expense events. Keep amounts as positive integer kopecks in one currency until the feature transformation.

| Output | Fields and allowed access |
| --- | --- |
| `events.csv` | Synthetic event key, synthetic user and account keys, category code, amount in minor units, event time UTC, availability time UTC, timezone and recurring flag. Keys are for ordering, grouping and joining only. Omit descriptions, names, email, real identifiers and exact generator parameters. |
| `labels.csv` | Event key, injected flag, intervention family and episode key. Only the evaluator reads this table. One row per event. |
| `manifest.json` | Schema version, code revision and clean-tree state, generator configuration, random seeds, exact UTC cutoffs, runtime and library versions, row counts, realized prevalence and SHA-256 checksums. Record simulator version and timezone database. |

1. **Generate ordinary behavior first.** Sample user-specific activity rates, category mixtures, typical spending scales, local hour preferences and weekday effects. For example, draw a daily count from a Poisson distribution and a positive amount from a category-specific log-normal distribution, then round to minor units. Generate recurring monthly payments separately. Include sparse histories, occasional legitimate large costs, travel-like shifts in timing and planned changes in habits.
2. **Intervene on selected episodes.** Modify some amounts relative to a user's category distribution, shift otherwise ordinary purchases to unusual hours, or compress several ordinary purchases into a short interval. Choose overlapping ranges with normal events. In bursts, label the later accelerated events by a predeclared rule and retain the first as context. Never split one episode across evaluation windows.
3. **Avoid easy shortcuts.** Resample identifiers independently, apply the same rounding and missingness logic to both classes, and shuffle any creation-order artifacts before chronological replay. A legitimate expensive recurring bill must be possible. Never generate labels by applying the very threshold being evaluated.
4. **Freeze a small starting design.** Proposed main configuration of 100 synthetic users over 365 days, preceded by 30 days of warm-up. Target approximately 1% positive scored events. Use separate stress runs at lower and higher prevalence, with lifestyle drift and a held-out intervention mechanism. Record actual counts. These numbers specify design choices only.
5. **Keep the benchmark reproducible.** Use independent named random streams for profiles, ordinary behavior, interventions and model fitting. Choose development seeds separately. Freeze a proposed evaluation list of ten seeds, 101–110, before the final run. Store canonical UTF-8 output in a stable order with fixed timestamp precision and line endings. Exclude timestamps of execution and durations from checksums of deterministic outputs. Write a [dataset sheet](https://arxiv.org/abs/1803.09010) covering construction, assumptions, intended use and limitations.

## Evaluation without seeing the future

For the primary experiment assume immediate availability. Replay each user's events in ascending availability time. Compute each score with the **current observable event plus strictly earlier history**. Score tied timestamps as a group before updating state. An additional delayed-entry scenario should separate when a transaction happened from when the application learned of it.

| Window | Proposed role |
| --- | --- |
| Warm-up, 30 days | Build per-user state. Exclude from metrics. |
| Days 1–220 | Fit transforms, fallback distributions and model on an unlabeled training stream that may include interventions. |
| Days 221–290 | Select configurations and operating thresholds. Do not fit scalers on this interval. |
| Days 291–365 | Evaluate the frozen pipeline once per seed. Report every run and retain negative results. |

Use common time boundaries for all profiles. Sample each simulated episode entirely within one window, for ordinary and anomalous episodes alike. Freeze the development selection policy before opening evaluation seeds. During evaluation, earlier unlabeled observations can update rolling state exactly as in deployment. Learned transforms and model weights remain frozen. No test label can affect the model, threshold, feature set or scenario definition. See [scikit-learn's guidance on leakage](https://scikit-learn.org/stable/common_pitfalls.html).

Run a separate generalization check with a disjoint set of user profiles. Permit only their own unlabeled warm-up for personalization and use training-only fallback statistics. Report sparse-history performance separately. A same-user future test and an unseen-user test answer different questions.

### Features and comparators

Set `x = ln(1 + amount_minor / 100)` for the transformed amount in RUB. The log reduces the influence of very large expenses. For each user and category, compute a median and median absolute deviation (MAD) over the preceding 60 days. If fewer than ten past points exist, fall back to user history and then to a training-category reference. For training rows, use an expanding or warm-up-only fallback to avoid future information. Record fallback level for analysis. Use a predeclared minimum scale (proposed epsilon of 0.05 in log units) for near-zero MAD and test sensitivity to it.

```text
m       = median(past x)
MAD     = median(abs(past x - m))
score   = max(0, 0.6745 * (x - m) / max(MAD, epsilon))
```

This one-sided adaptation of the [modified Z-score](https://www.itl.nist.gov/div898/handbook/eda/section3/eda35h.htm) focuses on unusually large purchases. A median changes less than a mean when one extreme purchase enters the window. The constant puts the scale near a standard deviation for normally distributed values. The log data need not be Gaussian. A score is a ranking signal, never a calibrated fraud probability.

For timing, encode local hour as sine and cosine so that 23:59 and 00:01 are close. Add prior counts within one hour and one day, time since the last expense, smoothed historical hour rarity, weekday and the recurring flag if known at decision time. Exclude future totals, generator state, synthetic IDs, episode keys and labels.

| Comparator | What it tests |
| --- | --- |
| Raw amount and shuffled ranking | Whether the task can be solved by price alone, and what chance ranking looks like. |
| Rolling mean and standard deviation | How sensitive a conventional positive Z-score is to extremes. Match the window and fallback policy. |
| Rolling median and MAD | The primary interpretable comparator. |
| Simple contextual rule | Combine amount deviation, hour rarity and recent count by taking their maximum training-percentile rank. This checks whether context alone explains a gain. |
| Isolation Forest, amount features only | Same log amount and deviation features without timing or frequency. |
| Isolation Forest, full features | Same estimator with the time and frequency variables. Random partitions tend to isolate less typical observations in fewer splits. Use the negative of [scikit-learn's score_samples](https://scikit-learn.org/stable/modules/generated/sklearn.ensemble.IsolationForest.html) so larger always means more unusual. |

Use a small fixed search space and the same validation allowance for comparable variants. Log all candidates. For example, start with 100 and 200 trees, one fixed subsample rule and fixed per-run randomness. Pick one configuration on development validation data. No neural network is warranted until these controls expose a concrete limitation.

## Metrics, selection and uncertainty

An anomaly detector can appear accurate by never alerting when positives are rare. Report both the quality of the ranked list and the cost of the alerts a user would actually see.

- **Primary ranking metric** — [average precision (AP)](https://scikit-learn.org/stable/modules/generated/sklearn.metrics.average_precision_score.html), computed as the sum of each recall increase times precision at that threshold. Use the same non-interpolated implementation in every run. Report prevalence alongside AP and show [precision–recall curves](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0118432). Keep ROC-AUC secondary.
- **Operating point** — propose a budget of at most five alerts per 1,000 validation expenses. For each frozen detector choose the lowest threshold satisfying that cap, with a deterministic tie policy that respects the cap. A threshold above the highest score is permitted. Then freeze it. On test data report actual alert rate, precision, recall, F1, false alerts per user-month and raw confusion counts. Report budget overruns under drift. Do not rank all future test expenses to choose a live threshold.
- **Interpretation** — precision is the fraction of alerts that match an injected event. Recall is the fraction of injected events found. A detector can have high precision while missing many events. Use “undefined” and the denominator for empty slices. Report episode recall and delay to the first alert for bursts, alongside event metrics.
- **Paired comparison** — score the same stream with all methods. First calculate AP for each seed and model, then subtract the baseline AP for that seed. Report the individual differences, their mean and an uncertainty interval from resampling paired seeds. With only ten seeds label the interval exploratory. Correlated expenses from one burst do not constitute independent trials. Show per-family recall, sparse-history slices, recurring-heavy profiles and shifts in prevalence.
- **Decision** — prefer the simpler detector if the gain is unstable, disappears on a changed simulator, comes only from context available to a rule, or substantially increases false alerts. Report disagreement between ranking and thresholded results. Publish the evidence even when the hypothesis fails.

**Protocol checks.** Changing a future event must leave earlier features and scores unchanged for the same fitted detector. Relabeling test data must leave all scores unchanged. Tied events must be permutation-invariant. A generator rerun with the same environment and seed must match its deterministic output hashes. Verify exact precision and recall on a tiny hand-computed fixture. Test empty, constant, cold-start and all-negative slices. Check event-label joins for missing and duplicate keys. Freeze these tests before interpreting results.

## Reporting and demonstration

Each run should produce a manifest, per-event scores, configuration, selected thresholds, metrics, and an error table. Plot a labeled synthetic timeline, overlaid precision–recall curves, per-seed paired AP differences, false alerts against recall and per-family recall. Include a large legitimate recurring payment, a missed burst and an ambiguous case **if observed**. Record hardware, sample size, wall time and peak memory when measuring computational cost. Regenerate figures directly from stored outputs.

The English report should include a question, prior work, data generation, protocol, results with uncertainty, error analysis, limitations, reproducibility steps and a contribution statement. Explicitly discuss simulator bias, unrealistic labeling, distribution shift and the lack of validation on real users. The benchmark cannot justify restricting payments or making financial decisions.

### Application contract, proposed only

1. Produce a small reviewed synthetic artifact with `schema_version`, `run_id`, detector version, input hash, threshold policy, summary metrics and selected synthetic examples. Give each example a synthetic key, score, observed context, decision and optional evaluation label shown only in a clearly marked evaluation view. Do not export serialized Python models into the web application.
2. Behind a disabled-by-default flag, validate the artifact version, size and digest in Go. Serve it through a read-only route such as `GET /api/v1/research/demo` under the existing authenticated router. Keep financial tables, user IDs and session data outside the artifact. Reject incompatible artifacts and hide or disable the research tab gracefully.
3. Lazy-load the page, reuse Recharts, label every view “Synthetic data”, and explain one alert with transparent context such as the amount relative to past spending. Distinguish observed feature values from claims about why a model decided. Verify that disabling the flag, an absent artifact or corrupt input leaves ledger CRUD and scheduled work unchanged.
4. For a public walkthrough, prefer an isolated static synthetic replay or a short recording. Include the commit and run identifiers, compare the simple rule with the model, show one error and state the limitation. No writable public instance is needed to show the research.

## Questions to be ready to answer

- **Why split by time?** In use, an alert must be based on information already available. Shuffling can put future habits into training.
- **Why include a contextual rule?** It separates the contribution of the features from the contribution of the model.
- **Why does a negative result matter?** A rule that meets the same alert budget with similar performance is easier to explain, test and deploy.
- **What can this study claim?** Only a comparison on the documented simulation under its stated assumptions. Real-world generalization remains unknown.

**AI disclosure.** An AI assistant drafted this protocol and diagram. The portfolio owner supplied the project context and research goals. Subsequent implementation, protocol changes, runs, analysis and independent verification should be credited to the people and tools that actually perform them.
