// Package demo builds a fictional ledger in a fresh sandbox schema.
package demo

import (
	"context"
	"fmt"
	"time"

	"finance-tracker/backend/internal/auth"
	"finance-tracker/backend/internal/domain"
	"finance-tracker/backend/internal/exportdata"
	"finance-tracker/backend/internal/sandboxdb"
	"finance-tracker/backend/internal/store"
)

const Email = "demo@example.com"
const Password = "synthetic-demo-only"

func Seed(ctx context.Context, schema *sandboxdb.Schema, now time.Time) error {
	repo := store.New(schema.DB)
	hash, err := auth.HashPassword(Password)
	if err != nil {
		return err
	}
	user, err := repo.CreateUser(ctx, Email, hash, nil, "UTC")
	if err != nil {
		return err
	}
	_, err = repo.RestoreArchive(ctx, user.ID, id(999), ledger(now.UTC()))
	return err
}

func id(n int) string { return fmt.Sprintf("de000000-0000-4000-8000-%012d", n) }

// Source IDs and amounts are deterministic. Restore remaps private IDs.
// Anchor on day one before subtracting months so March 31 cannot skip February.
func ledger(now time.Time) exportdata.Data {
	month := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)
	opened := month.AddDate(0, -6, 0)
	owner, card, reserve := id(1), id(2), id(3)
	data := exportdata.Data{User: domain.User{ID: owner, Timezone: "UTC"}}
	data.Accounts = []domain.Account{
		{ID: card, UserID: owner, Name: "Everyday", Type: "card", Currency: "RUB", OpeningBalanceMinor: 1500000, IsActive: true, CreatedAt: opened},
		{ID: reserve, UserID: owner, Name: "Reserve", Type: "savings", Currency: "RUB", IsActive: true, CreatedAt: opened},
	}
	const food = "10000000-0000-0000-0000-000000000001"
	const transport = "10000000-0000-0000-0000-000000000002"
	const other = "10000000-0000-0000-0000-000000000006"
	const salary = "20000000-0000-0000-0000-000000000001"
	const freelance = "20000000-0000-0000-0000-000000000002"
	data.Categories = []domain.Category{
		{ID: food, Name: "Food", Type: "expense"}, {ID: transport, Name: "Transport", Type: "expense"},
		{ID: other, Name: "Other", Type: "expense"}, {ID: salary, Name: "Salary", Type: "income"},
		{ID: freelance, Name: "Freelance", Type: "income"},
	}
	post := func(at time.Time, category, kind, label string, rubles int) {
		data.Transactions = append(data.Transactions, domain.Transaction{
			ID: id(100 + len(data.Transactions)), UserID: owner, AccountID: card, CategoryID: &category,
			Type: kind, Description: &label, OccurredAt: at, AmountMinor: int64(rubles) * 100,
		})
	}
	for i := 0; i < 6; i++ {
		start := opened.AddDate(0, i, 0)
		post(start.AddDate(0, 0, 1), salary, "income", "Monthly pay", 60000)
		post(start.AddDate(0, 0, 3), other, "expense", "Rent", 30000)
		post(start.AddDate(0, 0, 7), transport, "expense", "Travel pass", 4000)
		post(start.AddDate(0, 0, 14), food, "expense", "Groceries", 11000+1000*i)
	}
	post(month, freelance, "income", "Design project", 5000)
	post(month, food, "expense", "Market", 2000)
	data.Transfers = []domain.Transfer{{ID: id(4), UserID: owner, FromAccountID: card, ToAccountID: reserve, AmountMinor: 3000000, OccurredAt: month}}
	data.Goals = []domain.Goal{{ID: id(5), UserID: owner, Name: "Study fund", Type: "current", LinkedAccountID: &reserve, TargetAmountMinor: 5000000, Status: "active"}}
	data.Budgets = []domain.Budget{{ID: id(6), UserID: owner, CategoryID: food, AmountMinor: 1000000, Period: "monthly", IsActive: true, StartDate: month}}
	return data
}
