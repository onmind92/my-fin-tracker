# Architecture review for the portfolio release

This review covers the application at `badd792` and the portfolio branch. An AI assistant inspected the code and documented the trade-offs. CI results belong to the exact commit shown on the pull request. This review includes no production traffic measurements or real financial records.

## Deployment boundaries

```mermaid
flowchart LR
  subgraph Hosted synthetic demo
    V[Visitor] --> S[Static files and study PDF]
    S --> M[React review and in-memory decisions]
  end
  subgraph Private application
    P[PWA] --> G[Go API]
    G --> D[(PostgreSQL)]
    W[Recurring worker] --> D
    G --> R[Go statistical rule]
  end
  subgraph Offline experiment
    Y[Python simulator] --> E[Five detectors]
    E --> F[Tables and figures]
    E --> J[Versioned replay JSON]
  end
  J -. build time .-> S
  J -. embedded .-> G
```

Keep Go and PostgreSQL together as the transactional system. The worker shares storage and domain rules. A separate model server would add availability and data handling obligations without evidence that it improves this use case. The [study](../research/ml/README.md) shows a small, uncertain AP gap in favor of a rule on one simulator. The [hosted entry point](../frontend/portfolio/main.tsx) needs only a static server. The account-based demo still exercises the full HTTP stack locally.

## Findings and acceptance tests

Priorities reflect the deployment context. P1 items matter before expanding the private service to other users. P2 items can follow measured demand.

| Priority | Evidence and consequence | Next change and acceptance test |
| --- | --- | --- |
| P1 | The [recovery drill](../scripts/recovery-drill.sh) validates a fresh synthetic database. A local volume and a CI run cannot establish how much production history would survive host loss. | Before hosting private ledgers, assign a backup owner, choose retention and recovery targets, store protected copies separately and time a full isolated restore. Record the newest recovered entry and elapsed time. |
| P1 | [File previews](architecture.md) live in one API process. A restart or routing to a second instance can lose an unconfirmed preview. Receipts protect completed imports. | Keep one API instance for this workflow. Before scaling out, test preview on A and confirmation on B, including expiry and retries. Move only short-lived preview state to shared storage if needed. |
| P1 | [Ledger refresh](../frontend/src/hooks/useLedger.ts) combines ten requests. The revision guard rejects late refreshes, but concurrent writes can give different requests different snapshots. A single failed request holds back the whole view. | Reproduce with a transfer between two reads. Bundle financial totals that must agree under one read-only repeatable-read transaction. Fetch independent history ranges separately. Verify total wealth stays constant across the transfer. |
| P2 | [Expense review](../backend/internal/store/anomalies.go) materializes 210 calendar days and recomputes eligibility on each verdict. The day limit leaves row count open. | Benchmark synthetic dense histories at several sizes. Measure allocations and latency, then consider streaming the ordered rows. Preserve tied timestamps, version checks and sparse channel behavior in parity tests. |
| P2 | Feedback is versioned by transaction update time. Changes in surrounding history or reference statistics can change the reason while the original purchase is unchanged. | Decide whether a verdict describes a purchase or a specific detection. Test a backdated import and a time-zone change. If reasons must be reviewed again, include a detector revision in the decision key. |
| P2 | The [language table](../frontend/src/lib/language.ts) uses Russian source strings as typed keys. User content, server errors and imported names can retain their original language. | Introduce stable error codes and translate them at the UI boundary. Test both languages on form failures, CSV headers and repeated logins. Preserve imported text exactly. |

## Research risks

The [replay](../research/ml/replay.py) deliberately selects the union of alerts for one owner. It excludes missed events. Derive performance from the full held-out rows in [runs.csv](../research/ml/runs.csv). The product uses local time, individual history and a fixed threshold of three standard deviations. The experiment pools timing references and calibrates on validation. Keep the two evaluations separate. Before changing the live rule, reproduce its exact time windows on fresh synthetic histories and report false alerts per owner alongside AP.

The public deployment contains no account access, uploads or persistence of review decisions. The static check exercises a browser at desktop and mobile widths. A real device check, production load study and independent code review remain open.
