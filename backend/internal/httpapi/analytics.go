package httpapi

import (
	"net/http"
	"time"

	"finance-tracker/backend/internal/store"
)

func (s *Server) dashboard(w http.ResponseWriter, r *http.Request) {
	item, err := s.store.Dashboard(r.Context(), userID(r), userNow(r))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, item)
}

func validRange(value string) bool {
	return value == "1m" || value == "3m" || value == "6m" || value == "1y" || value == "all"
}

func rangeDates(r *http.Request, now time.Time) (time.Time, time.Time, error) {
	fromRaw, toRaw := r.URL.Query().Get("date_from"), r.URL.Query().Get("date_to")
	if fromRaw != "" || toRaw != "" {
		if fromRaw == "" || toRaw == "" {
			return time.Time{}, time.Time{}, store.ValidationError{Message: "date_from and date_to must be provided together"}
		}
		from, err := time.ParseInLocation("2006-01-02", fromRaw, now.Location())
		if err != nil {
			return time.Time{}, time.Time{}, store.ValidationError{Message: "date_from must use YYYY-MM-DD"}
		}
		to, err := time.ParseInLocation("2006-01-02", toRaw, now.Location())
		if err != nil {
			return time.Time{}, time.Time{}, store.ValidationError{Message: "date_to must use YYYY-MM-DD"}
		}
		to = to.AddDate(0, 0, 1)
		if !from.Before(to) {
			return time.Time{}, time.Time{}, store.ValidationError{Message: "date_from must be before date_to"}
		}
		return from, to, nil
	}
	rangeName := r.URL.Query().Get("range")
	if rangeName == "" {
		rangeName = "6m"
	}
	if !validRange(rangeName) {
		return time.Time{}, time.Time{}, store.ValidationError{Message: "range must be 1m, 3m, 6m, 1y or all"}
	}
	months := 6
	switch rangeName {
	case "1m":
		months = 1
	case "3m":
		months = 3
	case "1y":
		months = 12
	case "all":
		return time.Date(1970, 1, 1, 0, 0, 0, 0, time.UTC), now.AddDate(0, 0, 1), nil
	}
	from := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location()).AddDate(0, -months+1, 0)
	return from, now.AddDate(0, 0, 1), nil
}

func (s *Server) netWorthHistory(w http.ResponseWriter, r *http.Request) {
	rangeName := r.URL.Query().Get("range")
	if rangeName == "" {
		rangeName = "6m"
	}
	if !validRange(rangeName) {
		s.fail(w, r, store.ValidationError{Message: "range must be 1m, 3m, 6m, 1y or all"})
		return
	}
	if r.URL.Query().Get("daily") == "1" {
		history, err := s.store.DailyWorth(r.Context(), userID(r), rangeName, userNow(r))
		if err != nil {
			s.fail(w, r, err)
			return
		}
		writeJSON(w, 200, history)
		return
	}
	items, err := s.store.NetWorthHistory(r.Context(), userID(r), rangeName, userNow(r))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, items)
}

func (s *Server) capital(w http.ResponseWriter, r *http.Request) {
	period := r.URL.Query().Get("range")
	if period == "" {
		period = "1m"
	}
	if !validRange(period) {
		s.fail(w, r, store.ValidationError{Message: "range must be 1m, 3m, 6m, 1y or all"})
		return
	}
	report, err := s.store.Capital(r.Context(), userID(r), period, userNow(r))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, report)
}

func (s *Server) cashFlow(w http.ResponseWriter, r *http.Request) {
	from, to, err := rangeDates(r, userNow(r))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	items, err := s.store.CashFlow(r.Context(), userID(r), from, to)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, items)
}

func (s *Server) expensesByCategory(w http.ResponseWriter, r *http.Request) {
	from, to, err := rangeDates(r, userNow(r))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	items, err := s.store.ExpensesByCategory(r.Context(), userID(r), from, to)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, items)
}

func (s *Server) forecast(w http.ResponseWriter, r *http.Request) {
	window, err := intQuery(r, "average_window_months", 6, 12)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	if window != 3 && window != 6 && window != 12 {
		s.fail(w, r, store.ValidationError{Message: "average_window_months must be 3, 6 or 12"})
		return
	}
	item, err := s.store.Forecast(r.Context(), userID(r), window, userNow(r))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, item)
}
