"""Regenerate all measurements and figures from the fixed synthetic protocol."""

import argparse
import csv
from pathlib import Path

from .benchmark import SEEDS, compare, scenario
from .report import figures, tables


def reproduce(output: Path) -> None:
    rows = []
    for seed in SEEDS:
        print(f"Running seed {seed}", flush=True)
        rows.extend(compare(scenario(seed), seed))
    output.mkdir(parents=True, exist_ok=True)
    with (output / "runs.csv").open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=rows[0].keys(), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    (output / "results.md").write_text(tables(rows), encoding="utf-8", newline="\n")
    figures(rows, output)
    print(f"Results written to {output}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path,
                        default=Path(__file__).parents[1] / "output" / "ml")
    reproduce(parser.parse_args().output)
