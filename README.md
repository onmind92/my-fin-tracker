# Personal Finance Tracker

A bilingual Go and PostgreSQL ledger with a React dashboard and a reproducible study of unusual spending. How well can five detectors rank rare events when the review budget is limited to 2% of validation expenses?

**[Try the public demo](https://fin-tracker-research.determinedgown.chatgpt.site) · [Read the study (PDF)](output/pdf/expense-anomalies.pdf) · [Portfolio walkthrough](docs/portfolio.md) · [Architecture review](docs/architecture-audit.md)**

**Key finding.** Across five synthetic histories at 2% injection, Z-score reached a mean average precision of **0.297** and Isolation Forest reached **0.280**. At the calibrated cutoff, Z-score caught 55 of 168 interventions and flagged 126 ordinary purchases. [Explore the results and limitations](research/ml/README.md).

The public demo opens in English on first use. Compare two detectors, reveal synthetic labels and try a transfer. The browser holds changes in memory until reset, reload or 15 minutes after starting the demo. Language preference can persist. The hosted version has no connection to the ledger API. Use the local setup below for account creation, imports and persistent review decisions within a demo session.

**[Architecture and schema](docs/architecture.md) · [HTTP API](docs/api.md) · [Setup, testing and recovery](docs/operations.md)**

![Synthetic dashboard showing 93,000 RUB across two accounts and a six-month balance history](docs/demo.png)

## Run the synthetic demo

The full app supports RUB accounts, transfers, recurring entries, budgets, savings goals, private categories and manually valued assets. Switch between English and Russian at login or in the dashboard. Try quick entry with `coffee 350` or `такси 740 вчера`.

On **Overview**, drag along the net worth chart, tap a date or step through the days with the arrow buttons. The breakdown shows each active account and the latest manual asset valuations known on that date. Excluded assets are labeled separately.

Open **Capital** to compare balances by period and distinguish savings, contributions, asset revaluations and changes in what is tracked. The allocation chart, all-time records and cash reserve estimate use the [capital calculation rules](docs/api.md#capital). With the synthetic ledger, the current month adds 3,000 RUB and 93,000 RUB covers about 1.9 months at the last three complete months' average spending.

On phones, open the top-left menu for **Assets**, **Categories** or **Bank statement**. The Transactions screen also links to the importer. Choose a single-account RUB statement in CSV or Excel (.xlsx) format, check the automatic summary and confirm once. Choose a destination only if the tracker cannot match it. [Read about portfolio calculations, statement formats and import rules](docs/api.md#assets-and-private-categories).

Use Go 1.27.5, Node.js 24 with npm and a **disposable PostgreSQL 16 database**. The first command starts an isolated Compose project on the local machine. It needs Docker Compose and a free port 5432. If you already have a disposable server, skip that command and replace the example URL. The role needs permission to create schemas.

From the repository root in Bash, run

```bash
docker compose -p finance-demo up -d --wait postgres
(cd frontend && npm ci && npm run build:demo)
cd backend
DEMO_DATABASE_URL='postgres://finance:finance@127.0.0.1:5432/finance?sslmode=disable' go run ./cmd/demo
```

In PowerShell, run

```powershell
docker compose -p finance-demo up -d --wait postgres
Set-Location frontend
npm.cmd ci
npm.cmd run build:demo
Set-Location ../backend
$env:DEMO_DATABASE_URL = 'postgres://finance:finance@127.0.0.1:5432/finance?sslmode=disable'
go run ./cmd/demo
```

Open the printed `http://127.0.0.1` URL including its random port. Sign in with `demo@example.com` and `synthetic-demo-only`. These credentials are public. Keep the demo local and use fictional entries only.

The [demo command](backend/cmd/demo) requires an explicit `DEMO_DATABASE_URL`. It creates a fresh schema, applies embedded migrations, restores a [fictional ledger](backend/internal/demo/ledger.go) and serves the built UI and API on one origin. It uses two-hour sessions and leaves the recurring worker off. Press Ctrl+C for graceful cleanup. An abrupt kill can leave a schema behind. To stop the dedicated Compose project, run `docker compose -p finance-demo down` from the repository root.

## Verify the numbers

The fixture uses 26 transactions and one internal transfer. Dates follow the current UTC month. Generated IDs change on each run. These figures apply to a fresh session before edits.

| Screen | What to check | Expected result |
| --- | --- | --- |
| Overview (Обзор) | Opening balance + six closed months + this month | 15,000 + 75,000 + 3,000 = 93,000 RUB |
| Accounts (Счета) | Move 30,000 from Everyday to Reserve | 63,000 + 30,000 = 93,000 RUB |
| Goals (Цели) | Study fund tracks Reserve | 30,000 / 50,000 = 60% |
| Budgets (Бюджеты) | Food expenses this month | 2,000 / 10,000 = 20% |
| Overview (Обзор) | Extrapolate the last six completed months | 93,000 + 6 × 12,500 = 168,000 RUB |

Try adding a fictional expense and switching between chart ranges. Restart the demo to get a new ledger. The [browser test](frontend/e2e/demo.spec.ts) verifies the initial API values and uses controlled responses to exercise out-of-order refreshes. The screenshot above is captured before those responses.

## Review unusual expenses

Open **Alerts → Demo** (**Отклонения → Демо**) after signing in. The comparison replays a synthetic test history with 207 expenses. Ten purchases crossed at least one detector's threshold. Select a row to compare both scores, inspect the explanation and reveal the generator label. Mark an expected purchase with **Ожидаемый**, then find it under **Ожидаемые** and choose **Вернуть к проверке** to undo.

![Synthetic review showing a night purchase and two detector thresholds](docs/review.png)

**Мои расходы** scores the signed-in user's recent expenses in Go. The demo tab uses a fixed synthetic replay prepared by Python. Review decisions are private to the account and do not alter balances or train the models. Apply migration 000010 before upgrading a persistent instance. See the [scoring design and limitations](docs/architecture.md#expense-review).

## Engineering choices

- Store amounts in integer minor units. A transfer has one source and one destination and contributes zero to aggregate cash flow.
- Share SQL and calendar rules across the API and worker. Use row locks and a unique scheduled occurrence to handle overlapping runs.
- Preview files before committing changes. CSV receipts support retries and JSON restore remaps private references.
- Exercise the real HTTP stack with PostgreSQL and a browser in [GitHub Actions](.github/workflows/ci.yml). See the [local commands and test limits](docs/operations.md).

## Research question

Do purchase times and intervals improve anomaly detection beyond amounts alone? The [offline experiment](research/README.md) compares Z-score, IQR and MAD across five synthetic histories. Run `python -m research` from the repository root with CPython 3.12 or 3.14. No database or third-party Python packages are needed.

On these simulated expenses, adding time features increased mean average precision for all three methods. It also reduced recall for amount spikes at the validation alert budget. See the [reproducible results](research/results.md) and [trade-offs](research/README.md#findings-and-failure-cases).

The [machine learning study](research/ml/README.md) compares Isolation Forest and Local Outlier Factor with those three rules on five fresh histories. Z-score led on mean average precision at 2% injection. Isolation Forest led at 0.5%. The report includes a feature comparison, an analysis of missed night purchases and instructions for the optional Python environment.

## Scope and attribution

The app's forecast extends a historical mean. It can miss trends and seasonality. Personal expense review uses a statistical rule. Isolation Forest results are available on synthetic examples.

The owner defined the project goals and required synthetic data. An AI assistant implemented the changes in this series, wrote tests and documentation, designed and ran the experiments and prepared the demo. Independent reproduction by the owner is pending. See the [initial audit](docs/portfolio/engineering-audit.md) and the [research proposal](docs/portfolio/anomaly-detection.md) for the original plan.
