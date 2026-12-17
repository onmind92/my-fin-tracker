package recurrence

import "time"

// AfterCompletedDay preserves the new calendar anchor but skips every local
// date through the most recent posting, even when the clock time changes.
func AfterCompletedDay(start, last time.Time, frequency string, interval int) time.Time {
	if dateAfter(start, last) {
		return start
	}
	years := last.Year() - start.Year()
	periods := 0
	switch frequency {
	case "monthly":
		periods = years*12 + int(last.Month()-start.Month())
	case "yearly":
		periods = years
	default:
		// Compare calendar dates without DST shifts or time.Duration overflow.
		midnight := func(d time.Time) int64 {
			y, m, day := d.Date()
			return time.Date(y, m, day, 0, 0, 0, 0, time.UTC).Unix()
		}
		periods = int((midnight(last) - midnight(start)) / 86400)
		if frequency == "weekly" {
			periods /= 7
		}
	}
	next := start
	if jumps := periods / interval; jumps > 0 {
		next = Next(start, start, frequency, jumps*interval)
	}
	if !dateAfter(next, last) {
		next = Next(next, start, frequency, interval)
	}
	return next
}
