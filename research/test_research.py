"""Regression checks for the synthetic-only experiment."""

import csv
import hashlib
import tempfile
import unittest
from collections import Counter
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from math import log1p
from pathlib import Path

from .baselines import METHODS, fit, transform
from .evaluation import average_precision, cutoff, evaluate
from .experiment import BUDGET, run, save_dataset
from .synthetic import Expense, KINDS, generate


class GeneratorTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = generate(7)

    def test_determinism_and_independent_streams(self):
        self.assertEqual(self.data, generate(7))
        self.assertNotEqual(self.data["train"], generate(8)["train"])
        clean = generate(7, 0)
        self.assertEqual(clean["train"], self.data["train"])
        for name in self.data:
            self.assertEqual(len(clean[name].rows), len(self.data[name].rows))
            self.assertEqual(set(clean[name].labels), {"normal"})
        for rate in (-0.1, 0.11):
            with self.assertRaises(ValueError):
                generate(7, rate)

    def test_chronological_split_and_prevalence(self):
        end = None
        for name, part in self.data.items():
            stamps = [r.occurred_at for r in part.rows]
            self.assertEqual(sorted(stamps), stamps)
            self.assertTrue(all(r.amount_minor > 0 for r in part.rows))
            if end is not None:
                self.assertLess(end, stamps[0])
            end = stamps[-1]
            counts = Counter(part.labels)
            injected = sum(counts[k] for k in KINDS)
            target = 0 if name == "train" else round(len(stamps) * 0.02)
            self.assertEqual(injected, target)
            if target:
                self.assertEqual(set(counts), {"normal", *KINDS})

    def test_interventions_match_labels(self):
        clean = generate(7, 0)
        for name in ("validation", "test"):
            original = Counter(clean[name].rows)
            for row, label in zip(self.data[name].rows, self.data[name].labels, strict=True):
                if label == "normal":
                    original[row] -= 1
                    self.assertGreaterEqual(original[row], 0)
                elif label == "night":
                    self.assertLess(row.occurred_at.hour, 4)
                elif label == "repeat":
                    self.assertTrue(any(
                        r.owner == row.owner and r.category == row.category
                        and r.amount_minor == row.amount_minor
                        and 0 <= (row.occurred_at - r.occurred_at).total_seconds() <= 300
                        for r in clean[name].rows))
                elif label == "spike":
                    reference = next(r for r in clean[name].rows
                                     if r.owner == row.owner and r.occurred_at == row.occurred_at)
                    self.assertGreater(row.amount_minor, reference.amount_minor)

    def test_files_are_separate_and_reproducible(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            hashes = save_dataset(directory, self.data)
            self.assertEqual(hashes, save_dataset(directory, generate(7)))
            for name, digest in hashes.items():
                self.assertEqual(hashlib.sha256((directory / name).read_bytes()).hexdigest(), digest)
            with (directory / "expenses.csv").open(encoding="utf-8") as f:
                rows = csv.DictReader(f)
                self.assertEqual(rows.fieldnames, ["id", "split", "owner", "occurred_at",
                                                  "category", "amount_minor"])
                ids = [r["id"] for r in rows]
            with (directory / "labels.csv").open(encoding="utf-8") as f:
                self.assertEqual(ids, [r["id"] for r in csv.DictReader(f)])
            self.assertEqual(len(ids), len(set(ids)))


class ScoringTests(unittest.TestCase):
    def test_reference_values(self):
        values = [1, 2, 3, 4, 5]
        self.assertAlmostEqual(fit(values, "z").score(5), 2 / 2**0.5)
        self.assertEqual(fit(values, "iqr").score(7), 1.5)
        self.assertAlmostEqual(fit(values, "mad").score(4), 1 / 1.4826)
        for method in METHODS:
            ref = fit([2, 2, 2], method)
            self.assertEqual(ref.score(2), 0)
            self.assertGreater(ref.score(3), ref.score(2))

    def test_causal_gaps_and_midnight(self):
        at = datetime(2025, 1, 1, 23, 59, tzinfo=timezone.utc)
        first = Expense("u1", at, "Food", 100)
        second = replace(first, owner="u2")
        third = replace(first, occurred_at=at + timedelta(minutes=2))
        history = {}
        early = transform((first, second), history)
        late = transform((third,), history)
        self.assertEqual(early + late, transform((first, second, third), {}))
        self.assertIsNone(early[1].rapid)
        self.assertAlmostEqual(late[0].rapid, -log1p(120))
        self.assertEqual(late[0].off_hours - early[0].off_hours, 2)
        with self.assertRaises(ValueError):
            transform((first,), history)

    def test_cutoff_keeps_ties_and_respects_budget(self):
        values = [5, 4, 4, 2, 1]
        self.assertEqual(cutoff(values, 0.4), 4)
        self.assertEqual(cutoff(values, 0), 5)
        with self.assertRaises(ValueError):
            cutoff([], 0.5)

    def test_labels_and_future_cannot_change_cutoffs(self):
        data = generate(9)
        expected = run(data)
        for name in ("train", "validation"):
            data[name] = replace(data[name], labels=("night",) * len(data[name].rows))
        self.assertEqual(expected, run(data))
        part = data["test"]
        altered = replace(part.rows[-1], amount_minor=10**10)
        data["test"] = replace(part, rows=part.rows[:-1] + (altered,))
        for before, after in zip(expected, run(data), strict=True):
            self.assertEqual(before["threshold"], after["threshold"])
            self.assertLessEqual(before["validation_alerts"], len(data["validation"].rows) * BUDGET)
            self.assertEqual(sum(before[k] for k in ("tp", "fp", "tn", "fn")), len(part.rows))


class MetricTests(unittest.TestCase):
    def test_metrics_and_tied_average_precision(self):
        result = evaluate([5, 4, 3, 2], ("spike", "normal", "normal", "night"), 3)
        for key in ("precision", "recall", "f1", "false_positive_rate"):
            self.assertEqual(result[key], 0.5)
        self.assertEqual(result["average_precision"], 0.75)
        self.assertEqual(result["recall_by_kind"]["spike"], 1)
        self.assertIsNone(result["recall_by_kind"]["repeat"])
        for labels in (("normal", "night"), ("night", "normal")):
            self.assertEqual(average_precision([1, 1], labels), 0.5)

    def test_undefined_metrics_and_length_errors(self):
        result = evaluate([0], ("normal",), 1)
        for key in ("precision", "recall", "f1", "average_precision"):
            self.assertIsNone(result[key])
        self.assertEqual(result["tn"], 1)
        with self.assertRaises(ValueError):
            evaluate([1, 2], ("spike",), 0)
