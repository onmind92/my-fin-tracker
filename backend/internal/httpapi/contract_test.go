package httpapi

import (
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
	_ "time/tzdata"

	"finance-tracker/backend/internal/observability"
	"github.com/go-chi/chi/v5"
)

func TestDocumentedRoutes(t *testing.T) {
	doc, err := os.ReadFile("../../../docs/api.md")
	if err != nil {
		t.Fatal(err)
	}
	documented := make(map[string]bool)
	for _, line := range strings.Split(string(doc), "\n") {
		cells := strings.Split(line, "|")
		if len(cells) != 6 || !strings.HasPrefix(strings.TrimSpace(cells[2]), "`/") {
			continue
		}
		key := strings.TrimSpace(cells[1]) + " " + strings.Trim(strings.TrimSpace(cells[2]), "`")
		if documented[key] {
			t.Errorf("duplicate route in docs/api.md: %s", key)
		}
		documented[key] = true
	}
	router := New(nil, nil, slog.Default(), "http://localhost:5173", false, "lax", "", observability.New()).(chi.Routes)
	err = chi.Walk(router, func(method, path string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		if strings.HasPrefix(path, "/api/v1/") {
			key := method + " " + strings.TrimPrefix(path, "/api/v1")
			if !documented[key] {
				t.Errorf("missing from docs/api.md: %s", key)
			}
			delete(documented, key)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	for key := range documented {
		t.Errorf("route no longer registered: %s", key)
	}
}

func TestReportingDayUsesLocalMidnights(t *testing.T) {
	zone, err := time.LoadLocation("America/New_York")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2024, 12, 1, 12, 0, 0, 0, zone)
	for day, hours := range map[string]int{"2024-02-29": 24, "2024-03-10": 23, "2024-11-03": 25} {
		r := httptest.NewRequest("GET", "/?date_from="+day+"&date_to="+day, nil)
		start, end, err := rangeDates(r, now)
		if err != nil || start.Format("2006-01-02 15:04") != day+" 00:00" || end.Hour() != 0 || end.Sub(start) != time.Duration(hours)*time.Hour {
			t.Errorf("%s: expected a %d-hour calendar day, got %v to %v (%v)", day, hours, start, end, err)
		}
	}
	for _, query := range []string{"date_from=2024-01-01", "date_from=2024-03-01&date_to=2024-02-29", "date_from=2023-02-29&date_to=2023-03-01", "range=2m"} {
		if _, _, err := rangeDates(httptest.NewRequest("GET", "/?"+query, nil), now); err == nil {
			t.Errorf("accepted %q", query)
		}
	}
}
