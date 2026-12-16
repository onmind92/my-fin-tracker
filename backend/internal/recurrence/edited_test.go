package recurrence

import (
	"testing"
	"time"
)

func TestEditedScheduleKeepsAnchor(t *testing.T) {
	for _, c := range []struct {
		start, last, want time.Time
		frequency         string
		interval          int
	}{
		{date(2024, 1, 31), date(2024, 2, 29), date(2024, 3, 31), "monthly", 1},
		{date(2024, 2, 29), date(2027, 3, 1), date(2028, 2, 29), "yearly", 1},
		{date(2024, 1, 2), date(2024, 1, 5), date(2024, 1, 8), "daily", 3},
		{date(2024, 1, 2), date(2024, 1, 1), date(2024, 1, 2), "weekly", 1},
	} {
		if got := AfterCompletedDay(c.start, c.last, c.frequency, c.interval); !got.Equal(c.want) {
			t.Errorf("%s got %s want %s", c.frequency, got, c.want)
		}
	}
}
