package importdata

import (
	"testing"
	"time"

	"golang.org/x/text/encoding/charmap"
)

// Invented rows exercise layout families, not certified exports from banks.
func TestBankLayouts(t *testing.T) {
	for _, c := range []struct {
		name, csv, kind string
		minor           int64
		cp1251          bool
	}{
		{"T-Bank", "Дата операции;Дата платежа;Статус;Сумма операции;Валюта операции;Сумма платежа;Валюта платежа;Категория;Описание\n02.01.2025 11:35:12;03.01.2025;OK;-2;USD;-201,35;RUB;Такси;Поездка", "expense", 20135, false},
		{"VTB", "Выписка за месяц\nДата операции;Списание;Зачисление;Назначение платежа\n02.01.2025;1 250,10;;Кафе", "expense", 125010, true},
		{"Alfa", "Дата проводки,Тип операции,Сумма в валюте счёта,Валюта счёта,Описание операции\n2025-01-02,Зачисление,321.22,RUR,Выплата", "income", 32122, false},
		{"Sber", "Дата и время операции\tСумма операции (руб.)\tОписание операции\n02.01.25 08:15\t−1\u202f000,55 ₽\tКниги", "expense", 100055, false},
	} {
		t.Run(c.name, func(t *testing.T) {
			data := []byte(c.csv)
			if c.cp1251 {
				var err error
				data, err = charmap.Windows1251.NewEncoder().Bytes(data)
				if err != nil {
					t.Fatal(err)
				}
			}
			h, rows, err := Read(data)
			if err != nil {
				t.Fatal(err)
			}
			parsed, issues := Parse(h, rows, Guess(h), time.UTC)
			if len(issues) != 0 || len(parsed) != 1 || parsed[0].AmountMinor != c.minor || parsed[0].Type != c.kind || parsed[0].Date.Format(time.DateOnly) != "2025-01-02" || parsed[0].Review {
				t.Fatal(parsed, issues)
			}
		})
	}
}
func TestStatementEvidence(t *testing.T) {
	h := []string{"Дата документа", "Сумма документа", "Счёт", "Статус"}
	rows := [][]string{{"01.05.2024", "7", "Card", "OK"}, {"02.05.2024", "-4", "Card", "FAILED"}}
	p, _ := Parse(h, rows, Guess(h), time.UTC)
	if len(p) != 1 || !p[0].Review {
		t.Fatal(p)
	}
	rows[1][3] = "OK"
	p, _ = Parse(h, rows, Guess(h), time.UTC)
	if len(p) != 2 || p[0].Review || p[0].Type != "income" || p[1].Type != "expense" {
		t.Fatal(p)
	}
	if name, err := StatementAccount(h, rows); name != "Card" || err != nil {
		t.Fatal(name, err)
	}
	rows[1][2] = "Other"
	if _, err := StatementAccount(h, rows); err == nil {
		t.Fatal("mixed accounts")
	}
}
func TestBankSafeguards(t *testing.T) {
	for _, v := range []string{"1e3", "--12", "+-1", "5,111", "-999999999999999999", "1.2.3", "12 34", "-", "15 USD", "3,", "9.-1"} {
		if _, err := parseAmount(v); err == nil {
			t.Errorf("accepted %q", v)
		}
	}
	if _, _, err := Read([]byte("date;amount;Amount\na;b;c")); err == nil {
		t.Fatal("duplicate header")
	}
	h := []string{"Дата", "Расход", "Приход", "Валюта", "Статус"}
	rows := [][]string{{"01.05.2024", "7", "2", "RUB", "OK"}, {"01.05.2024", "1", "", "EUR", "OK"}, {"01.05.2024", "2", "", "RUB", "Отменена"}}
	if p, i := Parse(h, rows, Guess(h), time.UTC); len(p) != 0 || len(i) != 3 {
		t.Fatal(p, i)
	}
	h = []string{"Дата", "Сумма", "Описание"}
	if p, i := Parse(h, [][]string{{"01.05.2024", "7", "Кафе"}, {"01.05.2024", "-4", "Перевод"}}, Guess(h), time.UTC); len(p) != 2 || !p[0].Review || !p[1].Review {
		t.Fatal(p, i)
	}
}
