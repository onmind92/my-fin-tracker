package importdata

import (
	"bytes"
	"encoding/csv"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"golang.org/x/text/encoding/charmap"
)

type Mapping struct {
	DateColumn        string `json:"date_column"`
	AmountColumn      string `json:"amount_column"`
	Debit             string `json:"debit_column"`
	Credit            string `json:"credit_column"`
	Currency          string `json:"currency_column"`
	Status            string `json:"status_column"`
	TypeColumn        string `json:"type_column"`
	DescriptionColumn string `json:"description_column"`
	CategoryColumn    string `json:"category_column"`
	AccountID         string `json:"account_id"`
}

type Parsed struct {
	Index                 int
	Date                  time.Time
	Type                  string
	AmountMinor           int64
	Description, Category string
	Review, Transfer      bool
}

func norm(s string) string {
	return strings.ReplaceAll(strings.ToLower(strings.Join(strings.Fields(s), " ")), "ё", "е")
}

func Guess(headers []string) Mapping {
	cols := map[string]string{}
	for _, h := range headers {
		key := norm(h)
		for _, suffix := range []string{" (руб.)", " (руб)", " (rub)", ", руб.", ", руб", " в рублях", " ₽"} {
			key = strings.TrimSuffix(key, suffix)
		}
		cols[key] = h
	}
	find := func(names ...string) string {
		for _, name := range names {
			if h := cols[name]; h != "" {
				return h
			}
		}
		return ""
	}
	m := Mapping{
		DateColumn:        find("дата и время операции", "дата операции", "дата и время", "дата совершения операции", "дата транзакции", "дата платежа", "дата обработки", "дата проводки", "дата", "date", "transaction date", "дата проведения операции", "дата совершения", "дата документа", "дата и время совершения операции", "datetime", "timestamp"),
		TypeColumn:        find("направление операции", "тип операции", "вид операции", "тип", "type", "direction"),
		DescriptionColumn: find("описание", "описание операции", "назначение платежа", "назначение", "детали операции", "содержание операции", "наименование операции", "комментарий", "место совершения операции", "получатель", "description", "merchant"),
		CategoryColumn:    find("категория", "категория операции", "category"),
		Status:            find("статус", "статус операции", "состояние", "status"),
		Currency:          find("валюта счета", "валюта", "currency", "валюта платежа", "валюта операции"),
		Debit:             find("сумма списания", "списание", "списано", "расход", "расходы", "дебет", "сумма по дебету", "оборот по дебету", "debit"),
		Credit:            find("сумма зачисления", "зачисление", "зачислено", "приход", "поступление", "кредит", "сумма по кредиту", "оборот по кредиту", "credit"),
	}
	if m.Debit != "" && m.Credit != "" {
		return m
	}
	for _, pair := range [][2]string{
		{"сумма в валюте счета", "валюта счета"}, {"сумма операции в валюте счета", "валюта счета"},
		{"сумма платежа", "валюта платежа"}, {"сумма по счету", "валюта счета"},
		{"сумма в валюте карты", "валюта карты"}, {"сумма операции", "валюта операции"},
		{"сумма транзакции", "валюта транзакции"}, {"сумма", "валюта"}, {"amount", "currency"},
		{"transaction amount", "transaction currency"}, {"сумма документа", "валюта документа"},
	} {
		if col := find(pair[0]); col != "" {
			m.AmountColumn = col
			m.Debit, m.Credit = "", ""
			if currency := find(pair[1]); currency != "" {
				m.Currency = currency
			}
			break
		}
	}
	return m
}

// Automatic imports target one ledger account. Never merge a multi-account export silently.
func StatementAccount(headers []string, rows [][]string) (string, error) {
	var name string
	for i, h := range headers {
		switch norm(h) {
		case "account", "счет", "номер счета", "счет списания/зачисления", "account number":
			var first string
			for _, row := range rows {
				if len(row) != len(headers) {
					continue
				}
				value := strings.TrimSpace(row[i])
				if value == "" {
					continue
				}
				if first != "" && norm(first) != norm(value) {
					return "", errors.New("multiple statement accounts")
				}
				first = value
			}
			if first != "" {
				name = first
			}
		}
	}
	return name, nil
}

func Read(data []byte) ([]string, [][]string, error) {
	if bytes.HasPrefix(data, []byte("PK\x03\x04")) {
		return readWorkbook(data)
	}
	if bytes.HasPrefix(data, []byte{0xd0, 0xcf, 0x11, 0xe0}) {
		return nil, nil, errors.New("save as an unprotected XLSX or CSV file")
	}
	data = bytes.TrimPrefix(data, []byte{0xef, 0xbb, 0xbf})
	if bytes.IndexByte(data, 0) >= 0 {
		return nil, nil, errors.New("expected a CSV text file")
	}
	if !utf8.Valid(data) {
		var err error
		data, err = charmap.Windows1251.NewDecoder().Bytes(data)
		if err != nil {
			return nil, nil, err
		}
	}
	// Skip statement metadata only when a recognizable header follows.
	start, sep := 0, ','
	offset, best := 0, 0
	scan := data
search:
	for line := 0; line < 40 && len(scan) > 0; line++ {
		raw, rest, _ := bytes.Cut(scan, []byte("\n"))
		for _, delim := range []rune{';', '\t', ','} {
			r := csv.NewReader(bytes.NewReader(raw))
			r.Comma = delim
			r.TrimLeadingSpace = true
			fields, err := r.Read()
			if err != nil || len(fields) < 2 {
				continue
			}
			if line == 0 && len(fields) > best {
				best = len(fields)
				sep = delim
			}
			m := Guess(fields)
			if m.DateColumn != "" && (m.AmountColumn != "" || m.Debit != "" || m.Credit != "") {
				start = offset
				sep = delim
				break search
			}
		}
		offset += len(raw) + 1
		scan = rest
	}
	r := csv.NewReader(bytes.NewReader(data[start:]))
	r.Comma = sep
	r.TrimLeadingSpace = true
	r.FieldsPerRecord = -1
	rows, err := r.ReadAll()
	if err != nil {
		return nil, nil, err
	}
	if len(rows) < 2 || len(rows[0]) < 2 {
		return nil, nil, errors.New("CSV needs column headers and data rows")
	}
	return validatedTable(rows)
}

func validatedTable(rows [][]string) ([]string, [][]string, error) {
	headers := rows[0]
	seen := map[string]bool{}
	for i, h := range headers {
		h = strings.TrimSpace(h)
		if h == "" {
			h = fmt.Sprintf("Column %d", i+1)
		}
		if seen[norm(h)] {
			return nil, nil, errors.New("duplicate CSV header: " + h)
		}
		seen[norm(h)] = true
		headers[i] = h
	}
	return headers, rows[1:], nil
}

func Parse(headers []string, rows [][]string, m Mapping, location *time.Location) ([]Parsed, []string) {
	index := map[string]int{}
	for i, h := range headers {
		index[h] = i
	}
	split := m.Debit != "" || m.Credit != ""
	if m.DateColumn == "" || (m.AmountColumn != "") == split {
		return nil, []string{"select a date and either amount or debit/credit columns"}
	}
	used := map[string]bool{}
	for _, col := range []string{m.DateColumn, m.AmountColumn, m.Debit, m.Credit, m.Currency, m.Status, m.TypeColumn, m.CategoryColumn, m.DescriptionColumn} {
		if col == "" {
			continue
		}
		if _, ok := index[col]; !ok || used[col] {
			return nil, []string{"missing or reused column: " + col}
		}
		used[col] = true
	}
	var result []Parsed
	// A negative posting in the same amount column establishes a signed statement.
	signed := norm(m.DateColumn) == "date" && norm(Guess(headers).AmountColumn) == "amount"
	var unsigned []int
	issues := []string{}
	for i, row := range rows {
		fail := func(msg string) { issues = append(issues, fmt.Sprintf("№ %d · %s", i+1, msg)) }
		if len(row) != len(headers) {
			fail("invalid column count")
			continue
		}
		get := func(key string) string {
			if key == "" {
				return ""
			}
			return strings.TrimSpace(row[index[key]])
		}
		if m.Status != "" {
			switch norm(get(m.Status)) {
			case "ok", "успешно", "проведена", "проведено", "исполнен", "исполнено", "исполнена", "выполнена", "выполнено", "обработано", "обработана", "подтверждена", "завершена", "completed", "success", "posted":
			default:
				fail("unconfirmed status")
				continue
			}
		}
		if m.Currency != "" {
			switch norm(get(m.Currency)) {
			case "rub", "rur", "руб", "руб.", "₽", "643", "810":
			default:
				fail("expected RUB")
				continue
			}
		}
		date, err := parseDate(get(m.DateColumn), location)
		if err != nil {
			fail("invalid date")
			continue
		}
		raw := get(m.AmountColumn)
		var amount int64
		if split {
			debit, e1 := optionalAmount(get(m.Debit))
			credit, e2 := optionalAmount(get(m.Credit))
			if e1 != nil || e2 != nil || credit < 0 || (credit == 0) == (debit == 0) {
				fail("ambiguous debit/credit")
				continue
			}
			if debit > 0 {
				debit = -debit
			}
			amount = credit + debit
		} else {
			amount, err = parseAmount(raw)
			if err != nil || amount == 0 {
				fail("invalid amount")
				continue
			}
		}
		kind := "income"
		if amount < 0 {
			kind = "expense"
		}
		review := false
		direction := norm(get(m.TypeColumn))
		switch direction {
		case "expense", "расход", "списание", "списано", "дебет", "debit", "покупка", "оплата", "оплата товаров и услуг", "комиссия", "снятие наличных":
			if amount > 0 && (split || strings.HasPrefix(raw, "+")) {
				fail("conflicting direction")
				continue
			}
			kind = "expense"
		case "income", "доход", "зачисление", "поступление", "приход", "кредит", "credit", "пополнение", "возврат", "зачислено":
			if amount < 0 {
				fail("conflicting direction")
				continue
			}
		case "":
			review = !split && amount > 0 && !strings.HasPrefix(raw, "+")
		default:
			if !split && amount > 0 && !strings.HasPrefix(raw, "+") {
				fail("unknown direction")
				continue
			}
			review = true
		}
		category, description := get(m.CategoryColumn), get(m.DescriptionColumn)
		label := norm(category + " " + description + " " + get(m.TypeColumn))
		transfer := strings.Contains(label, "перевод") || strings.Contains(label, "transfer") || strings.Contains(label, "между своими")
		if !split && direction == "" && !transfer {
			if amount < 0 {
				signed = true
			} else if review {
				unsigned = append(unsigned, len(result))
			}
		}
		if amount < 0 {
			amount = -amount
		}
		result = append(result, Parsed{Index: i, Date: date, Type: kind, AmountMinor: amount, Description: description, Category: category, Review: review || transfer, Transfer: transfer})
	}
	if signed {
		for _, i := range unsigned {
			result[i].Review = false
		}
	}
	return result, issues
}

func parseDate(raw string, location *time.Location) (time.Time, error) {
	for _, format := range []string{"2006-01-02", "02.01.2006", "02/01/2006", "02.01.06", "02-01-2006"} {
		for _, clock := range []string{"", " 15:04", " 15:04:05"} {
			if d, err := time.ParseInLocation(format+clock, raw, location); err == nil && d.Year() >= 1900 {
				return d, nil
			}
		}
	}
	return time.Parse(time.RFC3339, raw)
}

func optionalAmount(raw string) (int64, error) {
	if raw == "" || raw == "-" || raw == "—" {
		return 0, nil
	}
	return parseAmount(raw)
}

var amountPattern = regexp.MustCompile(`^[+-]?(?:[0-9]+|[0-9]{1,3}(?: [0-9]{3})+)(?:[.,][0-9]{1,2})?$`)

func parseAmount(raw string) (int64, error) {
	raw = strings.ToLower(strings.TrimSpace(raw))
	for _, suffix := range []string{"₽", "руб.", "руб", "rub", "rur"} {
		if strings.HasSuffix(raw, suffix) {
			raw = strings.TrimSpace(strings.TrimSuffix(raw, suffix))
			break
		}
	}
	raw = strings.NewReplacer("−", "-", "\u00a0", " ", "\u202f", " ").Replace(raw)
	raw = strings.Replace(raw, "- ", "-", 1)
	raw = strings.Replace(raw, "+ ", "+", 1)
	if !amountPattern.MatchString(raw) {
		return 0, errors.New("invalid amount")
	}
	pieces := strings.Split(strings.ReplaceAll(strings.ReplaceAll(raw, " ", ""), ",", "."), ".")
	if len(pieces) == 1 {
		pieces = append(pieces, "")
	}
	minor, err := strconv.ParseInt(pieces[0]+(pieces[1] + "00")[:2], 10, 64)
	if err != nil || minor > 9007199254740991 || minor < -9007199254740991 {
		return 0, errors.New("invalid amount")
	}
	return minor, nil
}

func PreviewRows(rows [][]string, limit int) [][]string {
	return rows[:max(0, min(limit, len(rows)))]
}
