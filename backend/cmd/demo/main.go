// Command demo serves a built SPA and a synthetic database on loopback.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"finance-tracker/backend/internal/auth"
	"finance-tracker/backend/internal/demo"
	"finance-tracker/backend/internal/httpapi"
	"finance-tracker/backend/internal/observability"
	"finance-tracker/backend/internal/sandboxdb"
	"finance-tracker/backend/internal/store"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := run(ctx, filepath.Join("..", "frontend", "dist"), func(origin string) {
		fmt.Printf("Synthetic demo at %s\nEmail %s\nPassword %s\nPress Ctrl+C to drop the demo schema.\n", origin, demo.Email, demo.Password)
	}); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(ctx context.Context, dist string, ready func(string)) (err error) {
	url := os.Getenv("DEMO_DATABASE_URL")
	if url == "" {
		return errors.New("set DEMO_DATABASE_URL to a disposable PostgreSQL database")
	}
	if _, err := os.Stat(filepath.Join(dist, "index.html")); err != nil {
		return errors.New("run npm run build:demo in frontend first")
	}
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return err
	}
	defer listener.Close()
	origin := "http://" + listener.Addr().String()
	setup, cancel := context.WithTimeout(ctx, 45*time.Second)
	defer cancel()
	schema, err := sandboxdb.Open(setup, url)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, schema.Close()) }()
	if err = demo.Seed(setup, schema, time.Now()); err != nil {
		return err
	}
	repo := store.New(schema.DB)
	api := httpapi.New(repo, auth.New(repo, 2*time.Hour), slog.Default(), origin, false, "lax", "", observability.New())
	srv := &http.Server{Handler: handler(dist, origin, api), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second}
	done := make(chan error, 1)
	go func() { done <- srv.Serve(listener) }()
	ready(origin)
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := srv.Shutdown(shutdown); err != nil {
			_ = srv.Close()
			return err
		}
		return nil
	}
}

func handler(dist, origin string, api http.Handler) http.Handler {
	mux := http.NewServeMux()
	for _, path := range []string{"/api/", "/health", "/ready", "/metrics"} {
		mux.Handle(path, api)
	}
	index := func(w http.ResponseWriter, r *http.Request) { http.ServeFile(w, r, filepath.Join(dist, "index.html")) }
	mux.HandleFunc("GET /login", index)
	mux.HandleFunc("GET /register", index)
	mux.Handle("/", http.FileServer(http.Dir(dist)))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if "http://"+r.Host != origin {
			http.Error(w, "invalid host", http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Security-Policy", "connect-src 'self'")
		mux.ServeHTTP(w, r)
	})
}
