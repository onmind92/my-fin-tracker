"""Validation-only cutoffs and test metrics, with ties kept together."""

from collections import Counter
from itertools import groupby

from .synthetic import KINDS


def cutoff(validation: list[float], budget: float) -> float:
    if not validation or not 0 <= budget < 1:
        raise ValueError("expected validation scores and a budget in [0, 1)")
    # A strict greater-than test leaves all ties on the same side.
    return sorted(validation, reverse=True)[int(len(validation) * budget)]


def average_precision(scores: list[float], labels: tuple[str, ...]) -> float | None:
    positives = sum(label != "normal" for label in labels)
    if not positives:
        return None
    ranked = sorted(zip(scores, labels, strict=True), reverse=True)
    found = seen = 0
    area = 0.0
    for _, group in groupby(ranked, key=lambda pair: pair[0]):
        hits = 0
        for _, label in group:
            seen += 1
            hits += label != "normal"
        found += hits
        area += hits / positives * found / seen
    return area


def ratio(a: int, b: int) -> float | None:
    return a / b if b else None


def evaluate(scores: list[float], labels: tuple[str, ...], threshold: float) -> dict:
    counts = Counter(labels)
    alerts = Counter(label for score, label in zip(scores, labels, strict=True)
                     if score > threshold)
    fp = alerts["normal"]
    tp = alerts.total() - fp
    fn = counts.total() - counts["normal"] - tp
    tn = counts["normal"] - fp
    return {
        "tp": tp, "fp": fp, "fn": fn, "tn": tn,
        "precision": ratio(tp, tp + fp), "recall": ratio(tp, tp + fn),
        "f1": ratio(2 * tp, 2 * tp + fp + fn),
        "false_positive_rate": ratio(fp, fp + tn),
        "average_precision": average_precision(scores, labels),
        "recall_by_kind": {k: ratio(alerts[k], counts[k]) for k in KINDS},
    }
