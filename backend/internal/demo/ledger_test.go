package demo

import (
	"reflect"
	"testing"
	"time"
)

func TestLedgerAtMonthEnds(t *testing.T) {
	for _, date := range []string{"2024-02-29", "2025-03-31", "2026-01-01"} {
		at, err := time.Parse(time.DateOnly, date)
		if err != nil {
			t.Fatal(err)
		}
		d := ledger(at)
		if !reflect.DeepEqual(d, ledger(at)) || len(d.Transactions) != 26 {
			t.Fatal("unstable fixture")
		}
		totals := map[string]int64{}
		for _, v := range d.Transactions {
			if v.OccurredAt.After(at) || v.OccurredAt.Before(d.Accounts[0].CreatedAt) {
				t.Fatal(v.OccurredAt)
			}
			amount := v.AmountMinor
			if v.Type == "expense" {
				amount = -amount
			}
			totals[v.OccurredAt.Format("2006-01")] += amount
		}
		if len(totals) != 7 || totals[date[:7]] != 300000 {
			t.Fatalf("%s: %v", date, totals)
		}
		for i := 0; i < 6; i++ {
			key := d.Accounts[0].CreatedAt.AddDate(0, i, 0).Format("2006-01")
			if totals[key] != int64(15000-i*1000)*100 {
				t.Fatal(key, totals)
			}
		}
	}
}
