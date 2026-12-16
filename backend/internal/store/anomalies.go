package store

import (
	"context"
	"time"

	"finance-tracker/backend/internal/anomaly"
	"github.com/jackc/pgx/v5"
)

func (s *Store) Anomalies(ctx context.Context, owner string, now time.Time, demo bool) (anomaly.Report, error) {
	if demo {
		return s.demoAnomalies(ctx, owner)
	}
	start := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location()).AddDate(0, 0, -29)
	rows, err := s.db.Query(ctx, `
        SELECT t.id::text, t.occurred_at, t.amount_minor, coalesce(t.category_id::text,''),
            coalesce(c.name,'Без категории'), coalesce(t.description,''),
            (extract(epoch from t.updated_at)*1000000)::bigint::text, coalesce(f.verdict,'pending')
        FROM transactions t
        LEFT JOIN categories c ON c.id=t.category_id AND (c.user_id=t.user_id OR c.user_id IS NULL)
        LEFT JOIN anomaly_feedback f ON f.user_id=t.user_id AND f.item_id=t.id::text
          AND f.version=(extract(epoch from t.updated_at)*1000000)::bigint::text
        WHERE t.user_id=$1 AND t.type='expense' AND t.occurred_at >= $2 AND t.occurred_at <= $3
        ORDER BY t.occurred_at,t.id`, owner, start.AddDate(0, 0, -180), now)
	if err != nil {
		return anomaly.Report{}, err
	}
	expenses, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (anomaly.Expense, error) {
		var e anomaly.Expense
		err := row.Scan(&e.ID, &e.At, &e.Amount, &e.Group, &e.Category, &e.Description, &e.Version, &e.Feedback)
		return e, err
	})
	if err != nil {
		return anomaly.Report{}, err
	}
	return anomaly.Analyze(expenses, start), nil
}

func (s *Store) demoAnomalies(ctx context.Context, owner string) (anomaly.Report, error) {
	report := anomaly.Demo()
	rows, err := s.db.Query(ctx, `SELECT item_id,verdict FROM anomaly_feedback
        WHERE user_id=$1 AND transaction_id IS NULL AND version='replay-v1'`, owner)
	if err != nil {
		return report, err
	}
	defer rows.Close()
	feedback := map[string]string{}
	for rows.Next() {
		var id, verdict string
		if err := rows.Scan(&id, &verdict); err != nil {
			return report, err
		}
		feedback[id] = verdict
	}
	for i := range report.Alerts {
		item := &report.Alerts[i]
		item.Version = "replay-v1"
		item.Feedback = "pending"
		if value, ok := feedback[item.ID]; ok {
			item.Feedback = value
		}
	}
	return report, rows.Err()
}

func (s *Store) ReviewAnomaly(ctx context.Context, owner string, now time.Time, demo bool, id, version, verdict string) error {
	if verdict != "expected" && verdict != "unusual" && verdict != "pending" {
		return ValidationError{"invalid feedback"}
	}
	report, err := s.Anomalies(ctx, owner, now, demo)
	if err != nil {
		return err
	}
	for _, alert := range report.Alerts {
		if alert.ID != id {
			continue
		}
		if alert.Version != version {
			return ErrConflict
		}
		// Lock the current ledger version before saving a decision. Synthetic
		// samples have no ledger identity and were checked against the replay.
		tag, err := s.db.Exec(ctx, `
            WITH current_expense AS (
                SELECT id FROM transactions
                WHERE NOT $5::boolean AND user_id=$1::uuid AND id=CASE WHEN NOT $5 THEN $2::text::uuid END AND type='expense'
                  AND (extract(epoch from updated_at)*1000000)::bigint::text=$3
                FOR UPDATE
            )
            INSERT INTO anomaly_feedback(user_id,item_id,transaction_id,version,verdict)
            SELECT $1::uuid,$2::text,id,$3,$4 FROM current_expense
            UNION ALL SELECT $1::uuid,$2::text,NULL::uuid,$3,$4 WHERE $5
            ON CONFLICT (user_id,item_id) DO UPDATE SET
                version=excluded.version, verdict=excluded.verdict`, owner, id, version, verdict, demo)
		if err != nil {
			return err
		}
		if tag.RowsAffected() != 1 {
			return ErrConflict
		}
		return nil
	}
	return ErrNotFound
}
