//go:build integration

package integration

import (
	"encoding/json"
	"finance-tracker/backend/internal/domain"
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestCSVConfirmation(t *testing.T) {
	h := testRouter(t, webOrigin)
	owner := register(t, h, "csv@example.com")
	other := register(t, h, "csv-other@example.com")
	w := send(t, h, owner, "POST", "/accounts", `{"name":"Card","type":"card","currency":"RUB"}`, 201)
	var a domain.Account
	if err := json.Unmarshal(w.Body.Bytes(), &a); err != nil {
		t.Fatal(err)
	}
	req := func(path, body, kind string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("POST", "/api/v1/import/csv/"+path, strings.NewReader(body))
		r.AddCookie(owner.cookie)
		r.Header.Set("X-CSRF-Token", owner.csrf)
		r.Header.Set("Content-Type", kind)
		r.Header.Set("Origin", webOrigin)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	token := func(w *httptest.ResponseRecorder) string {
		t.Helper()
		var info struct{ Token string }
		if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &info) != nil || info.Token == "" {
			t.Fatalf("invalid preview %d", w.Code)
		}
		return info.Token
	}
	mapping := fmt.Sprintf(`{"date_column":"date","amount_column":"amount","account_id":%q}`, a.ID)
	confirm := func(tok, rows string) string {
		return fmt.Sprintf(`{"token":%q,"mapping":%s,"row_indexes":%s}`, tok, mapping, rows)
	}
	const path = "/import/csv/confirm"
	preview := func() string {
		upload := token(req("preview", "date,amount\n2024-01-02,12.00\nbad,7\n2024-01-03,10\n", "text/csv"))
		return token(send(t, h, owner, "POST", "/import/csv/preview", fmt.Sprintf(`{"token":%q,"mapping":%s}`, upload, mapping), 200))
	}
	tok := preview()
	body := confirm(tok, "[0]")
	send(t, h, other, "POST", path, body, 410)
	send(t, h, owner, "POST", path, strings.Replace(body, `"amount"`, `"date"`, 1), 422)
	for _, rows := range []string{"[]", "[1]", "[3]", "[0,0]", "[0,1]"} {
		send(t, h, owner, "POST", path, confirm(tok, rows), 422)
	}
	start := make(chan struct{})
	done := make(chan *httptest.ResponseRecorder, 2)
	for i := 0; i < 2; i++ {
		go func() { <-start; done <- req("confirm", body, "application/json") }()
	}
	close(start)
	for i := 0; i < 2; i++ {
		r := <-done
		if r.Code != 201 || !strings.Contains(r.Body.String(), `"imported":1`) {
			t.Fatalf("confirm status %d", r.Code)
		}
	}
	send(t, h, owner, "POST", path, body, 201)
	send(t, h, owner, "POST", path, confirm(tok, "[2]"), 409)
	count := func(want int) {
		w := send(t, h, owner, "GET", "/transactions", "", 200)
		var items []domain.Transaction
		if json.Unmarshal(w.Body.Bytes(), &items) != nil || len(items) != want {
			t.Fatalf("got %d want %d", len(items), want)
		}
	}
	count(1)
	send(t, h, owner, "POST", path, confirm(preview(), "[0]"), 201)
	count(2)
	auto := func() string {
		upload := token(req("preview?automatic=1", "date,amount,category,description\n2024-01-03,-4,Unmapped,Book\n2024-01-03,-4,Unmapped,Book\n2024-01-02,12,,\n2024-01-03,-6,,Transfer\nbad,7,,\n", "text/csv"))
		w := send(t, h, owner, "POST", "/import/csv/preview", fmt.Sprintf(`{"token":%q,"account_id":%q}`, upload, a.ID), 200)
		for _, want := range []string{`"new":1`, `"expense_minor":400`, `"duplicates":2`, `"invalid":1`, `"transfers":1`, `"uncategorized":1`} {
			if !strings.Contains(w.Body.String(), want) {
				t.Fatalf("missing %s in %s", want, w.Body.String())
			}
		}
		return token(w)
	}
	first, second := auto(), auto()
	count(2)
	send(t, h, owner, "POST", path, confirm(first, "[0]"), 422)
	body = fmt.Sprintf(`{"token":%q}`, first)
	send(t, h, other, "POST", path, body, 410)
	send(t, h, owner, "POST", path, body, 201)
	send(t, h, owner, "POST", path, body, 201)
	send(t, h, owner, "POST", path, fmt.Sprintf(`{"token":%q}`, second), 409)
	count(3)
}
