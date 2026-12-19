//go:build integration

package integration

import (
	"encoding/json"
	"testing"

	"finance-tracker/backend/internal/calculation"
)

func TestCapitalEndpoint(t *testing.T) {
	h := testRouter(t, webOrigin)
	a := register(t, h, "capital@example.com")
	b := register(t, h, "another@example.com")
	send(t, h, a, "POST", "/accounts", `{"name":"Card","type":"card","currency":"RUB","opening_balance_minor":7445}`, 201)
	send(t, h, a, "GET", "/analytics/capital?range=invalid", "", 422)
	for _, test := range []struct {
		owner bool
		want  int64
	}{{true, 7445}, {false, 0}} {
		user := b
		if test.owner {
			user = a
		}
		w := send(t, h, user, "GET", "/analytics/capital?range=3m", "", 200)
		var report calculation.CapitalReport
		if err := json.Unmarshal(w.Body.Bytes(), &report); err != nil || report.Total != test.want || report.Liquid != test.want || (len(report.Parts) > 0) != test.owner {
			t.Fatal(report, err)
		}
	}
}
