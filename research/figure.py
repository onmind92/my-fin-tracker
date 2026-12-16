"""Draw the per-seed ranking metric without plotting dependencies."""

from .baselines import FEATURE_SETS, METHODS


def render(runs: list[dict]) -> str:
    points = {}
    for run in runs:
        for item in run["results"]:
            key = item["method"], run["seed"], item["features"]
            points[key] = item["average_precision"]
    step = 24
    block = step * len(runs) + 32
    height = 172 + len(METHODS) * block
    upper = min(10, int(max(points.values()) * 10) + 1)

    def x(ap):
        return 226 + 556 * ap * 10 / upper

    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="840" height="{height}" '
        f'viewBox="0 0 840 {height}" role="img" aria-labelledby="title description">',
        '<title id="title">Average precision by method and evaluation seed</title>',
        '<desc id="description">Each row compares amount and context for one seed. '
        'Higher scores are better. The accompanying table reports means.</desc>',
        '<rect width="100%" height="100%" rx="14" fill="#f7faf9"/>',
        '<g font-family="Arial, sans-serif" fill="#16342c" font-size="15">',
        '<text x="34" y="42" font-size="25" font-weight="bold">Average precision by seed</text>',
        '<circle cx="42" cy="76" r="6" fill="#af501a"/>',
        '<text x="56" y="81">Amount only</text>',
        '<rect x="200" y="70" width="12" height="12" fill="#00796b"/>',
        '<text x="222" y="81">Amount, time of day and purchase interval</text>',
        '<text x="34" y="121" font-weight="bold">Method</text>',
        '<text x="131" y="121" font-weight="bold">Seed</text>',
    ]
    for tick in range(upper + 1):
        col = x(tick / 10)
        parts += [
            f'<path d="M {col:.1f} 134 V {height - 32}" stroke="#d3dfdc"/>',
            f'<text x="{col:.1f}" y="121" text-anchor="middle">{tick / 10:.1f}</text>',
        ]
    for i, method in enumerate(METHODS):
        top = 158 + block * i
        parts.append(f'<text x="34" y="{top + 5}" font-weight="bold">{method.upper()}</text>')
        for j, run in enumerate(runs):
            y = top + step * j
            seed = run["seed"]
            a, b = [x(points[method, seed, f]) for f in FEATURE_SETS]
            parts += [
                f'<text x="131" y="{y + 5}">{seed}</text>',
                f'<path d="M {a:.1f} {y} H {b:.1f}" stroke="#9aadaa" stroke-width="2"/>',
                f'<circle cx="{a:.1f}" cy="{y}" r="6" fill="#af501a"/>',
                f'<rect x="{b - 6:.1f}" y="{y - 6}" width="12" height="12" fill="#00796b"/>',
            ]
    return "\n".join([*parts, "</g>", "</svg>", ""])
