//go:build integration

package integration

import (
	"context"
	"os"
	"testing"
	"time"

	"finance-tracker/backend/internal/sandboxdb"
	"github.com/jackc/pgx/v5/pgxpool"
)

func testDatabase(t *testing.T) *pgxpool.Pool {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		if os.Getenv("CI") == "true" || os.Getenv("REQUIRE_POSTGRES") == "1" {
			t.Fatal("TEST_DATABASE_URL is required for PostgreSQL integration tests")
		}
		t.Skip("set TEST_DATABASE_URL to run the PostgreSQL integration suite")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	schema, err := sandboxdb.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := schema.Close(); err != nil {
			t.Error(err)
		}
	})
	return schema.DB
}
