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
| POST | `/categories` | 200 | Create a private category |
| PUT | `/categories/{id}` | 200 | Edit a private category's name and icon |
| GET | `/assets` | 200 | List personal assets with chronological valuation histories |
| POST | `/assets` | 200 | Create an asset and its first valuation |
| PUT | `/assets/{id}` | 200 | Append a valuation and update the name |
| GET | `/dashboard` | 200 | Read totals, previews and forecast |
| GET | `/goals` | 200 | Filter goals by status |
| POST | `/goals` | 201 | Create goal |
| GET | `/goals/{id}` | 200 | Read goal |
| PATCH | `/goals/{id}` | 200 | Edit goal |
| DELETE | `/goals/{id}` | 204 | Archive goal |
| GET | `/analytics/net-worth` | 200 | Read total balance series |
| GET | `/analytics/capital` | 200 | Read allocation, changes, records and cash reserves |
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
| POST | `/import/csv/preview` | 200 | Upload or analyze a statement |
| POST | `/import/csv/confirm` | 201 | Commit a previewed batch |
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

GET `/analytics/net-worth?range=6m&daily=1` returns daily `points` and a list of `parts`. Each part includes its current name, an asset flag and dated balance changes in kopecks. Find the last change on or before the selected date. Omit an archived asset, display an excluded one separately and include the remaining values in the total. Past dates use the owner's local closing balance. Today stops at request time. Without `daily=1` the endpoint retains the sampled series for existing clients.

The daily view uses currently active accounts. A backdated transaction or transfer can predate account creation. In that case the opening balance is applied just before the earliest known posting. Verify opening balances before importing older statements. This is a reconstruction from the current ledger and may differ from the legacy series before account creation. Account activation and renaming history are unavailable.

## Capital

`GET /analytics/capital?range=1m` uses the daily ledger, the authenticated owner's time zone and currently active accounts. The default is the current calendar month. Ranges `3m`, `6m` and `1y` include the current partial month and the preceding 2, 5 or 11 months. `all` begins with the first known entry. The response includes the actual `from` and `to` dates. All amounts are integer kopecks.

- The change from `opening_minor` (before the first selected day) to `total_minor` equals savings, contributions, revaluation and adjustments. Savings are income less expenses. For successive included valuations, contributions are the change in cumulative invested principal and revaluation is the remaining change in value. Payouts and fees affect account balances only if posted. Adding or removing assets, account opening balances and transfers across the active account boundary appear in adjustments. Transfers between active accounts cancel.
- Each entry in `parts` compares the actual opening and closing values. Missing observations are null. Excluded assets appear for reference. Allocation percentages use only positive included amounts. Negative balances still reduce net worth.
- `peak` is the earliest highest daily balance. `best_month` holds the greatest change between consecutive completed month ends. Both records cover all history and include scope changes. A missing record is null.
- `liquid_minor` sums card, cash and savings balances. `expenses_minor` covers the last `months` complete calendar months with account history, up to three. The reserve estimate divides nonnegative liquid funds by average recorded monthly expenses. A missing history or zero denominator yields no estimate. Missing transactions can overstate coverage.

## Expense review

GET `/analytics/anomalies?source=ledger` (default) or `?source=demo` returns `checked`, `eligible`, `threshold` and an `alerts` array in descending time order. Each alert has an opaque `id`, `version`, `occurred_at`, `category`, optional `description`, `amount_minor`, `score`, `reason` (amount, time or gap) and `feedback`. A sparse ledger can return zero eligible rows.

The synthetic response adds `forest_threshold`, and each selected example includes `forest_score`, `forest_reason`, `forest_drop` and the generator `label`. A score must strictly exceed the respective threshold. Either model can select a demo row. Treat demo IDs as opaque strings. Other resource IDs are UUIDs.

PATCH `/analytics/anomalies/{id}` accepts JSON such as `{"source":"demo","version":"replay-v1","verdict":"expected"}`. Copy the version from the selected alert. Use `expected` for a false alarm, `unusual` for a confirmed deviation or `pending` to undo. A successful write returns 204. Invalid input returns 422, unavailable alerts return 404 and stale versions of still-flagged purchases return 409. Refresh the list after conflicts. Concurrent decisions on the same version use the last successful write.

## Assets and private categories

Asset creation and revision accept `name`, `invested_minor`, `value_minor`, `payouts_minor`, `fees_minor`, `included` and `archived`. Money fields are cumulative, nonnegative amounts in kopecks, capped at 100 trillion kopecks per field. PUT requires the latest `recorded_at` as `previous`. A stale revision yields 409. Each successful write returns the asset ID and appends a server-timestamped valuation. GET returns chronological `history`. Editing the name updates the label for the whole series.

Profit equals current value plus cumulative distributions minus invested capital and fees. Enter gross amounts and count each fee once. Simple lifetime return divides profit by invested capital. With zero invested capital the UI displays a dash. For example, 100 RUB invested, 120 RUB current value, 3 RUB paid out and 1 RUB in fees yield 22 RUB profit and a 22% return. This measure ignores cash flow timing. Portfolio return uses aggregate amounts across unarchived assets.

Inclusion defaults to off. Enable it only when the account ledger excludes that value. A valuation affects net worth from its timestamp until the next valuation. Exclusion or archiving removes that value going forward. The dashboard exposes `included_assets_minor`. Linked account goals retain their own balance. Valuations create no account postings and leave income, spending and the cash flow average unchanged. The forecast starts from the updated net worth. JSON archives include valuation history and retain compatibility with earlier files that omit assets.

Category writes accept `name`, `icon` and `type` (income or expense) and return an ID. Only the owner can edit the name and icon. The direction is fixed so previous transactions and budgets retain their meaning. Shared defaults stay read-only.

## Files and retries

### Automatic CSV and Excel import

1. POST raw CSV or XLSX bytes (maximum 10 MiB) to `/import/csv/preview?automatic=1`. The response contains a token and a source account hint. The web app uses the only active account or a unique name match. Otherwise, choose the destination account. A recognized account column with several distinct accounts requires separate exports.
2. POST `{"token":"…","account_id":"…"}` to `/import/csv/preview`. The server detects the columns, analyzes the complete file and returns a replacement token with a summary. Changing the account repeats this step. No ledger entries are written yet.
3. Check income, expenses, balance change and skipped counts. POST only `{"token":"…"}` to `/import/csv/confirm` to save the batch. A retry returns the original count. If another import added a duplicate after analysis, the entire batch rolls back with HTTP 409. Upload again for fresh totals.

Possible duplicates, transfers, uncertain directions, malformed rows, unconfirmed payments and non-RUB postings are excluded. Record internal transfers separately. Recognized transactions with unmatched categories are included without a category. With a single amount column and no direction, a valid negative posting elsewhere in the statement can establish the sign convention for unsigned positive entries. A transfer or rejected row alone cannot establish it. Check totals carefully, especially when currency or status fields are absent. An exact match on account, timestamp, direction, amount and description may also skip a legitimate repeated purchase.

Excelize reads unformatted cell values locally, including numeric dates in the 1900 and 1904 systems. The server scans the first 100 rows of visible worksheets for a date and amount or debit/credit headings. Use one transaction table per workbook. Multiple matching worksheets or repeated table headers are rejected. Formula values must be saved in the file. The importer does not calculate formulas. Limits include 48 MiB expanded content, 32 sheets, 50,000 rows per scanned sheet, 256 columns and one million table cells. CSV and XLSX share the same categorization, duplicate checks and confirmation receipts.

### Compatibility API and JSON restore

1. POST raw CSV bytes as `text/csv` to `/import/csv/preview`. The response includes headers, suggested mapping, sample rows and a token valid for 15 minutes. Uploads accept up to 10 MiB. Input may use UTF-8 with an optional BOM or Windows-1251, with comma, semicolon or tab delimiters. The header detector examines the first 40 lines.
2. POST JSON to the same route with `token` and `mapping`. Select `account_id`, `date_column` and either `amount_column` or separate `debit_column` and `credit_column`. Additional fields include `type_column`, `description_column`, `category_column`, `currency_column` and `status_column`. Verify the mapping against one RUB account. Prefer the settled account amount over a foreign purchase amount. Absent currency and status columns mean the user must ensure all rows are settled RUB entries. Dates without offsets use the account owner's time zone. Numeric day-first dates use day/month/year. A standard date/amount CSV uses positive income and negative expense. Inspect `rows`, `issues` and totals.
3. POST the latest `token`, identical `mapping` and selected `row_indexes` from the preview to `/import/csv/confirm`. Each analysis replaces the token within the original time limit. Reanalyze after changes to columns, account or time zone. An identical retry returns the committed count. A different selection on that upload conflicts. A new upload can intentionally repeat values.
4. For restore, POST the raw exported JSON archive (up to 10 MiB) to `/restore/json/preview`. Check `counts` and `already_imported`. POST `{"token":"..."}` to `/restore/json/confirm`. This merges records, remaps private IDs and preserves existing data. The same archive ID conflicts on repeat. Passwords and sessions are excluded from exports.

In manual API mode, unresolved categories, suspected transfers and ambiguous positive bank amounts require review. Exact duplicates in the ledger or earlier rows of the file match on account, timestamp, direction, amount and description. Invalid rows cannot be selected. To correct a valid row, repeat step 2 with the full map of zero-based corrections, for example `"corrections":{"2":{"type":"expense","category_id":""}}`. The API validates category access and direction, rechecks duplicates and stores the revised preview. Clearing a category imports the row uncategorized. Record internal transfers separately to avoid inflating income and expenses.

Tests use invented layouts for VTB, T-Bank, Alfa and Sber. Bank exports vary. These fixtures provide regression coverage for common columns without certifying any bank's current format. Compare totals with the statement before committing. PDF, legacy XLS and password-protected workbooks require conversion to CSV or unprotected XLSX first. Use a trusted connection. Plain HTTP leaves the upload and session exposed to interception.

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
