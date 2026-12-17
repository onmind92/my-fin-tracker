package anomaly

import (
	"testing"
	"time"
)

func TestHistoryAndLocalTime(t *testing.T) {
	zone := time.FixedZone("local", 3*3600)
	start := time.Date(2026, 1, 1, 0, 0, 0, 0, zone)
	var rows []Expense
	for i := 1; i <= 24; i++ {
		at := start.AddDate(0, 0, i-25).Add(time.Duration(13+i%3) * time.Hour)
		rows = append(rows, Expense{At: at.UTC(), Amount: 100, Group: "a"})
	}
	rows = append(rows,
		Expense{ID: "night", At: start.UTC(), Amount: 100, Group: "a"},
		Expense{ID: "first", At: start.Add(38 * time.Hour), Amount: 100000, Group: "new"},
		Expense{ID: "second", At: start.Add(38 * time.Hour), Amount: 100, Group: "a"},
		Expense{ID: "repeat", At: start.Add(38*time.Hour + time.Second), Amount: 100, Group: "a"})
	report := Analyze(rows, start)
	if report.Checked != 4 || len(report.Alerts) != 2 || report.Alerts[0].Reason != "gap" || report.Alerts[1].Reason != "time" {
		t.Fatal(report)
	}
}

func TestFrozenAmountReference(t *testing.T) {
	start := time.Now().UTC()
	var history []Expense
	for i := 0; i < 10; i++ {
		history = append(history, Expense{At: start.AddDate(0, 0, i-10), Amount: int64(100 + i)})
	}
	expense := Expense{At: start, Amount: 5000}
	if r := Analyze(append(history[:9:9], expense), start); r.Eligible != 0 || len(r.Alerts) != 0 {
		t.Fatal(r)
	}
	r := Analyze(append(history, expense, Expense{At: start.Add(time.Hour), Amount: 5000}), start)
	if len(r.Alerts) != 2 || r.Alerts[0].Score != r.Alerts[1].Score {
		t.Fatal(r)
	}
}
