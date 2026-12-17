//go:build integration

package integration

import (
	"encoding/json"
	"fmt"
	"testing"
	"time"

	"finance-tracker/backend/internal/anomaly"
	"finance-tracker/backend/internal/domain"
)

func TestExpenseReview(t *testing.T) {
	h := testRouter(t, webOrigin)
	const path = "/analytics/anomalies"
	send(t, h, httpSession{}, "GET", path, "", 401)
	a := register(t, h, "analysis@example.com")
	b := register(t, h, "other@example.com")
	read := func(user httpSession, source string) anomaly.Report {
		t.Helper()
		var report anomaly.Report
		w := send(t, h, user, "GET", path+"?source="+source, "", 200)
		if err := json.Unmarshal(w.Body.Bytes(), &report); err != nil {
			t.Fatal(err)
		}
		return report
	}
	send(t, h, a, "GET", path+"?source=unknown", "", 422)
	if r := read(a, "ledger"); r.Checked != 0 || len(r.Alerts) != 0 {
		t.Fatal(r)
	}
	demo := read(a, "demo")
	if len(demo.Alerts) != 10 || demo.Checked != 207 {
		t.Fatal(demo)
	}
	sample := demo.Alerts[0]
	review := func(user httpSession, source string, item anomaly.Alert, verdict string, want int) {
		t.Helper()
		send(t, h, user, "PATCH", path+"/"+item.ID, fmt.Sprintf(`{"source":%q,"version":%q,"verdict":%q}`, source, item.Version, verdict), want)
	}
	review(httpSession{cookie: a.cookie}, "demo", sample, "expected", 403)
	review(a, "demo", sample, "bad", 422)
	review(a, "ledger", sample, "expected", 404)
	review(a, "demo", sample, "expected", 204)
	if read(a, "demo").Alerts[0].Feedback != "expected" || read(b, "demo").Alerts[0].Feedback != "pending" {
		t.Fatal("demo decisions crossed owners")
	}
	w := send(t, h, a, "POST", "/accounts", `{"name":"Card","type":"card","currency":"RUB"}`, 201)
	var account domain.Account
	if err := json.Unmarshal(w.Body.Bytes(), &account); err != nil {
		t.Fatal(err)
	}
	post := func(kind string, days, amount int) {
		stamp := time.Now().UTC().AddDate(0, 0, days).Format(time.RFC3339)
		send(t, h, a, "POST", "/transactions", fmt.Sprintf(`{"account_id":%q,"type":%q,"amount_minor":%d,"occurred_at":%q}`, account.ID, kind, amount, stamp), 201)
	}
	for i := 0; i < 10; i++ {
		post("expense", -60+i, 1000+i*10)
	}
	post("income", -2, 100000)
	post("expense", 1, 50000)
	post("expense", -1, 50000)
	report := read(a, "ledger")
	if report.Checked != 1 || report.Eligible != 1 || len(report.Alerts) != 1 || report.Alerts[0].Reason != "amount" {
		t.Fatal(report)
	}
	item := report.Alerts[0]
	review(b, "ledger", item, "expected", 404)
	review(a, "ledger", item, "unusual", 204)
	if read(a, "ledger").Alerts[0].Feedback != "unusual" {
		t.Fatal("decision missing")
	}
	review(a, "ledger", item, "pending", 204)
	review(a, "ledger", item, "expected", 204)
	send(t, h, a, "PATCH", "/transactions/"+item.ID, `{"amount_minor":60000}`, 200)
	if read(a, "ledger").Alerts[0].Feedback != "pending" {
		t.Fatal("stale decision")
	}
	review(a, "ledger", item, "expected", 409)
	send(t, h, a, "DELETE", "/transactions/"+item.ID, "", 204)
	review(a, "ledger", item, "expected", 404)
}
