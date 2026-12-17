# Expense anomaly study protocol

## Question

For synthetic spending histories of known owners, how do Isolation Forest and Local Outlier Factor (LOF) compare with Z-score, IQR and MAD under the same validation alert budget? Does the answer change when we add timing information or vary test prevalence?

## Design fixed before evaluation

- Use the [v1 simulator](../README.md) with five fresh seeds (211, 223, 227, 229 and 233). Seed 17 is reserved for software tests. Each history has eight owners and 300 UTC days. Train on 180 days of ordinary expenses, calibrate on the next 60 days with 2% injection and evaluate on the final 60 days.
- Use the same normal history and validation rows for every detector and every test prevalence within a seed. Generate alternative test periods with 0.5%, 2% and 5% injection. Each scenario starts from the same end-of-validation timestamps. Injection changes the selected owner-days and random draws, so these are related simulations with potentially different interventions. Each detector sees identical test events within a scenario.
- Fix the alert budget at 2% of validation rows. For each detector, feature set and seed, sort unlabeled validation scores descending. Choose the zero-based element at floor(0.02 × validation size). Flag scores strictly above this threshold. Keep ties together. Freeze the resulting threshold for all three test periods. The actual fraction of test alerts can vary.
- Primary outcome is mean average precision (AP) across seeds at 2% injection with all three features. Report sample standard deviation across seeds. Secondary outcomes include precision, recall, F1, false alerts, per-intervention recall and AP by feature set. Aggregate counts by summing and metrics by arithmetic mean. Use the existing [evaluation code](../evaluation.py) and independently check AP with scikit-learn on every run.
- Cross five detectors, four feature sets, three rates and five seeds. The resulting 300 evaluations share data. The five seeds are the units for paired comparisons. All hyperparameters are fixed in advance.

## Representation and detectors

Use the [original channels](../baselines.py) and fit every reference on training data alone. The amount channel is the log of integer kopecks normalized per owner and category. Time is circular distance from 14:30 UTC in minutes. Gap is the negative log of one plus elapsed seconds since that owner's previous purchase. Both temporal channels use pooled training references. History advances after each row. Omit the gap for a first purchase when estimating its reference and impute zero in the standardized ML matrix. Every owner has a prior event by validation.

Evaluate amount alone, amount with time, amount with gap and all three. For each statistical method use the largest selected one-sided deviation with its own training references. Feed the two learned detectors the same selected Z-score channels, including negative values. Both learned methods can rank outliers on either side. This compares complete scoring rules. A difference may reflect directionality as well as model capacity.

- **Isolation Forest** averages isolation behavior over 100 randomized trees, each sampling 256 training rows. Use the simulation seed as the random state. Unusual observations tend to require fewer splits to isolate. [Estimator reference](https://scikit-learn.org/1.7/modules/generated/sklearn.ensemble.IsolationForest.html)
- **Local Outlier Factor** compares local density with the densities of 20 nearby training samples using Euclidean distance and a KD tree. Set `novelty=True` and score only validation and test points against training neighbors. [Estimator reference](https://scikit-learn.org/1.7/modules/generated/sklearn.neighbors.LocalOutlierFactor.html)

Negate `score_samples` from both estimators to give more unusual expenses larger scores. Fit with a single worker. Use the external calibration rule for every detector. Labels enter the metric computation only. The models receive no row identifiers or split indicators.

## Scope

The generator injects spikes, shifts into night hours and short-delay copies. Ordinary events can resemble these interventions. Training data have no injected anomalies, all owners are known and timing assumptions are shared. Results describe synthetic interventions. A separate validation study would be necessary for claims about real spending or fraud.

An AI assistant designed and implemented this experiment for the project owner's portfolio brief. The owner specified the project goals and synthetic-data constraint. Independent implementation or reproduction by the owner is not claimed.
