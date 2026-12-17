"""Create fictional expense histories without reading any external data."""

from dataclasses import dataclass, replace
from datetime import date, datetime, time, timedelta, timezone
from random import Random

START = date(2025, 1, 1)
SPLITS = (("train", 180), ("validation", 60), ("test", 60))
KINDS = ("spike", "night", "repeat")
# Approximate category scales in kopecks, chosen for this simulation.
CATEGORIES = (("Food", 65000), ("Transport", 18000), ("Shopping", 160000),
              ("Entertainment", 90000), ("Health", 110000))
USERS = 8


@dataclass(frozen=True)
class Expense:
    owner: str
    occurred_at: datetime
    category: str
    amount_minor: int


@dataclass(frozen=True)
class Partition:
    rows: tuple[Expense, ...]
    labels: tuple[str, ...]


def ordinary_day(rng: Random, day: date, user: int) -> list[Expense]:
    """Draw 2–5 purchases with occasional ordinary tails and weekend effects."""
    midnight = datetime.combine(day, time(), tzinfo=timezone.utc)
    rows = []
    for _ in range(rng.randint(2, 5)):
        category, scale = rng.choice(CATEGORIES)
        weekend = 1.25 if day.weekday() >= 5 and category == "Entertainment" else 1
        factor = rng.triangular(0.25, 2.2, 0.8)
        if rng.random() < 0.04:
            factor *= 2.5
        amount = round(scale * (0.65 + user / 10) * weekend * factor)
        minute = rng.randrange(1440) if rng.random() < 0.05 else rng.randrange(420, 1320)
        at = midnight + timedelta(minutes=minute, seconds=rng.randrange(60))
        rows.append(Expense(f"u{user:02}", at, category, amount))
    return sorted(rows, key=lambda row: row.occurred_at)


def inject(rng: Random, rows: list[Expense], kind: str) -> tuple[int, Expense]:
    if kind == "repeat":
        # Replace a later purchase with a copy, keeping the original and the day.
        index = rng.randrange(len(rows) - 1)
        source = rows[index]
        at = source.occurred_at
        last = at.replace(hour=23, minute=59, second=59)
        delay = min(rng.randint(15, 300), int((last - at).total_seconds()))
        return index + 1, replace(source, occurred_at=at + timedelta(seconds=delay))
    index = rng.randrange(len(rows))
    row = rows[index]
    if kind == "spike":
        return index, replace(row, amount_minor=round(row.amount_minor * rng.uniform(1.8, 4)))
    if kind == "night":
        # Always change the timestamp, even if the original was already at night.
        minute = (row.occurred_at.minute + rng.randint(1, 59)) % 60
        return index, replace(row, occurred_at=row.occurred_at.replace(
            hour=rng.randrange(4), minute=minute))
    raise ValueError(f"unknown intervention {kind}")


def generate(seed: int, rate: float = 0.02) -> dict[str, Partition]:
    """Use independent streams per split and per generation stage."""
    if not 0 <= rate <= 0.1:
        raise ValueError("rate must be in [0, 0.1]")
    result = {}
    start = START
    for name, length in SPLITS:
        rng = Random(f"expenses-v1/{seed}/{name}/ordinary")
        days = [ordinary_day(rng, start + timedelta(days=d), user)
                for d in range(length) for user in range(USERS)]
        start += timedelta(days=length)
        count = 0 if name == "train" else round(rate * sum(map(len, days)))
        changes = Random(f"expenses-v1/{seed}/{name}/interventions")
        selected = changes.sample(range(len(days)), count)
        plan = {day: KINDS[i % len(KINDS)] for i, day in enumerate(selected)}
        examples = []
        for day, rows in enumerate(days):
            changed = -1
            if day in plan:
                changed, replacement = inject(changes, rows, plan[day])
                rows[changed] = replacement
            examples.extend((row, plan[day] if j == changed else "normal")
                            for j, row in enumerate(rows))
        examples.sort(key=lambda pair: pair[0].occurred_at)
        events, labels = zip(*examples)
        result[name] = Partition(events, labels)
    return result
