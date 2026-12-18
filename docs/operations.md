# Development and operations

For a temporary, populated instance use the [synthetic demo](../README.md). The regular application starts empty for a new user and runs a separate recurring worker.

## Run a persistent development instance

Use PostgreSQL 16, Node 24, npm and Go. The module declares Go 1.26.0 and requests toolchain 1.27.5. CI uses Go 1.27.5 and Node 24.24.0. Stop the demo Compose project first if it occupies port 5432.

From the repository root in Bash, prepare the database and dependencies.

```bash
docker compose up -d --wait postgres
(cd backend && go run ./cmd/migrate up)
(cd frontend && npm ci)
```

Run each command in its own terminal from the repository root.

```bash
(cd backend && go run ./cmd/api)
(cd backend && go run ./cmd/worker)
(cd frontend && npm run dev)
```

Open http://localhost:5173 and register a test account. The API listens on port 8080. Docker Compose binds PostgreSQL to IPv4 loopback and retains data in a named volume. Stop the processes with Ctrl+C and run `docker compose down` to stop PostgreSQL. [Makefile](../Makefile) targets include `db-up`, `migrate-up`, `backend`, `worker`, `frontend`, `test`, `integration-test` and `build`.

## Configuration

[.env.example](../.env.example) lists development examples. Go reads process environment variables directly. Export overrides in each relevant shell. Vite reads its own environment at build time. Keep secrets out of `VITE_*`.

| Variable | Default or role |
| --- | --- |
| `DATABASE_URL` | `postgres://finance:finance@localhost:5432/finance?sslmode=disable` for local development |
| `HTTP_ADDR` | Overrides platform `PORT`. Fallback `:8080` |
| `APP_ENV` | `development`. Set production options explicitly |
| `FRONTEND_ORIGIN` | `http://localhost:5173`, exact browser origin |
| `VITE_API_URL` | `http://localhost:8080`. Demo builds force the current origin |
| `COOKIE_SECURE`, `COOKIE_SAME_SITE` | `false` and `lax` locally |
| `SESSION_DURATION_DAYS` | 30 |
| `WORKER_POLL_SECONDS` | 30 |
| `WORKER_METRICS_ADDR` | `:9091` |
| `METRICS_TOKEN` | Empty by default. Configure a long random secret for scraping |
| `TEST_DATABASE_URL` | Disposable database for integration and browser suites |
| `DEMO_DATABASE_URL` | Explicit disposable database for the demo |

The normal and demo builds both default to `frontend/dist`. Run `npm run build` again before deploying a normal frontend. The browser harness builds in temporary directories.

## Reproduce the checks

Run in Bash from the repository root. The [workflow](../.github/workflows/ci.yml) runs on pull requests and pushes to master. The Go race detector needs a supported platform and C toolchain.

```bash
(cd backend && go mod verify && go vet -tags=integration,browser ./... && go test -race -count=1 -cover ./... && go build ./...)
(cd backend && go run golang.org/x/vuln/cmd/govulncheck@v1.4.0 ./...)
(cd frontend && npm ci && npm run lint && npm run build && npm audit --package-lock-only --audit-level=high)
```

Use a **dedicated disposable PostgreSQL database** for the following checks. Replace the sample URL with one pointing to an existing empty database. The test role needs schema creation rights. Each case applies all up migrations in a random schema and verifies cleanup.

```bash
export TEST_DATABASE_URL='postgres://finance:finance@127.0.0.1:5432/finance_test?sslmode=disable'
export REQUIRE_POSTGRES=1
(cd backend && go test -tags=integration -count=1 -coverpkg=./internal/... -v ./integration)
(cd frontend && npx --no-install playwright install --only-shell chromium)
(cd backend && go test -tags=integration,browser -count=1 -timeout=5m -v -run '^TestBrowserLedger$' ./integration)
(cd backend && go test -tags=integration,browser -count=1 -timeout=5m -v -run '^TestDemoBrowser$' ./cmd/demo)
```

For PowerShell use `$env:TEST_DATABASE_URL` and `$env:REQUIRE_POSTGRES = '1'`. Quote the full flags `'-tags=integration,browser'` and `'-coverpkg=./internal/...'`. Set `PLAYWRIGHT_CHANNEL=chrome` to use an installed Chrome. Set `CAPTURE_DEMO=1` on the last command to regenerate [the dashboard screenshot](demo.png) before the controlled response test.

The ordinary integration suite can skip locally without a URL. CI and `REQUIRE_POSTGRES=1` make that a failure. The demo browser test always requires a URL. CI verifies named test passes, checks migration rollback and reapplication on the disposable service and reports unit and integration coverage separately. The two percentages use different denominators.

Browser checks exercise login, ledger navigation, automatic CSV and XLSX import, JSON preview, cross-tab logout, delayed responses and the seeded dashboard. They use synthetic inputs. Some responses are intercepted for timing and failure cases. Tests inspect the PWA files and block service workers during navigation. Verify offline behavior separately.

The Workbox-specific glob override updates a build dependency outside the upstream range. Revisit it on each Workbox upgrade, remove it when the default resolver selects a patched version and verify precaching. Repeat the Go call-path scan and npm advisory checks after dependency changes.

## Deployment and diagnostics

1. Provision PostgreSQL and apply migrations once from `backend` before starting application processes. Migration `000009_csv_receipts` supports CSV retries. Migration `000010_anomaly_feedback` stores review decisions. Roll the API back before reverting migrations. A one-step rollback from 000010 discards review decisions. Reverting 000009 discards receipt history while retaining imported transactions.
2. Run the API and worker as separate services with the same database. Set `APP_ENV=production`, the exact HTTPS frontend origin and `COOKIE_SECURE=true`. Prefer a same-site deployment with `lax` cookies. Cross-site requests need `none` and secure cookies and may still encounter browser restrictions. The authentication limit uses the direct peer address. Configure per-client limits at a trusted ingress when using a shared proxy.
3. Build the frontend with its production API URL. Serve static assets over HTTPS with an SPA fallback for browser navigation. The [Vercel configuration](../frontend/vercel.json) provides an example. On iOS Safari use Share → Add to Home Screen. The PWA caches shell assets and uses network-only API requests. There is no offline write queue.
4. Check `GET /health` for liveness and `GET /ready` for database readiness. Scrape `/metrics` on the API and worker with `Authorization: Bearer <token>`. Metrics include request latency, active sessions, scheduled execution outcomes and worker failures. Structured API logs use request IDs, route patterns, status, duration and internal user IDs. Restrict log access.
5. The worker removes expired sessions. Login and logout signal other tabs through a random change marker in local storage. With storage disabled, rendered content can remain until a tab contacts the API. Edits do not sync in real time. File previews require the same API process until confirmation. See [API limits](api.md).

## Backup and recovery

Migration `000011_assets` adds assets and valuation history. Back up PostgreSQL before upgrading. For an application rollback, leave these additive tables intact. Running the down migration deletes the asset history.

Application export is a user-level archive. Use PostgreSQL tools for full database recovery. Set `DATABASE_URL` and `BACKUP_FILE` in a trusted environment, then run `make db-backup`. It uses `pg_dump` in custom format. Keep backups private and outside version control.

**Destructive restore.** Set `RESTORE_DATABASE_URL` to a separate disposable target and verify its identity before running `make db-restore` with the same `BACKUP_FILE`. It runs `pg_restore --clean --if-exists --exit-on-error`, which drops matching target objects. Check migration state, login and balances on the restored copy before planning any cutover. Schedule recovery drills and managed backups separately.

### What the CI recovery drill verifies

After migration, [GitHub Actions](../.github/workflows/ci.yml) runs the [drill](../scripts/recovery-drill.sh) inside a disposable PostgreSQL 16 service. It clones the empty migrated database, creates a fictional owner, account, expense and linked review decision, writes a custom-format dump and restores into a second new database. The test checks migration state, ownership links, the remaining 37,655 minor units and the verdict. The service disappears at job teardown.

The drill uses a single transaction on an empty destination. It leaves the Makefile's destructive cleanup path untested. User JSON export omits feedback. Full database dumps contain feedback, session records and credentials in hashed form. A passing run establishes that this fixture round-trips. It cannot verify backup scheduling, retention or recovery time on a deployed server.
