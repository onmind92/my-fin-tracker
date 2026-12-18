# Architecture and data model

One Go module builds separate API, worker, migration and demo commands. The first two share PostgreSQL. Keeping account rules and background postings in the same module lets both use the same transaction boundaries and calendar logic.

```mermaid
flowchart LR
    UI["React + TypeScript PWA"] -->|JSON and files| API["Go API / chi"]
    API --> Auth["Session and CSRF checks"]
    Auth --> Store["Store / pgx"]
    API --> Store
    API --> Preview["In-memory previews"]
    Worker["Go worker"] --> Rules["Local calendar rules"]
    Worker --> Store
    Store --> DB[("PostgreSQL 16")]
    Migrate["Migration command"] --> DB
    Prom["Prometheus"] -.->|scrape| API
    Prom -.->|scrape| Worker
```

## Code map

| Concern | Entry point | Responsibility |
| --- | --- | --- |
| Browser session | [App](../frontend/src/App.tsx) | Restore a session and reset the authenticated workspace on identity changes |
| Screen coordination | [SessionWorkspace](../frontend/src/SessionWorkspace.tsx) | Navigation, actions, dialogs and page composition |
| Read state | [useLedger](../frontend/src/hooks/useLedger.ts) | Collect API results and publish the latest complete refresh |
| Transport | [HTTP router](../backend/internal/httpapi/server.go) | Middleware and route registration with handlers grouped by resource |
| Persistence | [Store](../backend/internal/store) | Parameterized SQL, ownership checks and atomic writes |
| Scheduling | [Recurring store](../backend/internal/store/recurring.go) | Lock due schedules, build a local plan and record outcomes |
| Disposable runs | [Demo](../backend/cmd/demo/main.go) and [sandbox database](../backend/internal/sandboxdb/schema.go) | Serve a same-origin build and isolate each run in a fresh schema |

A user may choose 1M and then 3M before the first response arrives. The hook assigns each refresh an increasing number. Only the current number can publish results, errors or loading state. The earlier HTTP requests can still finish. This preserves the latest choice but still downloads all ten resources when the range changes. The UI shows up to 100 recent transactions. A complete UI refresh spans separate HTTP requests and can observe concurrent writes between reads.

## Relational model

The diagram shows selected keys. See [the SQL migrations](../backend/migrations) for full columns, checks, deletion rules and indexes. A circle marks an optional relationship. Categories with no owner belong to the shared catalog.

```mermaid
erDiagram
    users ||--o{ accounts : owns
    users |o--o{ categories : defines
    users ||--o{ sessions : opens
    users ||--o{ transactions : posts
    users ||--o{ transfers : moves
    users ||--o{ goals : sets
    users ||--o{ budgets : plans
    users ||--o{ transaction_templates : saves
    users ||--o{ recurring_transactions : schedules
    users ||--o{ recurring_executions : records
    users ||--o{ restore_imports : restores
    users ||--o{ csv_receipts : confirms
    users ||--o{ anomaly_feedback : reviews
    transactions |o--o{ anomaly_feedback : identifies
    accounts ||--o{ transactions : holds
    accounts ||--o{ transfers : source
    accounts ||--o{ transfers : destination
    accounts |o--o{ goals : tracks
    accounts |o--o{ transaction_templates : defaults
    accounts ||--o{ recurring_transactions : funds
    categories |o--o{ transactions : groups
    categories ||--o{ budgets : limits
    categories |o--o{ transaction_templates : suggests
    categories |o--o{ recurring_transactions : classifies
    recurring_transactions |o--o{ transactions : generates
    recurring_transactions ||--o{ recurring_executions : logs
    transactions |o--o{ recurring_executions : links
    transfers {
        uuid id PK
        uuid from_account_id FK
        uuid to_account_id FK
        bigint amount_minor
    }
    transactions {
        uuid id PK
        uuid account_id FK
        uuid category_id FK
        uuid recurring_transaction_id FK
        bigint amount_minor
    }
    csv_receipts {
        uuid user_id PK, FK
        uuid upload_id PK
        bytea selection_hash
    }
```

Foreign keys check that references exist. Store queries also scope records to the authenticated user. For example, a transfer needs two distinct active accounts owned by that user with equal currency. An opaque session cookie identifies the user. PostgreSQL stores the SHA-256 digest of the session secret. Passwords use salted Argon2id. The API derives a stable per-session CSRF token with HMAC-SHA-256 so one tab can reload without invalidating the other tab's writes.

## How to check the arithmetic

Amounts are integer kopecks. A RUB 1.10 posting adds 110 units exactly. For each account at a cutoff, start with the opening balance, add income and incoming transfers, then subtract expenses and outgoing transfers. A transfer of amount `x` contributes `−x + x = 0` across both accounts. Counting either leg as income or spending would distort the dashboard. A goal linked to one account can still change.

The daily view groups postings by account and local date, then sums changes to produce a running total. Only the last manual valuation for each day is used. Carrying it forward until the next revision preserves its original valuation date. A missing valuation never borrows a later day's price. The browser receives daily totals and change dates together, so dragging the chart makes no requests. The static portfolio preview retains its fixed sample series.

The demo's six closed months contribute 15,000, 14,000, 13,000, 12,000, 11,000 and 10,000 RUB. Their mean is 75,000 / 6 = 12,500 RUB. The current month contributes 3,000 RUB to the balance and stays out of that mean. The six-month projection is 93,000 + 6 × 12,500 = 168,000 RUB. This assumes a constant monthly surplus. The example has a downward trend, which illustrates how the assumption can overstate future growth. The projection has no learned parameters or uncertainty estimate.

## Recurring writes

A schedule stores local time and uses the owner's IANA time zone. The worker locks due rows with `FOR UPDATE SKIP LOCKED`. It computes dates in local calendar time and stores instants in UTC. A partial unique index on `(recurring_transaction_id, scheduled_for)` and conflict handling guard against posting the same scheduled instant twice.

Edits lock the same schedule. After a successful posting, the revised rule starts on the first matching local date strictly after the last posted day. A change to the clock time cannot repeat a completed day. Unprocessed dates after that boundary remain eligible for catch-up. Existing duplicates are left untouched.

## Import and recovery boundaries

```mermaid
sequenceDiagram
    participant UI as Browser
    participant API as Go API
    participant DB as PostgreSQL
    UI->>API: Upload CSV or XLSX
    API-->>UI: Account hint and token
    UI->>API: Submit token and destination account
    API->>DB: Check references and possible duplicates
    API-->>UI: Summary and replacement token
    UI->>API: Confirm token
    API->>DB: Check receipt, recheck duplicates and commit batch atomically
    alt First successful selection
        DB-->>API: New receipt and imported count
    else Same selection retried
        DB-->>API: Stored count
    else Different selection on confirmed upload
        DB-->>API: Conflict
    end
    API-->>UI: Count or error
```

A preview expires after 15 minutes or process restart. Receipts persist per owner and upload. The duplicate heuristic cannot guarantee that two similar purchases are the same event. Only the manual compatibility API allows an intentional repeat from a separate upload.

JSON restore validates source ownership, canonical identifiers, links and category types during preview and again inside the transaction. It remaps private IDs to the destination user. Shared categories must match the installed catalog by ID, name and type. A unique owner and archive pair guards against replay. Database disaster recovery uses separate [backup procedures](operations.md).

## Expense review

The [Go detector](../backend/internal/anomaly/analysis.go) reads the owner's posted expenses through the current instant. It uses 30 local calendar days including today for review and the preceding 180 days for reference. It looks beyond the transaction list's 100-row UI limit. The calculation runs on demand and uses one ordered pass through the selected history.

For each channel, compute the positive deviation from its reference mean in units of population standard deviation. Alert when the largest score exceeds 3. This fixed product threshold differs from the study's validation cutoff. Its alert volume depends on each user's history.

- Use the log of kopecks per category with at least 10 prior examples. Uncategorized purchases share a group.
- Pool time and gap channels per user. Each requires 20 historical observations. Measure circular distance from 14:30 in the user's time zone and the negative log of one plus elapsed seconds since the previous distinct expense timestamp. Simultaneous rows share a predecessor.
- Skip constant or sparse channels. A row is eligible if at least one channel has sufficient variation and history. Earlier review events advance the previous timestamp. Reference statistics remain fixed for the whole window.

The time feature assumes daytime spending. A travel schedule, a batch of imports or a change in routine can produce false alerts. The synthetic performance figures describe a different calibration and population. A high score is a prompt for review.

The [replay exporter](../research/ml/replay.py) runs the full-feature study for seed 211, then selects owner u05 for illustration. The [embedded file](../backend/internal/anomaly/replay.json) contains the union of flagged examples, their original labels and thresholds. This is a selected example and omits missed interventions. Regenerate it with `python -m research.ml.replay` in the [ML environment](../research/ml/README.md). CI checks the regenerated JSON. The running application requires only Go and PostgreSQL for this API.

Z-score shows the channel with the largest deviation. For Isolation Forest, the exporter sets one standardized channel at a time to zero, scores again and reports the largest drop from the original score. This is a local sensitivity check. Each gauge marks its own threshold at three quarters of its width and caps the fill at full width. Scores use different scales and are not probabilities.

Decisions in `anomaly_feedback` belong to a user and item. A ledger decision references the transaction and its update timestamp. Editing a transaction invalidates its previous decision and deleting it removes the row. Demo decisions reference a versioned sample. Decisions filter the review queue only. User JSON archives omit them. Database backups include them.

An AI assistant implemented the integration, tests, replay, documentation and screenshot from the owner's brief.

## Research boundary

The [offline anomaly benchmark](../research/README.md) uses a versioned generator, fixed seeds and labels kept outside scoring inputs. It splits by time before fitting statistical references. Only earlier timestamps enter the gap feature. The [published results](../research/results.md) compare three methods under two feature sets. The demo remains a separate arithmetic fixture. The Python command has no access path to application data and needs no database credentials. The [optional ML experiment](../research/ml/README.md) reuses the generator, feature transformations and metrics with fresh seeds. Its fitted models and thresholds live in memory during the experiment. The benchmark exports measurements and charts. A separate command produces the synthetic replay. See the [portfolio review](architecture-audit.md) for deployment boundaries and remaining risks.
