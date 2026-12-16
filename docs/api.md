# HTTP API v1

The base path is `/api/v1`. Paths below are relative to it. Replace `{id}` with a UUID or the opaque sample ID for demo reviews. The [router](../backend/internal/httpapi/server.go) is the source of truth. A [contract test](../backend/internal/httpapi/contract_test.go) checks the inventory of method and path pairs. It does not check payloads or status codes.

## Start a session

In the [local demo](../README.md), open the browser console on the printed origin. This example logs in, reads the dashboard and signs out. It uses only the public synthetic credentials. Reload the page afterwards.

```js
const login = await fetch('/api/v1/auth/login', {
  method: 'POST',
  credentials: 'include',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'demo@example.com', password: 'synthetic-demo-only' })
})
if (!login.ok) throw new Error('Demo login failed')
const { csrf_token } = await login.json()
const headers = { 'X-CSRF-Token': csrf_token }
const response = await fetch('/api/v1/dashboard', { headers, credentials: 'include' })
console.log((await response.json()).net_worth_minor) // 9300000 on a fresh demo
await fetch('/api/v1/auth/logout', { method: 'POST', headers, credentials: 'include' })
```

Registration takes `email`, `password` (minimum length 12), optional `display_name` and an IANA `timezone` such as `Europe/Moscow`. Registration, login and GET `/auth/me` return `{user, csrf_token}`. Profile updates take `display_name` and `timezone` and return the user.

Only registration and login are public under this prefix. Send the HttpOnly `finance_session` cookie on subsequent calls. Include `X-CSRF-Token` on every authenticated mutation. Reads check it if supplied. Browser origins must match `FRONTEND_ORIGIN` for authentication and writes. The server allows clients without an Origin header. Login and registration each allow ten attempts per minute per direct peer address.

## Routes

| Method | Path | Success | Effect |
| --- | --- | --- | --- |
| POST | `/auth/register` | 201 | Create user and session |
| POST | `/auth/login` | 200 | Start session |
| GET | `/auth/me` | 200 | Get profile and CSRF token |
| PATCH | `/auth/me` | 200 | Set display name and time zone |
| POST | `/auth/logout` | 204 | Revoke current session |
| GET | `/accounts` | 200 | List accounts with balances |
| POST | `/accounts` | 201 | Open account |
| GET | `/accounts/{id}` | 200 | Read account |
| GET | `/accounts/{id}/history` | 200 | Read balance series |
| PATCH | `/accounts/{id}` | 200 | Edit name, type or activity |
| GET | `/transactions` | 200 | Page through transactions |
| POST | `/transactions` | 201 | Post income or expense |
| GET | `/transactions/{id}` | 200 | Read transaction |
| PATCH | `/transactions/{id}` | 200 | Edit transaction |
| DELETE | `/transactions/{id}` | 204 | Remove transaction |
| GET | `/transfers` | 200 | List transfers |
| POST | `/transfers` | 201 | Move money between accounts |
| GET | `/transfers/{id}` | 200 | Read transfer |
| PATCH | `/transfers/{id}` | 200 | Replace transfer details |
| DELETE | `/transfers/{id}` | 204 | Remove transfer |
| GET | `/budgets` | 200 | List monthly budgets |
| POST | `/budgets` | 201 | Create budget |
| GET | `/budgets/{id}` | 200 | Read budget |
| PATCH | `/budgets/{id}` | 200 | Replace budget details |
| DELETE | `/budgets/{id}` | 204 | Disable budget |
| GET | `/categories` | 200 | List available categories |
| GET | `/dashboard` | 200 | Read totals, previews and forecast |
| GET | `/goals` | 200 | Filter goals by status |
| POST | `/goals` | 201 | Create goal |
| GET | `/goals/{id}` | 200 | Read goal |
| PATCH | `/goals/{id}` | 200 | Edit goal |
| DELETE | `/goals/{id}` | 204 | Archive goal |
| GET | `/analytics/net-worth` | 200 | Read total balance series |
| GET | `/analytics/cash-flow` | 200 | Read income and expenses |
| GET | `/analytics/expenses-by-category` | 200 | Group spending by category |
| GET | `/analytics/forecast` | 200 | Project balances from closed months |
| GET | `/analytics/anomalies` | 200 | Review recent expense alerts or a synthetic replay |
| PATCH | `/analytics/anomalies/{id}` | 204 | Record or clear the current user's verdict |
| GET | `/transaction-templates` | 200 | List templates |
| POST | `/transaction-templates` | 201 | Save template |
| PATCH | `/transaction-templates/{id}` | 200 | Replace template details |
| DELETE | `/transaction-templates/{id}` | 204 | Delete template |
| POST | `/quick-entry/parse` | 200 | Parse text into a proposed entry |
| GET | `/recurring-transactions` | 200 | List schedules |
| POST | `/recurring-transactions` | 201 | Create schedule |
| PATCH | `/recurring-transactions/{id}` | 200 | Update schedule |
| DELETE | `/recurring-transactions/{id}` | 204 | Disable schedule |
| GET | `/recurring-transactions/{id}/executions` | 200 | Read execution history |
| GET | `/export/json` | 200 | Download versioned archive |
| GET | `/export/transactions.csv` | 200 | Download transaction file |
| POST | `/import/csv/preview` | 200 | Upload CSV or analyze its mapping |
| POST | `/import/csv/confirm` | 201 | Commit selected rows |
| POST | `/restore/json/preview` | 200 | Validate archive and count records |
| POST | `/restore/json/confirm` | 201 | Merge archive |

Outside v1, GET `/health` checks the process and GET `/ready` checks PostgreSQL (503 when unavailable). GET `/metrics` requires a configured bearer token. See [operations](operations.md).

## Request fields

Use `application/json` for ordinary writes. The decoder limits the body to 1 MiB and rejects unknown fields. Monetary values use integer kopecks, so `12550` represents RUB 125.50. Use positive amounts for postings and choose `income` or `expense` for direction. Use RFC 3339 timestamps with an offset for `occurred_at` and `YYYY-MM-DD` for calendar dates.

- **Accounts** take `name`, `type` (card, cash, savings, investment or other), `currency` (RUB) and `opening_balance_minor`. PATCH accepts only `name`, `type` and `is_active`.
- **Transactions** take `account_id`, `type`, `amount_minor` and optional `category_id`, `description` and `occurred_at`. PATCH accepts partial changes. List filters include `account_id` and `type`. Pagination uses `limit` (default 50, maximum 100) and `offset` (default 0, maximum 1000000).
- **Transfers** take `from_account_id`, `to_account_id`, `amount_minor` and optional `description` and `occurred_at`. Use different active accounts in the same currency.
- **Budgets** take an expense `category_id`, `amount_minor`, `period` (monthly), `start_date` and optional `end_date` and `is_active`.
- **Goals** take `name`, `type` (global or current), `target_amount_minor`, optional `deadline`, `linked_account_id`, `manual_current_amount_minor` and `status`. PATCH accepts partial changes. Filter with `status=active`, `completed` or `archived`.
- **Templates** take `name`, `transaction_type` and optional `amount_minor`, `account_id`, `category_id` and `description`. Quick entry takes `{"text":"..."}` and returns a draft without saving it.
- **Schedules** take `transaction_type`, `account_id`, `amount_minor`, `frequency` (daily, weekly, monthly or yearly), positive `interval`, `start_date` and `local_time` (HH:MM). Optional fields include `end_date`, `category_id`, `description` and `is_active`. Execution history takes `limit` (default 20, maximum 100).

For transfers, budgets, templates and schedules send the full input on PATCH. The [client](../frontend/src/api/client.ts) and [response types](../frontend/src/api/types.ts) provide concrete examples.

## Reporting periods

Account history, net worth, cash flow and category totals accept `range=1m`, `3m`, `6m` (default), `1y` or `all`. For cash flow and category totals, a pair of dates overrides the range. For example, `?date_from=2024-02-01&date_to=2024-02-29` includes the full leap day in the user's time zone. Forecast accepts `average_window_months` of 3, 6 (default) or 12. The integer parser caps larger values at 12.

## Expense review

GET `/analytics/anomalies?source=ledger` (default) or `?source=demo` returns `checked`, `eligible`, `threshold` and an `alerts` array in descending time order. Each alert has an opaque `id`, `version`, `occurred_at`, `category`, optional `description`, `amount_minor`, `score`, `reason` (amount, time or gap) and `feedback`. A sparse ledger can return zero eligible rows.

The synthetic response adds `forest_threshold`, and each selected example includes `forest_score`, `forest_reason`, `forest_drop` and the generator `label`. A score must strictly exceed the respective threshold. Either model can select a demo row. Treat demo IDs as opaque strings. Other resource IDs are UUIDs.

PATCH `/analytics/anomalies/{id}` accepts JSON such as `{"source":"demo","version":"replay-v1","verdict":"expected"}`. Copy the version from the selected alert. Use `expected` for a false alarm, `unusual` for a confirmed deviation or `pending` to undo. A successful write returns 204. Invalid input returns 422, unavailable alerts return 404 and stale versions of still-flagged purchases return 409. Refresh the list after conflicts. Concurrent decisions on the same version use the last successful write.

## Files and retries

1. POST raw CSV bytes as `text/csv` to `/import/csv/preview`. The response includes headers, sample rows and a token valid for 15 minutes. Uploads accept up to 10 MiB. The parser supports comma and semicolon separators, a UTF-8 BOM and signed amounts.
2. POST JSON to the same route with `token` and `mapping`. Map `date_column`, `amount_column`, `type_column`, `description_column` and `category_column` to column names and set `account_id`. Inspect `rows` and `issues`. A possible duplicate is a warning based on the owner, account, timestamp, direction, amount and description. Review it before selection.
3. POST the latest `token`, identical `mapping` and selected `row_indexes` from the preview to `/import/csv/confirm`. Each analysis replaces the token within the original time limit. Reanalyze after changes to columns, account or time zone. An identical retry returns the committed count. A different selection on that upload conflicts. A new upload can intentionally repeat values.
4. For restore, POST the raw exported JSON archive (up to 10 MiB) to `/restore/json/preview`. Check `counts` and `already_imported`. POST `{"token":"..."}` to `/restore/json/confirm`. This merges records, remaps private IDs and preserves existing data. The same archive ID conflicts on repeat. Passwords and sessions are excluded from exports.

Preview data lives in one API process. Route confirmation to that process and start a fresh preview after expiry or restart. Treat exports as private files.

## Errors

Application errors generally use `{"error":"message"}`. Check the HTTP status first. A 204 response has no body. Keep `X-Request-ID` for diagnostics.

| Status | Typical cause |
| --- | --- |
| 400 | Invalid JSON or unreadable upload |
| 401 | Invalid credentials or missing session |
| 403 | Rejected origin or CSRF token |
| 404 | Unknown or inaccessible resource |
| 409 | Duplicate resource, archive or conflicting selection |
| 410 | Preview expired or unavailable |
| 422 | Validation failed |
| 429 | Authentication limit reached |
| 500 | Unexpected internal failure |
