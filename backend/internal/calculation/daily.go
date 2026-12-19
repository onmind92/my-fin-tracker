package calculation

import (
	"slices"
	"strings"
	"time"

	"finance-tracker/backend/internal/domain"
)

type WorthHistory struct {
	Points []domain.NetWorthPoint `json:"points"`
	Parts  []WorthPart            `json:"parts"`
}

type WorthPart struct {
	AccountType string        `json:"-"`
	Name        string        `json:"name"`
	Asset       bool          `json:"asset"`
	Changes     []WorthChange `json:"changes"`
}

type WorthChange struct {
	Date     string `json:"date"`
	Value    int64  `json:"value_minor"`
	Excluded bool   `json:"excluded,omitempty"`
	Archived bool   `json:"archived,omitempty"`
}

// Keep a daily total, but send each component only when its closing balance changes.
func DailyWorth(accounts []LedgerAccount, transactions []LedgerTransaction, period string, now time.Time) WorthHistory {
	date := func(t time.Time) string { return t.In(now.Location()).Format(time.DateOnly) }
	today := date(now)
	first := today
	deltas := map[string]map[string]int64{}
	for _, a := range accounts {
		if !a.IsAsset {
			deltas[a.ID] = map[string]int64{}
		}
	}
	for _, t := range transactions {
		if days, ok := deltas[t.AccountID]; ok && !t.OccurredAt.After(now) {
			days[date(t.OccurredAt)] += t.delta()
		}
	}
	h := WorthHistory{Points: []domain.NetWorthPoint{}, Parts: []WorthPart{}}
	totals := map[string]int64{}
	for _, a := range accounts {
		part := WorthPart{Name: a.Name, Asset: a.IsAsset, AccountType: a.AccountType}
		if a.IsAsset {
			// Asset history is ordered by recorded_at. Last valuation of a day wins.
			for _, v := range a.Valuations {
				if v.RecordedAt.After(now) {
					break
				}
				c := WorthChange{Date: date(v.RecordedAt), Value: v.Value, Excluded: !v.Included, Archived: v.Archived}
				if n := len(part.Changes); n > 0 && part.Changes[n-1].Date == c.Date {
					part.Changes[n-1] = c
				} else {
					part.Changes = append(part.Changes, c)
				}
			}
		} else {
			// A backfilled statement can start before the account was entered in the tracker.
			days := deltas[a.ID]
			start := date(a.CreatedAt)
			for day := range days {
				start = min(start, day)
			}
			if start > today {
				continue
			}
			days[start] += a.OpeningBalanceMinor
			keys := make([]string, 0, len(days))
			for day := range days {
				keys = append(keys, day)
			}
			slices.Sort(keys)
			var balance int64
			for _, day := range keys {
				balance += days[day]
				part.Changes = append(part.Changes, WorthChange{Date: day, Value: balance})
			}
		}
		if len(part.Changes) == 0 {
			continue
		}
		first = min(first, part.Changes[0].Date)
		var previous int64
		for _, c := range part.Changes {
			current := c.Value
			if c.Excluded || c.Archived {
				current = 0
			}
			totals[c.Date] += current - previous
			previous = current
		}
		h.Parts = append(h.Parts, part)
	}
	if len(h.Parts) == 0 {
		return h
	}
	if months := map[string]int{"1m": 1, "3m": 3, "6m": 6, "1y": 12}[period]; months > 0 {
		month := monthStart(now).AddDate(0, -months, 0)
		last := month.AddDate(0, 1, -1).Day()
		first = max(first, date(month.AddDate(0, 0, min(last, now.Day())-1)))
	}
	// Retain the last known balance before the window, including its original appraisal date.
	for i, part := range h.Parts {
		j, _ := slices.BinarySearchFunc(part.Changes, first, func(c WorthChange, d string) int { return strings.Compare(c.Date, d) })
		h.Parts[i].Changes = part.Changes[max(0, j-1):]
	}
	var total int64
	for day, delta := range totals {
		if day < first {
			total += delta
		}
	}
	start, _ := time.Parse(time.DateOnly, first)
	end, _ := time.Parse(time.DateOnly, today)
	for d := start; !d.After(end); d = d.AddDate(0, 0, 1) {
		key := d.Format(time.DateOnly)
		total += totals[key]
		h.Points = append(h.Points, domain.NetWorthPoint{Date: key, NetWorthMinor: total})
	}
	return h
}
