"""Export one synthetic test owner for the offline comparison in the Go API."""

import json
from pathlib import Path

import numpy as np

from ..baselines import Baseline
from ..evaluation import cutoff
from ..synthetic import generate
from .benchmark import BUDGET, FOREST, PRIMARY, learner, matrix, scenario, scores

SEED = 211
OWNER = "u05"
CHANNELS = ("amount", "time", "gap")


def replay():
    data = scenario(SEED)
    reference = Baseline(data.train, "z")
    train = matrix(reference, data.train)
    validation = matrix(reference, data.validation)
    features, labels = data.tests[PRIMARY]
    test = matrix(reference, features)
    model = learner(FOREST, SEED).fit(train)
    z_limit = cutoff(scores(None, validation), BUDGET)
    forest_limit = cutoff(scores(model, validation), BUDGET)
    forest = np.array(scores(model, test))
    # Replace one standardized channel at a time with its training center.
    drops = []
    for column in range(test.shape[1]):
        masked = test.copy()
        masked[:, column] = 0
        drops.append(forest - scores(model, masked))

    expenses = generate(SEED, PRIMARY)["test"].rows
    alerts = []
    checked = 0
    for i, row in enumerate(expenses):
        if row.owner != OWNER:
            continue
        checked += 1
        z = float(test[i].max())
        if z <= z_limit and forest[i] <= forest_limit:
            continue
        strongest = int(np.argmax([drop[i] for drop in drops]))
        alerts.append({
            "id": f"demo-211-{i}",
            "occurred_at": row.occurred_at.isoformat(),
            "amount_minor": row.amount_minor,
            "category": row.category,
            "reason": CHANNELS[int(test[i].argmax())],
            "score": round(z, 6),
            "forest_score": round(float(forest[i]), 6),
            "forest_reason": CHANNELS[strongest],
            "forest_drop": round(float(drops[strongest][i]), 6),
            "label": labels[i],
        })
    return {
        "checked": checked, "eligible": checked,
        "threshold": round(z_limit, 6), "forest_threshold": round(forest_limit, 6),
        "alerts": alerts[::-1],
    }


if __name__ == "__main__":
    target = Path(__file__).parents[2] / "backend/internal/anomaly/replay.json"
    target.write_text(json.dumps(replay(), indent=2) + "\n", encoding="utf-8", newline="\n")
