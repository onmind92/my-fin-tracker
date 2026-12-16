//go:build integration

package integration

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"finance-tracker/backend/internal/auth"
	"finance-tracker/backend/internal/domain"
	"finance-tracker/backend/internal/httpapi"
	"finance-tracker/backend/internal/observability"
	"finance-tracker/backend/internal/store"
)

func testRouter(t *testing.T, origin string) http.Handler {
	t.Helper()
	st := store.New(testDatabase(t))
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	return httpapi.New(st, auth.New(st, 24*time.Hour), logger, origin, false, "lax", "", observability.New())
}

type httpSession struct {
	cookie *http.Cookie
	csrf   string
}

const webOrigin = "http://localhost:5173"

func send(t *testing.T, h http.Handler, session httpSession, method, path, body string, want int) *httptest.ResponseRecorder {
	t.Helper()
	r := httptest.NewRequest(method, "/api/v1"+path, strings.NewReader(body))
	r.Header.Set("Origin", webOrigin)
	r.Header.Set("Content-Type", "application/json")
	if session.cookie != nil {
		r.AddCookie(session.cookie)
	}
	if session.csrf != "" {
		r.Header.Set("X-CSRF-Token", session.csrf)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("API response must opt out of caching")
	}
	if w.Code != want {
		t.Fatalf("%s %s: got HTTP %d, want %d", method, path, w.Code, want)
	}
	if w.Header().Get("X-Request-ID") == "" || w.Header().Get("Access-Control-Allow-Origin") != webOrigin {
		t.Fatalf("%s %s: missing request ID or origin", method, path)
	}
	return w
}

func register(t *testing.T, h http.Handler, email string) httpSession {
	t.Helper()
	body := fmt.Sprintf(`{"email":%q,"password":"synthetic password only","timezone":"UTC"}`, email)
	w := send(t, h, httpSession{}, "POST", "/auth/register", body, 201)
	cookies := w.Result().Cookies()
	if len(cookies) != 1 || !cookies[0].HttpOnly || cookies[0].SameSite != http.SameSiteLaxMode || cookies[0].MaxAge <= 0 {
		t.Fatal("expected a single expiring HttpOnly SameSite=Lax session cookie")
	}
	var res struct {
		CSRF string `json:"csrf_token"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &res); err != nil || res.CSRF == "" {
		t.Fatal("missing CSRF token")
	}
	return httpSession{cookie: cookies[0], csrf: res.CSRF}
}

func TestHTTPAccountLifecycle(t *testing.T) {
	h := testRouter(t, webOrigin)
	send(t, h, httpSession{}, "GET", "/accounts", "", 401)
	owner := register(t, h, "owner@example.com")
	other := register(t, h, "other@example.com")
	const body = `{"name":"Synthetic checking","type":"card","currency":"RUB","opening_balance_minor":10000}`
	send(t, h, httpSession{cookie: owner.cookie}, "POST", "/accounts", body, 403)
	send(t, h, owner, "POST", "/accounts", "{", 400)
	w := send(t, h, owner, "POST", "/accounts", body, 201)
	var account domain.Account
	if err := json.Unmarshal(w.Body.Bytes(), &account); err != nil || account.ID == "" {
		t.Fatal("invalid created account")
	}
	send(t, h, other, "GET", "/accounts/"+account.ID, "", 404)
	send(t, h, other, "PATCH", "/accounts/"+account.ID, `{"name":"Other"}`, 404)
	expense := fmt.Sprintf(`{"account_id":%q,"type":"expense","amount_minor":1250}`, account.ID)
	send(t, h, owner, "POST", "/transactions", expense, 201)
	w = send(t, h, owner, "GET", "/dashboard", "", 200)
	var dashboard domain.Dashboard
	if err := json.Unmarshal(w.Body.Bytes(), &dashboard); err != nil || dashboard.NetWorthMinor != 8750 {
		t.Fatalf("dashboard balance = %d, want 8750 (err=%v)", dashboard.NetWorthMinor, err)
	}
	w = send(t, h, owner, "GET", "/export/json", "", 200)
	for _, secret := range []string{"password_hash", "token_hash", owner.csrf, owner.cookie.Value, "other@example.com"} {
		if bytes.Contains(w.Body.Bytes(), []byte(secret)) {
			t.Fatal("archive contains private authentication or unrelated user data")
		}
	}
	send(t, h, owner, "POST", "/auth/logout", "", 204)
	send(t, h, owner, "GET", "/dashboard", "", 401)
	send(t, h, other, "GET", "/dashboard", "", 200)
}
