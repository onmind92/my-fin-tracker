// Package anomaly scores expenses against an earlier, fixed history.
package anomaly

import (
	_ "embed"
	"encoding/json"
	"math"
	"slices"
	"time"
)

//go:embed replay.json
var replay []byte

type Expense struct {
	ID          string    `json:"id"`
	At          time.Time `json:"occurred_at"`
	Amount      int64     `json:"amount_minor"`
	Category    string    `json:"category"`
	Description string    `json:"description,omitempty"`
	Group       string    `json:"-"`
	Version     string    `json:"version,omitempty"`
	Feedback    string    `json:"feedback"`
}

type Alert struct {
	Expense
	Reason       string  `json:"reason"`
	Score        float64 `json:"score"`
	ForestScore  float64 `json:"forest_score,omitempty"`
	ForestReason string  `json:"forest_reason,omitempty"`
	ForestDrop   float64 `json:"forest_drop,omitempty"`
	Label        string  `json:"label,omitempty"`
}

type Report struct {
	Checked         int     `json:"checked"`
	Eligible        int     `json:"eligible"`
	Threshold       float64 `json:"threshold"`
	ForestThreshold float64 `json:"forest_threshold,omitempty"`
	Alerts          []Alert `json:"alerts"`
}

func Demo() Report {
	var report Report
	if err := json.Unmarshal(replay, &report); err != nil {
		panic(err)
	}
	return report
}

type moments struct {
	n        int
	mean, m2 float64
}

func (m *moments) add(x float64) {
	m.n++
	delta := x - m.mean
	m.mean += delta / float64(m.n)
	m.m2 += delta * (x - m.mean)
}

func (m moments) z(x float64, minimum int) (float64, bool) {
	if m.n < minimum || m.m2 <= 0 {
		return 0, false
	}
	return (x - m.mean) / math.Sqrt(m.m2/float64(m.n)), true
}

// Analyze takes ascending expenses. Equal timestamps share the same prior
// distinct timestamp, so a batch import does not create zero-second gaps.
func Analyze(rows []Expense, start time.Time) Report {
	report := Report{Threshold: 3, Alerts: []Alert{}}
	amounts := map[string]*moments{}
	var hours, gaps moments
	var last, prior time.Time
	for _, row := range rows {
		if !row.At.Equal(last) {
			prior, last = last, row.At
		}
		at := row.At.In(start.Location())
		delta := math.Abs(float64(at.Hour()*60 + at.Minute() - 870))
		distance := math.Min(delta, 1440-delta)
		amount := math.Log(float64(row.Amount))
		gap := -math.Log1p(row.At.Sub(prior).Seconds())
		if row.At.Before(start) {
			if amounts[row.Group] == nil {
				amounts[row.Group] = &moments{}
			}
			amounts[row.Group].add(amount)
			hours.add(distance)
			if !prior.IsZero() {
				gaps.add(gap)
			}
			continue
		}
		report.Checked++
		alert := Alert{Expense: row}
		eligible := false
		consider := func(reason string, ref *moments, value float64, minimum int) {
			if ref == nil {
				return
			}
			if score, ok := ref.z(value, minimum); ok {
				eligible = true
				if score > alert.Score {
					alert.Score, alert.Reason = score, reason
				}
			}
		}
		consider("amount", amounts[row.Group], amount, 10)
		consider("time", &hours, distance, 20)
		if !prior.IsZero() {
			consider("gap", &gaps, gap, 20)
		}
		if eligible {
			report.Eligible++
		}
		if alert.Score > report.Threshold {
			report.Alerts = append(report.Alerts, alert)
		}
	}
	slices.Reverse(report.Alerts)
	return report
}
