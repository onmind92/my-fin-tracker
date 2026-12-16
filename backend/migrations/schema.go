// Package migrations initializes fresh, disposable schemas for demos and tests.
// Persistent installations use cmd/migrate and its version tracking.
package migrations

import (
	"context"
	"embed"
	"fmt"
	"io/fs"

	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed *.up.sql
var scripts embed.FS

func ApplyFresh(ctx context.Context, db *pgxpool.Pool) error {
	names, err := fs.Glob(scripts, "*.up.sql")
	if err != nil {
		return err
	}
	if len(names) == 0 {
		return fmt.Errorf("no migrations embedded")
	}
	for _, name := range names {
		sql, err := scripts.ReadFile(name)
		if err != nil {
			return err
		}
		if _, err = db.Exec(ctx, string(sql)); err != nil {
			return fmt.Errorf("migration %s: %w", name, err)
		}
	}
	return nil
}
