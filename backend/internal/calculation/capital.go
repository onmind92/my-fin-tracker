package calculation

import (
	"time"

	"finance-tracker/backend/internal/domain"
)

type CapitalReport struct {
	From          string                `json:"from"`
	To            string                `json:"to"`
	Opening       int64                 `json:"opening_minor"`
	Total         int64                 `json:"total_minor"`
	Savings       int64                 `json:"savings_minor"`
	Contributions int64                 `json:"contributions_minor"`
	Revaluation   int64                 `json:"revaluation_minor"`
	Adjustments   int64                 `json:"adjustments_minor"`
	Liquid        int64                 `json:"liquid_minor"`
	Expenses      int64                 `json:"expenses_minor"`
	Months        int                   `json:"months"`
	Peak          *domain.NetWorthPoint `json:"peak"`
	Best          *domain.NetWorthPoint `json:"best_month"`
	Parts         []CapitalPart         `json:"parts"`
}

type CapitalPart struct {
	Name     string `json:"name"`
	Asset    bool   `json:"asset"`
	Start    *int64 `json:"start_minor"`
	End      *int64 `json:"end_minor"`
	Excluded bool   `json:"excluded"`
}

func Capital(accounts []LedgerAccount, transactions []LedgerTransaction, period string, now time.Time) CapitalReport {
	h := DailyWorth(accounts, transactions, "all", now)
	r := CapitalReport{Parts: []CapitalPart{}, To: now.Format(time.DateOnly)}
	if len(h.Points) == 0 {
		return r
	}
	first := h.Points[0].Date
	month := monthStart(now)
	r.From = first
	if months := map[string]int{"1m": 1, "3m": 3, "6m": 6, "1y": 12}[period]; months > 0 {
		r.From = max(first, month.AddDate(0, 1-months, 0).Format(time.DateOnly))
	}
	r.Total = h.Points[len(h.Points)-1].NetWorthMinor
	var previousClose *domain.NetWorthPoint
	for i, p := range h.Points {
		if p.Date < r.From {
			r.Opening = p.NetWorthMinor
		}
		if r.Peak == nil || p.NetWorthMinor > r.Peak.NetWorthMinor {
			r.Peak = &p
		}
		if i+1 == len(h.Points) || h.Points[i+1].Date[:7] == p.Date[:7] {
			continue
		}
		if previousClose != nil {
			growth := p.NetWorthMinor - previousClose.NetWorthMinor
			if r.Best == nil || growth > r.Best.NetWorthMinor {
				r.Best = &domain.NetWorthPoint{Date: p.Date, NetWorthMinor: growth}
			}
		}
		previousClose = &p
	}

	active := map[string]bool{}
	for _, a := range accounts {
		if !a.IsAsset {
			active[a.ID] = true
			continue
		}
		var prev domain.Valuation
		for _, v := range a.Valuations {
			if v.RecordedAt.After(now) {
				break
			}
			if v.Included && prev.Included && v.RecordedAt.In(now.Location()).Format(time.DateOnly) >= r.From {
				added := v.Invested - prev.Invested
				r.Contributions += added
				r.Revaluation += v.Value - prev.Value - added
			}
			prev = v
		}
	}
	firstAccount := r.To
	for _, part := range h.Parts {
		if !part.Asset {
			firstAccount = min(firstAccount, part.Changes[0].Date)
		}
		item := CapitalPart{Name: part.Name, Asset: part.Asset}
		for _, c := range part.Changes {
			item.End = &c.Value
			if c.Archived {
				item.End = nil
			}
			item.Excluded = c.Excluded
			if c.Date < r.From {
				item.Start = item.End
			}
		}
		if item.Start == nil && item.End == nil {
			continue
		}
		switch part.AccountType {
		case "cash", "card", "savings":
			if item.End != nil {
				r.Liquid += *item.End
			}
		}
		r.Parts = append(r.Parts, item)
	}
	expenseFrom := month
	for r.Months < 3 && expenseFrom.AddDate(0, -1, 0).Format(time.DateOnly) >= firstAccount {
		r.Months++
		expenseFrom = expenseFrom.AddDate(0, -1, 0)
	}
	for _, tx := range transactions {
		if !active[tx.AccountID] || tx.OccurredAt.After(now) {
			continue
		}
		if tx.Type != "income" && tx.Type != "expense" {
			continue
		}
		if tx.Type == "expense" && !tx.OccurredAt.Before(expenseFrom) && tx.OccurredAt.Before(month) {
			r.Expenses += tx.AmountMinor
		}
		if tx.OccurredAt.In(now.Location()).Format(time.DateOnly) >= r.From {
			r.Savings += tx.delta()
		}
	}
	// Opening balances, transfers across the active perimeter and changes of inclusion are not returns.
	r.Adjustments = r.Total - r.Opening - r.Savings - r.Contributions - r.Revaluation
	return r
}
