//go:build integration

package integration

import (
	"context"
	"testing"
	"time"

	"finance-tracker/backend/internal/domain"
	"finance-tracker/backend/internal/store"
	"github.com/google/uuid"
)

func TestEditedScheduleKeepsCompletedDays(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	s := f.repository
	in := store.RecurringInput{TransactionType: "expense", AccountID: f.account.ID, AmountMinor: 1100, StartDate: "2024-10-01", LocalTime: "09:00", Frequency: "daily", Interval: 1}
	r, err := s.CreateRecurring(ctx, f.owner.ID, in)
	if err != nil {
		t.Fatal(err)
	}
	run := func(at time.Time, want int) {
		t.Helper()
		got, err := s.ProcessDueRecurrences(ctx, at, 20)
		if err != nil || got.Generated != want {
			t.Fatalf("generated %+v want %d err=%v", got, want, err)
		}
	}
	run(fixtureTime, 2)
	in.LocalTime = "11:00"
	r, err = s.UpdateRecurring(ctx, f.owner.ID, r.ID, in)
	if err != nil {
		t.Fatal(err)
	}
	if !r.NextRunAt.Equal(time.Date(2024, 10, 3, 8, 0, 0, 0, time.UTC)) {
		t.Errorf("next run %s", r.NextRunAt)
	}
	run(fixtureTime, 0)
	run(fixtureTime.AddDate(0, 0, 1), 1)
	in.Frequency = "weekly"
	r, err = s.UpdateRecurring(ctx, f.owner.ID, r.ID, in)
	if err != nil || !r.NextRunAt.Equal(time.Date(2024, 10, 8, 8, 0, 0, 0, time.UTC)) {
		t.Fatalf("weekly %s err=%v", r.NextRunAt, err)
	}
}

func TestArchiveValidationIsAtomic(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	s := f.repository
	archive, err := s.Export(ctx, f.owner, fixtureTime)
	if err != nil {
		t.Fatal(err)
	}
	data := archive.Data
	bad := func(reason string) {
		t.Helper()
		id := uuid.NewString()
		if _, err := s.RestoreArchive(ctx, f.other.ID, id, data); err == nil {
			t.Errorf("%s accepted", reason)
		}
		if s.RestoreImported(ctx, f.other.ID, id) {
			t.Errorf("%s left marker", reason)
		}
		data = archive.Data
	}
	data.Accounts = append(data.Accounts, data.Accounts[0])
	bad("duplicate")
	item := data.Transactions[0]
	item.UserID = f.other.ID
	data.Transactions = []domain.Transaction{item}
	bad("mixed source")
	item = archive.Data.Transactions[0]
	cat := domain.Category{ID: uuid.NewString(), Name: "Synthetic", Type: "expense", UserID: &f.owner.ID}
	data.Categories = append(data.Categories, cat)
	item.CategoryID = &cat.ID
	data.Transactions = []domain.Transaction{item}
	bad("category type")
	if _, err = f.db.Exec(ctx, "INSERT INTO categories(id,user_id,name,type) VALUES($1,$2,$3,$4)", cat.ID, f.owner.ID, cat.Name, cat.Type); err != nil {
		t.Fatal(err)
	}
	cat.UserID = nil
	data.Categories = append(data.Categories, cat)
	bad("unknown global category")
	data.Accounts = nil
	bad("missing reference")
	accounts, err := s.ListAccounts(ctx, f.other.ID, false)
	if err != nil || len(accounts) != 0 {
		t.Fatalf("partial restore: %d %v", len(accounts), err)
	}
	cat.UserID = &f.owner.ID
	data.Categories = append(data.Categories, cat)
	if _, err = s.RestoreArchive(ctx, f.other.ID, uuid.NewString(), data); err != nil {
		t.Fatal(err)
	}
}
