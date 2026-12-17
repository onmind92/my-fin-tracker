// Package sandboxdb manages isolated, short-lived schemas for local demos and tests.
package sandboxdb

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"finance-tracker/backend/migrations"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Schema struct {
	DB    *pgxpool.Pool
	admin *pgxpool.Pool
	name  string
}

func Open(ctx context.Context, url string) (*Schema, error) {
	if strings.TrimSpace(url) == "" {
		return nil, errors.New("a disposable PostgreSQL URL is required")
	}
	config, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, errors.New("invalid disposable PostgreSQL URL")
	}
	admin, err := pgxpool.NewWithConfig(ctx, config.Copy())
	if err != nil {
		return nil, errors.New("cannot initialize PostgreSQL pool")
	}
	s := &Schema{admin: admin, name: "finance_test_" + strings.ReplaceAll(uuid.NewString(), "-", "")}
	if _, err = admin.Exec(ctx, "CREATE SCHEMA "+s.identifier()); err != nil {
		admin.Close()
		return nil, errors.New("cannot create disposable schema, check server and permissions")
	}
	config.ConnConfig.RuntimeParams["search_path"] = s.name
	s.DB, err = pgxpool.NewWithConfig(ctx, config)
	if err == nil {
		err = migrations.ApplyFresh(ctx, s.DB)
	}
	if err != nil {
		return nil, errors.Join(err, s.Close())
	}
	return s, nil
}

func (s *Schema) identifier() string { return pgx.Identifier{s.name}.Sanitize() }

// Close uses an independent deadline so cancellation never skips cleanup.
func (s *Schema) Close() error {
	if s.DB != nil {
		s.DB.Close()
	}
	defer s.admin.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if _, err := s.admin.Exec(ctx, "DROP SCHEMA "+s.identifier()+" CASCADE"); err != nil {
		return fmt.Errorf("drop %s: %w", s.name, err)
	}
	var remains bool
	if err := s.admin.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname=$1)", s.name).Scan(&remains); err != nil {
		return err
	}
	if remains {
		return fmt.Errorf("schema %s still exists", s.name)
	}
	return nil
}
