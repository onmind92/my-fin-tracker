# Do learned detectors improve expense anomaly ranking?

**A paired comparison on synthetic expense histories**

At the primary 2% injection rate, Z-score achieved the highest mean average precision (AP) across five new histories. Isolation Forest ranked first in the secondary 0.5% scenario and detected the largest share of night interventions at 2%. For all five detectors, using the full set of timing and amount features improved mean AP over using the amount alone.

[Fixed protocol](protocol.md) · [Generated tables](results.md) · [All 300 evaluations](runs.csv) · [Implementation](benchmark.py)

## Study design

The earlier [statistical study](../README.md) suggested that timing helps identify synthetic interventions. This follow-up compares two learned detectors with the original three rules using fresh seeds. Commit `57ae315` records the protocol and implementation before the evaluation runs. The five histories share the simulator and differ in their random draws.

Each seed follows eight fictional owners. The first 180 days establish normal behavior. The following 60 days calibrate one threshold per method and feature set with a maximum of 2% alerts. The final 60 days provide held-out tests. For each seed we reuse the same fitted detectors and thresholds at three test injection rates. The five test periods together contain 8,420 expenses per scenario. The primary scenario has 168 injected events.

Isolation Forest measures how quickly random splits isolate an observation. LOF compares its density with that of nearby training observations. Both receive the same three standardized channels as Z-score. The statistical methods take the largest one-sided deviation. A learned model can also flag an unusually low value. This experiment evaluates each detector with its scoring rule.

AP measures how well high scores prioritize the injected events across thresholds. Precision and recall describe the particular alerts emitted at the chosen cutoff. These metrics answer different questions. Means give each seed equal weight. Counts below pool individual events.

## Results at 2% injection

| Detector | Mean AP ± sample SD | Precision | Recall | F1 | False alerts |
| --- | ---: | ---: | ---: | ---: | ---: |
| Z-score | 0.297 ± 0.047 | 0.304 | 0.327 | 0.313 | 126 |
| Isolation Forest | 0.280 ± 0.041 | 0.280 | 0.303 | 0.288 | 131 |
| IQR | 0.266 ± 0.056 | 0.286 | 0.298 | 0.290 | 128 |
| MAD | 0.266 ± 0.049 | 0.276 | 0.286 | 0.279 | 125 |
| Local Outlier Factor | 0.119 ± 0.022 | 0.154 | 0.173 | 0.162 | 162 |

Z-score ranked above Isolation Forest on four of the five seeds. The mean paired AP difference was about 0.017 in favor of Z-score. The largest single difference was about 0.069 on seed 227. On seed 229 Isolation Forest led by about 0.019. Five paired observations leave substantial uncertainty about the ordering on new histories.

At the calibrated threshold, Z-score found 55 interventions and missed 113. Of its 181 alerts, 126 were ordinary expenses. Isolation Forest found 51 interventions and missed 117. LOF had the lowest mean AP. Its 20-neighbor configuration is one choice of neighborhood size. The study leaves sensitivity to this parameter open.

## Which features helped?

![Mean AP for each detector using amount alone, each timing channel and both channels](features.png)

For Isolation Forest, mean AP rose from 0.123 to 0.235 when adding time of day to amount. Adding the purchase interval alone gave 0.158. Using both gave 0.280. For LOF the single-channel changes were similar, with 0.092 for time and 0.094 for interval. The columns measure changes in each fitted system. Two of the three interventions directly alter timestamps, so the simulator favors methods that use timing.

### Error analysis

Different detectors caught different kinds of events. IQR had the highest mean recall for spikes (0.332) and repeats (0.564). Isolation Forest led on night purchases (0.382). Z-score caught a share of each class. IQR and MAD both missed every night intervention at the primary cutoff.

A post-hoc check explains a constraint on the latter two detectors. The maximum circular distance from 14:30 is 720 minutes. On seed 211, scoring 720 with the fitted IQR time reference yields 1.715, below the validation cutoff of 1.751. The MAD time score reaches 2.998 against a cutoff of 3.076. The same inequality held on all five seeds for both methods. A night event could trigger an alert only through its amount or gap. A shared maximum and cutoff can effectively silence a bounded channel.

## How prevalence changes the alert stream

![Mean precision and recall at three test injection rates using fixed thresholds](prevalence.png)

At 0.5% injection, Isolation Forest achieved the highest mean AP (0.144) and mean precision (0.106). This comparison contains only 41 positives in total. At 5%, Z-score led on AP (0.512) and precision (0.564). Each point comes from a distinct simulation scenario. Lines connect the measured settings.

For a positive fraction `p`, true positive rate `r` and false positive rate `f`, precision equals `p × r / (p × r + (1 − p) × f)`. With rare events even a small false positive rate can produce more alerts than the true positives. For example, Z-score produced 126 false alerts at both 0.5% and 2% injection, while its mean precision rose from 0.089 to 0.304. The generator redraws interventions when prevalence changes, so event difficulty can also vary.

## Interpretation and limits

These results support keeping Z-score as a reference for this simulator. The one-sided rules match the direction of the injected changes. The model comparison assumes known owners, clean training histories, fixed UTC timing patterns and synthetic purchases. The data provide no estimate of real-world fraud detection quality. The 300 rows describe repeated measurements on five histories. They do not provide 300 independent replications.

A follow-up could test calibration by channel on development histories and reserve fresh seeds for evaluation. That would address the time-channel ceiling observed here.

## Reproduce the study

Use CPython 3.12 from the repository root. The optional environment contains scikit-learn for both detectors and the independent AP calculation, NumPy and SciPy for numeric operations, and Matplotlib for figures.

```bash
python3.12 -m venv research/.venv
research/.venv/bin/python -m pip install -r research/ml/requirements.txt
research/.venv/bin/python -m unittest -v research.test_research research.ml.test_benchmark
research/.venv/bin/python -m research.ml
```

On Windows with a registered Python 3.12 installation, use PowerShell.

```powershell
py -3.12 -m venv research/.venv
research\.venv\Scripts\python.exe -m pip install -r research/ml/requirements.txt
research\.venv\Scripts\python.exe -m unittest -v research.test_research research.ml.test_benchmark
research\.venv\Scripts\python.exe -m research.ml
```

The runner writes `runs.csv`, `results.md`, `features.png` and `prevalence.png` under `research/output/ml/`. Use `--output PATH` to select another directory. To reproduce the primary comparison, filter the CSV by `rate = 0.02` and `features = context`, then group by method. Pair observations by seed. The pipeline checks AP against scikit-learn on every row. CI regenerates and compares the rounded tables. Floating-point details and figure rendering can vary across platforms.

## Contributions

The project owner defined the portfolio goals, approved the research direction and required synthetic data. An AI assistant designed the protocol, implemented the experiment, ran the checks, inspected the results and wrote this report. Independent review and reproduction by the owner remain separate activities.
