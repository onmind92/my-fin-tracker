//go:build integration && browser

package main

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

// Exercise the actual demo command with a separate build, without a worker.
func TestDemoBrowser(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Fatal("TEST_DATABASE_URL must point to a disposable database")
	}
	t.Setenv("DEMO_DATABASE_URL", url)
	t.Setenv("DATABASE_URL", "ignored")
	frontend := filepath.Join("..", "..", "..", "frontend")
	dist := t.TempDir()
	npm := func(origin string, args ...string) {
		t.Helper()
		cmd := exec.Command("npm", args...)
		cmd.Dir = frontend
		cmd.Env = append(os.Environ(), "TEST_DATABASE_URL=", "DEMO_DATABASE_URL=", "VITE_API_URL=http://ignored.invalid", "E2E_BASE_URL="+origin)
		cmd.Stdout = os.Stdout
		cmd.Stderr = os.Stderr
		if err := cmd.Run(); err != nil {
			t.Fatal(err)
		}
	}
	npm("", "run", "build:demo", "--", "--outDir", dist)
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	started := make(chan string, 1)
	done := make(chan error, 1)
	go func() { done <- run(ctx, dist, func(origin string) { started <- origin }) }()
	select {
	case err := <-done:
		t.Fatalf("server exited before startup: %v", err)
	case origin := <-started:
		defer func() {
			cancel()
			if err := <-done; err != nil {
				t.Error(err)
			}
		}()
		npm(origin, "run", "test:browser", "--", "demo.spec.ts")
	}
}
