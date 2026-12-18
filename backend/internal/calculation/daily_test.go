package calculation

import (
	"testing"
	"time"

	"finance-tracker/backend/internal/domain"
)

func TestDailyWorth(t *testing.T) {
	loc := time.FixedZone("MSK", 3*3600)
	now := time.Date(2024, 3, 31, 12, 0, 0, 0, loc)
	first := day("2024-01-15")
	accounts := []LedgerAccount{
		{ID: "a", Name: "Card", CreatedAt: now, OpeningBalanceMinor: 500},
		{ID: "b", Name: "Cash", CreatedAt: first},
		{ID: "c", Name: "Asset", IsAsset: true, Valuations: []domain.Valuation{
			{RecordedAt: first, AssetAmounts: domain.AssetAmounts{Value: 120, Included: true}},
			{RecordedAt: now.Add(-time.Hour), AssetAmounts: domain.AssetAmounts{Value: 150, Included: true}},
			{RecordedAt: now, AssetAmounts: domain.AssetAmounts{Value: 160, Included: false}},
		}},
	}
	move := day("2024-03-01").Add(-time.Hour)
	items := []LedgerTransaction{
		{AccountID: "a", Type: "expense", AmountMinor: 50, OccurredAt: day("2024-02-28")},
		{AccountID: "a", Type: "transfer_out", AmountMinor: 100, OccurredAt: move},
		{AccountID: "b", Type: "transfer_in", AmountMinor: 100, OccurredAt: move},
		{AccountID: "b", Type: "income", AmountMinor: 80, OccurredAt: now.Add(time.Hour)},
	}
	got := DailyWorth(accounts, items, "1m", now)
	if len(got.Points) != 32 || got.Points[0].Date != "2024-02-29" || got.Points[0].NetWorthMinor != 570 || got.Points[30].NetWorthMinor != 570 || got.Points[31].NetWorthMinor != 450 {
		t.Fatal(got.Points)
	}
	if got.Parts[0].Changes[1].Date != "2024-03-01" || got.Parts[0].Changes[1].Value != 350 || got.Parts[1].Changes[1].Value != 100 {
		t.Fatal(got.Parts)
	}
	asset := got.Parts[2].Changes
	if len(asset) != 2 || asset[0].Date != "2024-01-15" || asset[1].Value != 160 || !asset[1].Excluded {
		t.Fatal(asset)
	}
}
