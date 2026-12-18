package importdata

import (
	"errors"
	"testing"
	"time"

	"github.com/xuri/excelize/v2"
)

func TestWorkbookStatement(t *testing.T) {
	for _, mac := range []bool{false, true} {
		f := excelize.NewFile()
		if err := f.SetWorkbookProps(&excelize.WorkbookPropsOptions{Date1904: &mac}); err != nil {
			t.Fatal(err)
		}
		if _, err := f.NewSheet("Выписка"); err != nil {
			t.Fatal(err)
		}
		when := time.Date(2025, 3, 4, 13, 35, 0, 0, time.UTC)
		put := func(sheet, cell string, values ...any) {
			t.Helper()
			if err := f.SetSheetRow(sheet, cell, &values); err != nil {
				t.Fatal(err)
			}
		}
		put("Sheet1", "A1", "Contents")
		put("Выписка", "B5", "Дата операции", "Описание", "Списание", "Зачисление")
		put("Выписка", "B6", when, "Книга", 12.35)
		put("Выписка", "B7", "05.03.2025", "Выплата", nil, "2 500,45")
		read := func() ([]string, [][]string, error) {
			buf, err := f.WriteToBuffer()
			if err != nil {
				t.Fatal(err)
			}
			return Read(buf.Bytes())
		}
		h, rows, err := read()
		if err != nil {
			t.Fatal(err)
		}
		loc := time.FixedZone("MSK", 3*3600)
		got, issues := Parse(h, rows, Guess(h), loc)
		if len(issues) != 0 || len(got) != 2 || got[0].AmountMinor != 1235 || got[0].Type != "expense" || got[0].Description != "Книга" || !got[0].Date.Equal(when.Add(-3*time.Hour)) || got[1].AmountMinor != 250045 || got[1].Type != "income" {
			t.Fatal(mac, got, issues)
		}
		put("Sheet1", "A2", "Date", "Amount")
		put("Sheet1", "A3", "2024-01-02", 1)
		if _, _, err := read(); !errors.Is(err, errTables) {
			t.Fatalf("ambiguous workbook: %v", err)
		}
		if err := f.Close(); err != nil {
			t.Fatal(err)
		}
	}
}

func TestInvalidWorkbooks(t *testing.T) {
	for _, data := range []string{"PK\x03\x04broken", "\xd0\xcf\x11\xe0"} {
		if _, _, err := Read([]byte(data)); err == nil {
			t.Fatal("invalid Excel file accepted")
		}
	}
}
