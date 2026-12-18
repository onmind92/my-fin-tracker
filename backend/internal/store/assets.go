package store

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"finance-tracker/backend/internal/domain"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type AssetInput struct {
	Name string `json:"name"`
	domain.AssetAmounts
	Previous *time.Time `json:"previous,omitempty"`
}

func validAsset(name string, v domain.AssetAmounts) bool {
	if strings.TrimSpace(name) == "" || utf8.RuneCountInString(name) > 80 || (v.Included && v.Archived) {
		return false
	}
	for _, amount := range []int64{v.Invested, v.Value, v.Payouts, v.Fees} {
		if amount < 0 || amount > 100_000_000_000_000 {
			return false
		}
	}
	return true
}

func (s *Store) ListAssets(ctx context.Context, user string) ([]domain.Asset, error) {
	rows, err := s.db.Query(ctx, `SELECT a.id,a.name,v.recorded_at,v.invested_minor,v.value_minor,v.payouts_minor,v.fees_minor,v.included,v.archived
 FROM assets a JOIN asset_valuations v ON v.asset_id=a.id WHERE a.user_id=$1 ORDER BY a.name,a.id,v.recorded_at`, user)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []domain.Asset{}
	for rows.Next() {
		var id, name string
		var v domain.Valuation
		if err = rows.Scan(&id, &name, &v.RecordedAt, &v.Invested, &v.Value, &v.Payouts, &v.Fees, &v.Included, &v.Archived); err != nil {
			return nil, err
		}
		if len(items) == 0 || items[len(items)-1].ID != id {
			items = append(items, domain.Asset{ID: id, UserID: user, Name: name})
		}
		a := &items[len(items)-1]
		a.History = append(a.History, v)
	}
	return items, rows.Err()
}

func insertValuation(ctx context.Context, tx pgx.Tx, id string, v domain.Valuation) error {
	_, err := tx.Exec(ctx, `INSERT INTO asset_valuations(asset_id,recorded_at,invested_minor,value_minor,payouts_minor,fees_minor,included,archived)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, id, v.RecordedAt, v.Invested, v.Value, v.Payouts, v.Fees, v.Included, v.Archived)
	return err
}

func (s *Store) SaveAsset(ctx context.Context, user, id string, in AssetInput, now time.Time) (string, error) {
	in.Name = strings.TrimSpace(in.Name)
	if !validAsset(in.Name, in.AssetAmounts) {
		return "", ValidationError{"invalid asset amounts or name"}
	}
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)
	if id == "" {
		id = uuid.NewString()
		_, err = tx.Exec(ctx, `INSERT INTO assets(id,user_id,name) VALUES($1,$2,$3)`, id, user, in.Name)
	} else {
		if _, e := uuid.Parse(id); e != nil {
			return "", ErrNotFound
		}
		// Serialize revisions and reject a stale phone or desktop draft.
		tag, e := tx.Exec(ctx, `UPDATE assets SET name=$3 WHERE id=$1 AND user_id=$2`, id, user, in.Name)
		if e != nil {
			return "", e
		}
		if tag.RowsAffected() != 1 {
			return "", ErrNotFound
		}
		var latest time.Time
		err = tx.QueryRow(ctx, `SELECT max(recorded_at) FROM asset_valuations WHERE asset_id=$1`, id).Scan(&latest)
		if err == nil && (in.Previous == nil || !latest.Equal(*in.Previous) || !now.Truncate(time.Microsecond).After(latest)) {
			return "", ErrConflict
		}
	}
	if err != nil {
		return "", err
	}
	if err = insertValuation(ctx, tx, id, domain.Valuation{RecordedAt: now, AssetAmounts: in.AssetAmounts}); err != nil {
		return "", err
	}
	return id, tx.Commit(ctx)
}

type CategoryInput struct {
	Name string `json:"name"`
	Type string `json:"type"`
	Icon string `json:"icon"`
}

func (s *Store) SaveCategory(ctx context.Context, user, id string, in CategoryInput) (string, error) {
	in.Name = strings.TrimSpace(in.Name)
	in.Icon = strings.TrimSpace(in.Icon)
	if (in.Type != "income" && in.Type != "expense") || in.Name == "" || utf8.RuneCountInString(in.Name) > 60 || utf8.RuneCountInString(in.Icon) > 12 {
		return "", ValidationError{"invalid category"}
	}
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)
	// Serialize case-insensitive name checks for this owner only.
	if _, err = tx.Exec(ctx, `SELECT id FROM users WHERE id=$1 FOR UPDATE`, user); err != nil {
		return "", err
	}
	var exists bool
	err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM categories WHERE (user_id IS NULL OR user_id=$1) AND type=$2 AND lower(name)=lower($3) AND id::text<>$4)`, user, in.Type, in.Name, id).Scan(&exists)
	if err != nil {
		return "", err
	}
	if exists {
		return "", ErrConflict
	}
	if id == "" {
		id = uuid.NewString()
		_, err = tx.Exec(ctx, `INSERT INTO categories(id,user_id,name,type,icon) VALUES($1,$2,$3,$4,$5)`, id, user, in.Name, in.Type, in.Icon)
	} else {
		if _, e := uuid.Parse(id); e != nil {
			return "", ErrNotFound
		}
		// Direction stays immutable because transactions and budgets reference it.
		err = tx.QueryRow(ctx, `UPDATE categories SET name=$3,icon=$4 WHERE user_id=$1 AND id=$2 AND type=$5 RETURNING id`, user, id, in.Name, in.Icon, in.Type).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return "", ErrNotFound
		}
	}
	if err != nil {
		return "", err
	}
	return id, tx.Commit(ctx)
}
