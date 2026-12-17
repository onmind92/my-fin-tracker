package httpapi

import (
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"finance-tracker/backend/internal/observability"
)

func TestPublicAndProtectedRoutes(t *testing.T) {
	const origin = "https://app.example.test"
	h := New(nil, nil, slog.New(slog.NewTextHandler(io.Discard, nil)), origin, true, "lax", "", observability.New())
	for _, tc := range []struct {
		method, path, origin string
		status               int
	}{
		{"GET", "/health", origin, 200},
		{"GET", "/metrics", origin, 401},
		{"GET", "/api/v1/auth/me", origin, 401},
		{"GET", "/api/v1/dashboard", origin, 401},
		{"GET", "/api/v1/export/json", origin, 401},
		{"POST", "/api/v1/import/csv/confirm", origin, 401},
		{"POST", "/api/v1/auth/register", "https://unrelated.example.test", 403},
		{"OPTIONS", "/api/v1/accounts", origin, 204},
	} {
		t.Run(tc.method+" "+tc.path, func(t *testing.T) {
			req := httptest.NewRequest(tc.method, tc.path, http.NoBody)
			req.Header.Set("Origin", tc.origin)
			req.Header.Set("X-Request-ID", "test-123")
			w := httptest.NewRecorder()
			h.ServeHTTP(w, req)
			if w.Code != tc.status {
				t.Fatalf("HTTP %d, want %d", w.Code, tc.status)
			}
			if w.Header().Get("X-Request-ID") != "test-123" || w.Header().Get("X-Content-Type-Options") != "nosniff" {
				t.Fatal("missing request ID or content type protection")
			}
			allowed := w.Header().Get("Access-Control-Allow-Origin")
			if (tc.origin == origin && allowed != origin) || (tc.origin != origin && allowed != "") {
				t.Fatalf("unexpected CORS origin %q", allowed)
			}
		})
	}
}
