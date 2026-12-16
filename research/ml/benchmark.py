"""Fit on ordinary histories and evaluate frozen detectors under prevalence shifts."""

from collections import Counter
from dataclasses import dataclass
from math import isclose

import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.metrics import average_precision_score
from sklearn.neighbors import LocalOutlierFactor

from ..baselines import METHODS, Baseline, Features, transform
from ..evaluation import cutoff, evaluate
from ..synthetic import KINDS, generate

SEEDS = (211, 223, 227, 229, 233)
PRIMARY = 0.02
RATES = (0.005, PRIMARY, 0.05)
BUDGET = 0.02
VIEWS = {
    "amount": (0,),
    "amount + time": (0, 1),
    "amount + gap": (0, 2),
    "context": (0, 1, 2),
}
FOREST = "Isolation Forest"
LOF = "LOF"
NAMES = {"z": "Z-score", "iqr": "IQR", "mad": "MAD"}
DETECTORS = (*NAMES.values(), FOREST, LOF)


@dataclass
class Scenario:
    train: list[Features]
    validation: list[Features]
    tests: dict[float, tuple[list[Features], tuple[str, ...]]]


def scenario(seed: int) -> Scenario:
    data = generate(seed, PRIMARY)
    history = {}
    train = transform(data["train"].rows, history)
    validation = transform(data["validation"].rows, history)
    tests = {}
    for rate in RATES:
        part = data["test"] if rate == PRIMARY else generate(seed, rate)["test"]
        # Each alternate test follows the same validation prefix.
        tests[rate] = transform(part.rows, history.copy()), part.labels
    return Scenario(train, validation, tests)


def matrix(reference: Baseline, rows: list[Features]) -> np.ndarray:
    values = np.asarray([reference.channels(row) for row in rows], dtype=float)
    # First observation per owner has no gap. Zero is the training Z center.
    values[np.isnan(values[:, 2]), 2] = 0
    if not np.isfinite(values).all():
        raise ValueError("the benchmark requires finite standardized features")
    return values


def learner(name: str, seed: int):
    if name == FOREST:
        return IsolationForest(n_estimators=100, max_samples=256, random_state=seed, n_jobs=1)
    if name == LOF:
        return LocalOutlierFactor(n_neighbors=20, novelty=True, algorithm="kd_tree", n_jobs=1)
    raise ValueError(name)


def scores(model, values: np.ndarray) -> list[float]:
    if model is None:
        return values.max(axis=1).tolist()
    # Both scikit-learn estimators assign lower values to less typical samples.
    return (-model.score_samples(values)).tolist()


def measure(seed, name, view, rate, validation, threshold, predicted, labels):
    metrics = evaluate(predicted, labels, threshold)
    independent = average_precision_score([label != "normal" for label in labels], predicted)
    if not isclose(metrics["average_precision"], independent, abs_tol=1e-12):
        raise ArithmeticError("average precision disagrees with scikit-learn")
    counts = Counter(labels)
    recalls = metrics.pop("recall_by_kind")
    return {
        "seed": seed, "method": name, "features": view, "rate": rate,
        "threshold": threshold, "validation_size": len(validation),
        "validation_alerts": sum(s > threshold for s in validation),
        "test_size": len(labels), **metrics,
        **{f"n_{kind}": counts[kind] for kind in KINDS},
        **{f"recall_{kind}": recalls[kind] for kind in KINDS},
    }


def compare(data: Scenario, seed: int) -> list[dict]:
    results = []
    for method in METHODS:
        reference = Baseline(data.train, method)
        train = matrix(reference, data.train)
        validation = matrix(reference, data.validation)
        tests = {rate: matrix(reference, rows) for rate, (rows, _) in data.tests.items()}
        # Learned detectors share Z-score normalization with the Z baseline.
        names = (NAMES[method], FOREST, LOF) if method == "z" else (NAMES[method],)
        for name in names:
            for view, columns in VIEWS.items():
                model = None
                if name in (FOREST, LOF):
                    model = learner(name, seed).fit(train[:, columns])
                calibration = scores(model, validation[:, columns])
                threshold = cutoff(calibration, BUDGET)
                for rate, values in tests.items():
                    labels = data.tests[rate][1]
                    predicted = scores(model, values[:, columns])
                    results.append(measure(seed, name, view, rate, calibration, threshold,
                                           predicted, labels))
    return results
