package importdata

import (
	"bytes"
	"errors"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/xuri/excelize/v2"
)

var (
	errWorkbook     = errors.New("cannot read XLSX workbook")
	errWorkbookSize = errors.New("XLSX workbook is too large")
	errTables       = errors.New("multiple statement tables in XLSX")
)

func readWorkbook(data []byte) ([]string, [][]string, error) {
	book, err := excelize.OpenReader(bytes.NewReader(data), excelize.Options{
		UnzipSizeLimit: 48 << 20, UnzipXMLSizeLimit: 48 << 20,
	})
	if err != nil {
		return nil, nil, errWorkbook
	}
	defer book.Close()
	props, err := book.GetWorkbookProps()
	if err != nil {
		return nil, nil, errWorkbook
	}
	sheets := book.GetSheetList()
	if len(sheets) > 32 {
		return nil, nil, errWorkbookSize
	}
	var table [][]string
	for _, sheet := range sheets {
		visible, err := book.GetSheetVisible(sheet)
		if err != nil {
			return nil, nil, errWorkbook
		}
		if !visible {
			continue
		}
		rows, err := book.Rows(sheet)
		if err != nil {
			return nil, nil, errWorkbook
		}
		candidate, err := statementSheet(rows, props.Date1904 != nil && *props.Date1904)
		closeErr := rows.Close()
		if err != nil {
			return nil, nil, err
		}
		if closeErr != nil {
			return nil, nil, errWorkbook
		}
		if len(candidate) < 2 {
			continue
		}
		if table != nil {
			return nil, nil, errTables
		}
		table = candidate
	}
	if table == nil {
		return nil, nil, errors.New("no statement table found in XLSX")
	}
	return validatedTable(table)
}

func statementSheet(rows *excelize.Rows, date1904 bool) ([][]string, error) {
	var table [][]string
	dateIndex := -1
	// Bound sparse rows and repeated references to shared strings as well as ZIP expansion.
	remaining := 10 << 20
	for n := 1; rows.Next(); n++ {
		if table == nil && n > 100 {
			break
		}
		if n > 50000 {
			return nil, errWorkbookSize
		}
		row, err := rows.Columns(excelize.Options{RawCellValue: true})
		if err != nil {
			return nil, errWorkbook
		}
		if len(row) == 0 {
			continue
		}
		if len(row) > 256 {
			return nil, errWorkbookSize
		}
		for i, s := range row {
			remaining -= len(s)
			if remaining < 0 {
				return nil, errWorkbookSize
			}
			row[i] = strings.TrimSpace(s)
		}
		if table == nil {
			m := Guess(row)
			if m.DateColumn == "" || (m.AmountColumn == "" && m.Debit == "" && m.Credit == "") {
				continue
			}
			dateIndex = slices.Index(row, m.DateColumn)
			table = append(table, row)
			continue
		}
		// Excel omits empty cells at the end of a row, including empty credit fields.
		width := len(table[0])
		if (len(table)+1)*width > 1000000 {
			return nil, errWorkbookSize
		}
		if len(row) < width {
			row = append(row, make([]string, width-len(row))...)
		}
		if slices.Equal(row, table[0]) {
			return nil, errTables
		}
		if serial, err := strconv.ParseFloat(row[dateIndex], 64); err == nil && serial >= 1 && serial < 2958466 {
			if d, err := excelize.ExcelDateToTime(serial, date1904); err == nil {
				// Leave the wall clock in the owner's time zone, just like a CSV date.
				row[dateIndex] = d.Format(time.DateTime)
			}
		}
		table = append(table, row)
	}
	if rows.Error() != nil {
		return nil, errWorkbook
	}
	return table, nil
}
