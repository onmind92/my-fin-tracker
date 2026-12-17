#!/bin/sh
# Run only inside the fresh PostgreSQL 16 service, after migrations and before any tests.
set -eu
test "${POSTGRES_DB:-}" = tracker_test
test "${POSTGRES_USER:-}" = tracker_test
export PGUSER="$POSTGRES_USER"

# Use a private clone so the browser and integration suites see a clean ledger.
createdb --template=tracker_test drill_source
createdb --template=template0 drill_restored
psql -X -v ON_ERROR_STOP=1 -d drill_source <<'SQL'
INSERT INTO users (id, email) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'drill@example.invalid');
INSERT INTO accounts (id, user_id, name, type, currency, opening_balance_minor)
SELECT 'aaaaaaaa-0000-0000-0000-000000000002', id, 'Synthetic', 'cash', 'RUB', 50000
FROM users WHERE email = 'drill@example.invalid';
INSERT INTO transactions (id, account_id, user_id, type, amount_minor, occurred_at)
SELECT 'aaaaaaaa-0000-0000-0000-000000000003', id, user_id, 'expense', 12345, '2025-01-01 12:00Z'
FROM accounts WHERE id = 'aaaaaaaa-0000-0000-0000-000000000002';
INSERT INTO anomaly_feedback (user_id, item_id, transaction_id, version, verdict)
SELECT user_id, id::text, id, 'drill-v1', 'expected'
FROM transactions WHERE id = 'aaaaaaaa-0000-0000-0000-000000000003';
SQL

archive=$(mktemp)
trap 'rm -f "$archive"' EXIT
pg_dump --format=custom --no-owner --file="$archive" drill_source
pg_restore --exit-on-error --no-owner --single-transaction --dbname=drill_restored "$archive"
psql -X -v ON_ERROR_STOP=1 -d drill_restored <<'SQL'
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version >= 10 AND NOT dirty) THEN
        RAISE EXCEPTION 'Missing or dirty migration state';
    END IF;
    IF (SELECT count(*) FROM users u
        JOIN accounts a ON a.user_id = u.id
        JOIN transactions t ON t.account_id = a.id AND t.user_id = u.id
        JOIN anomaly_feedback f ON f.transaction_id = t.id AND f.user_id = u.id
        WHERE u.email = 'drill@example.invalid' AND a.currency = 'RUB'
          AND t.type = 'expense' AND a.opening_balance_minor - t.amount_minor = 37655
          AND f.verdict = 'expected' AND f.version = 'drill-v1') <> 1 THEN
        RAISE EXCEPTION 'Restored ledger or feedback does not match the fixture';
    END IF;
END $$;
SQL
echo 'PostgreSQL recovery drill passed'
