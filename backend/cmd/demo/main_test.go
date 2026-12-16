package main

import (
	"context"
	"strings"
	"testing"
)

func TestDemoRequiresExplicitURL(t *testing.T) {
	t.Setenv("DEMO_DATABASE_URL", "")
	t.Setenv("DATABASE_URL", "ignored")
	err := run(context.Background(), "", func(string) { t.Fatal("unexpected startup") })
	if err == nil || !strings.Contains(err.Error(), "DEMO_DATABASE_URL") {
		t.Fatalf("expected explicit configuration error, got %v", err)
	}
}
