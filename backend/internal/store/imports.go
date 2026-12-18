package store

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type ImportTransaction struct {
	SourceIndex int
	AccountID   string
	CategoryID  *string
	Type        string
	AmountMinor int64
	Description *string
	OccurredAt  time.Time
}

func (s *Store) IsPossibleDuplicate(ctx context.Context, userID string, in ImportTransaction) (bool, error) {
	return possibleDuplicate(ctx, s.db, userID, in)
}
func possibleDuplicate(ctx context.Context, db interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, userID string, in ImportTransaction) (bool, error) {
	var exists bool
	description := ""
	if in.Description != nil {
		description = *in.Description
	}
	err := db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM transactions WHERE user_id=$1 AND account_id=$2 AND occurred_at=$3 AND amount_minor=$4 AND type=$5 AND COALESCE(description,'')=$6)`, userID, in.AccountID, in.OccurredAt, in.AmountMinor, in.Type, description).Scan(&exists)
	return exists, err
}
func (s *Store) ImportTransactions(ctx context.Context, userID string, items []ImportTransaction) (int, error) {
	return s.ConfirmCSV(ctx, userID, "", "", items, false)
}

// A unique receipt and the selected rows commit or roll back together.
// An identical retry observes the first commit even after a lost response.
func (s *Store) ConfirmCSV(ctx context.Context, userID, uploadID, timezone string, items []ImportTransaction, automatic bool) (int, error) {
	tx, err := s.db.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)
	if uploadID != "" {
		if len(items) == 0 {
			return 0, ValidationError{"select at least one valid row"}
		}
		payload, err := json.Marshal(items)
		if err != nil {
			return 0, err
		}
		digest := sha256.Sum256(payload)
		tag, err := tx.Exec(ctx, `INSERT INTO csv_receipts(user_id,upload_id,selection_hash,imported)
 VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`, userID, uploadID, digest[:], len(items))
		if err != nil {
			return 0, err
		}
		if tag.RowsAffected() == 0 {
			var previous []byte
			var count int
			if err = tx.QueryRow(ctx, `SELECT selection_hash,imported FROM csv_receipts WHERE user_id=$1 AND upload_id=$2`, userID, uploadID).Scan(&previous, &count); err != nil {
				return 0, err
			}
			if !bytes.Equal(previous, digest[:]) {
				return 0, ErrConflict
			}
			return count, nil
		}
		var zone string
		if err = tx.QueryRow(ctx, `SELECT timezone FROM users WHERE id=$1 FOR SHARE`, userID).Scan(&zone); err != nil {
			return 0, err
		}
		if zone != timezone {
			return 0, ValidationError{"timezone changed, repeat preview"}
		}
	}
	// Serialize automatic imports for this account, then check against the latest committed ledger.
	if automatic && len(items) > 0 {
		if _, err = tx.Exec(ctx, `SELECT id FROM accounts WHERE id=$1 AND user_id=$2 FOR UPDATE`, items[0].AccountID, userID); err != nil {
			return 0, err
		}
	}
	for _, item := range items {
		if automatic {
			duplicate, err := possibleDuplicate(ctx, tx, userID, item)
			if err != nil {
				return 0, err
			}
			if duplicate {
				return 0, ErrConflict
			}
		}
		var active bool
		if err = tx.QueryRow(ctx, `SELECT is_active FROM accounts WHERE id=$1 AND user_id=$2 FOR SHARE`, item.AccountID, userID).Scan(&active); errors.Is(err, pgx.ErrNoRows) {
			return 0, ValidationError{"import account is not owned by user"}
		} else if err != nil {
			return 0, err
		}
		if !active {
			return 0, ValidationError{"import account is inactive"}
		}
		if item.CategoryID != nil {
			var kind string
			if err = tx.QueryRow(ctx, `SELECT type FROM categories WHERE id=$1 AND (user_id IS NULL OR user_id=$2)`, *item.CategoryID, userID).Scan(&kind); err != nil || kind != item.Type {
				return 0, ValidationError{"import category is invalid"}
			}
		}
		_, err = tx.Exec(ctx, `INSERT INTO transactions(id,user_id,account_id,category_id,type,amount_minor,description,occurred_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, uuid.NewString(), userID, item.AccountID, item.CategoryID, item.Type, item.AmountMinor, item.Description, item.OccurredAt)
		if err != nil {
			return 0, err
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return 0, err
	}
	return len(items), nil
}
