package store

import (
	"context"
	"strings"
	"time"

	"finance-tracker/backend/internal/exportdata"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type archiveReader interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

func (s *Store) ValidateArchive(ctx context.Context, data exportdata.Data) error {
	return validateArchive(ctx, s.db, data)
}

func archiveDate(d *time.Time) *string {
	if d == nil {
		return nil
	}
	value := d.Format(time.DateOnly)
	return &value
}

// Source ownership is checked within the archive. The destination owner is
// authenticated independently and every private ID is remapped on merge.
func validateArchive(ctx context.Context, db archiveReader, d exportdata.Data) error {
	invalid := ValidationError{"invalid archive owner, identifier, value or reference"}
	if id, err := uuid.Parse(d.User.ID); err != nil || id.String() != d.User.ID {
		return invalid
	}
	ids := map[string]bool{}
	register := func(id, owner string) bool {
		parsed, err := uuid.Parse(id)
		if owner != d.User.ID || err != nil || parsed.String() != id || ids[id] {
			return false
		}
		ids[id] = true
		return true
	}
	now := time.Now()
	for _, asset := range d.Assets {
		if !register(asset.ID, asset.UserID) || len(asset.History) == 0 {
			return invalid
		}
		var last time.Time
		for _, v := range asset.History {
			if !validAsset(asset.Name, v.AssetAmounts) || !v.RecordedAt.After(last) || v.RecordedAt.After(now) || v.RecordedAt.Year() < 1970 || v.RecordedAt.Nanosecond()%1000 != 0 {
				return invalid
			}
			last = v.RecordedAt
		}
	}
	accounts := map[string]bool{}
	for _, a := range d.Accounts {
		if !register(a.ID, a.UserID) || validateAccount(a.Name, a.Type, a.Currency) != nil {
			return invalid
		}
		accounts[a.ID] = true
	}
	categories := map[string]string{}
	for _, c := range d.Categories {
		if !register(c.ID, d.User.ID) || strings.TrimSpace(c.Name) == "" || (c.Type != "expense" && c.Type != "income") {
			return invalid
		}
		if c.UserID == nil {
			var ok bool
			err := db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM categories WHERE user_id IS NULL AND id=$1 AND type=$2 AND lower(name)=lower($3))`, c.ID, c.Type, c.Name).Scan(&ok)
			if err != nil {
				return err
			}
			if !ok {
				return invalid
			}
		} else if *c.UserID != d.User.ID {
			return invalid
		}
		categories[c.ID] = c.Type
	}
	matches := func(id *string, kind string) bool { return id == nil || categories[*id] == kind }
	schedules := map[string]bool{}
	for _, r := range d.RecurringTransactions {
		if !register(r.ID, r.UserID) || !accounts[r.AccountID] || !matches(r.CategoryID, r.TransactionType) || r.LocalTime == "" || r.NextRunAt.IsZero() || r.StartDate.IsZero() {
			return invalid
		}
		_, _, err := validateRecurring(RecurringInput{TransactionType: r.TransactionType, AccountID: r.AccountID, AmountMinor: r.AmountMinor, Frequency: r.Frequency, Interval: r.Interval, LocalTime: r.LocalTime, StartDate: r.StartDate.Format(time.DateOnly), EndDate: archiveDate(r.EndDate)})
		if err != nil {
			return invalid
		}
		schedules[r.ID] = true
	}
	type slot struct {
		schedule string
		when     time.Time
	}
	transactions := map[string]slot{}
	posted := map[slot]bool{}
	for _, t := range d.Transactions {
		if !register(t.ID, t.UserID) || !accounts[t.AccountID] || !matches(t.CategoryID, t.Type) || t.OccurredAt.IsZero() || validateTransaction(CreateTransactionInput{Type: t.Type, AccountID: t.AccountID, AmountMinor: t.AmountMinor}) != nil {
			return invalid
		}
		if (t.RecurringTransactionID == nil) != (t.ScheduledFor == nil) {
			return invalid
		}
		if t.RecurringTransactionID != nil {
			key := slot{*t.RecurringTransactionID, t.ScheduledFor.UTC().Truncate(time.Microsecond)}
			if !schedules[key.schedule] || posted[key] {
				return invalid
			}
			transactions[t.ID] = key
			posted[key] = true
		}
	}
	for _, t := range d.Transfers {
		if !register(t.ID, t.UserID) || !accounts[t.FromAccountID] || !accounts[t.ToAccountID] || t.FromAccountID == t.ToAccountID || t.AmountMinor <= 0 || t.OccurredAt.IsZero() {
			return invalid
		}
	}
	for _, g := range d.Goals {
		if !register(g.ID, g.UserID) || (g.LinkedAccountID != nil && !accounts[*g.LinkedAccountID]) || g.Status == "" {
			return invalid
		}
		if err := validateGoal(CreateGoalInput{Name: g.Name, Type: g.Type, Status: g.Status, TargetAmountMinor: g.TargetAmountMinor, LinkedAccountID: g.LinkedAccountID, ManualCurrentAmountMinor: g.ManualCurrentAmountMinor, Deadline: archiveDate(g.Deadline)}); err != nil {
			return invalid
		}
	}
	for _, t := range d.TransactionTemplates {
		if !register(t.ID, t.UserID) || (t.AccountID != nil && !accounts[*t.AccountID]) || !matches(t.CategoryID, t.TransactionType) || validateTemplate(TemplateInput{Name: t.Name, TransactionType: t.TransactionType, AmountMinor: t.AmountMinor}) != nil {
			return invalid
		}
	}
	active := map[string]bool{}
	for _, b := range d.Budgets {
		if !register(b.ID, b.UserID) || categories[b.CategoryID] != "expense" || b.Period != "monthly" || b.StartDate.IsZero() || (b.IsActive && active[b.CategoryID]) {
			return invalid
		}
		if b.IsActive {
			active[b.CategoryID] = true
		}
		if _, _, err := validateBudgetInput(BudgetInput{CategoryID: b.CategoryID, Period: b.Period, AmountMinor: b.AmountMinor, StartDate: b.StartDate.Format(time.DateOnly), EndDate: archiveDate(b.EndDate)}); err != nil {
			return invalid
		}
	}
	seen := map[slot]bool{}
	for _, e := range d.RecurringExecutions {
		key := slot{e.RecurringTransactionID, e.ScheduledFor.UTC().Truncate(time.Microsecond)}
		if !register(e.ID, e.UserID) || !schedules[key.schedule] || seen[key] || e.ScheduledFor.IsZero() || e.ExecutedAt.IsZero() {
			return invalid
		}
		if e.Status != "success" && e.Status != "failed" && e.Status != "skipped" {
			return invalid
		}
		// A deleted posting can leave a successful execution with a null link.
		if e.TransactionID != nil && transactions[*e.TransactionID] != key {
			return invalid
		}
		seen[key] = true
	}
	return nil
}
