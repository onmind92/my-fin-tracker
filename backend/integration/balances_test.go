//go:build integration

package integration

import (
	"context"
	"reflect"
	"testing"
	"time"

	"finance-tracker/backend/internal/store"
)

func TestLinkedGoalsFollowBothTransferLegs(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t)
	s, id := f.repository, f.owner.ID
	goals := map[string]string{}
	for _, a := range []string{f.account.ID, f.savings.ID} {
		goal, err := s.CreateGoal(ctx, id, store.CreateGoalInput{Name: "Reserve", Type: "current", TargetAmountMinor: 100_000_00, LinkedAccountID: &a}, fixtureTime)
		if err != nil {
			t.Fatal(err)
		}
		goals[a] = goal.ID
	}
	check := func(stage string, delta int64) {
		t.Helper()
		dash, err := s.Dashboard(ctx, id, fixtureTime)
		if err != nil {
			t.Fatal(err)
		}
		if dash.NetWorthMinor != 80_000_00 || dash.Month.CashFlowMinor != 20_000_00 || len(dash.ActiveGoals) != 2 {
			t.Fatalf("%s: wrong dashboard totals or goal count", stage)
		}
		for a, want := range map[string]int64{f.account.ID: 70_000_00 - delta, f.savings.ID: 10_000_00 + delta} {
			account, err := s.GetAccount(ctx, id, a)
			if err != nil {
				t.Fatal(err)
			}
			goal, err := s.GetGoal(ctx, id, goals[a], fixtureTime)
			if err != nil {
				t.Fatal(err)
			}
			if account.CurrentBalanceMinor != want || goal.CurrentAmountMinor != want {
				t.Errorf("%s: account=%d goal=%d want=%d", stage, account.CurrentBalanceMinor, goal.CurrentAmountMinor, want)
			}
			for _, g := range dash.ActiveGoals {
				if g.ID == goal.ID && g.CurrentAmountMinor != want {
					t.Errorf("%s: dashboard goal=%d want=%d", stage, g.CurrentAmountMinor, want)
				}
			}
		}
	}
	input := store.TransferInput{FromAccountID: f.account.ID, ToAccountID: f.savings.ID, AmountMinor: 5_000_00, OccurredAt: &fixtureTime}
	tr, err := s.CreateTransfer(ctx, id, input)
	if err != nil {
		t.Fatal(err)
	}
	check("create", input.AmountMinor)
	input.AmountMinor = 7_000_00
	input.OccurredAt = nil
	updated, err := s.UpdateTransfer(ctx, id, tr.ID, input)
	if err != nil {
		t.Fatal(err)
	}
	if !updated.OccurredAt.Equal(tr.OccurredAt) {
		t.Error("omitted transfer timestamp changed")
	}
	check("edit", input.AmountMinor)
	if err := s.DeleteTransfer(ctx, id, tr.ID); err != nil {
		t.Fatal(err)
	}
	check("delete", 0)
}

func TestDashboardAndGoalsUseOneCutoff(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	s, id := f.repository, f.owner.ID
	at := fixtureTime.Add(-time.Hour)
	goal, err := s.CreateGoal(ctx, id, store.CreateGoalInput{Name: "Reserve", Type: "current", TargetAmountMinor: 100_000_00, LinkedAccountID: &f.account.ID}, at)
	if err != nil {
		t.Fatal(err)
	}
	dash, err := s.Dashboard(ctx, id, at)
	if err != nil {
		t.Fatal(err)
	}
	if goal.CurrentAmountMinor != 50_000_00 || dash.NetWorthMinor != 60_000_00 || dash.Month.IncomeMinor != 0 {
		t.Fatalf("included later income: goal=%d dashboard=%d month=%d", goal.CurrentAmountMinor, dash.NetWorthMinor, dash.Month.IncomeMinor)
	}
}

func TestArchivePreservesHistoricalBalances(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t)
	s := f.repository
	when := fixtureTime.AddDate(0, 0, -1)
	_, err := s.CreateTransfer(ctx, f.owner.ID, store.TransferInput{FromAccountID: f.account.ID, ToAccountID: f.savings.ID, AmountMinor: 2500, OccurredAt: &when})
	if err != nil {
		t.Fatal(err)
	}
	archive, err := s.Export(ctx, f.owner, fixtureTime)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.RestoreArchive(ctx, f.other.ID, archive.ArchiveID, archive.Data); err != nil {
		t.Fatal(err)
	}
	original, err := s.NetWorthHistory(ctx, f.owner.ID, "1m", fixtureTime)
	if err != nil {
		t.Fatal(err)
	}
	restored, err := s.NetWorthHistory(ctx, f.other.ID, "1m", fixtureTime)
	if err != nil {
		t.Fatal(err)
	}
	if len(original) < 2 || original[len(original)-2].NetWorthMinor != 60_000_00 || !reflect.DeepEqual(original, restored) {
		t.Error("restored net worth differs from the original history")
	}
	accounts, err := s.ListAccounts(ctx, f.other.ID, false)
	if err != nil {
		t.Fatal(err)
	}
	if len(accounts) != 2 {
		t.Fatalf("restored %d accounts", len(accounts))
	}
	for _, a := range accounts {
		source := f.account.ID
		if a.Name == f.savings.Name {
			source = f.savings.ID
		}
		before, err := s.AccountHistory(ctx, f.owner.ID, source, "all", fixtureTime)
		if err != nil {
			t.Fatal(err)
		}
		after, err := s.AccountHistory(ctx, f.other.ID, a.ID, "all", fixtureTime)
		if err != nil {
			t.Fatal(err)
		}
		if !reflect.DeepEqual(before, after) {
			t.Errorf("restored %s history differs", a.Name)
		}
	}
}
