"""One-sided scores for unusual expenses. Labels never enter this module."""

from dataclasses import dataclass
from datetime import datetime
from math import log, log1p
from statistics import mean, median, pstdev, quantiles

from .synthetic import Expense

METHODS = ("z", "iqr", "mad")
FEATURE_SETS = ("amount", "context")


@dataclass(frozen=True)
class Features:
    owner: str
    category: str
    amount: float
    off_hours: float
    rapid: float | None


def transform(rows: tuple[Expense, ...], history: dict[str, datetime]) -> list[Features]:
    """Carry the latest timestamp for each owner forward across split boundaries."""
    result = []
    for row in rows:
        at = row.occurred_at
        last = history.get(row.owner)
        if last is not None and at < last:
            raise ValueError("expenses must arrive in time order")
        gap = None if last is None else -log1p((at - last).total_seconds())
        minutes = at.hour * 60 + at.minute
        distance = abs(minutes - (14 * 60 + 30))
        result.append(Features(row.owner, row.category, log(row.amount_minor),
                               min(distance, 1440 - distance), gap))
        history[row.owner] = at
    return result


@dataclass(frozen=True)
class Reference:
    center: float
    scale: float

    def score(self, value: float) -> float:
        if self.scale == 0:
            # No observed spread. An increase ranks above any finite deviation.
            return float("inf") if value > self.center else 0.0
        return (value - self.center) / self.scale


def fit(values: list[float], method: str) -> Reference:
    if method == "z":
        return Reference(mean(values), pstdev(values))
    if method == "iqr":
        q1, _, q3 = quantiles(values, n=4, method="inclusive")
        return Reference(q3, q3 - q1)
    if method == "mad":
        mid = median(values)
        return Reference(mid, median(abs(x - mid) for x in values) * 1.4826)
    raise ValueError(f"unknown method {method}")


class Baseline:
    """Fit on the training prefix once. Each channel has its own reference."""

    def __init__(self, train: list[Features], method: str):
        groups = {}
        for row in train:
            groups.setdefault((row.owner, row.category), []).append(row.amount)
        self.amounts = {key: fit(values, method) for key, values in groups.items()}
        self.hours = fit([row.off_hours for row in train], method)
        self.gaps = fit([row.rapid for row in train if row.rapid is not None], method)

    def channels(self, row: Features) -> tuple[float, float, float | None]:
        amount = self.amounts[row.owner, row.category].score(row.amount)
        gap = self.gaps.score(row.rapid) if row.rapid is not None else None
        return amount, self.hours.score(row.off_hours), gap

    def score(self, row: Features, features: str) -> float:
        amount, hours, gap = self.channels(row)
        if features == "amount":
            return amount
        if features != "context":
            raise ValueError(f"unknown feature set {features}")
        return max(amount, hours) if gap is None else max(amount, hours, gap)
