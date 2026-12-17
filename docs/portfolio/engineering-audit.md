# Engineering audit and delivery plan

> Historical audit of the original application. Source links refer to the baseline commit. See the [release review](../architecture-audit.md) for current findings.

**Review date** 2026-12-15 · **Baseline** [onmind92/my-fin-tracker at 4f09449](https://github.com/onmind92/my-fin-tracker/tree/4f0944912d5952ead1552cf8c11622723753cb83) · **Status** Proposed for review

[Verification](#verification) · [Findings](#findings) · [Delivery plan](#delivery-plan) · [Anomaly detection study](anomaly-detection.md)

## Decision

Keep the Go application, PostgreSQL and React PWA. The highest return comes from making balances, dates and session boundaries consistent across existing features. A separate service for research would add another deployment, a network boundary and another path to private data before a model has demonstrated value.

**Hold a public, writable demo.** A synthetic fixture revealed wrong goal balances, lost historical values on restore and repeat postings after a schedule edit. Review the user isolation and dependency findings before exposing a deployment. An offline study can proceed independently once its input contract is agreed.

The proposed end product is a working tracker plus a reproducible **synthetic expense anomaly benchmark**. A reviewer should be able to reproduce a result, inspect a false positive, and see an ordinary ledger operation work with research disabled.

## System as reviewed

```mermaid
flowchart LR
    UI["React + TypeScript PWA"] -->|JSON, cookie, CSRF| API["Go API / chi"]
    UI -->|static files| SW["Workbox application shell"]
    API --> Auth["Auth service"]
    Auth --> Store["PostgreSQL store / pgx"]
    API --> Store
    API --> Parsers["Quick entry and CSV parsing"]
    Store --> Calc["Calculations and projections"]
    Store --> DB[("PostgreSQL")]
    Worker["Go polling worker"] --> Store
    Store --> Calendar["Recurrence rules"]
    Migrator["Go migrate CLI"] --> DB
    Scraper["External scraper, if configured"] -.-> API
    Scraper -.-> Worker
```

- **Boundaries.** One Go module has three entry points. The API owns validation, authentication and HTTP. The worker polls shared tables, generates scheduled transactions and removes expired sessions. The CLI applies migrations. Compose provides PostgreSQL only. The repository exposes Prometheus-format metrics but contains no scraper deployment or alert rules.
- **State.** PostgreSQL stores RUB amounts as integer minor units. Income and expense rows have a positive magnitude and direction. An internal transfer has two account references. It changes each account and cancels in a total over both accounts. Linked goals, budgets and dashboard values are derived. Import previews live in one API process.
- **Boundaries worth keeping.** Explicit session ownership, hashed opaque session tokens, Argon2id, parameterized SQL, constraints, a schedule occurrence unique index, transaction-scoped writes for imports, pure calendar and arithmetic functions, strict TypeScript, lazy page imports and network-only API handling in Workbox.
- **Main design pressure.** The store currently decides business rules, queries the database and assembles responses. Implementations of the same balance disagree. The UI coordinates many unrelated resources in one component. Extract one tested calculation or use case per change. Keep the existing API and database unless a specific invariant requires a migration.

## Verification

The clean local checkout matched GitHub `master` with zero commits ahead or behind. Scope included 101 tracked files, three Go commands, eight migration pairs, integration and unit tests, frontend sources and tool configuration, lockfiles, README, environment example, Makefile and Compose. No original application source, configuration, migration, dependency or test was edited. Only generated build output and caches were used in the checkout.

| Check | Evidence at the baseline |
| --- | --- |
| Windows amd64, Go 1.27.1 | From `backend/`, `go test -count=1 -cover ./...` passed. A separate `go test -count=1 -json ./...` run counted 40 passing test events. |
| Build and static checks | `go build ./...`, `go vet ./...`, `go mod verify` passed. `gofmt -l .` listed no files. Module verification checks integrity separately from advisories. |
| PostgreSQL | `go test -count=1 -tags=integration -timeout=90s -v ./integration` passed the single scenario on a disposable [PostgreSQL 16.16 test distribution](https://github.com/zonkyio/embedded-postgres-binaries), loopback only, UTC, synthetic records. All eight up scripts ran. Before database setup the suite skipped when the variable was missing and when the connection was unavailable. |
| Additional checks | From an isolated archive of the baseline, `go run ./cmd/migrate up` succeeded. A temporary Go driver called exported store and calculation functions with synthetic inputs using normal pgx settings. The observations below include its reproduction recipes. They are **manual probes**, separate from tracked tests. The instance was stopped and temporary files removed. |
| Node 24.20.0, npm 11.19.0 | In `frontend/`, `npm ls --depth=0`, `npm run lint` and `npm run build` passed with installed dependencies. Vite emitted the PWA manifest and worker, 18 precache entries, 728.10 KiB. Main JS was 280.22 kB, 83.63 kB gzip. Page-load times were not measured. |
| Dependency advisories | `npm audit --package-lock-only --audit-level=high` reported **20** entries, 1 critical, 3 high, 15 moderate and 1 low. `go run golang.org/x/vuln/cmd/govulncheck@v1.4.0 ./...` reported **19** symbol-level findings across three modules and the Go standard library. Both checks signaled findings. No automatic fixes applied. |
| Scope limits | No clean npm installation, Docker Compose run, browser or device test, race detector, concurrency benchmark, down migration, dump recovery, production environment review or penetration test. No customer data, model training or empirical ML metrics. |

### What the tests actually exercise

Statement coverage is package-specific for the ordinary Go suite. The separately tagged database run is excluded from these percentages.

| Package group | Statement coverage |
| --- | --- |
| `calculation`, `recurrence`, `quickentry` | 80.7%, 82.2%, 76.2% |
| `exportdata`, `importdata`, `money` | 85.7%, 81.1%, 92.3% |
| `auth`, `store` | 24.1%, 0.6% |
| `httpapi`, `config`, `observability`, three commands | 0.0% |

A search found no production import of `internal/money`. The expiry test exercises `SessionValid`, while session lookup checks expiration in SQL. The recurrence unit test exercises `FilterUnseen`, while the worker relies on an insert conflict. The database scenario does cover duplicate generation, account isolation, budgets and restore, but it calls service and store methods directly. It removes the transfer before checking the linked goal. No tracked frontend tests, frontend test script or GitHub Actions workflow were found.

## Findings

**P0** blocks a public writable demo. **P1** should be resolved before treating the tracker as a reliable portfolio release. **P2** improves maintainability and scale. The register contains 8 P0, 13 P1 and 5 P2 items, including release checks and policy decisions. “Observed” means executed on synthetic data. “Review” means inferred from source and awaiting a targeted test. “Policy” identifies a product decision. Backend file references beginning with `store/`, `httpapi/` or another package name are relative to `backend/internal/`. Frontend component paths are relative to `frontend/src/`.

### P0 · Data integrity and isolation

#### A1 · Linked goals omit transfers

Observed · [goal query](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/store/goals.go#L40-L62), [account query](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/store/store.go#L56-L64)

Open A at 10,000 minor units and B at 0. Move 2,500 from A to B. The source balance was 7,500, its linked goal remained 10,000 and the total stayed 10,000. The linked goal query omits transfers.

- Share one balance definition with an explicit cutoff. Assert both linked goals equal their respective balances after create, edit and delete. The combined total and cash flow must stay unchanged.

#### A2 · Schedule edits replay completed dates

Observed · [schedule edit](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/store/recurring.go#L130-L161), [worker](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/store/recurring.go#L295-L345)

Run yesterday's daily schedule through noon today in UTC. Two postings were created at 09:00. Changing only the clock to 10:00 and processing again generated two more. Editing resets the cursor to the start. The new instants are distinct to the unique index.

- Default to prospective edits. Preserve posted rows, compute the next eligible local occurrence after the already processed period and make backfill explicit. Re-run the same edit and two worker polls. Expect no duplicate historical dates.

#### A3 · Restoring an archive rewrites history

Observed · [restore](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/store/restore.go#L73-L82), [history](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/calculation/calculation.go#L25-L49)

Restore two accounts opened two months ago with a transfer yesterday to a fresh synthetic user. Yesterday's total changed from 10,000 to 0. Imported accounts receive today's creation time. Earlier points exclude them.

- Preserve source opening dates or add a distinct effective opening date with compatible archive decoding. Compare balances and complete historical series at fixed cutoffs across a round trip, including archived accounts and transfers.

#### A4 · Archive validation differs from interactive entry

Review · [restore boundary](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/store/restore.go), [archive intake](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/httpapi/imports.go#L201-L246)

Restore does not consistently enforce the same ownership, relationship and category-type rules as interactive writes. Preview accepts a version and archive ID before checking the object graph.

- Apply a shared validation policy before preview and again inside the write transaction. Test two isolated synthetic users, global and private categories, duplicate IDs, wrong types and missing links. Reject ambiguous records with zero writes, including the archive marker.

#### A5 · Session changes can retain prior data

Review · [application lifecycle](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/frontend/src/App.tsx#L25-L70), [logout and render](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/frontend/src/App.tsx#L93-L131)

Authentication state and financial state have separate lifetimes. After a session change, stale data and in-flight requests can outlive the session and populate a later view.

- Mount a session-owned subtree, clear forms and previous data on logout and 401, and cancel or ignore late responses. Test A → logout → B with slow and failed loads. No A data may render for B, even for one frame.

#### A6 · CSV confirmation can diverge from preview

Review · [CSV confirmation](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/httpapi/imports.go#L152-L199), [UI](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/frontend/src/pages/DataPage.tsx#L7-L14)

A preview can be confirmed with changed mapping. Token lookup and removal surround a separate database transaction. Concurrent confirmations can insert twice. Parse issues at confirm are discarded.

- Bind an immutable preview revision to owner, file, mapping and timezone. Invalidate the UI selection on change. Claim a unique confirmation ID transactionally and replay the recorded result on retry. Test double submit, expired token, invalid selected row and an intentional duplicate.


### P0 · Release prerequisites

**A7 · Dependency review.** Treat the scanner counts as dated triage inputs. Several entries can describe one library or be inherited through a dependency chain. Static call paths do not establish that the deployed application is exploitable.

| Evidence | Decision before release |
| --- | --- |
| [Go manifest](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/go.mod), Go 1.27.1 used for these tests, `go 1.23.0` declared in the module | Test a supported, patched Go toolchain and pin the CI version. Review the [chi](https://pkg.go.dev/vuln/GO-2026-5777), [pgx](https://pkg.go.dev/vuln/GO-2026-5004) and [x/text](https://pkg.go.dev/vuln/GO-2026-5970) advisories. Check each advisory's conditions against production configuration and test configuration. Upgrade in small groups and record any change to the minimum Go version. |
| [npm lock](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/frontend/package-lock.json), `npm ls cross-spawn zod source-map-js --all` | Critical entry for [cross-spawn](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) 7.0.6 under ESLint and Workbox tooling. High entries for Vite 8.3.1, source-map-js 1.2.1 and Zod 4.6.5. Separate development server, build runner and shipped browser exposure. Review compatible updates and the lock diff before testing the PWA. Avoid forced bulk fixes. |
| [package.json](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/frontend/package.json), [Go vulnerability tooling](https://go.dev/doc/security/vuln/), [npm audit](https://docs.npmjs.com/cli/v11/commands/npm-audit/) | 15 of 19 direct npm declarations specify `latest`. The lock currently records concrete versions. Replace floating declarations deliberately, move build-only tools to dev dependencies where appropriate, use `npm ci`, and repeat scans on each dependency PR. Keep a dated disposition, owner and review date for exceptions. |

**A8 · Deployment and session controls, review.** [Configuration](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/config/config.go#L15-L25) reads the environment and tolerates invalid values. The application environment name does not enforce production settings. Document the trusted ingress, restrict development database binding to loopback, validate production origin, cookie settings, lifetime and non-placeholder credentials at startup. Verify that session and financial responses explicitly disable storage by private or shared caches. Add tests for invalid production configuration, cross-origin rejection and reliable use of two tabs. No deployed environment was assessed.

### P1 · Correctness and recovery

#### B1 · Budget queries wait on their own pool

Observed · [budgets](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/store/budgets.go#L70-L131)

Listing an in-range budget with one database connection hit the 1.5 s context deadline. The list retains rows while each budget queries the pool again. More concurrent callers can exhaust a larger pool as well.

- Fetch spending with one grouped query or close the first result before a batched lookup. One-connection requests must finish. Compare query counts for 1 and 20 budgets.

#### B2 · Budget previews and local calendar days

Observed and review · [dashboard](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/store/store.go#L364-L370), [budget math](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/store/budgets.go#L88-L112)

After disabling the only budget, the preview still returned one inactive row. The total and elapsed day counts use elapsed hours divided by 24. A calendar day can cross a clock change.

- Filter active, currently applicable budgets before taking three. Count local dates with defined inclusive and exclusive endpoints. Check short and long clock-change days, mid-month starts, expired budgets and the first minute of a month.

#### B3 · Partial months include extra expenses

Observed · [range parsing](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/httpapi/server.go#L343-L382), [monthly grouping](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/calculation/calculation.go#L60-L96)

With expenses of 700 on January 2 and 100 on January 16, the January 15–17 interval returned 800 in monthly cash flow. Rounding the filter to month boundaries widens it. Category spending uses the exact interval.

- Filter on the original half-open interval before grouping by local month. Expect 100 from both methods. Align the meaning of “through today” and keep future operations out of current values.

#### B4 · Month-end forecast dates and closed accounts

Observed and policy · [forecast](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/calculation/calculation.go#L162-L176), [ledger selection](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/store/analytics.go#L74-L115)

January 31, 2026 plus one forecast month yielded March 3. History uses currently active accounts, while cash flow can include inactive ones. Archiving one side of a transfer may change prior totals.

- Decide whether history means holdings at that date or a projection of today's active set. Prefer effective dates and label active-only views explicitly. Clamp a monthly anniversary to February 28 and preserve the original anchor for March.

#### B5 · Omitted fields change during edits

Observed and review · [transfers](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/store/transfers.go#L114-L132), [transaction updates](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/store/store.go#L259-L293), [form](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/frontend/src/components/TransactionModal.tsx#L12-L21)

Updating a transfer without its timestamp changed the timestamp. Some PATCH handlers expect full inputs. An empty description becomes an omitted property, so the existing text survives. Editing an uncategorized row can silently select a category.

- Specify omitted, null and set semantics per field. Preserve omitted fields and permit explicit clearing. Test a one-field edit, clearing a note, uncategorized transactions and preserving time precision. Review stale concurrent edits.

#### B6 · Amount conversion and numeric limits

Review · [CSV amounts](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/importdata/csv.go#L116-L149), [quick entry](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/quickentry/parser.go#L62-L72), [UI amounts](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/frontend/src/components/AccountModal.tsx#L7)

Integer storage is sound. Conversion differs by entry path. The browser and quick parser use floating point. CSV multiplies an unrestricted integer by 100. Aggregation and forecast arithmetic can exceed declared ranges.

- Choose a supported range that survives JSON, JavaScript and Go calculations. Use decimal-string parsing with checked bounds. Share fixtures for comma and dot, fractional precision, invalid signs, zero, extreme amounts and aggregate overflow.

#### B7 · Backup size and snapshot consistency

Review · [export](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/store/export.go#L12-L42), [intake](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/httpapi/imports.go#L76-L78), [merge](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/store/restore.go#L186-L212)

Export reads multiple independent snapshots with a one-million-transaction cap. Restore accepts only 10 MiB. A valid export may be too large to import. Active budget conflicts and unresolved references need explicit handling.

- Use a [consistent PostgreSQL snapshot](https://www.postgresql.org/docs/16/transaction-iso.html), deterministic ordering and explicit size errors. Validate versioned fixtures and preview conflicts. Exercise same-owner merge, recurring links, large archives, repeated ID, mid-restore failure and rollback. Distinguish application merge from database disaster recovery.

#### B8 · Worker failures and retries

Review · [worker transaction](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/store/recurring.go#L248-L349), [execution recording](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/store/recurring.go#L218-L223)

One failing rule can undo the batch. A failed execution may remain marked failed after a successful retry. Timezone edits update the profile independently of the next scheduled instant.

- Commit or isolate work per rule, retain attempt history or update final status consistently, and define timezone change behavior. Verify good and bad schedules together, fail → retry, two workers, missing local time and repeated local time.

#### B9 · Multiple tabs invalidate each other’s CSRF tokens

Review · [identity refresh](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/httpapi/auth.go#L71-L79), [API client](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/frontend/src/api/client.ts#L3-L22)

Each profile read replaces the single stored CSRF token. A second tab can invalidate the first tab's next mutation.

- Use a documented session-bound token lifecycle compatible with multiple tabs and session revocation. Test both request orders and token invalidation on logout. See [OWASP guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).


### P1 · Verification and maintainability

- **B10 · Observed.** [The integration harness](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/integration/postgres_test.go#L22-L56) left one test schema in the fresh cluster. `defer admin.Close()` runs before the registered drop and the drop error is discarded. Register cleanup in [last-in-first-out order](https://pkg.go.dev/testing#T.Cleanup), check errors, and assert no test schema remains. Test both setup failure and success. Keep local opt-in behavior, but fail CI if PostgreSQL is missing, unreachable or the required test is skipped.
- **B11 · Review.** Split the single scenario into independently named cases with isolated fixtures and a smaller end-to-end smoke test. Keep default pgx behavior for application calls. The current suite forces simple protocol, fixes the application clock to October 2026, and also relies on SQL `now()`. Pass an explicit cutoff for comparisons. Run the actual migration CLI against ephemeral databases and test reverse migrations only on disposable fixtures.
- **B12 · Review.** Introduce tests through `httptest` and the real router for registration, cookies, CSRF, user isolation, malformed inputs, status codes, preview/confirm, and export privacy. Add one browser suite first for registration → account → expense → transfer → linked goal → logout → different user. Test invalid imports, retry and loading failures. Retain pure unit tests for arithmetic and scheduling.
- **B13 · Review.** [DataPage](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/frontend/src/pages/DataPage.tsx#L8-L14) resets busy flags but does not show caught upload failures or returned row issues. [The transaction list](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/frontend/src/App.tsx#L59-L66) requests only the first 100 rows. Provide a next page, stable order, partial failure states, visible row issues and an accessible status announcement. Test 101 records, failed uploads and a retry. Make date entry and rendering consistent when device and profile zones differ.

### P2 · Efficiency, operations and presentation

- **C1 · Review.** [App](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/frontend/src/App.tsx#L59-L70) launches ten requests together and refreshes the group after mutations and range changes. [Dashboard](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/store/store.go#L324-L370) calls the ledger loader directly and indirectly via goals and forecast. One ledger load scans accounts, transactions and transfers. History rescans for each point. Profile with synthetic 1k/10k/100k ledgers, record query count, p50/p95, allocations and pool wait. Then reuse a request snapshot, limit reads by period, and compute running totals in time order. Test equivalence before adding indexes or caches. No latency gains are claimed.
- **C2 · Review.** Preview memory is bounded per request but lacks an aggregate quota. CSV parsing materializes the file, performs per-row lookups, and checks prior database entries without comparing rows inside the file. Limit simultaneous previews, rows, columns and retention. Batch lookups and flag possible within-file repeats while keeping the user's override. Test two identical legitimate purchases. Keep the single-instance limitation explicit.
- **C3 · Review.** [Metrics](https://github.com/onmind92/my-fin-tracker/blob/4f0944912d5952ead1552cf8c11622723753cb83/backend/internal/observability/metrics.go#L43-L84) expose counts and duration sums. These cannot recover p95. Worker and API both report the database session gauge. A failed count currently looks like zero. Define one gauge owner, a bounded scrape timeout and an error signal. Ensure panic responses are counted and logs follow the same redaction policy as normal requests. Run a scrape test and an isolated dump/restore drill with row counts and historical totals.
- **C4 · Review.** Format the compressed JSX in a dedicated mechanical PR, then separate authentication, page data, forms and dates. Keep the deterministic parser and linear 24-month projection labeled as such. Avoid adding another state library or moving to microservices until a measured issue warrants it.
- **C5 · Review.** The README combines Russian and English and assumes that copying the root environment file configures host processes. Go reads process variables. [Vite](https://vite.dev/guide/env-and-mode) uses its own project environment. The lock specifies stricter Node ranges than “20+”. The README also states a blanket 1 MiB request limit and successful schema removal. Provide a tested English quickstart, `npm ci`, a version table, HTTP examples, an ER diagram, a recovery runbook and an explicit distinction between implemented, tested and proposed work. Keep Russian instructions accessible. Document the current PWA cache policy, host CSP and offline limitations. Ask the owner to choose a project license before promising reuse.

## Delivery plan

Each row is a milestone. Use a short-lived branch and draft PR per coherent change, with one behavior regression per fix when possible. Keep CI, mechanical formatting, dependency upgrades and behavior changes reviewable separately. Preserve the existing endpoints, UI workflows, stored records and archive compatibility. Use additive migrations for schema changes. The implementation sequence below requires plan approval.

| Stage | Changes in review order | Exit evidence |
| --- | --- | --- |
| 0 · Baseline | This audit and [research proposal](anomaly-detection.md). Decide whether a schedule edit applies prospectively, how historical balances treat closed accounts, and which import conflicts to reject. | Decision notes with examples. The original implementation remains unchanged. |
| 1 · Make tests trustworthy | Fix B10–B11. Add the first GitHub Actions job using a [PostgreSQL service](https://docs.github.com/en/actions/tutorials/use-containerized-services/create-postgresql-service-containers). Add router fixtures, then a browser smoke test. Record current behavior before correcting it. | A clean checkout builds. A deliberately unavailable test database fails the required job. A working run executes the named test and leaves no schemas. |
| 2 · Keep users isolated | Separate A4, A5, A7, A8 and B9 changes. Review private details before release. Validate both API and frontend session transitions. | Two-user and two-tab tests, redaction checks, dependency diff and dated scan disposition. No public writable deployment yet. |
| 3 · Restore ledger invariants | Pair a failing synthetic case with each fix for A1–A3, A6, B1–B8. Address repeat postings and recovery first. Keep each PR small. | Each probe above becomes a committed regression test. Balances, intervals and history agree. Imports are retry-safe and old archives have a documented path. |
| 4 · Prepare the application for review | B12–B13, C1–C5. Prioritize a verified English README, data flow and schema diagrams. Improve UI state and performance based on measurements. | Fresh setup on a second environment, reproducible smoke run, screenshot with synthetic data, recovery evidence and documented limitations. |
| 5 · Freeze the study protocol | Agree on the target, generator, seeds, splits, validation budget and failure criteria. Build offline generation and deterministic controls first. This work can start after stage 1 if it stays independent of production. | Data sheet, generator tests, identical hashes for repeat runs in the pinned environment, and leakage tests. |
| 6 · Compare and explain | Implement the statistical controls and one model. Freeze the configuration, evaluate, plot, and analyze false positives and missed events. | Machine-readable runs, paired comparisons, figures regenerated from artifacts, limitations and English research report, including null results. |
| 7 · Integrate a demonstration | After stages 2–6, add a read-only synthetic results view with a feature flag. Keep real accounts out of research. | Demo works with and without the results bundle. No new ledger writes, production data access or training dependency. Publish only after review. |

**Suggested first PR after approval** — [CI baseline](https://github.com/onmind92/my-fin-tracker/pull/2). Use a Linux runner with read-only repository permissions, a pinned toolchain and a disposable PostgreSQL 16 service. Run Go formatting, vet, unit tests, race tests where supported and build. Run integration tests with an explicit CI requirement, separate per-package coverage and a checked cleanup assertion. Run locked frontend install, ESLint, TypeScript/Vite build and a manifest check. Pin external actions to reviewed immutable revisions. Keep advisory reporting visible immediately, with a policy for new findings and a dated baseline for existing ones. Never use production credentials or data in CI.

For subsequent PRs, document the invariant, a synthetic counterexample, verification commands, observed outcome, migration and rollback considerations, and human versus AI contributions. Default rollback is an application revert or disabling a feature. Rehearse data changes on disposable copies first. Do not silently delete existing rows that appear duplicated.

## Authorship and interview preparation

This audit, isolated probes, diagrams and proposed research protocol were prepared by **an AI assistant** in response to the project owner's brief. The owner supplied the goals, constraints and repository. No independent implementation, validation or authorship of the existing code is attributed to the owner by this document. The study is a proposal. No ML result exists here.

A useful personal contribution would be to choose one invariant, predict the outcome of the synthetic fixture by hand, write or review its regression test, and explain the fix and remaining assumptions. Keep a dated record linking each contribution to a commit or experiment. In a presentation, distinguish what was implemented personally, what AI proposed, and what was independently checked.
