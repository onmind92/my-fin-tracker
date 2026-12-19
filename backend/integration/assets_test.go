//go:build integration

package integration

import (
	"context"
	"errors"
	"testing"
	"time"

	"finance-tracker/backend/internal/domain"
	"finance-tracker/backend/internal/store"
)

func TestAssetHistoryAndPrivateCategories(t *testing.T) {
	f := newFixture(t)
	s, u, ctx := f.repository, f.owner.ID, context.Background()
	cat := store.CategoryInput{Name: "Groceries", Icon: "🥕", Type: "expense"}
	cid, err := s.SaveCategory(ctx, u, "", cat)
	if err != nil {
		t.Fatal(err)
	}
	cat.Name = "groceries"
	if _, err = s.SaveCategory(ctx, u, "", cat); !errors.Is(err, store.ErrConflict) {
		t.Fatal("duplicate category", err)
	}
	if _, err = s.SaveCategory(ctx, f.other.ID, cid, cat); !errors.Is(err, store.ErrNotFound) {
		t.Fatal("foreign category", err)
	}
	cat.Name = "Market"
	if _, err = s.SaveCategory(ctx, u, cid, cat); err != nil {
		t.Fatal(err)
	}
	in := store.AssetInput{Name: "Synthetic", AssetAmounts: domain.AssetAmounts{Invested: 10000, Value: 12000, Fees: 200, Payouts: 300}}
	id, err := s.SaveAsset(ctx, u, "", in, fixtureTime)
	if err != nil {
		t.Fatal(err)
	}
	at := fixtureTime.Add(24 * time.Hour)
	in.Included = true
	in.Previous = &fixtureTime
	if _, err = s.SaveAsset(ctx, f.other.ID, id, in, at); !errors.Is(err, store.ErrNotFound) {
		t.Fatal("foreign asset", err)
	}
	if _, err = s.SaveAsset(ctx, u, id, in, at); err != nil {
		t.Fatal(err)
	}
	if _, err = s.SaveAsset(ctx, u, id, in, at.Add(time.Hour)); !errors.Is(err, store.ErrConflict) {
		t.Fatal("stale draft", err)
	}
	before, err := s.Dashboard(ctx, u, fixtureTime)
	if err != nil || before.IncludedAssetsMinor != 0 {
		t.Fatal(before, err)
	}
	after, err := s.Dashboard(ctx, u, at)
	if err != nil || after.NetWorthMinor != before.NetWorthMinor+12000 || after.Month != before.Month || after.IncludedAssetsMinor != 12000 {
		t.Fatal(after, err)
	}
	points, err := s.NetWorthHistory(ctx, u, "1m", at)
	if err != nil || points[len(points)-1].NetWorthMinor != after.NetWorthMinor || points[len(points)-2].NetWorthMinor != before.NetWorthMinor {
		t.Fatal(points, err)
	}
	daily, err := s.DailyWorth(ctx, u, "all", at)
	if err != nil || len(daily.Parts) != 3 || len(daily.Points) != 63 {
		t.Fatal(err, len(daily.Parts), len(daily.Points))
	}
	last := len(daily.Points) - 1
	if daily.Points[last].NetWorthMinor != after.NetWorthMinor || daily.Points[last-1].NetWorthMinor != before.NetWorthMinor {
		t.Fatal("wrong asset inclusion date")
	}
	part := daily.Parts[2]
	if !part.Asset || part.Name != "Synthetic" || len(part.Changes) != 2 || !part.Changes[0].Excluded || part.Changes[1].Excluded || part.Changes[0].Value != 12000 {
		t.Fatal(part)
	}
	foreign, err := s.DailyWorth(ctx, f.other.ID, "all", at)
	if err != nil || len(foreign.Parts) != 0 || len(foreign.Points) != 0 {
		t.Fatal("daily history leaked", err)
	}
	report, err := s.Capital(ctx, u, "1m", at)
	if err != nil || report.Total != after.NetWorthMinor || report.Adjustments != 12000 || report.Liquid != before.NetWorthMinor || report.Revaluation != 0 {
		t.Fatal(report, err)
	}
	archive, err := s.Export(ctx, f.owner, at)
	if err != nil {
		t.Fatal(err)
	}
	result, err := s.RestoreArchive(ctx, f.other.ID, archive.ArchiveID, archive.Data)
	if err != nil || result.Assets != 1 {
		t.Fatal(result, err)
	}
	assets, err := s.ListAssets(ctx, f.other.ID)
	if err != nil || len(assets) != 1 || len(assets[0].History) != 2 || assets[0].ID == id || assets[0].History[1].Fees != 200 {
		t.Fatal(assets, err)
	}
	in.Previous = &at
	in.Archived = true
	in.Included = false
	if _, err = s.SaveAsset(ctx, u, id, in, at.Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	final, err := s.Dashboard(ctx, u, at.Add(time.Hour))
	if err != nil || final.NetWorthMinor != before.NetWorthMinor {
		t.Fatal(final, err)
	}
}
