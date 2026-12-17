"""Regression checks for the optional ML comparison."""

import unittest
from collections import defaultdict
from dataclasses import replace
from importlib.util import find_spec
from math import floor

if find_spec("sklearn") is None:
    raise unittest.SkipTest("install research/ml/requirements.txt for the optional ML suite")

import numpy as np

from ..baselines import Baseline, transform
from ..experiment import run
from ..synthetic import generate
from .benchmark import (
    BUDGET, DETECTORS, FOREST, LOF, NAMES, PRIMARY, RATES, VIEWS,
    compare, learner, matrix, scenario, scores,
)


class ComparisonTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = scenario(17)
        cls.results = compare(cls.data, 17)

    def test_primary_matches_original_statistical_experiment(self):
        for old in run(generate(17)):
            item = next(row for row in self.results
                        if row["method"] == NAMES[old["method"]]
                        and row["features"] == old["features"] and row["rate"] == PRIMARY)
            for key in ("tp", "fp", "tn", "fn", "threshold", "average_precision"):
                self.assertEqual(item[key], old[key])

    def test_frozen_calibration_and_complete_grid(self):
        groups = defaultdict(list)
        for row in self.results:
            groups[row["method"], row["features"]].append(row)
            self.assertLessEqual(row["validation_alerts"], floor(row["validation_size"] * BUDGET))
            self.assertEqual(sum(row[k] for k in ("tp", "fp", "tn", "fn")), row["test_size"])
        self.assertEqual(set(groups), {(m, v) for m in DETECTORS for v in VIEWS})
        for rows in groups.values():
            self.assertEqual([r["rate"] for r in rows], list(RATES))
            self.assertEqual(len({r["threshold"] for r in rows}), 1)

    def test_each_test_inherits_only_the_fixed_prefix(self):
        data = generate(17)
        history = {}
        for name in ("train", "validation"):
            transform(data[name].rows, history)
        for rate in RATES:
            expected = transform(generate(17, rate)["test"].rows, history.copy())
            self.assertEqual(self.data.tests[rate][0], expected)

    def test_hidden_labels_and_future_events_cannot_change_calibration(self):
        tests = {}
        for rate, (rows, labels) in self.data.tests.items():
            altered = replace(rows[-1], amount=100)
            tests[rate] = (rows[:-1] + [altered], labels[::-1])
        changed = compare(replace(self.data, tests=tests), 17)
        for original, new in zip(self.results, changed, strict=True):
            self.assertEqual(original["threshold"], new["threshold"])

    def test_gap_imputation_and_score_orientation(self):
        reference = Baseline(self.data.train, "z")
        x = matrix(reference, self.data.train)
        self.assertEqual(x[0, 2], 0)
        self.assertTrue(np.isfinite(x).all())
        for name in (FOREST, LOF):
            model = learner(name, 17).fit(x)
            center, remote = scores(model, np.array([[0, 0, 0], [20, 20, 20]]))
            self.assertGreater(remote, center)
