package calculation

import (
	"testing"
	"time"

	"finance-tracker/backend/internal/domain"
)

func TestCapitalAttribution(t *testing.T) {
	now := day("2026-04-15")
	accounts := []LedgerAccount{
		{ID: "a", AccountType: "card", CreatedAt: day("2025-12-01"), OpeningBalanceMinor: 10000},
		{ID: "b", AccountType: "investment", CreatedAt: day("2025-12-01"), OpeningBalanceMinor: 500},
		{ID: "c", IsAsset: true, Valuations: []domain.Valuation{
			{RecordedAt: day("2026-01-03"), AssetAmounts: domain.AssetAmounts{Included: true, Invested: 800, Value: 1000}},
			{RecordedAt: day("2026-04-01"), AssetAmounts: domain.AssetAmounts{Included: true, Invested: 1000, Value: 1250, Payouts: 40, Fees: 20}},
			{RecordedAt: now.Add(time.Hour), AssetAmounts: domain.AssetAmounts{Included: true, Invested: 1000, Value: 10000}},
		}},
		{ID: "d", IsAsset: true, Valuations: []domain.Valuation{
			{RecordedAt: day("2026-04-02"), AssetAmounts: domain.AssetAmounts{Value: 1200}},
		}},
	}
	tx := []LedgerTransaction{
		{AccountID: "a", Type: "expense", AmountMinor: 3000, OccurredAt: day("2026-01-12")},
		{AccountID: "a", Type: "income", AmountMinor: 4000, OccurredAt: day("2026-02-01")},
		{AccountID: "a", Type: "income", AmountMinor: 600, OccurredAt: day("2026-04-01")},
		{AccountID: "a", Type: "expense", AmountMinor: 100, OccurredAt: now},
		{AccountID: "a", Type: "transfer_out", AmountMinor: 50, OccurredAt: now},
		{AccountID: "b", Type: "transfer_in", AmountMinor: 50, OccurredAt: now},
		{AccountID: "a", Type: "income", AmountMinor: 7500, OccurredAt: now.Add(time.Hour)},
	}
	r := Capital(accounts, tx, "1m", now)
	if r.Opening != 12500 || r.Total != 13250 || r.Savings != 500 || r.Contributions != 200 || r.Revaluation != 50 || r.Adjustments != 0 {
		t.Fatal(r)
	}
	if r.Months != 3 || r.Expenses != 3000 || r.Liquid != 11450 || r.Best == nil || r.Best.Date != "2026-02-28" || r.Best.NetWorthMinor != 4000 || r.Peak == nil || r.Peak.NetWorthMinor != 13350 {
		t.Fatal(r)
	}
	if len(r.Parts) != 4 || *r.Parts[2].Start != 1000 || *r.Parts[2].End != 1250 || !r.Parts[3].Excluded || r.Parts[3].Start != nil {
		t.Fatal(r.Parts)
	}
	all := Capital(accounts, tx, "all", now)
	if all.Opening != 0 || all.Adjustments != 11500 || all.Revaluation != 50 || all.Savings != 1500 {
		t.Fatal(all)
	}
}
func TestCapitalInclusionIsNotGrowth(t *testing.T) {
	now := day("2026-04-04")
	if r := Capital(nil, nil, "all", now); r.Best != nil || r.Peak != nil || len(r.Parts) > 0 {
		t.Fatal(r)
	}
	a := LedgerAccount{ID: "a", IsAsset: true, Valuations: []domain.Valuation{
		{RecordedAt: day("2026-03-22"), AssetAmounts: domain.AssetAmounts{Value: 900}},
		{RecordedAt: day("2026-04-01"), AssetAmounts: domain.AssetAmounts{Included: true, Value: 1050}},
		{RecordedAt: day("2026-04-02"), AssetAmounts: domain.AssetAmounts{Archived: true, Value: 1050}},
	}}
	r := Capital([]LedgerAccount{a}, nil, "1m", now)
	if r.Best != nil || r.Months != 0 || r.Total != 0 || r.Revaluation != 0 || r.Parts[0].End != nil || r.Peak.NetWorthMinor != 1050 {
		t.Fatal(r)
	}
}
